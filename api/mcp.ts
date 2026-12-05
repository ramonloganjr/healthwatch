/**
 * Vercel function for the MCP server, served at /mcp (rewritten here by
 * vercel.json). Stateless Streamable HTTP; see src/lib/api-handler.ts.
 */
import { handleMcp } from '../src/lib/api-handler.js';
import { loadStore } from '../src/lib/load-store.js';

const handle = (request: Request) => handleMcp(request, loadStore());

export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS };
