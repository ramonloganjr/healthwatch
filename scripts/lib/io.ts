/**
 * File and network helpers for the data pipeline (adapted from CrimeWatch's
 * scripts/lib/io.ts, MIT). Paths are resolved from the repository root so
 * scripts behave the same wherever they are started from.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RAW_DIR = resolve(ROOT, 'data', 'raw');
export const REGISTRY_DIR = resolve(ROOT, 'data', 'registry');
export const PUBLIC_DIR = resolve(ROOT, 'public');
export const OUT_DIR = resolve(PUBLIC_DIR, 'data', 'v1');

/**
 * Identifies the pipeline to data providers without personal details: a
 * generic project name and the public repository, nothing else.
 */
export const USER_AGENT = 'healthwatch-data-pipeline/0.1 (open-source civic data project)';

export function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export function readJsonIf<T>(path: string): T | null {
  return existsSync(path) ? readJson<T>(path) : null;
}

export function writeJson(path: string, value: unknown, pretty = true): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, pretty ? 2 : undefined) + '\n', 'utf8');
}

export function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

export function writeBytes(path: string, bytes: Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

export function registry<T>(name: string): T {
  return readJson<T>(resolve(REGISTRY_DIR, `${name}.json`));
}

/** GET/POST with retries and exponential back-off on 5xx, 429 and network errors. */
export async function fetchWithRetry(url: string, init: RequestInit = {}, attempts = 4): Promise<Response> {
  let lastErr: unknown;
  for (let a = 1; a <= attempts; a++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { 'user-agent': USER_AGENT, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) return res;
      lastErr = new Error(`${res.status} ${res.statusText} for ${url}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      lastErr = err;
    }
    await new Promise(r => setTimeout(r, 1000 * 2 ** a));
  }
  throw lastErr;
}
