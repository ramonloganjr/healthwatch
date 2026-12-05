import type { Dataset } from './types.js';

/** Match the distributions emitted by the data build for a licensed source. */
export function datasetDownload(d: Dataset, bulk: boolean | undefined) {
  if (!bulk) return null;
  if (d.id === 'boundaries-regions-2023') {
    return { href: '/geo/regions.topo.json', format: 'TopoJSON', mime: 'application/json' };
  }
  return d.observations ? { href: `/data/v1/datasets/${d.id}.csv`, format: 'csv', mime: 'text/csv' } : null;
}
