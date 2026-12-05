/** llms.txt for AI assistants and answer engines; see src/lib/llms.ts. */
import type { APIRoute } from 'astro';
import { llmsTxt } from '../lib/llms';

export const GET: APIRoute = ({ site }) =>
  new Response(llmsTxt((site?.origin ?? 'https://healthwatch.bettergov.ph').replace(/\/$/, '')), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
