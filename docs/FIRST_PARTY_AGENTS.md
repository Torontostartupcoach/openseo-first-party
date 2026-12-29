# Use OpenSEO First Party with AI agents

OpenSEO includes twelve guided SEO workflows inside its Agent page and in the [self-hosted plugin](../plugins/openseo/README.md). They use the project’s saved context, imported Keyword Planner metrics, Search Console, Analytics and site audits. The model is separate from the SEO data sources.

## Agent setup

For the built-in chat, configure `OPENROUTER_API_KEY` in your Docker environment and explicitly select `AGENT_MODEL`. Set `OPENROUTER_BASE_URL` if you use another compatible API. Choose a model that supports tool calls and the provider's data-handling and pricing policy for your projects. Without a configured model, the Agent page cannot generate replies. An external MCP client uses its own model and requires no AI key in OpenSEO.

For a compatible external agent, install the skills in `plugins/openseo/skills` and point its existing OpenSEO MCP connection at your installation's `/mcp` endpoint. The bundled plugin defaults to port 3002; the standard Docker installation serves port 3001. Connect using OAuth or an MCP API key stored securely by your client. Keep the existing project IDs and connections if you already use OpenSEO First Party.

To package the plugin locally, run `python3 scripts/package-first-party-plugin.py /path/to/openseo-first-party-plugin.zip`. Add `--openclaw` for a single-manifest OpenClaw archive. Keep the archive on your machine and configure the endpoint for your installation. The publishing command requires an explicit fork owner; do not publish to the upstream package.

The agent and MCP catalog automatically restrict provider-dependent tools when DataForSEO or Context is unavailable. `get_project_context` reports Google connections and data source availability. An imported keyword's volume is approximate demand; GSC position is observed average position, and unobserved terms have no position. Basic HTML site audits work independently of DataForSEO; enable PageSpeed Insights for Lighthouse.

## New tools

| Tool | Use |
| --- | --- |
| `read_public_site` | Read bounded public HTML titles/text from known URLs, optionally sampling up to three same-origin sitemap pages. |
| `import_keyword_planner` | Preview then import original exported CSV or TSV text, up to 500 rows. |
| `get_daily_keyword_history` | Read finalized stored daily keyword observations, a selected date and sync status. |
| `configure_daily_keyword_sync` | Enable, pause or request a daily sync. |
| `get_site_audit_schedule` | Read audit schedule and current revision. |
| `configure_site_audit_schedule` | Update audit schedule with its current revision. |
| `get_weekly_seo_schedule` | Read the private weekly report schedule and last status. |
| `configure_weekly_seo_report` | Enable, pause or generate the weekly report. |

Always discover available tools. Competitor rankings, external backlinks, Google Maps grids, and observed AI answers need actual independent evidence. The adapted skills can use public HTML, user-provided evidence, and first-party site performance to guide improvements while identifying missing measurements. They do not fabricate those metrics. Schedule changes, imports and project modifications require an explicit request.

## Examples

- Find query/page opportunities over the last finalized 28 days, compare the prior period and show the source of each keyword.
- Cluster the saved Keyword Planner terms by existing landing page and intent.
- Review the latest completed audit and propose three prioritized fixes.
- Read the current weekly SEO report and explain the change in organic traffic.
- Create a neutral AI-answer sampling plan and identify evidence still required.
