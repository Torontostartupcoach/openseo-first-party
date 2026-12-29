# OpenSEO First Party

Self-hosted SEO reporting and keyword tracking using your own website data. A community fork of [OpenSEO](https://github.com/every-app/open-seo), designed to make the everyday SEO workflow possible without a DataForSEO subscription.

## What you can do

- Import keyword ideas and historical search demand from Google Keyword Planner CSV or TSV exports.
- Connect Google Search Console to see observed average rankings, clicks, impressions, CTR and changes over time. Schedule daily ranking snapshots.
- Connect Google Analytics 4 to track organic traffic and acquisition channels.
- Crawl your site for technical SEO issues, with optional Google PageSpeed Insights Lighthouse checks.
- Schedule weekly site audits and weekly private SEO reports comparing rankings, traffic, analytics and audit results.
- Optionally email saved weekly reports using the local Gmail delivery companion on macOS.
- Use the included MCP tools to work with your SEO data.

The core workflow requires no paid SEO data provider. Google integrations require your own Google credentials and website access, and are subject to Google's quotas. Keyword Planner uses imported files; Search Console rankings are observed averages for your verified property. Live SERP checks, competitor keyword research, backlinks, AI visibility and JavaScript-rendered crawls may require optional third-party providers.

![Saved keywords with imported search demand (synthetic demo data)](docs/images/first-party-saved-keywords.jpg)

## Quick start with Docker

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine with Compose, Git and OpenSSL. Allocate at least 4 GB of memory to Docker.

```sh
git clone https://github.com/Torontostartupcoach/openseo-first-party.git
cd openseo-first-party
./deploy/standalone/install.sh --image
```

The installer generates private local storage credentials, pulls the published image and starts the services. Open [http://localhost:3001](http://localhost:3001) and create your administrator account.

The [public Docker image](https://github.com/Torontostartupcoach/openseo-first-party/pkgs/container/openseo-first-party) supports Linux AMD64 and ARM64. No registry sign-in is needed. Use `./deploy/standalone/install.sh --source` to build from your checkout instead. See the [Docker guide](docs/SELF_HOSTING_DOCKER.md) for manual installation, Windows, upgrades, backup and restore, and HTTPS.

## Set up your first project

1. Create a project and enter your website, country and language.
2. [Connect Search Console](docs/SELF_HOSTING_GOOGLE_SEARCH_CONSOLE.md) and [Google Analytics 4](docs/SELF_HOSTING_GOOGLE_ANALYTICS.md) with your Google OAuth client.
3. Export keywords from Keyword Planner and import them under **Saved Keywords**.
4. Enable **Daily ranking updates** under **Rank Tracking**.
5. Configure [PageSpeed Insights and scheduled audits](docs/FIRST_PARTY_SEO.md#audit-pages).
6. Enable **Weekly SEO report** under **Reports**.

See the [first-party SEO guide](docs/FIRST_PARTY_SEO.md) for the full workflow and optional email delivery instructions. The [agent guide](docs/FIRST_PARTY_AGENTS.md) covers the twelve first-party workflows, self-hosted MCP plugin and model setup.

## Development and contributions

- [Local development](docs/LOCAL_DEVELOPMENT.md)
- [Report a bug or request a feature](https://github.com/Torontostartupcoach/openseo-first-party/issues)
- [Release notes](docs/release-notes/v0.1.40.md)

## License and acknowledgments

OpenSEO First Party is distributed under the [MIT license](LICENSE). It builds on the work of the original [OpenSEO](https://github.com/every-app/open-seo) maintainers and contributors.
