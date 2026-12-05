/** OpenAPI 3.1 document for the REST API, generated from src/lib/api-spec.ts at build time. */
import { SITE_URL_DEFAULT } from '../lib/brand';
import type { APIRoute } from 'astro';
import { openApi } from '../lib/api-spec';
import { site } from '../lib/site';

export const GET: APIRoute = ({ site: url }) =>
  new Response(JSON.stringify(openApi((url?.origin ?? SITE_URL_DEFAULT).replace(/\/$/, ''), site.version), null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
