import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  gsc: vi.fn(),
  bing: vi.fn(),
  keywords: vi.fn(),
  analytics: vi.fn(),
  acquisition: vi.fn(),
  audits: vi.fn(),
  auditSummary: vi.fn(),
}));
vi.mock("@/server/features/bing/bingWebmaster", () => ({
  getBingDomainPerformance: mocks.bing,
}));
vi.mock("@/server/features/gsc/services/GscService", () => ({
  GscService: { getPerformance: mocks.gsc },
}));
vi.mock("@/server/features/gsc/repositories/GscConnectionRepository", () => ({
  GscConnectionRepository: {
    getByProjectId: async () => ({ siteUrl: "sc-domain:example.com" }),
  },
}));
vi.mock("@/server/features/gsc/services/savedKeywordPerformance", () => ({
  loadSavedKeywordPerformance: mocks.keywords,
}));
vi.mock("@/server/features/ga4/repositories/Ga4ConnectionRepository", () => ({
  Ga4ConnectionRepository: {
    getByProjectId: async () => ({ propertyId: "123" }),
  },
}));
vi.mock("@/server/features/ga4/services/Ga4OrganicOverviewService", () => ({
  Ga4OrganicOverviewService: { getOrganicOverview: mocks.analytics },
}));
vi.mock("@/server/features/ga4/services/Ga4ReportingService", () => ({
  Ga4ReportingService: { runReport: mocks.acquisition },
}));
vi.mock("@/server/features/audit/repositories/AuditRepository", () => ({
  AuditRepository: { getAuditsByProject: mocks.audits },
}));
vi.mock("@/server/features/audit/services/AuditResultsService", () => ({
  AuditResultsService: { getSummary: mocks.auditSummary },
}));

import {
  buildFirstPartyWeeklyReport,
  weeklyReportAnchor,
} from "./firstPartyReportContent";

describe("first-party weekly report", () => {
  it("uses a Sunday anchor, final seven-day windows, observed ranking changes and a missing prior audit", async () => {
    const now = new Date("2026-12-27T14:30:00Z");
    const anchor = weeklyReportAnchor(now);
    expect(anchor.toISOString()).toBe("2026-12-27T16:00:00.000Z");
    expect(weeklyReportAnchor(new Date("2026-12-30T12:00:00Z"))).toEqual(
      anchor,
    );
    mocks.bing.mockResolvedValue({
      status: "connected",
      siteUrl: "https://example.com/",
      current: { clicks: 2, impressions: 20, ctr: 0.1, reportedDays: 7 },
      previous: null,
    });
    mocks.gsc.mockResolvedValue({
      siteUrl: "sc-domain:example.com",
      rows: [{ clicks: 3, impressions: 20, position: 10 }],
    });
    mocks.keywords.mockResolvedValue({
      connected: true,
      capped: false,
      rows: [
        {
          keyword: "<test>",
          current: { position: 10, impressions: 20 },
          previous: { position: 15, impressions: 15 },
        },
        { keyword: "unknown", current: null, previous: null },
      ],
    });
    mocks.acquisition.mockResolvedValue({
      comparison: {
        coverage: {
          complete: true,
          current: { fetchedRowCount: 1 },
          previous: { fetchedRowCount: 2 },
        },
        reportMetadata: { hasLimitedData: false },
        rows: [
          {
            dimensions: { sessionDefaultChannelGroup: "Direct" },
            metrics: { sessions: { current: 14, previous: 10 } },
          },
          {
            dimensions: { sessionDefaultChannelGroup: "Organic Search" },
            metrics: { sessions: { current: null, previous: 5 } },
          },
        ],
      },
    });
    mocks.analytics.mockResolvedValue({
      current: null,
      previous: { sessions: 5 },
      reportMetadata: { hasLimitedData: false },
    });
    mocks.audits.mockResolvedValue([
      {
        id: "latest",
        status: "completed",
        completedAt: "2026-12-27T14:00:00Z",
      },
    ]);
    mocks.auditSummary.mockResolvedValue({
      audit: { completedAt: "2026-12-27T14:00:00Z" },
      pageCount: 45,
      issueCount: 33,
      issueGroups: [],
      lighthouse: [],
      averageResponseMs: 235,
    });
    const report = await buildFirstPartyWeeklyReport(
      { id: "p", name: "Example", locationCode: 2124 },
      anchor,
      now,
    );
    expect(report.title).toBe("Weekly SEO report — 2026-12-27");
    expect(mocks.gsc).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: "2026-12-18",
        endDate: "2026-12-24",
        dataState: "final",
      }),
    );
    expect(mocks.gsc).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: "2026-12-11",
        endDate: "2026-12-17",
      }),
    );
    expect(mocks.keywords).toHaveBeenCalledWith(
      { projectId: "p", dateRange: "last_7_days", country: "can" },
      anchor,
    );
    expect(mocks.analytics).toHaveBeenCalledWith(
      { projectId: "p", startDate: "2026-12-18", endDate: "2026-12-24" },
      { now: anchor },
    );
    expect(mocks.gsc).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "generativeAi",
        startDate: "2026-12-18",
        endDate: "2026-12-24",
      }),
    );
    expect(mocks.gsc).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "generativeAi",
        startDate: "2026-12-11",
        endDate: "2026-12-17",
      }),
    );
    expect(report.html).toContain("AI Visibility · Google");
    expect(report.html).toContain("Bing Webmaster Tools");
    expect(report.html).toContain("<td>Days returned</td><td>7</td><td>—</td>");
    expect(mocks.bing).toHaveBeenCalledWith(
      "p",
      { startDate: "2026-12-18", endDate: "2026-12-24" },
      { startDate: "2026-12-11", endDate: "2026-12-17" },
    );
    expect(report.html).toContain("&lt;test&gt;");
    expect(report.html).toContain("1 improved, 0 declined");
    expect(report.html).toContain(
      "No Organic Search channel activity was reported this week.",
    );
    expect(report.html).toContain(
      "<td>Sessions</td><td>0</td><td>5</td><td>-5</td>",
    );
    expect(report.html).toContain(
      "No completed audit in the previous week yet",
    );
    expect(report.html).toContain("<td>45</td><td>—</td>");
  });
});
