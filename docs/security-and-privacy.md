# Security, privacy and data governance

HealthWatch applies privacy by design and security by design. It is a read-only publisher of aggregate statistics: no accounts, no personal data, no write paths. Most risk lies in **data integrity** (a wrong or altered figure) and in the **supply chain**.

## Privacy (Data Privacy Act of 2012, RA 10173)

| Principle | How HealthWatch applies it |
| --- | --- |
| Transparency | The Privacy page states exactly what is stored and logged. |
| Legitimate purpose | Publishing public aggregate statistics with their sources. |
| Proportionality, data minimisation | No accounts, no forms that collect data, no analytics, no tracking cookies, no third-party scripts, fonts or embeds. |
| Browser storage | Two keys, on the visitor's own device only: `healthwatch.theme` (light, dark or auto) and `healthwatch.disclaimer` (disclaimer version and acknowledgment time). Never sent anywhere. |
| Server logs | The host (Vercel) logs requests (including IP addresses) for operations and abuse prevention, under its own retention; HealthWatch does not combine or analyse them for any other purpose. The API rate limiter keeps per-address counters in memory for one minute. |
| Data issue reports | The report form builds a GitHub issue in the visitor's own browser; nothing is sent to HealthWatch. The form warns not to include personal or patient information. |

## Responsible publication of health data

- **Aggregates only.** No individual, facility-patient or line-list data is ingested.
- **Small numbers.** Rates from fewer than 20 events are flagged `small_numbers` and shown with a warning; cells a source suppresses stay suppressed (`suppressed` status).
- **Granularity.** The finest level is the region (18 areas, millions of people each). Province- or municipality-level health data would need a separate disclosure review before publication (see [roadmap](roadmap.md)).
- **No stigmatising framing.** Regional differences are explained with their causes (age structure, registration completeness, survey error); age-standardised rates are used for fair comparison; language guidance is in the Code of Conduct.

## Data integrity

- Every source file is archived with its SHA-256 and retrieval record; figures are built only from archived files.
- The build validates every value and stops on errors; quality warnings are published.
- Data changes arrive as pull requests reviewed by a person against the publisher's page; the scheduled refresh never publishes directly.
- Deployments are immutable; a data release can be rolled back with the code.

## Application security (OWASP Top 10 and API Security Top 10)

| Risk | Control |
| --- | --- |
| Injection, XSS | Static pages rendered from validated data; no HTML from users. API parameters are validated against the endpoint specification (unknown parameters rejected, enums and integers checked, length capped at 500); responses are JSON or CSV with `nosniff`. Search runs client-side on a static index. |
| Content-Security-Policy | `default-src 'self'`; scripts only from the site or by SHA-256 hash (no `unsafe-inline` for scripts); `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `upgrade-insecure-requests`. Styles allow inline attributes (chart geometry). The build fails if an inline script is missing from the policy. |
| Clickjacking, transport | `X-Frame-Options: DENY`, HSTS with preload, HTTPS only. |
| Cross-origin | `Cross-Origin-Opener-Policy: same-origin`; CORS open only for read-only data and API responses (no credentials). |
| Broken access control | Nothing to access: no accounts, no write endpoints (API returns 405 for anything but GET/HEAD/OPTIONS). |
| Resource consumption (API4) | Page size capped at 1,000; per-client rate limit; edge caching; functions with time and memory limits. |
| Security misconfiguration | Configuration in version control (`vercel.json`); `Permissions-Policy` disables camera, microphone, geolocation, payment, USB and topics. |
| Vulnerable components | Lockfile, `npm ci`, Dependabot, `npm audit` in CI (high and critical fail the build), CodeQL `security-extended`. |
| Secrets | None required. `.env` files are ignored by Git. |

## Incident response

1. Report privately (see [SECURITY.md](../SECURITY.md)).
2. Triage the impact (integrity, availability, privacy).
3. For a wrong published figure: correct the data through a reviewed pull request, deploy, and log the correction in the changelog.
4. For a vulnerability: fix, deploy, credit the reporter, and publish an advisory if users must act.
