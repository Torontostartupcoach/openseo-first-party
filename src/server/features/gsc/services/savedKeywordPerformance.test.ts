import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadSavedKeywordPerformance } from "./savedKeywordPerformance";

const mocks = vi.hoisted(() => ({
  getPerformance: vi.fn(),
  exportSavedKeywords: vi.fn(),
}));
vi.mock("@/server/features/gsc/services/GscService", () => ({
  GscService: { getPerformance: mocks.getPerformance },
}));
vi.mock("@/server/features/keywords/services/KeywordResearchService", () => ({
  KeywordResearchService: { exportSavedKeywords: mocks.exportSavedKeywords },
}));
vi.mock("@/server/features/gsc/services/searchPerformance", () => ({
  withGscConnection: async (load: () => Promise<object>) => ({
    connected: true,
    ...(await load()),
  }),
}));

beforeEach(() => {
  mocks.exportSavedKeywords.mockResolvedValue({
    rows: [
      {
        id: "a",
        keyword: "SEO audit",
        searchVolume: 400,
        locationCode: 2124,
        languageCode: "en",
        planner: {},
      },
      {
        id: "b",
        keyword: "unreported",
        searchVolume: 100,
        locationCode: 2124,
        languageCode: "en",
      },
    ],
  });
});

describe("saved keyword performance", () => {
  it("joins property-level observations with saved demand; preserves fractional and missing positions", async () => {
    mocks.getPerformance
      .mockResolvedValueOnce({
        siteUrl: "sc-domain:example.com",
        rows: [
          {
            keys: ["seo audit"],
            clicks: 4,
            impressions: 20,
            ctr: 0.2,
            position: 8.7,
          },
        ],
      })
      .mockResolvedValueOnce({
        siteUrl: "sc-domain:example.com",
        rows: [
          {
            keys: ["seo audit"],
            clicks: 2,
            impressions: 10,
            ctr: 0.2,
            position: 12.5,
          },
        ],
      });
    const result = await loadSavedKeywordPerformance({
      projectId: "project",
      dateRange: "last_28_days",
      country: "can",
      device: "MOBILE",
    });
    expect(result).toMatchObject({
      connected: true,
      rows: [
        {
          keyword: "SEO audit",
          searchVolume: 400,
          current: { position: 8.7 },
          previous: { position: 12.5 },
        },
        { keyword: "unreported", current: null, previous: null },
      ],
    });
    expect(mocks.getPerformance).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "project",
        dimensions: ["query"],
        dataState: "final",
        filters: [
          { dimension: "device", operator: "equals", expression: "MOBILE" },
          { dimension: "country", operator: "equals", expression: "can" },
        ],
      }),
    );
    expect(mocks.getPerformance).toHaveBeenCalledTimes(2);
  });
});
