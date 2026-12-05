# Data licensing and attribution

HealthWatch republishes figures from other organisations. It does not own them, and publishing them here does not change their terms.

## The rules

1. **Each figure stays under its publisher's terms.** Every row in the open-data files, every API response and every MCP answer names its source dataset, publisher, licence and source URL. When you reuse a figure, cite the original publisher and table with the period, and say you obtained it through HealthWatch.
2. **Figures computed by HealthWatch** (flag `derived`: age-standardised death rates, cause-specific death rates, hospital beds per 10,000) and **the compilation** (selection, arrangement, labels, metadata, quality notes) are released under [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/). Their inputs remain under the inputs' terms.
3. **The code** is MIT-licensed ([LICENSE](LICENSE)). Brand assets in `branding/` are not.

## Licences in use

The authoritative list, with notes, is generated from the data in [docs/source-registry.md](docs/source-registry.md#licences). In summary:

| Licence | Used for | Commercial reuse | In bulk downloads |
| --- | --- | --- | --- |
| Philippine Statistics Authority public data | Tables published on PSA OpenSTAT (vital statistics, census, health facilities, SDG indicators), including figures the PSA republishes from the DOH, FNRI and WHO | Check the PSA's terms first | Yes |
| [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | World Bank World Development Indicators | Yes, with attribution | Yes |
| [CC BY-NC-SA 3.0 IGO](https://creativecommons.org/licenses/by-nc-sa/3.0/igo/) | WHO Global Health Observatory | **No** (non-commercial, share-alike) | Yes |
| [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/) | Administrative boundaries (NAMRIA, PSA, via UN OCHA) | Yes, with attribution | Yes |
| [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), People's Budget Coalition × BetterGov.PH | Health facility funding (HFEP 2027) from BetterGov Budget. Credit "People's Budget Coalition × BetterGov.PH", keep its disclaimers, and see its [Terms of Service](https://budget.bettergov.ph/terms-of-service) | Yes, with attribution | Yes (`/data/v1/funding/`) |
| Official document (public record) | The Senate Committee on Finance report's Annex A-2, archived as published for traceability | Public record | Not redistributed in the bulk files |
| Licence not stated | OpenDengue's compilation of DOH national dengue counts | Unknown: ask the publisher | **No**: shown on the site with citation and served by the API, but left out of bulk files until the publisher confirms a licence |

Because the bulk files mix sources, **the bulk files as a whole are not under a single licence**: filter by the `license` column if you need, for example, only commercially reusable rows.

## How to cite HealthWatch

> HealthWatch by BetterGov.PH. *Indicator name*, *area*, *period*. Source: *publisher*, *table*. https://healthwatch.bettergov.ph/indicators/*id*/ (data version *x.y.z*, accessed *date*).

The site's Research page has ready-made citations in Vancouver style and BibTeX.

## Corrections and takedown

If you publish data that HealthWatch republishes and you want it attributed differently, corrected or removed, open a data issue (see the site's "Report a data issue" page) or follow [SECURITY.md](SECURITY.md) for anything sensitive. Corrections are logged in [CHANGELOG.md](CHANGELOG.md).
