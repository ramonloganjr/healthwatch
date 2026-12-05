/**
 * Loads the data bundle for server-side use (API and MCP functions, local
 * servers, tests). The bundle is src/generated/site.json, written by
 * `npm run data:build`; on Vercel it is shipped with each function through
 * `includeFiles` in vercel.json. Read once per process and kept in memory.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createStore, type Store } from './query.js';
import type { SiteData } from './types.js';

let store: Store | undefined;

export function loadStore(file = join(process.cwd(), 'src/generated/site.json')): Store {
  if (!store) store = createStore(JSON.parse(readFileSync(file, 'utf8')) as SiteData);
  return store;
}
