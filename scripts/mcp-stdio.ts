/**
 * The HealthWatch MCP server over stdio, for local use with any MCP client:
 *
 *   npm run data:build && npm run mcp:stdio
 *
 * Client config: { "command": "npm", "args": ["run", "--silent", "mcp:stdio"], "cwd": "<this repository>" }
 * Links in answers point at SITE_URL (default https://healthwatch.bettergov.ph).
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpServer } from '../src/lib/mcp.js';
import { loadStore } from '../src/lib/load-store.js';

const origin = (process.env.SITE_URL ?? 'https://healthwatch.bettergov.ph').replace(/\/$/, '');
const server = createMcpServer(loadStore(), origin);
await server.connect(new StdioServerTransport());
// stdout carries the protocol: log only to stderr.
console.error(`HealthWatch MCP server (stdio) ready; data version ${loadStore().site.version}.`);
