# Installation and deployment

## Requirements

- Node.js 24 (`.nvmrc`), npm.
- No database, no secrets, no API keys: every source is public.

## Local

```bash
npm ci
npm run dev            # http://localhost:4321 (site only)
npm run build          # data bundle → dist/ → site audit
npm run serve          # http://localhost:4322 (site + /api/v1 + /mcp, production headers)
```

`npm run build` runs `data:build` first (`prebuild`) and `scripts/audit-site.ts` after (`postbuild`). The audit fails the build if the author's name is visible on a page, a page lacks its basics, an internal link is broken, or an inline script is not allowed by the Content-Security-Policy in `vercel.json`.

## Environment variables

See `.env.example`.

| Variable | Used by | Default |
| --- | --- | --- |
| `SITE_URL` | canonical URLs, sitemap, JSON-LD, llms.txt, OpenAPI servers, MCP stdio links | `https://healthwatch.bettergov.ph` |
| `PUBLIC_REPO_URL` | "Report a data issue" and "View source" links | `https://github.com/ramonloganjr/healthwatch` |
| `PORT` | `npm run serve` | `4322` |

## Vercel (production)

`vercel.json` holds the whole configuration:

- `installCommand`: `npm ci && npm run data:build`, so the data bundle exists before the functions are packaged.
- `buildCommand`: `npm run build` (static output in `dist/`).
- `functions`: `api/*.ts` run on the Node runtime with `src/generated/site.json` included (`includeFiles`).
- `rewrites`: `/api/v1/*` → `api/v1.ts` (the sub-path is passed as `__path`), `/mcp` → `api/mcp.ts`.
- `headers`: Content-Security-Policy with script hashes, HSTS, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, COOP; long-lived caching for `/_astro/*`; CORS for `/data/*` and `/openapi.json`.

Steps:

1. Import the repository in Vercel. The framework preset is Astro; no adapter is needed (the site is static; the API and MCP server are the functions in `api/`).
2. Set `SITE_URL` and `PUBLIC_REPO_URL` for Production (and Preview if wanted).
3. Add the domain `healthwatch.bettergov.ph`.
4. Deploy. Check `/`, `/api/v1/`, `/openapi.json` and `GET /mcp` (which describes the MCP server in JSON).

If you change an inline script (for example the theme or disclaimer bootstrap), run `npm run csp:update` and commit `vercel.json`; otherwise the build stops so a deployment can never ship a policy that blocks its own scripts.

## Other hosts

The site is plain static files in `dist/`: any static host works. The API and MCP server need a JavaScript runtime with the Web `Request`/`Response` API: call `handleApi(request, loadStore())` and `handleMcp(request, loadStore())` from `src/lib/api-handler.ts` in a Node, Deno, Bun or edge function (the bundle is about 4.7 MB, more than some edge runtimes allow). Recreate the headers in `vercel.json` in the host's configuration. `scripts/serve.ts` is a complete reference implementation on Node's `http` module.

## Data refresh

`.github/workflows/data-refresh.yml` runs weekly (and on demand): it downloads every source, rebuilds and tests, and if anything changed opens a pull request. A person reviews the diff against the publishers' pages before merging; merging deploys.

## Monitoring

- Vercel's request and function logs (status codes, durations, errors). HealthWatch adds no analytics or tracking.
- CI on every push and pull request; CodeQL and Dependabot for the supply chain.
- The quality report on `/data/#quality` and `/api/v1/quality` after each data refresh.

## Rollback

Every deployment is immutable on Vercel: promote the previous deployment to roll back the site, API and data together. For a data error, revert the data pull request.
