/**
 * schema.org builders for catalogue pages: each indicator and each source
 * table is a Dataset in the HealthWatch DataCatalog, with its source, its
 * licence and its downloads, so search engines and AI agents can cite the
 * original publisher rather than the platform.
 */
import type { Dataset, Indicator } from './types';
import { datasets, licenses, organisations, publisherName } from './site';
import { datasetDownload } from './dataset-download';
import { PUBLISHER, SITE_URL_DEFAULT } from './brand';

const abs = (p: string, site: URL | undefined) => new URL(p, site ?? SITE_URL_DEFAULT).toString();
const catalogRef = (site: URL | undefined) => ({ '@id': `${abs('/datasets/', site)}#catalog` });

function span(periods: string[] | undefined): string | undefined {
  if (!periods?.length) return undefined;
  const y = (p: string) => p.slice(0, 4);
  const first = y(periods[0]!);
  const last = periods.at(-1)!.includes('-') && periods.at(-1)!.length === 9 ? periods.at(-1)!.slice(5) : y(periods.at(-1)!);
  return first === last ? first : `${first}/${last}`;
}

function orgLd(id: string) {
  const o = organisations.find(x => x.id === id);
  return { '@type': 'Organization', name: publisherName(id), ...(o?.url ? { url: o.url } : {}) };
}

export function licenseUrl(license: string): string | undefined {
  return licenses[license]?.url ?? undefined;
}

export function sourceDatasetLd(d: Dataset, site: URL | undefined, path: string) {
  const lic = licenseUrl(d.license);
  const download = datasetDownload(d, licenses[d.license]?.bulk);
  return {
    '@type': 'Dataset',
    '@id': `${abs(path, site)}#dataset`,
    name: d.title,
    description: `${d.sourceLine ?? d.title} Reproduced by HealthWatch with provenance (retrieved ${d.retrievedAt?.slice(0, 10) ?? 'n/a'}, SHA-256 ${d.sha256?.slice(0, 12) ?? 'n/a'}…).`,
    url: abs(path, site),
    sameAs: d.webUrl,
    creator: orgLd(d.originator),
    publisher: orgLd(d.publisher),
    ...(lic ? { license: lic } : {}),
    isAccessibleForFree: true,
    isBasedOn: d.webUrl,
    ...(d.sourceLastUpdated ? { dateModified: d.sourceLastUpdated } : {}),
    ...(span(d.periods) ? { temporalCoverage: span(d.periods) } : {}),
    spatialCoverage: { '@type': 'Place', name: 'Philippines' },
    includedInDataCatalog: catalogRef(site),
    ...(download ? { distribution: [{ '@type': 'DataDownload', encodingFormat: download.mime, contentUrl: abs(download.href, site) }] } : {}),
  };
}

export function indicatorLd(i: Indicator, site: URL | undefined, path: string) {
  const ds = i.datasets.map(id => datasets.get(id)).filter((x): x is Dataset => !!x);
  const lics = [...new Set(ds.map(d => licenseUrl(d.license)).filter(Boolean))];
  return {
    '@type': 'Dataset',
    '@id': `${abs(path, site)}#dataset`,
    name: `${i.label} — Philippines`,
    description: `${i.description}${i.caveat ? ` ${i.caveat}` : ''}`,
    url: abs(path, site),
    keywords: [i.label, i.short, 'Philippines', i.topic, ...(i.sdg ? [`SDG ${i.sdg}`] : [])],
    variableMeasured: { '@type': 'PropertyValue', name: i.label, unitText: i.unit, ...(i.formula ? { measurementTechnique: i.formula } : {}) },
    measurementTechnique: i.estimateType,
    ...(span(i.coverage?.periods) ? { temporalCoverage: span(i.coverage?.periods) } : {}),
    spatialCoverage: { '@type': 'Place', name: 'Philippines' },
    isAccessibleForFree: true,
    ...(lics.length === 1 ? { license: lics[0] } : {}),
    isBasedOn: ds.map(d => d.webUrl),
    creator: ds.length ? [...new Set(ds.map(d => d.originator))].map(orgLd) : { '@type': 'Organization', name: PUBLISHER.name },
    includedInDataCatalog: catalogRef(site),
    distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: abs(`/data/v1/series/${i.id}.json`, site) }],
  };
}
