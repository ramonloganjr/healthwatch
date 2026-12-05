/**
 * Vercel function for the REST API at /api/v1/*. vercel.json rewrites
 * /api/v1/<path> here with the sub-path in a query parameter; all logic is
 * in src/lib/api-handler.ts.
 */
import { handleApi } from '../src/lib/api-handler.js';
import { loadStore } from '../src/lib/load-store.js';

const handle = (request: Request) => handleApi(request, loadStore());

export { handle as GET, handle as HEAD, handle as OPTIONS, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
