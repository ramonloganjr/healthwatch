/**
 * Ingest: download every dataset listed in data/registry/datasets.json and
 * archive it byte-for-byte under data/raw/, with a provenance sidecar (URL,
 * method, request body, retrieval time, SHA-256, size, the source's own
 * "last updated" date). Nothing is transformed here: transformation happens
 * in build-data.ts, so every published figure can be traced back to an
 * archived, hashed original.
 *
 *   npm run data:ingest              # everything
 *   npm run data:ingest -- sdg-3-4-1 # only these ids
 *
 * Run by hand or by the scheduled GitHub Action, which opens a pull request
 * so every data change is reviewed by a person before it is published.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { decodePx, parsePx } from './lib/px.ts';
import { fetchWithRetry, RAW_DIR, readJson, registry, sha256, writeBytes, writeJson } from './lib/io.ts';

const PXWEB_API = 'https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/';

export interface DatasetEntry {
  id: string;
  kind: 'pxweb' | 'worldbank' | 'who-gho' | 'zip-csv' | 'file';
  path?: string;
  indicator?: string;
  countries?: string;
  country?: string;
  url?: string;
  member?: string;
  /** SHA-256 the publisher states for this file; a download that differs is refused. */
  publishedSha256?: string;
}

interface Fetched {
  url: string;
  method: 'GET' | 'POST';
  body?: unknown;
  bytes: Uint8Array;
  file: string;
  records: number | null;
  lastUpdated: string | null;
}

async function ingestPxweb(d: DatasetEntry): Promise<Fetched> {
  const url = PXWEB_API + d.path;
  const body = { query: [], response: { format: 'px' } };
  const res = await fetchWithRetry(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Parse once to fail fast on a truncated or malformed download.
  const px = parsePx(decodePx(bytes));
  return { url, method: 'POST', body, bytes, file: `psa-openstat/${d.id}.px`, records: px.data.length, lastUpdated: px.lastUpdated };
}

async function ingestWorldBank(d: DatasetEntry): Promise<Fetched> {
  const url = `https://api.worldbank.org/v2/country/${d.countries ?? 'PHL'}/indicator/${d.indicator}?format=json&per_page=20000&date=1960:2030`;
  const res = await fetchWithRetry(url);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as [{ pages: number; lastupdated?: string }, unknown[]];
  if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) throw new Error('Unexpected World Bank response');
  if (parsed[0].pages > 1) throw new Error('World Bank response has more than one page; raise per_page');
  return { url, method: 'GET', bytes, file: `world-bank/${d.id}.json`, records: parsed[1].length, lastUpdated: parsed[0].lastupdated ?? null };
}

async function ingestWho(d: DatasetEntry): Promise<Fetched> {
  const url = `https://ghoapi.azureedge.net/api/${d.indicator}?$filter=SpatialDim%20eq%20%27${d.country ?? 'PHL'}%27`;
  const res = await fetchWithRetry(url, { headers: { accept: 'application/json' } });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { value?: { Date?: string }[] };
  if (!Array.isArray(parsed.value)) throw new Error('Unexpected WHO GHO response');
  if (!parsed.value.length) throw new Error('WHO GHO returned no rows for the Philippines');
  const last = parsed.value.map(v => v.Date ?? '').sort().at(-1) || null;
  return { url, method: 'GET', bytes, file: `who-gho/${d.id}.json`, records: parsed.value.length, lastUpdated: last };
}

async function ingestZipCsv(d: DatasetEntry): Promise<Fetched> {
  const res = await fetchWithRetry(d.url!);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const files = unzipSync(bytes, { filter: f => f.name === d.member });
  const csv = files[d.member!];
  if (!csv) throw new Error(`${d.member} not found in the archive`);
  const lines = new TextDecoder().decode(csv).split('\n').length - 1;
  return { url: d.url!, method: 'GET', bytes, file: `files/${d.id}.zip`, records: lines, lastUpdated: null };
}

async function ingestFile(d: DatasetEntry): Promise<Fetched> {
  const res = await fetchWithRetry(d.url!);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Documents are archived as published; anything else must be JSON.
  if (/\.pdf$/i.test(d.url!)) {
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('Not a PDF');
    return { url: d.url!, method: 'GET', bytes, file: `files/${d.id}.pdf`, records: null, lastUpdated: null };
  }
  JSON.parse(new TextDecoder().decode(bytes));
  return { url: d.url!, method: 'GET', bytes, file: `files/${d.id}.json`, records: null, lastUpdated: null };
}

const INGEST: Record<DatasetEntry['kind'], (d: DatasetEntry) => Promise<Fetched>> = {
  pxweb: ingestPxweb,
  worldbank: ingestWorldBank,
  'who-gho': ingestWho,
  'zip-csv': ingestZipCsv,
  file: ingestFile,
};

/** JSON with object keys in a fixed order, so the same content always compares equal. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/**
 * The same JSON content as the archived file, serialised differently (the WHO
 * API reorders fields between calls). Kept as unchanged, so a refresh flags
 * only real revisions and the archive keeps the bytes its records describe.
 */
function sameJson(file: string, bytes: Uint8Array): boolean {
  if (!/\.json$/.test(file) || !existsSync(resolve(RAW_DIR, file))) return false;
  try {
    return canonical(JSON.parse(readFileSync(resolve(RAW_DIR, file), 'utf8'))) === canonical(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return false;
  }
}

async function main() {
  const only = process.argv.slice(2);
  const { datasets } = registry<{ datasets: DatasetEntry[] }>('datasets');
  const failures: string[] = [];
  const changed: string[] = [];

  for (const d of datasets) {
    if (only.length && !only.includes(d.id)) continue;
    try {
      const r = await INGEST[d.kind](d);
      const provPath = resolve(RAW_DIR, 'provenance', `${d.id}.json`);
      const hash = sha256(r.bytes);
      if (d.publishedSha256 && hash !== d.publishedSha256) throw new Error(`SHA-256 ${hash} differs from the publisher's ${d.publishedSha256}: the file changed upstream; check it, then update publishedSha256`);
      // Unchanged source: keep the existing record, so a scheduled refresh
      // produces no diff (and no pull request) unless the data changed.
      if (existsSync(provPath) && readJson<{ sha256: string }>(provPath).sha256 === hash) {
        console.log(`= ${d.id.padEnd(36)} unchanged`);
        continue;
      }
      if (existsSync(provPath) && sameJson(readJson<{ file: string }>(provPath).file, r.bytes)) {
        console.log(`= ${d.id.padEnd(36)} unchanged (same content, reordered)`);
        continue;
      }
      writeBytes(resolve(RAW_DIR, r.file), r.bytes);
      changed.push(d.id);
      writeJson(provPath, {
        datasetId: d.id,
        file: r.file,
        url: r.url,
        method: r.method,
        ...(r.body ? { requestBody: r.body } : {}),
        retrievedAt: new Date().toISOString(),
        sha256: hash,
        bytes: r.bytes.length,
        records: r.records,
        sourceLastUpdated: r.lastUpdated,
      });
      console.log(`✓ ${d.id.padEnd(36)} ${String(r.bytes.length).padStart(9)} bytes  ${r.lastUpdated ?? ''}`);
    } catch (err) {
      failures.push(d.id);
      console.error(`✗ ${d.id}: ${(err as Error).message}`);
    }
    // Be gentle with public APIs.
    await new Promise(r => setTimeout(r, 350));
  }

  console.log(`\n${changed.length} dataset(s) changed${changed.length ? `: ${changed.join(', ')}` : ''}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed.join(',')}\n`);
  if (failures.length) {
    console.error(`\n${failures.length} dataset(s) failed: ${failures.join(', ')}. Previous snapshots were kept.`);
    process.exit(1);
  }
}

main();
