/** MCP interoperability: a real MCP client talks to the server over an in-memory transport and over HTTP. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { MCP_TOOLS } from '../src/lib/api-spec';
import { createMcpServer } from '../src/lib/mcp';
import { handleMcp } from '../src/lib/api-handler';
import { loadStore } from '../src/lib/load-store';

const store = loadStore();
const client = new Client({ name: 'healthwatch-test', version: '1.0.0' });

beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(store, 'https://healthwatch.test').connect(a);
  await client.connect(b);
});
afterAll(() => client.close());

const text = (r: { content: unknown }) => (r.content as { type: string; text: string }[])[0]!.text;

describe('MCP server', () => {
  it('lists exactly the documented tools, all read-only', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(MCP_TOOLS.map(t => t.name).sort());
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.destructiveHint).toBe(false);
      expect(t.description!.length).toBeGreaterThan(40);
    }
  });

  it.each(MCP_TOOLS.map(t => [t.name, t.example] as const))('%s answers its documented example with sources and notes', async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    expect(r.isError, text(r as { content: unknown }).slice(0, 300)).toBeFalsy();
    const body = JSON.parse(text(r as { content: unknown }));
    expect(body).toHaveProperty('data');
    expect(body.meta.data_version).toBe(store.site.version);
    expect(Array.isArray(body.meta.sources)).toBe(true);
    expect(body.meta.notes.join(' ')).toMatch(/not medical advice/);
  });

  it('reports bad input as a tool error with a hint, not a crash', async () => {
    const r = await client.callTool({ name: 'get_regional_health_profile', arguments: { region: 'atlantis' } });
    expect(r.isError).toBe(true);
    expect(JSON.parse(text(r as { content: unknown })).error.hint).toBeTruthy();
  });

  it('rejects arguments that fail the schema', async () => {
    const r = await client.callTool({ name: 'get_mortality_statistics', arguments: { limit: -3 } });
    expect(r.isError).toBe(true);
  });

  it('cites figures with absolute links', async () => {
    const r = await client.callTool({ name: 'get_health_indicators', arguments: { id: 'under5_mortality_rate' } });
    expect(JSON.parse(text(r as { content: unknown })).data.page_url).toBe('https://healthwatch.test/indicators/under5_mortality_rate/');
  });

  it('serves the advertised resources and prompt', async () => {
    const { resources } = await client.listResources();
    expect(resources.map(r => r.uri).sort()).toEqual(['healthwatch://indicators', 'healthwatch://methodology', 'healthwatch://sources']);
    const m = await client.readResource({ uri: 'healthwatch://methodology' });
    expect((m.contents[0] as { text: string }).text).toMatch(/Age-standardised/);
    const p = await client.getPrompt({ name: 'answer_with_sources', arguments: { question: 'How many hospitals are there?' } });
    expect((p.messages[0]!.content as { text: string }).text).toMatch(/source/);
  });
});

describe('MCP over HTTP (stateless)', () => {
  const post = (body: unknown) =>
    handleMcp(
      new Request('https://healthwatch.test/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', 'x-forwarded-for': '10.9.9.9' },
        body: JSON.stringify(body),
      }),
      store
    );

  it('initializes and calls a tool in independent requests', async () => {
    const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(init.status).toBe(200);
    expect((await init.json()).result.serverInfo.name).toBe('healthwatch');
    const call = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_hospital_capacity', arguments: { geo: 'ncr' } } });
    const body = await call.json();
    expect(JSON.parse(body.result.content[0].text).data.geo_name).toBe('National Capital Region');
  });

  it('describes itself to a browser instead of failing', async () => {
    const res = await handleMcp(new Request('https://healthwatch.test/mcp'), store);
    expect(res.status).toBe(200);
    expect((await res.json()).tools).toHaveLength(MCP_TOOLS.length);
  });
});
