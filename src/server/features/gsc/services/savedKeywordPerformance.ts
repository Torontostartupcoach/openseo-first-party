import { GscService } from "@/server/features/gsc/services/GscService";
import {
  GSC_API_MAX_ROW_LIMIT,
  resolveDateRange,
  type GscPerformanceFilter,
} from "@/server/features/gsc/searchAnalytics";
import { previousPeriod } from "@/server/features/gsc/searchPerformanceReport";
import { withGscConnection } from "@/server/features/gsc/services/searchPerformance";
import { KeywordResearchService } from "@/server/features/keywords/services/KeywordResearchService";
import { normalizeKeyword } from "@/shared/keyword-text";
import type { GscSearchAnalyticsRow } from "@/server/lib/gscClient";

function indexObservations(rows: GscSearchAnalyticsRow[]) {
  return new Map(
    rows.flatMap((row) => {
      const query = row.keys?.[0];
      if (!query) return [];
      return [
        [
          normalizeKeyword(query),
          {
            clicks: row.clicks,
            impressions: row.impressions,
            ctr: row.ctr,
            position:
              row.impressions > 0 &&
              row.position !== undefined &&
              Number.isFinite(row.position) &&
              row.position >= 1
                ? row.position
                : null,
          },
        ] as const,
      ];
    }),
  );
}

export async function loadSavedKeywordPerformance(
  input: {
    projectId: string;
    dateRange: "last_7_days" | "last_28_days" | "last_3_months";
    device?: "DESKTOP" | "MOBILE" | "TABLET";
    country?: string;
  },
  asOf = new Date(),
) {
  const period = resolveDateRange({ dateRange: input.dateRange }, asOf);
  const previous = previousPeriod(period.startDate, period.endDate);
  const filters: GscPerformanceFilter[] = [];
  if (input.device)
    filters.push({
      dimension: "device",
      operator: "equals",
      expression: input.device,
    });
  if (input.country)
    filters.push({
      dimension: "country",
      operator: "equals",
      expression: input.country.toLowerCase(),
    });

  return withGscConnection(async () => {
    const saved = await KeywordResearchService.exportSavedKeywords({
      projectId: input.projectId,
      sort: "keyword",
      order: "asc",
    });
    const load = (range: typeof period) =>
      GscService.getPerformance({
        projectId: input.projectId,
        ...range,
        dimensions: ["query"],
        type: "web",
        dataState: "final",
        rowLimit: GSC_API_MAX_ROW_LIMIT,
        filters,
      });
    const [current, earlier] = await Promise.all([
      load(period),
      load(previous),
    ]);
    if (current.siteUrl !== earlier.siteUrl)
      throw new Error(
        "Search Console property changed while loading. Refresh to try again.",
      );
    const now = indexObservations(current.rows);
    const before = indexObservations(earlier.rows);
    return {
      siteUrl: current.siteUrl,
      period,
      previous,
      capped:
        current.rows.length === GSC_API_MAX_ROW_LIMIT ||
        earlier.rows.length === GSC_API_MAX_ROW_LIMIT,
      rows: saved.rows.map((row) => ({
        id: row.id,
        keyword: row.keyword,
        searchVolume: row.searchVolume,
        volumeRange: row.planner?.volumeRange ?? null,
        locationCode: row.locationCode,
        languageCode: row.languageCode,
        planner: Boolean(row.planner),
        current: now.get(normalizeKeyword(row.keyword)) ?? null,
        previous: before.get(normalizeKeyword(row.keyword)) ?? null,
      })),
    };
  });
}
