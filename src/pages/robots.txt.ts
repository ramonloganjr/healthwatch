/** robots.txt: everything public is crawlable, including by AI crawlers; the live API is not. */
import { SITE_URL_DEFAULT } from '../lib/brand';
import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) => {
  const origin = (site?.origin ?? SITE_URL_DEFAULT).replace(/\/$/, '');
  return new Response(
    `# HealthWatch by BetterGov.PH: open public health data. Bulk data: ${origin}/data/ ; API: ${origin}/developers/\nUser-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /mcp\n\nSitemap: ${origin}/sitemap-index.xml\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  );
};
