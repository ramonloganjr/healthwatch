/**
 * Who the platform is: its name, its publisher and its author, with their
 * schema.org forms. No imports, so build scripts and tests can use it too.
 *
 * - SITE_NAME is the project (schema.org WebSite).
 * - PUBLISHER is the organisation behind it, shown on the site.
 * - AUTHOR is the person who built it. Metadata only: <meta name="author">
 *   and the schema.org Person referenced as the WebSite's author/creator.
 *   Never rendered in visible content (scripts/audit-site.ts fails the
 *   build if it is). It is not hidden either: anyone can read it in the
 *   page source, and search engines may show it.
 * - Data sources (PSA, DOH, WHO…) are neither: they are credited with each
 *   figure and in each Dataset's isBasedOn, never attributed to the author.
 */

export const SITE_NAME = 'HealthWatch';
export const TAGLINE = 'Advancing Public Health Through Open Data.';
/** Production address; deployments set SITE_URL to the same value. */
export const SITE_URL_DEFAULT = 'https://health.bettergov.ph';

/** The organisation behind the platform, for attribution, links and structured data. */
export const PUBLISHER = {
  name: 'BetterGov.PH',
  url: 'https://bettergov.ph/',
  aboutUrl: 'https://about.bettergov.ph/',
  volunteerUrl: 'https://about.bettergov.ph/volunteer/',
  social: [
    { network: 'Facebook', url: 'https://www.facebook.com/bettergovph' },
    { network: 'Instagram', url: 'https://www.instagram.com/bettergovph' },
    { network: 'LinkedIn', url: 'https://www.linkedin.com/company/bettergovph/' },
  ],
} as const;

/**
 * The public source repository (issues, code, data-issue reports). Set
 * PUBLIC_REPO_URL at build time to override it.
 */
export const REPOSITORY_URL_DEFAULT = 'https://github.com/ramonloganjr/healthwatch';

/** The platform's author: metadata only, never shown in the interface. */
export const AUTHOR = { name: 'Ramon Logan Jr.' } as const;

export const PUBLISHER_LD = {
  '@type': 'Organization',
  '@id': `${PUBLISHER.url}#organization`,
  name: PUBLISHER.name,
  url: PUBLISHER.url,
  sameAs: PUBLISHER.social.map(s => s.url),
} as const;

/** schema.org Person, the same @id on every page and in both languages. */
export const authorLd = (site: URL | string | undefined) => ({
  '@type': 'Person' as const,
  '@id': new URL('/#author', site ?? SITE_URL_DEFAULT).toString(),
  name: AUTHOR.name,
});
