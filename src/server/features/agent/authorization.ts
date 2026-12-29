import { canWorkInProjects } from "@/lib/org-permissions";
import { resolveUserContextFromHeaders } from "@/middleware/ensure-user/resolve";
import { ProjectService } from "@/server/features/projects/services/ProjectService";
import { AppError } from "@/server/lib/errors";
import type { ToolContext } from "@/server/mcp/context";
import { requireAgent } from "./access";
import type { AgentContext } from "./runAgent";

// Revalidate the session, organization and project before every native tool
// call, regardless of the selected executor.
export async function authorizeAgentProject(
  user: AgentContext,
  request: Request,
  signal: AbortSignal,
): Promise<ToolContext> {
  signal.throwIfAborted();
  await requireAgent(user);
  const { userId, userEmail, role, organizationId } =
    await resolveUserContextFromHeaders(request.headers);
  if (
    !canWorkInProjects(role) ||
    userId !== user.userId ||
    organizationId !== user.organizationId ||
    !(await ProjectService.getAccessibleProject(
      { userId, organizationId, role },
      user.projectId,
    ))
  )
    throw new AppError("FORBIDDEN");
  return {
    auth: {
      userId,
      userEmail,
      role,
      organizationId,
      scopes: [],
      baseUrl: new URL(request.url).origin,
      clientId: null,
      clientLabel: "OpenSEO Agent",
      source: "agent",
    },
  };
}
