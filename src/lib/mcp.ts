/**
 * The HealthWatch MCP server: read-only tools, resources and a prompt over
 * the same query layer as the REST API. Used by the HTTP endpoint
 * (api/mcp.ts) and the local stdio server (scripts/mcp-stdio.ts).
 *
 * Every tool answer is the API envelope: the figures, then their sources,
 * period, unit, kind of estimate, method notes and limitations.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { API_VERSION, MCP_TOOLS, RESPONSE_NOTES, type ToolSpec } from './api-spec.js';
import { METHODOLOGY } from './methodology.js';
import { ApiError, envelope, type Result, type Store } from './query.js';

const INSTRUCTIONS = `HealthWatch by BetterGov.PH publishes verified Philippine health statistics with their provenance. Use these tools to look up figures; do not estimate or invent figures that the tools do not return.

When you use a figure, give its period, unit and source (publisher and dataset), and say what kind of estimate it is (administrative count, census, survey, modelled, projection or derived). A null value is missing, not zero: report its status. Mention flags such as preliminary, small_numbers or boundary_change, and the notes that come with each answer.

Registered deaths undercount mortality where registration is incomplete (notably BARMM). Survey estimates have margins of error; compare their intervals before calling a difference real.

HealthWatch is not medical advice and not an official government source. In a medical emergency in the Philippines, call 911 or go to the nearest hospital.`;

function shapeOf(t: ToolSpec) {
  const shape: Record<string, z.ZodType> = {};
  for (const p of t.params) {
    let s: z.ZodType = p.type === 'integer' ? z.number().int().min(1) : z.string().min(1).max(500);
    s = s.describe(p.description);
    shape[p.name] = p.required ? s : s.optional();
  }
  // Strict, like the REST API: an argument the tool does not take (geo for geos,
  // from on trends) is an error, never silently dropped to answer another question.
  return z.object(shape).strict();
}

/** Make relative site links absolute so assistants can cite them. */
function absolutize(v: unknown, origin: string): unknown {
  if (Array.isArray(v)) return v.map(x => absolutize(x, origin));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'string' && /_url$/.test(k) && x.startsWith('/') ? `${origin}${x}` : absolutize(x, origin);
    return out;
  }
  return v;
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export function createMcpServer(store: Store, origin: string): McpServer {
  const server = new McpServer({ name: 'healthwatch', title: 'HealthWatch Philippines', version: API_VERSION, websiteUrl: origin }, { instructions: INSTRUCTIONS, capabilities: { logging: {} } });

  const run: Record<string, (a: Record<string, unknown>) => Result> = {
    search_health_datasets: a => store.search({ query: str(a.query), topic: str(a.topic), limit: a.limit }),
    get_disease_statistics: a => store.diseaseStatistics({ indicator: str(a.indicator), disease: str(a.disease), geo: str(a.geo), breakdown: str(a.breakdown), from: str(a.from), to: str(a.to) }),
    get_regional_health_profile: a => store.region(String(a.region)),
    compare_disease_rates: a => store.compare({ causes: str(a.causes), geo: str(a.geos), year: str(a.year) }),
    get_mortality_statistics: a => store.mortality({ geo: str(a.geo), year: str(a.year), measure: str(a.measure), level: 'cause', limit: a.limit ?? 15 }),
    get_hospital_capacity: a => store.hospitals({ geo: str(a.geo), year: str(a.year) }),
    get_health_facility_funding: a => {
      const summary = store.fundingSummary({ geo: str(a.geo) });
      const limit = Math.min(100, Math.max(1, Number(a.limit ?? 20)));
      const rows = store.fundingFacilities({ geo: str(a.geo), component: str(a.component), status: str(a.status), q: str(a.query), sort: str(a.sort), per_page: limit });
      return { ...summary, data: { ...(summary.data as object), facilities: rows.data, facilities_matching: rows.pagination?.total ?? null, facility_totals_php: (rows.meta as { totals_php: unknown }).totals_php } };
    },
    get_historical_health_trends: a => store.trends({ indicator: str(a.indicator), geo: str(a.geo), breakdown: str(a.breakdown) }),
    get_health_indicators: a => {
      if (a.id) return store.indicator(String(a.id));
      const r = store.listIndicators({ topic: str(a.topic), per_page: 1000 });
      // A compact catalogue: ask for one id to get its full definition.
      return {
        ...r,
        data: (r.data as { id: string; label: string; unit: string; topic: string; estimate_type: string; coverage: { first: string; latest: string } | null }[]).map(i => ({ id: i.id, label: i.label, unit: i.unit, topic: i.topic, estimate_type: i.estimate_type, first: i.coverage?.first ?? null, latest: i.coverage?.latest ?? null })),
        notes: ['Call get_health_indicators with an id for the definition, formula, caveats, breakdowns and sources.'],
      };
    },
    get_dataset_provenance: a => store.dataset(String(a.id)),
    get_statistical_methodology: a => store.methodology({ topic: str(a.topic) }),
    get_data_quality_report: a => store.quality({ dataset: str(a.dataset), indicator: str(a.indicator) }),
  };

  for (const t of MCP_TOOLS) {
    const fn = run[t.name];
    if (!fn) throw new Error(`MCP tool ${t.name} has no implementation`);
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: t.description,
        inputSchema: shapeOf(t),
        annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        try {
          const body = absolutize(envelope(store, fn(args)), origin);
          return { content: [{ type: 'text' as const, text: JSON.stringify(body, null, 1) }] };
        } catch (e) {
          if (e instanceof ApiError) return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ error: { code: e.code, message: e.message, hint: e.hint ?? null } }) }] };
          throw e;
        }
      }
    );
  }

  server.registerResource(
    'methodology',
    'healthwatch://methodology',
    { title: 'HealthWatch methodology', description: 'How figures are collected, validated, computed (rates, age standardisation, intervals) and how to read them.', mimeType: 'text/markdown' },
    async uri => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: [`# HealthWatch methodology\n\nSource: ${origin}/methodology/\n`, ...METHODOLOGY.map(m => `## ${m.title}\n\n${m.summary}\n\n${m.body.join('\n\n')}${m.formula ? `\n\nFormula: ${m.formula}` : ''}\n`)].join('\n'),
        },
      ],
    })
  );

  server.registerResource(
    'indicators',
    'healthwatch://indicators',
    { title: 'HealthWatch indicator catalogue', description: 'Every indicator with id, unit, topic, kind of estimate and coverage.', mimeType: 'application/json' },
    async uri => {
      const r = store.listIndicators({ per_page: 1000 });
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(absolutize(envelope(store, r), origin)) }] };
    }
  );

  server.registerResource(
    'sources',
    'healthwatch://sources',
    { title: 'HealthWatch sources and licences', description: 'Publishers, what they offer, how HealthWatch uses them, and the licence terms of each.', mimeType: 'application/json' },
    async uri => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(envelope(store, store.sources())) }] })
  );

  server.registerPrompt(
    'answer_with_sources',
    {
      title: 'Answer a health-statistics question with sources',
      description: 'Answer a question about Philippine health statistics using HealthWatch, citing sources and stating limitations.',
      argsSchema: { question: z.string().min(1).max(2000).describe('The question to answer.') },
    },
    ({ question }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Answer this question using the HealthWatch tools: ${question}

- Use only figures the tools return. If they have no figure, say so; do not estimate one.
- For each figure give the period, the unit and the source (publisher and dataset), and say what kind of estimate it is.
- Report missing values by their status, never as zero, and mention flags and notes that affect the reading.
- When comparing, check whether the 95% intervals overlap before calling a difference real.
- End with the limitations that matter for this answer, and the sources as a short list.
- ${RESPONSE_NOTES[3]} Do not give personal medical advice; in an emergency in the Philippines, call 911 or go to the nearest hospital.`,
          },
        },
      ],
    })
  );

  return server;
}
