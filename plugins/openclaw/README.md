# OpenSEO First Party for OpenClaw

Use the fork's twelve [SEO workflow skills](../openseo/skills) with your existing OpenClaw agent and its model. Configure the agent's MCP client to connect to your OpenSEO First Party installation at `http://localhost:3002/mcp` (or its actual HTTPS address). The standard Docker installation uses port 3001. Use the existing authorized MCP connection if the agent is already connected; no new project or connection is required. Copy or install the workflow skills from the plugin directory into the agent's supported skill location.

Confirm the connection using `whoami`, `list_projects` and `get_project_context`. Discover available tools before use. Use OAuth or an MCP API key from Settings stored in the MCP client's credential store. Never include keys in skill files or shared configuration.

Read the [plugin guide](../openseo/README.md) for workflows, sources, and evidence requirements.
