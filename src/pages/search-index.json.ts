/**
 * The site search index, built with the site: indicators, diseases and
 * conditions, regions and datasets. Pages themselves come from the
 * navigation inside the SiteSearch island, in the reader's language.
 * Paths are language-neutral; the island localises them.
 */
import type { APIRoute } from 'astro';
import { conditions, regions, site } from '../lib/site';

export interface SearchItem {
  /** kind */
  k: 'indicator' | 'condition' | 'region' | 'dataset';
  /** title */
  t: string;
  /** language-neutral path */
  h: string;
  /** one-line description */
  d: string;
  /** extra search terms */
  x: string;
}

const firstSentence = (s: string) => (s.split(/(?<=\.)\s/)[0] ?? s).slice(0, 140);

export const GET: APIRoute = () => {
  const items: SearchItem[] = [
    ...conditions.map(c => ({ k: 'condition' as const, t: c.name, h: `/conditions/${c.slug}/`, d: firstSentence(c.summary), x: [c.icd10, c.icd11, c.category].filter(Boolean).join(' ') })),
    ...site.indicators
      .filter(i => !i.parent)
      .map(i => ({ k: 'indicator' as const, t: i.label, h: `/indicators/${i.id}/`, d: i.unit, x: [i.short, i.topic, i.sdg ? `SDG ${i.sdg}` : '', i.icd10 ?? '', (i.conditions ?? []).join(' ')].join(' ') })),
    ...regions.map(r => ({ k: 'region' as const, t: r.name, h: `/regions/${r.slug}/`, d: r.islandGroup, x: `${r.short} ${r.psgc}` })),
    ...site.datasets.map(d => ({ k: 'dataset' as const, t: d.title, h: `/datasets/${d.id}/`, d: d.originator in site.originators ? site.originators[d.originator]! : d.publisher, x: `${d.id} ${d.theme}` })),
  ];
  return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
