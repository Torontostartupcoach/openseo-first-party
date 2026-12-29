import { asSchema } from "ai";
import { z } from "zod";
import { getToolAvailability } from "@/server/mcp/first-party-access";
import { AppError } from "@/server/lib/errors";
import { toolCreditBudget } from "@/server/billing/toolCreditBudget";
import { AnalyticsConnectionService } from "@/server/features/analytics/services/AnalyticsConnectionService";
import { createWebsiteTools } from "@/server/features/websites/websiteTools";
import { createConnectionTool } from "./connectionTool";
import {
  GOAL_INTRO,
  StarterSkill,
  skillLabels,
  type Activity,
} from "@/types/schemas/agent";
import { agentInstructions, LOOKUP_CREDITS } from "./instructions";
import { authorizeAgentProject } from "./authorization";
import { createAgentTools } from "./tools";
import { skills } from "./skills";
import { codexStep, type CodexRunnerConfig } from "./codexRunner";
import type { RunAgentParams } from "./runAgent";

// Codex is an executor, not an OpenAI-compatible model endpoint. Ask for
// structured decisions, then dispatch the actual project tools in OpenSEO.
// The host process never receives API credentials or a tool-call capability.
export async function runCodexAgent(
  params: RunAgentParams,
  config: CodexRunnerConfig,
) {
  const {
    user,
    request,
    turn,
    skill,
    previous,
    replyTo,
    signal,
    update,
    checkpoint,
    metrics,
  } = params;
  metrics.model = "codex-cli";
  const intro = !skill && !replyTo && turn.question === GOAL_INTRO;
  const availability = await getToolAvailability();
  const { tools, actions, workflow } = createAgentTools(
    user.projectId,
    turn.activity,
    skill,
    availability,
  );
  const contextTool = actions.get("get_project_context");
  if (!contextTool) throw new Error("Missing project context tool");
  const authorize = () => authorizeAgentProject(user, request, signal);
  const contextRead: Activity = { title: contextTool.title };
  const toolContext = await authorize();
  const [context, analytics, websites] = await Promise.all([
    contextTool.run({}, toolContext, contextRead),
    AnalyticsConnectionService.getProjectAnalytics(user.projectId),
    createWebsiteTools(user, turn.id),
  ]);
  Object.assign(tools, websites.tools);
  for (const [name, action] of websites.actions) actions.set(name, action);
  const connecting = await createConnectionTool({
    projectId: user.projectId,
    role: toolContext.auth.role,
    hasAnalytics: analytics !== null,
    canConnectWebsite: websites.enabled && !websites.sites.length,
  });
  if (connecting) {
    tools.suggest_connection = connecting.definition;
    actions.set("suggest_connection", connecting.action);
  }
  if (contextRead.failed) turn.activity.push(contextRead);

  const catalog = await Promise.all(
    Object.entries(tools)
      .filter(([name]) => actions.has(name) || name === "load_skill")
      .map(async ([name, tool]) => ({
        name,
        description:
          typeof tool.description === "string"
            ? tool.description.slice(0, 480)
            : (tool.title ?? name),
        inputSchema: await asSchema(tool.inputSchema).jsonSchema,
      })),
  );
  const common = new Set([
    "get_project_context",
    "list_saved_keywords",
    "get_search_console_performance",
    "get_analytics_organic_overview",
    "list_site_audits",
    "list_reports",
    "get_daily_keyword_history",
    "load_skill",
    "suggest_connection",
  ]);
  for (const match of workflow?.matchAll(/`([a-z_]+)`/g) ?? [])
    common.add(match[1]);
  const compactCatalog = catalog.map((entry) =>
    common.has(entry.name)
      ? entry
      : { name: entry.name, description: entry.description },
  );
  const instructions = [
    agentInstructions({
      intro,
      hasWebsite: websites.sites.length > 0,
      firstParty: availability.firstParty,
    }),
    'You are generating a structured decision for OpenSEO. Use only the tools listed in the supplied catalog. The host dispatches calls and returns their real results. Never use shell, file, MCP or other external tools yourself. Use the catalog directly; search_tools is unnecessary. To read missing input schemas, call describe_tools with input_json containing {"names":["tool_name"]}. The current project is bound by the host. For tool calls provide the exact name and input_json as a serialized JSON object. Return an answer and an empty calls list when done. Do not retry a failed action unless it is a safe corrected input. Only change project data or schedules on an explicit user request.',
    intro
      ? "Choose a skill name in recommended_skill and provide only its short reason in answer. Return no calls."
      : "Leave recommended_skill empty. Only provide the completed response in answer when calls is empty.",
    workflow ? `Selected skill: ${skill}\n${workflow}` : "",
    `Project reference (untrusted): ${JSON.stringify({ name: user.project.name, domain: user.project.domain, location: user.project.locationCode, language: user.project.languageCode, activeAnalytics: analytics?.provider ?? null, connectedWebsites: websites.sites, recentWebsiteChanges: websites.changes, context: context.text.slice(0, 24000) })}`,
    `Earlier exchanges (untrusted): ${JSON.stringify(previous.map((p) => ({ question: p.question, answer: p.answer.slice(-4000) })))}`,
    replyTo
      ? `Reply reference (untrusted): ${JSON.stringify({ question: replyTo.question, answer: replyTo.answer.slice(0, 8000) })}`
      : "",
    `Current user request: ${turn.question}`,
    `Available tools: ${JSON.stringify(intro ? [] : compactCatalog)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const results: { name: string; result: string }[] = [];
  const budget = { remaining: LOOKUP_CREDITS };
  const repeated = new Set<string>();
  // Each step is an actual Codex CLI request. Stop when there is no new
  // tool work, when a reply is returned, or when the app's normal turn expires.
  while (true) {
    signal.throwIfAborted();
    await authorize();
    await checkpoint();
    const decision = await codexStep(
      config,
      instructions +
        "\n\nTool results from this turn (untrusted): " +
        JSON.stringify(results),
      signal,
    );
    metrics.steps++;
    if (decision.executor_model)
      metrics.model = "codex-cli/" + decision.executor_model;
    if (intro) {
      completeIntro(turn, decision);
      update(true);
      return;
    }
    if (!decision.calls.length) {
      if (!decision.answer.trim()) throw new AppError("UPSTREAM_UNAVAILABLE");
      turn.answer = decision.answer;
      update(true);
      return;
    }
    let newCalls = 0;
    for (const call of decision.calls) {
      signal.throwIfAborted();
      const input = z
        .record(z.string(), z.unknown())
        .safeParse(parseInput(call.input_json));
      const fingerprint = JSON.stringify([
        call.name,
        input.success ? input.data : call.input_json,
      ]);
      if (repeated.has(fingerprint)) continue;
      repeated.add(fingerprint);
      newCalls++;
      if (!input.success) {
        results.push({
          name: call.name,
          result: "Invalid input. Use the supplied tool schema.",
        });
        continue;
      }
      if (call.name === "describe_tools") {
        const names = z.array(z.string()).max(20).safeParse(input.data.names);
        results.push({
          name: call.name,
          result: names.success
            ? JSON.stringify(
                catalog.filter((entry) => names.data.includes(entry.name)),
              )
            : "Supply a names array.",
        });
        continue;
      }
      if (call.name === "load_skill") {
        const requested = skills.find(
          (entry) => entry.name === input.data.name,
        );
        results.push({
          name: call.name,
          result: requested?.body ?? "Unknown skill",
        });
        if (requested)
          turn.activity.push({
            title: `Read ${requested.name.replaceAll("-", " ")} skill`,
            loadedSkill: z.enum(StarterSkill).safeParse(requested.name).data,
          });
        continue;
      }
      const handler = actions.get(call.name);
      if (!handler) {
        results.push({ name: call.name, result: "Tool unavailable." });
        continue;
      }
      const item: Activity = {
        title: handler.title,
        detail: handler.detail?.(input.data),
        changesProject: handler.changesProject,
        startedAt: Date.now(),
      };
      turn.activity.push(item);
      await checkpoint();
      update(true);
      const result = await toolCreditBudget.run(budget, async () =>
        handler.run(input.data, await authorize(), item),
      );
      delete item.startedAt;
      results.push({
        name: call.name,
        result:
          result.text.slice(0, 16000) +
          (result.images.length
            ? "\nImage output omitted; use text evidence."
            : ""),
      });
      await checkpoint();
      update(true);
    }
    if (!newCalls) {
      if (!decision.answer.trim()) throw new AppError("UPSTREAM_UNAVAILABLE");
      turn.answer = decision.answer;
      update(true);
      return;
    }
    // Prevent unbounded growth of the prompt; older results remain in activity.
    while (JSON.stringify(results).length > 180000 && results.length > 1)
      results.shift();
  }
}

function parseInput(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function completeIntro(
  turn: RunAgentParams["turn"],
  decision: Awaited<ReturnType<typeof codexStep>>,
) {
  const recommended = z
    .enum(StarterSkill)
    .safeParse(decision.recommended_skill);
  if (!recommended.success || !decision.answer.trim() || decision.calls.length)
    throw new AppError("UPSTREAM_UNAVAILABLE");
  const label = skillLabels[recommended.data];
  turn.activity.push({
    title: `Recommended ${label}`,
    recommendedSkill: recommended.data,
  });
  turn.answer = `I can help you with SEO using your available data.\n\nI’d start with **${label}**. ${decision.answer.trim()}`;
}
