# First-party SEO setup

OpenSEO First Party supports a self-hosted workflow using your own Search Console and Google Analytics data, imported keyword research, and basic site audits. DataForSEO is optional for additional live SERP, backlink and market intelligence features.

## Run locally

Follow [standalone Docker installation](SELF_HOSTING_DOCKER.md) and build the image from this fork. From the repository root:

```sh
cp deploy/standalone/.env.example deploy/standalone/.env
# Edit that file and set unique storage credentials and the intended URL.
export COMPOSE_FILE=deploy/standalone/compose.yaml:deploy/standalone/compose.build.yaml
docker compose --env-file deploy/standalone/.env -p openseo-first-party up -d --build
```

For a faster local rebuild when the upstream runtime image is already cached, use the pinned prebuilt-runtime Dockerfile after compiling this checkout:

```sh
pnpm build:standalone
docker build -f deploy/standalone/Dockerfile.prebuilt -t openseo-first-party:local-alpha .
```

Set `OPENSEO_IMAGE=openseo-first-party:local-alpha` in the standalone `.env` and use the base Compose file to recreate the services. This packages the fork's complete compiled app, including its database migrations, on the pinned upstream runtime.

Use a separate `PORT`, matching `BETTER_AUTH_URL`, and Compose project name if another installation is running. Blank DataForSEO and treg credentials allow the first-party workflow. Keep the default password authentication for installations accessible to others. Use the existing [backup instructions](SELF_HOSTING_DOCKER.md#backup-and-restore) before upgrading.

## Import research

1. Export keyword ideas or historical metrics from Google Keyword Planner using the location, language and search network you intend to research.
2. Create an OpenSEO project with the corresponding country and language.
3. Open **Saved Keywords → Import**, upload the UTF-8 CSV or UTF-16 TSV, or paste its contents. Review the detected keyword count and optional tag, then import. Plain keyword-only lists are still accepted.
4. The saved list shows imported search volume, advertising competition and source. Search-volume ranges remain ranges. Historical monthly values, quote currency and bid ranges are retained in exports. Organic difficulty and intent stay unknown when the export does not include them. CPC is displayed in the app's standard currency only when an explicit USD CPC value was imported.

Keyword Planner metrics describe approximate demand for the targeted market and often include close variants. Advertising competition is not organic ranking difficulty. The file's original preamble and import timestamp identify the metric source and period. Re-importing replaces the existing metric record for the same project, keyword and market; it does not create duplicate saved keywords. Keep original exports if you need to retain each source file.

## Track observed rankings

Configure your Google OAuth client and connect your own verified property using [the existing Search Console setup guide](SELF_HOSTING_GOOGLE_SEARCH_CONSOLE.md). Open **Rank Tracking** or use **Track rankings** from **Saved Keywords**.

- Select 7 days, 28 days or 3 months, with optional country and device filters.
- The view requests finalized Google Web Search data and compares the period with the preceding equally long period. Refresh it when you want updated results.
- Compare actual observed average position, period change, clicks, impressions and CTR with saved search demand. Filter to positions 4–20 to find possible improvements.
- Click a keyword to open its Search Console report with history and ranking pages. Connect Analytics separately to see traffic and conversions.

For automatic updates, open **Rank Tracking → Daily ranking updates → Enable automatic updates**. The first scheduled check collects the latest finalized day from the connected Search Console website property (typically three days behind). The checks run every five minutes while the application is online and store one snapshot per data date. A successful date is skipped on later scheduled checks. Use **Sync now** to request an immediate refresh, or **Pause automatic updates** to stop future scheduled requests.

Daily snapshots cover up to 1,000 reported web search queries across devices and countries, including queries that have not been saved as keywords. They contain Google's observed average position, impressions and clicks. The observation-date selector shows the most recent 90 stored dates. Brief downtime is caught up one date per check, up to 30 days; disconnecting or changing the Search Console property deletes its snapshot history. Google can omit low-volume or anonymized queries.

A missing position is an unobserved value. Search Console may omit queries, and the view reads the top 25,000 query rows per period. It cannot measure live position at an arbitrary city or another domain's unverified property. Optional live SERP trackers remain available for installations with a supported provider.

## Audit pages

Basic HTML audits work without paid service credentials. To enable PageSpeed Insights Lighthouse checks, create a Google Cloud API key for PageSpeed Insights and set `PAGESPEED_INSIGHTS_API_KEY` in your standalone `.env`. Recreate the initialization service using the existing Docker guide. The fork uses the Google API when this key is configured and keeps its results under their own source name. Google API usage is quota-limited; the application never falls back to DataForSEO if PageSpeed returns an error. Lighthouse samples up to ten successfully crawled HTML pages and tests each in mobile and desktop mode. Other documents, such as PDFs, remain in the crawl but do not use a Lighthouse check.

## Weekly SEO reports

Open **Reports → Weekly SEO report** and enable the schedule. The first-party report is saved privately in the project's existing report history each Sunday at 16:00 UTC. Choose **Generate this week's report** to create a baseline immediately or refresh that week's saved report. It compares the latest finalized seven-day Search Console window and prior seven days, the project's saved keywords in its configured country, GA4 organic search metrics and session totals by acquisition channel, and completed site audits in adjacent weekly windows. Missing observations and missing prior audits are marked unavailable. The application must be running for scheduled generation, and a missed week catches up on the next available run. No email service, AI provider, or DataForSEO is required.

### Local Gmail delivery on macOS

A host-side delivery companion can email the complete saved weekly report using an already authorized [gog](https://github.com/steipete/gogcli) Gmail account. This does not change the report's private sharing status or require a new Google OAuth grant in OpenSEO. Enable the weekly report in the project first.

From the project checkout, with Go and gog installed and the local OpenSEO stack running:

```sh
scripts/weekly-report-mailer/install-macos.sh PROJECT_ID "Project name" GOG_ACCOUNT RECIPIENT http://localhost:3002
```

Replace the project ID, label, email addresses and loopback base URL with your own setup. The installer builds the local mailer and registers a per-project macOS LaunchAgent. It checks every five minutes for the saved report named for the current UTC Sunday, sends the complete report as the HTML body and a self-contained HTML attachment, and checks both a private local receipt and existing Gmail Sent messages before delivering. It retries on a later check if the scheduled report is not available yet. It also catches up within the report's week if the computer was asleep. The Mac must have a logged-in session with access to gog and the OpenSEO stack.

The local delivery state, generated configuration and logs are stored under ignored `deploy/standalone/.weekly-email/`. To verify the delivery job, run `launchctl print gui/$(id -u)/ai.openseo.weekly-seo-email.PROJECT_ID`. The initial check runs immediately and the remaining checks are harmless when that week's report was already sent. Use `launchctl bootout gui/$(id -u)/ai.openseo.weekly-seo-email.PROJECT_ID` to stop the agent for the current login session. To persistently uninstall it, remove its corresponding plist from your user's LaunchAgents directory after stopping it. Leave the receipts in place if reinstalling so already sent reports stay deduplicated.
