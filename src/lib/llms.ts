/**
 * llms.txt and llms-full.txt (https://llmstxt.org/): a plain-language map of
 * the site for AI assistants and answer engines, generated from the same
 * data as the pages so every figure in it is a published one with its
 * period, unit, kind of estimate and source.
 */
import { getI18n, type Key } from '../i18n';
import { NAV } from './nav';
import { API_BASE, MCP_PATH, MCP_TOOLS } from './api-spec';
import { METHODOLOGY } from './methodology';
import { SITE_NAME, TAGLINE } from './brand';
import { breakdownLabel, conditions, datasets, defaultBreakdown, freshness, latest, publisherName, site } from './site';
import { formatPeriod, formatValue } from './format';
import { diseaseDashboard } from './diseases';
import { BETTERGOV_CREDIT, FUNDING_NOTES, STATUS_LABEL } from './funding';

const PAGE_KEY: Record<string, string> = {
  '/infectious-diseases/': 'infectious',
  '/non-communicable-diseases/': 'ncd',
  '/healthcare-capacity/': 'capacity',
  '/healthcare-capacity/facility-funding/': 'funding',
  '/report-issue/': 'report',
};
const pageKey = (href: string) => PAGE_KEY[href] ?? href.replace(/\//g, '');

const INTRO = (origin: string) => `# ${SITE_NAME}

> ${TAGLINE} ${SITE_NAME} by BetterGov.PH is an independent, open-source platform that publishes verified Philippine health statistics (mortality and causes of death, disease surveillance, maternal and child health, non-communicable diseases and healthcare capacity) from official Philippine and international sources. Every figure carries its source, period, unit and kind of estimate. It is not medical advice and not an official government source.

How to use and cite these figures:

- Each value is labelled by kind: administrative count, census, survey estimate, modelled estimate, projection, or derived (computed by ${SITE_NAME} from published figures, such as age-standardised death rates).
- A missing value is never zero; its status says why it is missing. Small numbers (fewer than 20 events) are flagged as unstable.
- Registered deaths understate mortality where registration is incomplete, notably in BARMM.
- Cite the original publisher and dataset with the period, and link to the ${SITE_NAME} page you used. Data version ${site.version}; sources last updated ${freshness.sourceLastUpdated?.slice(0, 10) ?? "(see each dataset)"}.
- In a medical emergency in the Philippines, call 911 or go to the nearest hospital.

Site: ${origin}/ (English), ${origin}/fil/ (Filipino).`;

/** The home page's top five communicable and non-communicable causes of death, with how they were ranked. */
function leading(origin: string) {
  const { t } = getI18n('en');
  const d = diseaseDashboard('en');
  const n = (v: number, f = 0) => v.toLocaleString('en-US', { minimumFractionDigits: f, maximumFractionDigits: f });
  const list = (g: 'communicable' | 'ncd') =>
    d.groups[g]
      .filter(r => r.rank.deaths <= 5)
      .sort((a, b) => a.rank.deaths - b.rank.deaths)
      .map(r => {
        const asdr = r.asdr === null ? '' : `; age-standardised death rate ${n(r.asdr, 1)} per 100,000${r.lo !== null && r.hi !== null ? ` (95% interval ${n(r.lo, 1)}–${n(r.hi, 1)})` : ''}`;
        const crude = r.crude === null ? '' : `; crude death rate ${n(r.crude, 1)} per 100,000`;
        const change = r.change === null || !d.prev ? '' : `; ${r.change >= 0 ? '+' : ''}${n(r.change, 1)}% since ${d.prev}`;
        return `${r.rank.deaths}. ${r.label} (ICD-10 ${r.icd10}): ${n(r.deaths)} registered deaths, ${n(r.share, 1)}% of all${crude}${asdr}${change}.`;
      })
      .join('\n');
  const sources = d.meta.rank.sources.map(x => `[${x.label}](${x.href})`).join('; ');
  return `## Leading communicable and non-communicable causes of death, ${d.year}

From the home page (${origin}/#leading-diseases). ${t('dd.method.source', { year: d.year })} ${t('dd.method.rank')}

### Communicable diseases

${list('communicable')}

### Non-communicable diseases

${list('ncd')}

${t('dd.method.communicable')} ${t('dd.method.ncd')} ${t('dd.method.excluded', { year: d.year, sepsis: d.sepsis === null ? '–' : n(d.sepsis), share: d.illDefinedShare === null ? '–' : n(d.illDefinedShare, 1) })} All ${n(d.total)} deaths registered in ${d.year} are the denominator for shares. Sources: ${sources}.`;
}

/** HFEP 2027: the three versions' totals and what each step changes, with the rules for quoting them. */
function hfepFunding(origin: string) {
  const f = site.funding;
  const p = (v: number) => `₱${v.toLocaleString('en-US')}`;
  const T = f.totals;
  const st = (s: keyof typeof STATUS_LABEL) => {
    const rs = f.rows.filter(r => r.status === s);
    return `${STATUS_LABEL[s].toLowerCase()} ${rs.length} (${p(Math.abs(rs.reduce((t, r) => t + (r.senate ?? 0) - (r.house ?? 0), 0)))})`;
  };
  return `## Health facility funding, FY2027 budget (HFEP)

From ${origin}/healthcare-capacity/facility-funding/. The Department of Health's Health Facilities Enhancement Program, by facility and component, in three versions of the FY2027 budget. Data: ${BETTERGOV_CREDIT} (BetterGov Budget), CC BY 4.0, under citizen review; checked by HealthWatch against the official documents.

- NEP (the President's proposal): ${p(T.nep.total)} (the NEP prints ${p(f.checks.find(c => c.stage === 'nep' && c.component === 'total')!.printed)}; its own Metro Manila subtotal is ₱140,000 more than its facility rows).
- House bill (HB 10858, third reading): ${p(T.house.total)}.
- Senate committee report (House bill plus Annex A-2 amendments of ${p(T.senate.total - T.house.total)}): ${p(T.senate.total)}. Facility components ${st('added')}, ${st('restored')}, ${st('raised')}, ${st('reduced')}, ${st('cut')}.
- The enacted FY2027 General Appropriations Act and actual releases or spending are not covered.

${FUNDING_NOTES.slice(0, 3).join(' ')} API: ${origin}/api/v1/funding/hfep and ${origin}/api/v1/funding/hfep/facilities; MCP tool get_health_facility_funding.`;
}

function pages(origin: string) {
  const { t } = getI18n('en');
  return NAV.map(g => [`## ${t(g.key)}`, '', ...g.items.map(i => `- [${t(i.key)}](${origin}${i.href}): ${t(`page.${pageKey(i.href)}.lede` as Key)}`)].join('\n')).join('\n\n');
}

const machine = (origin: string) => `## Data, API and MCP

- [REST API](${origin}${API_BASE}/): free, read-only JSON API (no key); every response includes sources, units and notes. Example: ${origin}${API_BASE}/statistics?indicator=under5_mortality_rate&geo=PH
- [OpenAPI 3.1 description](${origin}/openapi.json)
- [MCP server](${origin}${MCP_PATH}): Model Context Protocol (Streamable HTTP, read-only) with tools ${MCP_TOOLS.map(x => x.name).join(', ')}.
- [Indicator catalogue (JSON)](${origin}/data/v1/indicators.json)
- [Dataset catalogue (JSON)](${origin}/data/v1/datasets.json)
- [All observations (CSV)](${origin}/data/v1/observations.csv)
- [Developer documentation](${origin}/developers/)`;

export function llmsTxt(origin: string): string {
  return `${INTRO(origin)}\n\n${pages(origin)}\n\n${leading(origin)}\n\n${hfepFunding(origin)}\n\n${machine(origin)}\n\n## Optional\n\n- [Full text for language models](${origin}/llms-full.txt): every indicator with its definition and latest national figure, every condition, dataset and method.\n- [Filipino edition](${origin}/fil/)\n- [Sitemap](${origin}/sitemap-index.xml)\n`;
}

export function llmsFullTxt(origin: string): string {
  const ind = site.indicators.map(i => {
    const b = defaultBreakdown(i);
    const o = i.international ? undefined : latest(i.id, 'PH', b);
    const ds = o ? datasets.get(o.d) : undefined;
    const value = o && o.v !== null ? `${formatValue(o.v, i)}${o.lo != null && o.hi != null ? ` (95% interval ${formatValue(o.lo, i)}–${formatValue(o.hi, i)})` : ''}, ${formatPeriod(o.p)}${b && i.breakdown && b !== i.breakdown.total ? ` (${breakdownLabel(i, b)})` : ''}` : null;
    return [
      `### ${i.label}`,
      '',
      `- Id: ${i.id}; unit: ${i.unit}; kind of estimate: ${i.estimateType}; coverage: ${i.coverage ? `${i.coverage.first}–${i.coverage.latest}` : 'none'}.`,
      `- Definition: ${i.description}`,
      ...(i.formula ? [`- Computed by ${SITE_NAME}: ${i.formula}`] : []),
      ...(value ? [`- Latest national figure: ${value}${o!.f?.length ? ` [${o!.f.join(', ')}]` : ''}. Source: ${ds ? `${publisherName(ds.originator)}, ${ds.title}` : o!.d}.`] : []),
      ...(i.caveat ? [`- Caveat: ${i.caveat}`] : []),
      `- Page: ${origin}/indicators/${i.id}/`,
    ].join('\n');
  });
  const cond = conditions.map(c => `- ${c.name} (ICD-10 ${c.icd10 ?? 'n/a'}${c.icd11 ? `; ICD-11 ${c.icd11}` : ''}): ${c.summary} Data gaps: ${c.gaps} ${origin}/conditions/${c.slug}/`);
  const ds = site.datasets.map(d => `- ${d.title} (${publisherName(d.originator)}; ${d.estimateType}; licence ${site.licenses[d.license]?.name ?? d.license}${d.retrievedAt ? `; retrieved ${d.retrievedAt.slice(0, 10)}` : ''}): ${d.webUrl} — ${origin}/datasets/${d.id}/`);
  const meth = METHODOLOGY.map(m => `### ${m.title}\n\n${m.summary}\n\n${m.body.join('\n\n')}${m.formula ? `\n\nFormula: ${m.formula}` : ''}`);
  return `${INTRO(origin)}\n\n${leading(origin)}\n\n${hfepFunding(origin)}\n\n${machine(origin)}\n\n## Indicators (${site.indicators.length})\n\n${ind.join('\n\n')}\n\n## Diseases and conditions (${conditions.length})\n\n${cond.join('\n')}\n\n## Source datasets (${site.datasets.length})\n\n${ds.join('\n')}\n\n## Methodology\n\n${meth.join('\n\n')}\n`;
}
