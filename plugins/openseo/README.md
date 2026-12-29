# OpenSEO First Party Agent Plugin

Twelve SEO workflows for a self-hosted OpenSEO First Party instance. Use your own Search Console and GA4 properties, imported Google Keyword Planner exports, and native site audits. DataForSEO is optional.

## Connect

Install the local plugin from this directory in a compatible agent client. The bundled MCP configuration targets the current Flowgrammers installation at `http://localhost:3002/mcp`. For the default Docker installation use `http://localhost:3001/mcp`; for a remote installation use its HTTPS MCP endpoint. Set the address in the client configuration before connecting. Use OAuth or an MCP API key created in the installation's Settings, with the client's secure credential storage. Never put credentials into this repository or the plugin manifest.

Existing agents already connected to the fork should retain their MCP connection and projects, and install or update the twelve skills. Avoid adding a second connection to the same instance. To confirm access ask the agent to call `whoami`, `list_projects` and `get_project_context` for the intended project.

## Try it

- Find opportunities in the last finalized 28 days of Search Console.
- Cluster the saved Keyword Planner terms by page and search intent.
- Review the latest site audit and suggest three fixes.
- Compare the latest weekly report to the previous week.
- Create a repeatable AI-answer sampling plan.

The agent uses its own model. The built-in OpenSEO agent additionally requires an OpenRouter-compatible model connection on the server. Only use configured and authorized data sources. The twelve workflow files are under `skills/`.
