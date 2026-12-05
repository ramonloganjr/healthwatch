/**
 * The HealthWatch MCP server over stdio, for local use with any MCP client:
 *
 *   npm run data:build && npm run mcp:stdio
 *
 * Client config: { "command": "npm", "args": ["run", "--silent", "mcp:stdio"], "cwd": "<this repository>" }
 * Links in answers point at SITE_URL (default SITE_URL_DEFAULT in src/lib/brand.ts).
 */
import { SITE_URL_DEFAULT } from '../src/lib/brand.ts';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpServer } from '../src/lib/mcp.js';
import { loadStore } from '../src/lib/load-store.js';

const origin = (process.env.SITE_URL || SITE_URL_DEFAULT).replace(/\/$/, '');
const server = createMcpServer(loadStore(), origin);
await server.connect(new StdioServerTransport());
// stdout carries the protocol: log only to stderr.
console.error(`HealthWatch MCP server (stdio) ready; data version ${loadStore().site.version}.`);
