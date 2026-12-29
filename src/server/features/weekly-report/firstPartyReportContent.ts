import { sort } from "remeda";
import { GscService } from "@/server/features/gsc/services/GscService";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { resolveDateRange } from "@/server/features/gsc/searchAnalytics";
import {
  previousPeriod,
  sumSearchTotals,
} from "@/server/features/gsc/searchPerformanceReport";
import { loadSavedKeywordPerformance } from "@/server/features/gsc/services/savedKeywordPerformance";
import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import { Ga4OrganicOverviewService } from "@/server/features/ga4/services/Ga4OrganicOverviewService";
import { Ga4ReportingService } from "@/server/features/ga4/services/Ga4ReportingService";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { AuditResultsService } from "@/server/features/audit/services/AuditResultsService";
import { AuditStatus } from "@/shared/audit-status";
import {
  getIsoCountryCode,
  LOCATION_OPTIONS,
} from "@/shared/keyword-locations";
import { countryName, searchConsoleCountryCode } from "@/shared/gsc-countries";

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const REPORT_ROW_LIMIT = 200;

export function weeklyReportAnchor(now: Date) {
  const anchor = new Date(now);
  anchor.setUTCDate(anchor.getUTCDate() - anchor.getUTCDay());
  anchor.setUTCHours(16, 0, 0, 0);
  return anchor;
}

type MetricRow = {
  label: string;
  current: number | null;
  previous: number | null;
  suffix?: string;
  scale?: number;
  decimals?: number;
};
type AuditSummary = Awaited<ReturnType<typeof AuditResultsService.getSummary>>;
type RankingReport = Extract<
  Awaited<ReturnType<typeof loadSavedKeywordPerformance>>,
  { connected: true }
>;

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );
const numeric = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const fmt = (value: number | null, decimals = 0) =>
  value === null
    ? "—"
    : value.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
const signed = (value: number | null, decimals = 0) =>
  value === null ? "—" : (value > 0 ? "+" : "") + fmt(value, decimals);

function renderMetrics(rows: MetricRow[]) {
  return `<table><thead><tr><th>Metric</th><th>This week</th><th>Previous week</th><th>Change</th></tr></thead><tbody>${rows
    .map((row) => {
      const scale = row.scale ?? 1;
      const current = row.current === null ? null : row.current * scale;
      const previous = row.previous === null ? null : row.previous * scale;
      const delta =
        current === null || previous === null ? null : current - previous;
      return `<tr><td>${escape(row.label)}</td><td>${fmt(current, row.decimals)}${current === null ? "" : (row.suffix ?? "")}</td><td>${fmt(previous, row.decimals)}${previous === null ? "" : (row.suffix ?? "")}</td><td>${signed(delta, row.decimals)}${delta === null ? "" : row.scale === 100 ? " pp" : (row.suffix ?? "")}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}

async function searchSection(
  projectId: string,
  anchor: Date,
  scope: "overall" | "generativeAi" = "overall",
) {
  const connection = await GscConnectionRepository.getByProjectId(projectId);
  if (!connection || connection.platform)
    return "<p>Website Search Console is not connected.</p>";
  const range = resolveDateRange({ dateRange: "last_7_days" }, anchor);
  const previous = previousPeriod(range.startDate, range.endDate);
  const load = (dates: typeof range) =>
    GscService.getPerformance({
      projectId,
      ...dates,
      dimensions: ["date"],
      type: "web",
      scope,
      dataState: "final",
      rowLimit: 7,
    });
  const [current, earlier] = await Promise.all([load(range), load(previous)]);
  if (
    current.siteUrl !== connection.siteUrl ||
    earlier.siteUrl !== connection.siteUrl
  )
    throw new Error("Search Console property changed.");
  const a = sumSearchTotals(current.rows);
  const b = sumSearchTotals(earlier.rows);
  const metrics: MetricRow[] = [
    { label: "Clicks", current: a.clicks, previous: b.clicks },
    { label: "Impressions", current: a.impressions, previous: b.impressions },
    {
      label: "Click-through rate",
      current: a.impressions ? a.ctr : null,
      previous: b.impressions ? b.ctr : null,
      scale: 100,
      suffix: "%",
      decimals: 1,
    },
  ];
  if (scope === "overall")
    metrics.push({
      label: "Average position (lower is better)",
      current: a.position > 0 ? a.position : null,
      previous: b.position > 0 ? b.position : null,
      decimals: 1,
    });
  return renderMetrics(metrics);
}

function renderRankings(report: RankingReport, market: string) {
  const rows = report.rows;
  const observed = rows.filter((row) => row.current?.position != null).length;
  const priorObserved = rows.filter(
    (row) => row.previous?.position != null,
  ).length;
  const change = (row: RankingReport["rows"][number]) =>
    row.current?.position != null && row.previous?.position != null
      ? row.previous.position - row.current.position
      : null;
  const improved = rows.filter((row) => (change(row) ?? 0) > 0).length;
  const declined = rows.filter((row) => (change(row) ?? 0) < 0).length;
  const selected = sort(
    rows,
    (a, b) =>
      (b.current?.impressions ?? 0) - (a.current?.impressions ?? 0) ||
      a.keyword.localeCompare(b.keyword),
  ).slice(0, REPORT_ROW_LIMIT);
  return `<p>${rows.length} saved targets · ${escape(market)} · All devices. Observed ${observed} this week, ${priorObserved} previously. ${improved} improved, ${declined} declined among targets observed in both periods. Missing positions mean no reported observation.</p>
  ${report.capped ? "<p>Google capped query results; some observed queries may be missing.</p>" : ""}
  ${rows.length > REPORT_ROW_LIMIT ? `<p>Showing ${REPORT_ROW_LIMIT} highest-impression targets; totals include all saved keywords.</p>` : ""}
  <table><thead><tr><th>Target keyword</th><th>This week</th><th>Previous</th><th>Position gain</th><th>Impressions</th><th>Previous impressions</th></tr></thead><tbody>${selected.map((row) => `<tr><td>${escape(row.keyword)}</td><td>${fmt(row.current?.position ?? null, 1)}</td><td>${fmt(row.previous?.position ?? null, 1)}</td><td>${signed(change(row), 1)}</td><td>${fmt(row.current?.impressions ?? null)}</td><td>${fmt(row.previous?.impressions ?? null)}</td></tr>`).join("")}</tbody></table>`;
}

async function rankingSection(
  projectId: string,
  locationCode: number,
  anchor: Date,
) {
  const knownLocation = LOCATION_OPTIONS.find(
    (option) => option.code === locationCode,
  );
  const country = knownLocation
    ? searchConsoleCountryCode(getIsoCountryCode(locationCode))
    : undefined;
  const report = await loadSavedKeywordPerformance(
    { projectId, dateRange: "last_7_days", country },
    anchor,
  );
  return report.connected
    ? renderRankings(report, country ? countryName(country) : "All countries")
    : "<p>Search Console is not connected.</p>";
}

async function analyticsSection(projectId: string, anchor: Date) {
  if (!(await Ga4ConnectionRepository.getByProjectId(projectId)))
    return "<p>Google Analytics is not connected.</p>";
  const range = resolveDateRange({ dateRange: "last_7_days" }, anchor);
  const [result, acquisition] = await Promise.all([
    Ga4OrganicOverviewService.getOrganicOverview(
      { projectId, ...range },
      { now: anchor },
    ),
    Ga4ReportingService.runReport(
      {
        projectId,
        ...range,
        kind: "traffic_acquisition",
        channel: "all",
        comparePreviousPeriod: true,
      },
      { now: anchor },
    ),
  ]);
  const comparison = acquisition.comparison;
  const reliable =
    comparison?.coverage.complete === true &&
    !comparison.reportMetadata.hasLimitedData;
  const channels = comparison?.rows ?? [];
  const organic = channels.find(
    (row) => row.dimensions.sessionDefaultChannelGroup === "Organic Search",
  );
  // A missing organic channel is a measured zero only if the complete,
  // unrestricted acquisition report contains traffic for that date range.
  const noOrganic = (side: "current" | "previous") =>
    reliable &&
    (comparison?.coverage[side].fetchedRowCount ?? 0) > 0 &&
    organic?.metrics.sessions?.[side] == null;
  const metric = (
    key: string,
    label: string,
    extra: Partial<MetricRow> = {},
  ) => ({
    label,
    current:
      numeric(result.current?.[key]) ??
      (result.current === null &&
      noOrganic("current") &&
      key !== "engagementRate"
        ? 0
        : null),
    previous:
      numeric(result.previous?.[key]) ??
      (result.previous === null &&
      noOrganic("previous") &&
      key !== "engagementRate"
        ? 0
        : null),
    ...extra,
  });
  const count = (
    row: (typeof channels)[number],
    side: "current" | "previous",
  ) =>
    numeric(row.metrics.sessions?.[side]) ??
    (reliable && (comparison?.coverage[side].fetchedRowCount ?? 0) > 0
      ? 0
      : null);
  const channelRows = channels.map((row) => ({
    label: String(row.dimensions.sessionDefaultChannelGroup ?? "Unknown"),
    current: count(row, "current"),
    previous: count(row, "previous"),
  }));
  const total = (side: "current" | "previous") =>
    reliable && (comparison?.coverage[side].fetchedRowCount ?? 0) > 0
      ? channelRows.reduce((sum, row) => sum + (row[side] ?? 0), 0)
      : null;
  return (
    `<p>Organic Search sessions and key events, all markets, from the connected GA4 property. ${result.reportMetadata.hasLimitedData ? "Google reports limited organic data for this period." : ""}${noOrganic("current") ? " No Organic Search channel activity was reported this week." : ""}</p>` +
    renderMetrics([
      metric("sessions", "Sessions"),
      metric("activeUsers", "Active users"),
      metric("engagedSessions", "Engaged sessions"),
      metric("engagementRate", "Engagement rate", {
        scale: 100,
        suffix: "%",
        decimals: 1,
      }),
      metric("keyEvents", "Key events"),
      metric("transactions", "Transactions"),
    ]) +
    `<h3>Traffic acquisition · sessions by channel</h3>${!reliable ? "<p>Channel totals may be incomplete or restricted.</p>" : ""}` +
    renderMetrics([
      {
        label: "All recorded sessions",
        current: total("current"),
        previous: total("previous"),
      },
      ...channelRows,
    ])
  );
}

function auditScore(
  audit: AuditSummary | null,
  key: "performanceScore" | "seoScore" | "accessibilityScore",
) {
  const scores =
    audit?.lighthouse.flatMap((row) =>
      !row.errorMessage && row[key] !== null ? [row[key]] : [],
    ) ?? [];
  return scores.length
    ? scores.reduce((a, b) => a + b, 0) / scores.length
    : null;
}

function renderAudit(
  current: AuditSummary | null,
  previous: AuditSummary | null,
) {
  const amount = (audit: AuditSummary | null, severity: string) =>
    audit
      ? audit.issueGroups
          .filter((row) => row.severity === severity)
          .reduce((sum, row) => sum + row.count, 0)
      : null;
  const count = (audit: AuditSummary | null) =>
    audit
      ? audit.lighthouse.filter(
          (row) => !row.errorMessage && row.performanceScore != null,
        ).length
      : null;
  const label = (audit: AuditSummary | null) =>
    audit?.audit.completedAt?.slice(0, 16).replace("T", " ") + " UTC";
  return (
    `<p>Latest completed audit in each seven-day audit window. ${current ? "Current: " + escape(label(current)) + "." : "No completed audit this week."} ${previous ? "Previous: " + escape(label(previous)) + "." : "No completed audit in the previous week yet; this is the baseline."}</p>` +
    renderMetrics([
      {
        label: "Pages crawled",
        current: current?.pageCount ?? null,
        previous: previous?.pageCount ?? null,
      },
      {
        label: "Total issues",
        current: current?.issueCount ?? null,
        previous: previous?.issueCount ?? null,
      },
      ...["critical", "warning", "info"].map((severity) => ({
        label:
          severity === "info"
            ? "Notices"
            : severity[0].toUpperCase() + severity.slice(1),
        current: amount(current, severity),
        previous: amount(previous, severity),
      })),
      {
        label: "Average response (ms)",
        current: current?.averageResponseMs ?? null,
        previous: previous?.averageResponseMs ?? null,
      },
      {
        label: "Successful Lighthouse checks",
        current: count(current),
        previous: count(previous),
      },
      {
        label: "Performance",
        current: auditScore(current, "performanceScore"),
        previous: auditScore(previous, "performanceScore"),
      },
      {
        label: "Accessibility",
        current: auditScore(current, "accessibilityScore"),
        previous: auditScore(previous, "accessibilityScore"),
      },
      {
        label: "SEO",
        current: auditScore(current, "seoScore"),
        previous: auditScore(previous, "seoScore"),
      },
    ]) +
    "<p>Lighthouse averages are based on successfully sampled HTML pages and can vary with crawl coverage.</p>"
  );
}

async function auditSection(projectId: string, anchor: Date, now: Date) {
  const audits = await AuditRepository.getAuditsByProject(projectId);
  const cutoff = Math.min(anchor.getTime(), now.getTime());
  const midpoint = anchor.getTime() - WEEK_MS;
  const floor = midpoint - WEEK_MS;
  const completed = sort(
    audits.filter(
      (row) => row.status === AuditStatus.Completed && row.completedAt != null,
    ),
    (a, b) => Date.parse(b.completedAt ?? "") - Date.parse(a.completedAt ?? ""),
  );
  const inRange = (start: number, end: number) =>
    completed.find(
      (row) =>
        Date.parse(row.completedAt ?? "") > start &&
        Date.parse(row.completedAt ?? "") <= end,
    );
  const load = (row: (typeof audits)[number] | undefined) =>
    row ? AuditResultsService.getSummary(row.id, projectId) : null;
  const [current, previous] = await Promise.all([
    load(inRange(midpoint, cutoff)),
    load(inRange(floor, midpoint)),
  ]);
  return renderAudit(current, previous);
}

export async function buildFirstPartyWeeklyReport(
  project: { id: string; name: string; locationCode: number },
  anchor: Date,
  now: Date,
) {
  const range = resolveDateRange({ dateRange: "last_7_days" }, anchor);
  const previous = previousPeriod(range.startDate, range.endDate);
  const [search, ranks, analytics, audit, aiSearch] = await Promise.all([
    searchSection(project.id, anchor),
    rankingSection(project.id, project.locationCode, anchor),
    analyticsSection(project.id, anchor),
    auditSection(project.id, anchor, now),
    searchSection(project.id, anchor, "generativeAi").catch(
      () =>
        "<p>Google AI search performance unavailable for this report. Other weekly metrics remain available.</p>",
    ),
  ]);
  const title = `Weekly SEO report — ${anchor.toISOString().slice(0, 10)}`;
  const summary = `Weekly Search Console, saved keyword rankings, GA4 organic traffic, Google AI search and site audit comparison for ${range.startDate}–${range.endDate}.`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>body{font:15px/1.6 system-ui,sans-serif;margin:0 auto;padding:36px 24px;color:#182230;max-width:1050px;background:#fff}h1{font-size:32px;line-height:1.15;margin-bottom:10px}h2{font-size:21px;margin:34px 0 10px}p{margin:10px 0;color:#475467}.verdict{background:#ecfdf3;padding:18px;border:1px solid #abefc6;border-radius:8px;color:#14532d}.dates{font-size:14px}table{width:100%;border-collapse:collapse;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}th,td{padding:8px 10px;text-align:right;border-bottom:1px solid #e4e7ec}th{background:#f4f6f8;font-size:12px;color:#344054}th:first-child,td:first-child{text-align:left}tbody tr:nth-child(even){background:#fafbfc}footer{border-top:1px solid #e4e7ec;margin-top:26px;padding-top:12px;font-size:12px;color:#64748b}@media(max-width:650px){body{padding:16px}table{font-size:12px}th,td{padding:5px}}@media print{h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body><h1>${escape(project.name)} · Weekly SEO report</h1><p class="dates">${range.startDate} – ${range.endDate} compared with ${previous.startDate} – ${previous.endDate}</p><div class="verdict">Weekly first-party performance snapshot. The tables compare the same seven finalized search dates, saved query observations, organic analytics and the latest completed site audits in adjacent audit weeks.</div><h2>Google Search Console</h2><p>All countries and devices · Google web search</p>${search}<h2>AI Visibility · Google</h2><p>Google generative AI web features only; no prompt-level citations or AI position are reported.</p>${aiSearch}<h2>Google Analytics</h2>${analytics}<h2>Site audit &amp; PageSpeed</h2>${audit}<h2>Target keyword rankings</h2>${ranks}<footer>Generated ${escape(now.toISOString())} · Search dates end three days before the Sunday reporting date to allow for Google's data lag. Audit windows use completion times. Improvements in rankings use previous position minus current position. Dashes denote unavailable observations.</footer></body></html>`;
  return { title, summary, html };
}
