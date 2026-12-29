import { z } from "zod";
import { loadFirstPartyDomainOverview } from "@/server/features/domain/services/firstPartyDomainOverview";
import { mcpResponse } from "@/server/mcp/formatters";
import { buildProjectMeta } from "@/server/mcp/context";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { SEARCH_PERFORMANCE_RANGES } from "@/types/schemas/search-performance";

const input = z.object({
  projectId: projectIdSchema,
  dateRange: z.enum(SEARCH_PERFORMANCE_RANGES).default("last_28_days"),
});
export const getFirstPartyDomainOverviewTool = {
  name: "get_first_party_domain_overview",
  config: {
    title: "Get first-party domain overview",
    description:
      "Read the verified project's Google Search Console performance, Bing Webmaster traffic across all reported verticals, GA4 organic sessions, saved keyword observations, top pages and latest completed audit. Compares equivalent periods; null or unavailable source data is unknown. No DataForSEO, external competitor estimates or paid lookups.",
    inputSchema: input.shape,
    outputSchema: z.looseObject({}),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: z.infer<typeof input>, context) => {
    const data = await loadFirstPartyDomainOverview(
      args.projectId,
      args.dateRange,
    );
    return mcpResponse({
      text: JSON.stringify(data),
      structuredContent: data,
      meta: buildProjectMeta(
        context,
        args.projectId,
        `/p/${args.projectId}/domain`,
      ),
    });
  }),
};
