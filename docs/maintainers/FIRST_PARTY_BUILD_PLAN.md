# OpenSEO First Party — initial build plan

**Goal:** ship a working, independently self-hostable SEO workspace for website owners and agencies using their own search performance data and imported keyword research. DataForSEO remains an optional integration. The core workflow must work without paid data-provider credentials.

**Starting point:** upstream OpenSEO v0.1.38, commit `326d05619022b6d31d6cf99f086730af4c6767bc`, MIT license. The fork is [Torontostartupcoach/openseo-first-party](https://github.com/Torontostartupcoach/openseo-first-party). It is an independent development project. Existing upstream installations keep running separately.

## Alpha implementation status (27 December 2026)

- M0: isolated Docker baseline, local database migrations, fork-built Docker startup and healthy runtime verified.
- M1: global DataForSEO setup prompt removed; paid keyword enrichment is explicit and no-provider keyword research and tracking routes provide first-party workflows.
- M2: native Keyword Planner CSV/TSV import, exact/ranged demand, metadata, monthly history, and dual-dialect migration implemented and covered by tests. Browser upload of the synthetic UTF-16 fixture confirmed three correctly saved keyword rows.
- M3: on-demand finalized Search Console period comparisons implemented for saved terms. GSC history remains the source of truth and query-level reports provide historical charts. Opt-in daily Search Console query snapshots now use the existing five-minute cron, with retry backoff and bounded catch-up. Google OAuth and live Search Console/Analytics property reports verified.
- M4: imported keyword demand and observed GSC performance combined with date, device, country, term and position filters.
- M5: free PageSpeed Insights adapter, source-build and fast prebuilt-runtime Docker packaging implemented. Basic site audit completed against example.com without paid provider credentials. Live PageSpeed checks need a configured Google API key.

## First release and acceptance

A person can run the fork locally using Docker, create an account and project, import a Keyword Planner export, connect their Search Console property, review observed keyword performance over time, identify opportunities, and run a basic site audit. The same saved data is accessible through supported MCP tools. Core workflows use zero DataForSEO, treg, Cloro, Context, or LLM API calls with the paid providers absent. Hosting and infrastructure costs depend on deployment.

Live SERP snapshots, competitor rankings, backlinks, and AI visibility remain optional capabilities with accurate availability indicators. They are outside the first release's free workflow. No simulated ranking, search volume, keyword difficulty or backlink metrics are presented as measured values.

## Delivery sequence

All work uses the fork's existing TypeScript, pnpm, TanStack, Optic, Drizzle SQLite/Postgres, Vitest, and standalone Docker stack. Preserve the existing feature entry points and tenant isolation. Land small, independently verifiable changes with meaningful commits. Implement core behavior before polishing the interface.

| Milestone | Scope                             | Exit condition                                                                                                                              | Estimated focused effort |
| --------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| M0        | Fork and baseline                 | Separate checkout, upstream reference, baseline build and isolated smoke run recorded                                                       | 0.5–1 day                |
| M1        | No paid provider required         | Fresh installation with empty paid keys supports projects, saved keywords, GSC, GA4, basic audits; unavailable actions explain requirements | 1–2 days                 |
| M2        | Keyword Planner import            | Native file/paste import parses and persists actual metrics with provenance and market targeting; paid enrichment is explicit               | 1–2 days                 |
| M3        | Search Console monitoring         | Scheduled and manual query observations, historical comparison, tracked keyword views and accurate missing-data states                      | 2–3 days                 |
| M4        | Opportunity view                  | Imported demand joins to matching GSC query observations, target pages, filters and action signals                                          | 1–2 days                 |
| M5        | Free page performance and release | Free audit path, Docker build, regression tests, demo, installation guide and release candidate                                             | 1–2 days                 |

Target a usable internal alpha in 5 working days and a validated candidate in approximately 7–12 focused working days, subject to the baseline build and OAuth configuration. The critical path is M0 → M1 → M2 → M3. M4 and free Lighthouse work can proceed independently after their contracts are agreed. Basic existing audit support is sufficient for the internal alpha.

### M0 — establish baseline

- Confirm fork and upstream refs, inspect `AGENTS.md`, `docs/LOCAL_DEVELOPMENT.md`, `docs/SELF_HOSTING_DOCKER.md`, and provider routing decisions.
- Use a distinct Compose project name, isolated storage, a free loopback port such as 3002 and matching `BETTER_AUTH_URL`. Generate a new storage secret locally and keep credentials out of Git. Do not reuse existing running OpenSEO volumes.
- Start the upstream-derived standalone image with no paid provider credentials to observe exactly what works and where calls fail. Record the app setup, navigation, saved keyword import, GSC/GA4 connection state and basic audit behavior. Capture screenshots using synthetic data.
- Set up the repository using the declared pnpm version (`pnpm@10.30.1`) and frozen lockfile. Run relevant baseline checks and record any upstream failures. Use `deploy/standalone/compose.yaml` plus `compose.build.yaml` for fork-built images. Do not deploy to upstream production.

### M1 — provider availability and paid-call boundaries

- Trace paid access through `src/server/lib/provider-access.ts`, `src/serverFunctions/config.ts`, keyword research/refresh services, audit and rank workflows, client capability gates, and MCP tools.
- Define a capability model for imported keywords, connected GSC/GA4, local audit, and optional paid providers. Prefer existing availability checks; make provider requirements feature-specific.
- Remove any global setup blocker that prevents free features from opening. Disable automatic paid enrichment and scheduling when no eligible provider exists. Enforce availability at server and background-job entry points as well as the UI. Never silently fall back to another paid provider.
- Test blank credentials, missing data, disabled actions, and existing configurations with a provider enabled. Verify no outbound paid provider calls occur in the core scenario.

### M2 — native Keyword Planner import

- Extend `src/client/features/saved-keywords/ImportKeywordsDialog.tsx`. It currently reads the first column of a pasted list, saves keyword text, and defaults to paid refresh. Use existing `saveKeywords` server function, `KeywordResearchService` and `KeywordResearchRepository` to persist supplied metrics.
- Support Google Keyword Planner exports in UTF-8 CSV and UTF-16 TSV, including header/preamble lines, quoted delimiters, BOM, missing fields and monthly `Searches:` columns. Preserve the plain keyword-list workflow. Preview mappings, market/language and currency, validation errors and duplicates before saving.
- Preserve mean monthly search volume (including range-only exports as ranges), historical month values, advertising competition and index, optional CPC and bid ranges, and import time/source/date range. Keep organic keyword difficulty and intent unknown where absent. Never substitute advertising competition for organic difficulty or bids for CPC.
- Add provenance to the metric model with backward-compatible SQLite and Postgres migrations. Preserve prior paid-provider metrics if a partial import omits fields, and make user-visible source/period clear. Ensure project, locale, keyword and import scope are correct. Re-import the same file without duplicate saved keywords or duplicated history. Respect existing storage batching and report partial failures reliably.
- Tests: realistic synthetic export from each encoding, ranges, quoted comma, varying monthly headers, blank/duplicate row, repeat import, shared keyword in different markets, no paid calls. Verify the UI and existing `save_keywords` MCP tool semantics.

### M3 — Search Console keyword monitoring

- Reuse `src/server/features/gsc/services/GscService.ts`, `searchAnalytics.ts`, `searchPerformanceReport.ts`, existing OAuth, property connection, and `get_search_console_performance` tool. Do not create a second OAuth stack.
- Maintain a configurable list of tracked terms using the existing saved keywords/tags. Show average positions, clicks, impressions, CTR, top landing pages, history, and device/country breakdowns. Import a bounded historical period and refresh finalized daily data via existing standalone scheduling patterns. Provide manual refresh, sync timestamps, errors and retries; avoid duplicate rows and unnecessarily broad repeated requests.
- Store observations with source, property, date, query, and relevant country/device/page dimensions. Preserve fractional average positions and source-specific nulls; existing `rank_snapshots.position` is an integer and represents independent SERP scans. Keep historical live SERP results intact. Use GSC-provided property-level aggregates or correctly impression-weighted compatible rows; avoid spreading page-level dimensions into duplicated totals.
- Search Console reports performance only on authorized properties and may omit low-volume or anonymous data. A missing query is unknown/unobserved. No-position observations never become zero or an invented rank. City-level rank tracking and competitor rankings remain distinct optional SERP capabilities.
- Tests: fractional position, zero impressions, missing query, multiple devices/countries/pages, date pagination, retry/reconciliation, tenant/property access, existing paid tracker history. Use synthetic data in automated tests and an authorized property for live acceptance.

### M4 — keyword opportunities

- Join latest relevant imported demand to normalized GSC query, locale and project; preserve both sources and refresh times. Label volume geography, network and approximate historical nature, and search performance period. Do not compare search volume with impressions as if they measure the same population.
- Show saved/tracked keyword, demand, impressions/clicks, CTR, current and previous observed position, leading URL, trend and tag. Filter by search demand, striking-distance positions, falling impressions/rank, URL, tag, and missing observations. Link to existing Search Console reports for details.
- Surface opportunities using transparent rules (e.g. position 4–20 with meaningful impressions, declining click trend, rising-query demand, several landing pages for a term). Label cannibalization indicators as candidates for investigation. Preserve nulls and note mismatched market data. No model cost required.

### M5 — technical audit and independent release

- Preserve stock HTML crawling. `src/server/lib/audit/lighthouse.ts` calls DataForSEO for Lighthouse; implement a compatible free adapter using PageSpeed Insights where configured, or local Lighthouse where the runtime supports it. Respect API quotas, timeouts, sampling, SSRF/public URL restrictions and failure states. Reuse result types and persistence. Rendered crawling remains optional unless a local compatible implementation is validated.
- Package from this fork's `deploy/standalone/Dockerfile` using existing Compose build override. Keep password authentication by default. Document fresh install, Google OAuth redirect URLs, the import format, scheduled sync, backups, upgrades and optional provider settings. Run migration checks on both dialects when schema changes.
- Verify the first-release workflow in a fresh isolated deployment and after restart. Run targeted tests throughout, then repository-required checks, build and Docker smoke. Record actual results and upstream compatibility.

## Capability rules

| Data                                                 | Source                                         | First release       |
| ---------------------------------------------------- | ---------------------------------------------- | ------------------- |
| Keyword demand, seasonality, bids                    | User-provided Keyword Planner exports          | Required            |
| Observed Google rankings, clicks, impressions, index | Search Console                                 | Required            |
| Traffic/conversions                                  | Existing GA4 integration                       | Preserve and verify |
| Crawl issues                                         | Existing crawler                               | Required            |
| Page performance                                     | PageSpeed Insights / local Lighthouse          | Release candidate   |
| Bing rankings                                        | Bing Webmaster Tools                           | Follow-up           |
| Trends                                               | User export or approved Trends API access      | Follow-up           |
| Backlinks and arbitrary SERPs                        | Optional provider or explicitly sourced import | Follow-up           |
| AI search and competitor intelligence                | Optional provider or public site analysis      | Follow-up           |

Google Ads API access and permitted use are a separate approval question. Keyword Planner imports are the first-release route. Verify applicable terms and permissions before adding a direct Ads API integration. See [Google Ads developer policies](https://support.google.com/adspolicy/answer/6169371), [Keyword Planner metrics](https://support.google.com/google-ads/answer/3022575), [Search Console API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), and [PageSpeed Insights API](https://developers.google.com/speed/docs/insights/v5/get-started).

## Engineering and maintenance

- Codex owns feature contracts, integration, debug and release verification. GLM-5 can implement isolated, specified tasks, especially parsers, UI and targeted tests. Devin can handle independent integration/debug tasks when available. Keep integrations and all commits in this repository; no Forge dependency.
- Assign ownership by files or feature before parallel implementation. Keep UI and MCP behavior consistent. Commit only verified scoped changes. Use small pull requests and branch protection for continued maintenance where configured. Tag releases only after acceptance.
- Record upstream version and carry small, coherent fork changes. Review upstream changes in a dedicated integration branch, run migration and free-mode tests, and merge only when verified. Keep upstream license/attribution. Offer generally useful, separable changes upstream if requested.
- Do not run upstream `deploy:prod`, hosted billing or official publishing commands. Use fork build and registry targets when release automation is added. GitHub Actions and release credentials must belong to this project, never the upstream project.
- Every milestone records what shipped, evidence, test commands/results, remaining limitations, before/after screenshots using synthetic or publishable data, and commit references. Keep private build journal and article assets in the project's designated evidence storage.

## Verification commands

Use `corepack pnpm` (the project declares the version) or an activated exact pnpm binary. Targeted `pnpm test -- <path>` runs during implementation; `pnpm test`, `pnpm types:check`, `pnpm check`, `pnpm db:check`, `pnpm db:check:pg-migrations`, and `pnpm build:standalone` as applicable to the release. Run the documented Optic design check for modified screens. Build and exercise the isolated Compose deployment. Record pass/fail and commands actually executed, with any pre-existing errors identified separately.

## First work item

M0 and M1 together: stand up an isolated baseline without paid keys, identify its actual access blockers, and implement a minimal free-mode path. Accept this before building the import UI. Then use the M2 fixture to demonstrate actual demand data in saved keywords without a paid call.
