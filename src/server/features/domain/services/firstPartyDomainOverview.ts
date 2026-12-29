import { sort } from "remeda";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { GscService } from "@/server/features/gsc/services/GscService";
import { resolveDateRange } from "@/server/features/gsc/searchAnalytics";
import {
  previousPeriod,
  sumSearchTotals,
} from "@/server/features/gsc/searchPerformanceReport";
import { loadSavedKeywordPerformance } from "@/server/features/gsc/services/savedKeywordPerformance";
import { Ga4OrganicOverviewService } from "@/server/features/ga4/services/Ga4OrganicOverviewService";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { AuditResultsService } from "@/server/features/audit/services/AuditResultsService";
import { AuditStatus } from "@/shared/audit-status";
import { getBingDomainPerformance } from "@/server/features/bing/bingWebmaster";
import type { SearchPerformanceDateRange } from "@/types/schemas/search-performance";

async function optional<T>(load: () => Promise<T>) {
  try {
    return await load();
  } catch {
    return null;
  }
}

export async function loadFirstPartyDomainOverview(
  projectId: string,
  dateRange: SearchPerformanceDateRange = "last_28_days",
  now = new Date(),
) {
  const range = resolveDateRange({ dateRange }, now);
  const previous = previousPeriod(range.startDate, range.endDate);
  const connection = await GscConnectionRepository.getByProjectId(projectId);
  const google = optional(async () => {
    if (!connection || connection.platform) return null;
    const request = {
      projectId,
      type: "web" as const,
      dataState: "final" as const,
    };
    const [current, earlier, pages] = await Promise.all([
      GscService.getPerformance({
        ...request,
        ...range,
        dimensions: ["date"],
        rowLimit: 120,
      }),
      GscService.getPerformance({
        ...request,
        ...previous,
        dimensions: ["date"],
        rowLimit: 120,
      }),
      GscService.getPerformance({
        ...request,
        ...range,
        dimensions: ["page"],
        rowLimit: 10,
      }),
    ]);
    if (
      [current, earlier, pages].some(
        (result) => result.siteUrl !== connection.siteUrl,
      )
    )
      return null;
    return {
      siteUrl: connection.siteUrl,
      current: sumSearchTotals(current.rows),
      previous: sumSearchTotals(earlier.rows),
      topPages: pages.rows.map((row) => ({
        url: row.keys?.[0] ?? "",
        clicks: row.clicks,
        impressions: row.impressions,
        position: row.position ?? null,
      })),
    };
  });
  const analytics = optional(async () => {
    const report = await Ga4OrganicOverviewService.getOrganicOverview(
      { projectId, ...range },
      { now },
    );
    return {
      current: report.current,
      previous: report.previous,
      limited: report.reportMetadata.hasLimitedData,
    };
  });
  const keywords = optional(async () => {
    const report = await loadSavedKeywordPerformance(
      { projectId, dateRange },
      now,
    );
    if (!report.connected) return null;
    const observed = report.rows.filter((row) => row.current?.position != null);
    const earlier = report.rows.filter((row) => row.previous?.position != null);
    return {
      saved: report.rows.length,
      planner: report.rows.filter((row) => row.planner).length,
      observed: observed.length,
      previouslyObserved: earlier.length,
      capped: report.capped,
      top: sort(
        observed,
        (a, b) => (b.current?.impressions ?? 0) - (a.current?.impressions ?? 0),
      )
        .slice(0, 10)
        .map((row) => ({
          id: row.id,
          keyword: row.keyword,
          volumeRange: row.volumeRange,
          position: row.current?.position ?? null,
          previousPosition: row.previous?.position ?? null,
          impressions: row.current?.impressions ?? 0,
        })),
    };
  });
  const audit = optional(async () => {
    const audits = await AuditRepository.getAuditsByProject(projectId);
    const latest = audits.find(
      (row) => row.status === AuditStatus.Completed && row.completedAt,
    );
    if (!latest) return null;
    const result = await AuditResultsService.getSummary(latest.id, projectId);
    return {
      id: latest.id,
      completedAt: latest.completedAt,
      pages: result.pageCount,
      issueCount: result.issueCount,
      lighthouseChecks: result.lighthouse.filter(
        (row) => !row.errorMessage && row.performanceScore != null,
      ).length,
    };
  });
  const [search, ga4, saved, latest, bing] = await Promise.all([
    google,
    analytics,
    keywords,
    audit,
    getBingDomainPerformance(projectId, range, previous).catch(() => ({
      status: "unavailable" as const,
    })),
  ]);
  return {
    range,
    previous,
    google: search,
    analytics: ga4,
    keywords: saved,
    audit: latest,
    bing,
    coverage:
      "Only verified project data; no estimated competitor traffic or comprehensive rankings. Bing covers all reported search verticals.",
  };
}
