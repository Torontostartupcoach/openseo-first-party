# Use OpenSEO First Party with AI agents

OpenSEO includes twelve guided SEO workflows inside its Agent page and in the [self-hosted plugin](../plugins/openseo/README.md). They use the project’s saved context, imported Keyword Planner metrics, Search Console, Analytics and site audits. The model is separate from the SEO data sources.

## Agent setup

Choose the provider and model for your own installation. The built-in Agent page has two configuration routes:

| Provider connection       | Model selection                                                                                            | Authentication                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| OpenAI Codex CLI          | Pass a supported model ID to the host runner installer below. GPT-6.1 Terra is recommended when available. | Your ChatGPT sign-in                          |
| OpenRouter-compatible API | Set `AGENT_MODEL` to a model offered by your configured endpoint.                                          | Your provider API key in `OPENROUTER_API_KEY` |

For the API route, leave `AGENT_EXECUTOR` empty and set `OPENROUTER_BASE_URL` if using a compatible endpoint other than OpenRouter. Choose a model supporting tool calls, with data handling and pricing appropriate for your projects. Without a configured model, the Agent page cannot generate replies. An external MCP client uses its own model and requires no AI key in OpenSEO. Dedicated native Claude and Gemini executors are future integrations.

For a compatible external agent, install the skills in `plugins/openseo/skills` and point its existing OpenSEO MCP connection at your installation's `/mcp` endpoint. The bundled plugin defaults to port 3002; the standard Docker installation serves port 3001. Connect using OAuth or an MCP API key stored securely by your client. Keep the existing project IDs and connections if you already use OpenSEO First Party.

To package the plugin locally, run `python3 scripts/package-first-party-plugin.py /path/to/openseo-first-party-plugin.zip`. Add `--openclaw` for a single-manifest OpenClaw archive. Keep the archive on your machine and configure the endpoint for your installation. The publishing command requires an explicit fork owner; do not publish to the upstream package.

The agent and MCP catalog automatically restrict provider-dependent tools when DataForSEO or Context is unavailable. `get_project_context` reports Google connections and data source availability. An imported keyword's volume is approximate demand; GSC position is observed average position, and unobserved terms have no position. Basic HTML site audits work independently of DataForSEO; enable PageSpeed Insights for Lighthouse.

## New tools

| Tool                            | Use                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `read_public_site`              | Read bounded public HTML titles/text from known URLs, optionally sampling up to three same-origin sitemap pages. |
| `import_keyword_planner`        | Preview then import original exported CSV or TSV text, up to 500 rows.                                           |
| `get_daily_keyword_history`     | Read finalized stored daily keyword observations, a selected date and sync status.                               |
| `configure_daily_keyword_sync`  | Enable, pause or request a daily sync.                                                                           |
| `get_site_audit_schedule`       | Read audit schedule and current revision.                                                                        |
| `configure_site_audit_schedule` | Update audit schedule with its current revision.                                                                 |
| `get_weekly_seo_schedule`       | Read the private weekly report schedule and last status.                                                         |
| `configure_weekly_seo_report`   | Enable, pause or generate the weekly report.                                                                     |

Always discover available tools. Competitor rankings, external backlinks, Google Maps grids, and observed AI answers need actual independent evidence. The adapted skills can use public HTML, user-provided evidence, and first-party site performance to guide improvements while identifying missing measurements. They do not fabricate those metrics. Schedule changes, imports and project modifications require an explicit request.

## Examples

- Find query/page opportunities over the last finalized 28 days, compare the prior period and show the source of each keyword.
- Cluster the saved Keyword Planner terms by existing landing page and intent.
- Review the latest completed audit and propose three prioritized fixes.
- Read the current weekly SEO report and explain the change in organic traffic.
- Create a neutral AI-answer sampling plan and identify evidence still required.

## Use your existing ChatGPT sign-in through Codex CLI

For a native self-hosted Agent page connection, OpenSEO supports the optional
`codex-cli` executor. This uses the official non-interactive Codex CLI on
your host and your existing ChatGPT login. It consumes your Codex allowance
under that account's plan and applicable limits. No OpenAI API key is required
for this route. The built-in Agent page remains the interface for all twelve
skills, and OpenSEO itself authorizes and executes project tools.

On macOS with Docker Desktop, Go and the Codex CLI installed:

```sh
codex --version
codex login status
scripts/codex-agent-runner/install-macos.sh gpt-6.1-terra
docker compose --env-file deploy/standalone/.env -f deploy/standalone/compose.yaml up -d --force-recreate runtime init crawl-gateway web
```

The optional installer model argument selects an available model from your Codex account. GPT-6.1 Terra is recommended based on our live keyword research, clustering and SEO coaching tests using Codex CLI 0.180.0. Model catalogues vary by account and CLI version. Run the installer with another exact available model ID to change models (for example `gpt-6-sol`), or omit the argument to use the account default. The change restarts the host runner; wait for current Agent replies to finish first. No provider or model is automatically substituted. Use a release or local image containing the Codex executor changes. If the CLI
is not signed in, run `codex login` and sign in through ChatGPT before
installation.

The installer builds a user LaunchAgent on loopback port 18974, creates an
owner-only random runner credential, and updates only these fields in the
existing ignored standalone environment file:

- `AGENT_EXECUTOR=codex-cli`
- `CODEX_AGENT_RUNNER_URL=http://host.docker.internal:18974`
- `CODEX_AGENT_RUNNER_SECRET` (generated locally; do not commit or share)

The host runner receives bounded model-step prompts and returns structured
decisions. It starts the CLI with its existing ChatGPT sign-in, a read-only
sandbox, and native shell, web, plugin and app tools disabled. OpenSEO
validates the model's tool choices against its current catalog, binds calls
to the authenticated project, records tool activity and uses its existing
turn history. The runner does not expose OpenSEO credentials or forward
arbitrary tool calls. A failed or rate-limited CLI invocation reports the failure or throttle and stops the turn
without retrying through another provider. Suggested follow-up questions
from the separate OpenRouter feature are disabled while this executor is
selected.

To check the service, run `launchctl print gui/$(id -u)/ai.openseo.codex-agent`.
The service log is under the ignored `deploy/standalone/.codex-agent/` directory.
The runner listens only on loopback and requires the generated bearer
credential. Keep the Docker app private or protected by authentication.
Other self-hosting environments can compile the same Go runner and configure
the authenticated, reachable host URL instead of the macOS service.

To return to the OpenRouter-compatible executor, clear `AGENT_EXECUTOR` in
the local environment and recreate the initialization/application containers.
The host runner can be stopped with
`launchctl bootout gui/$(id -u)/ai.openseo.codex-agent`.
