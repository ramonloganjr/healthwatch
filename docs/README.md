# HealthWatch documentation

| Document | For |
| --- | --- |
| [Product requirements](prd.md) | What HealthWatch is for, for whom, and what it must and must not do |
| [Architecture](architecture.md) | Components, data flow, code layout, technology choices |
| [Deployment](deployment.md) | Installing, configuring and deploying |
| [Data engineering](data-engineering.md) | Ingestion, validation, reconciliation, derived figures, adding a source |
| [Data dictionary](data-dictionary.md) *(generated)* | The observation schema, statuses, flags, areas and every indicator |
| [Source registry](source-registry.md) *(generated)* | Organisations, licences and source datasets |
| [Statistical methodology](methodology.md) *(generated)* | How figures are computed and how to read them |
| [REST API and MCP server](api-and-mcp.md) | Endpoints, response envelope, MCP tools, connecting clients |
| [Design system](design-system.md) | Tokens, type, components, chart rules, themes |
| [English and Filipino](i18n.md) | How the two editions work and how to translate |
| [Security, privacy and data governance](security-and-privacy.md) | RA 10173, OWASP, headers, supply chain, integrity |
| [Testing](testing.md) | Test suites and how to run them |
| [Data quality audit](audits/data-quality.md) *(generated)* · [Data accuracy audit](audits/data-accuracy.md) · [Data QA audit](audits/data-qa.md) · [HFEP funding verification](audits/hfep-verification.md) · [Accessibility audit](audits/accessibility.md) | Audit reports |
| [Roadmap](roadmap.md) | Maintenance, next sources and features, scaling |
| [Decision records](adr/) | Why the main technical choices were made |

Generated documents are rewritten by `npm run docs:gen` from the data bundle; edit their sources, not the files.
