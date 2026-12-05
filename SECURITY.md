# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Include what you found, where (URL, endpoint or file), how to reproduce it, and the impact you expect. Maintainers aim to acknowledge reports within a few working days and to keep you informed until the problem is resolved. We credit reporters who wish to be credited once a fix is released.

Please give us reasonable time to fix a problem before disclosing it, and do not access data that is not yours, degrade the service, or test against other people's accounts. Good-faith research within these limits is welcome.

## Scope

In scope: the website, the REST API (`/api/v1/`), the MCP server (`/mcp`), the open-data files, the build and data pipeline, and this repository's workflows.

Especially relevant to a health data site:

- anything that could let someone publish or alter figures without review (data integrity);
- a way to identify individuals from published aggregates (re-identification);
- cross-site scripting, Content-Security-Policy bypasses, or injection through search, query parameters or the API;
- abuse of the API or MCP server that harms availability for others.

Out of scope: reports from automated scanners without a demonstrated impact, missing headers that have no security effect on a static site, and rate-limit findings that do not exceed the documented limits.

## What HealthWatch holds

HealthWatch publishes aggregate statistics only. It has no user accounts, stores no personal health information, and sets no tracking cookies. The only browser storage is the colour theme and the disclaimer acknowledgment (version and time), which never leave the device. See [docs/security-and-privacy.md](docs/security-and-privacy.md).

## Supported versions

Only the deployed version (the `main` branch) is supported.
