import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { KeywordResearchService } from "@/server/features/keywords/services/KeywordResearchService";
import { ProjectService } from "@/server/features/projects/services/ProjectService";
import { importKeywordPlannerTool } from "./first-party-tools";
import { makeToolContext } from "./tool-test-support";

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));
vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: { getAccessibleProject: vi.fn() },
}));
vi.mock("@/server/features/keywords/services/KeywordResearchService", () => ({
  KeywordResearchService: { saveKeywords: vi.fn() },
}));

it("previews a real export format without writing and retains imported metrics only when requested", async () => {
  vi.mocked(ProjectService.getAccessibleProject).mockResolvedValue({
    id: "project_1",
    organizationId: "org_123",
    name: "Example",
    brandName: null,
    domain: "example.com",
    createdAt: "2026-12-29T00:00:00Z",
    archivedAt: null,
    aiResearchKeywords: null,
    indexnowKey: null,
    analyticsProvider: null,
    locationCode: 2124,
    languageCode: "en",
  });
  const text = readFileSync(
    new URL(
      "../../../../tests/fixtures/keyword-planner-first-party-demo.tsv",
      import.meta.url,
    ),
    "utf16le",
  );
  const args = { projectId: "project_1", text, preview: true };
  const context = makeToolContext();
  const preview = await importKeywordPlannerTool.handler(args, context);
  expect(preview.structuredContent).toMatchObject({
    preview: true,
    source: "Google Keyword Planner",
  });
  expect(KeywordResearchService.saveKeywords).not.toHaveBeenCalled();
  await importKeywordPlannerTool.handler({ ...args, preview: false }, context);
  const saved = vi.mocked(KeywordResearchService.saveKeywords).mock
    .calls[0]?.[0];
  expect(saved?.projectId).toBe("project_1");
  expect(saved?.locationCode).toBe(2124);
  expect(saved?.metrics?.[0]?.planner).toBeDefined();
});

it("rejects an import for a different inaccessible project", async () => {
  vi.mocked(ProjectService.getAccessibleProject).mockRejectedValue(
    new Error("Project unavailable"),
  );
  await expect(
    importKeywordPlannerTool.handler(
      { projectId: "other", text: "keyword", preview: false },
      makeToolContext(),
    ),
  ).rejects.toThrow();
});
