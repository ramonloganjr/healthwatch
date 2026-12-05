/** llms-full.txt for AI assistants and answer engines; see src/lib/llms.ts. */
import { SITE_URL_DEFAULT } from '../lib/brand';
import type { APIRoute } from 'astro';
import { llmsFullTxt } from '../lib/llms';

export const GET: APIRoute = ({ site }) =>
  new Response(llmsFullTxt((site?.origin ?? SITE_URL_DEFAULT).replace(/\/$/, '')), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
