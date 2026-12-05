# ADR 0004: Content-Security-Policy with script hashes

- Status: accepted
- Date: 2026-12-05

## Context

Astro inlines small scripts (theme and disclaimer bootstrap, island loaders). A policy with `'unsafe-inline'` for scripts would remove most of CSP's protection against cross-site scripting. Nonces need a server per request, which a static site does not have.

## Decision

List the SHA-256 hash of every inline script in the `script-src` of the policy in `vercel.json`. `scripts/audit-site.ts` computes the hashes from the build output and fails the build if one is missing; `npm run csp:update` rewrites them. Styles keep `'unsafe-inline'` because charts set geometry with style attributes; the risk from style injection is much lower and there is no user-supplied HTML.

## Consequences

- No inline script runs unless it was in the build that was reviewed.
- Changing an inline script needs `npm run csp:update` and a commit; the build makes this impossible to forget.
- `scripts/serve.ts` applies the same headers locally (without HSTS and `upgrade-insecure-requests`, which would break plain-HTTP localhost).
