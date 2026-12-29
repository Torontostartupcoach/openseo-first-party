import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import {
  getOptionalEnvValue,
  isHostedServerAuthMode,
  isEveryAppServerAuthMode,
} from "@/server/lib/runtime-env";

export type CodexRunnerConfig = { url: string; secret: string };
export async function getCodexRunnerConfig(): Promise<CodexRunnerConfig | null> {
  if ((await getOptionalEnvValue("AGENT_EXECUTOR")) !== "codex-cli")
    return null;
  if ((await isHostedServerAuthMode()) || (await isEveryAppServerAuthMode()))
    throw new AppError("AUTH_CONFIG_MISSING");
  const url = await getOptionalEnvValue("CODEX_AGENT_RUNNER_URL");
  const secret = await getOptionalEnvValue("CODEX_AGENT_RUNNER_SECRET");
  if (!url || !secret || secret.length < 32)
    throw new AppError("AUTH_CONFIG_MISSING");
  return { url, secret };
}

const step = z.object({
  answer: z.string(),
  recommended_skill: z.string(),
  executor_model: z.string().optional(),
  calls: z
    .array(z.object({ name: z.string().min(1), input_json: z.string() }))
    .max(24),
});

export async function codexStep(
  config: CodexRunnerConfig,
  prompt: string,
  signal: AbortSignal,
) {
  const response = await fetch(new URL("/step", config.url), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.secret}`,
    },
    body: JSON.stringify({ prompt }),
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401) throw new AppError("AUTH_CONFIG_MISSING");
    if (response.status === 429) throw new AppError("RATE_LIMITED");
    throw new AppError("UPSTREAM_UNAVAILABLE");
  }
  return step.parse(await response.json());
}
