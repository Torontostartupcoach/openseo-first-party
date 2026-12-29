import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  PageFrame,
  PageHead,
  Panel,
  PanelHead,
  SectionMessage,
} from "@/client/components/optic";
import { Performance } from "@/client/features/search-performance/Performance";
import { getSearchPerformanceReport } from "@/serverFunctions/searchPerformance";
import type { SearchPerformanceDateRange } from "@/types/schemas/search-performance";

export function FirstPartyAiVisibilityPage({
  projectId,
}: {
  projectId: string;
}) {
  const [range, setRange] =
    useState<SearchPerformanceDateRange>("last_28_days");
  const report = useQuery({
    queryKey: ["firstPartyAiVisibility", projectId, range],
    queryFn: () =>
      getSearchPerformanceReport({
        data: {
          projectId,
          searchType: "web",
          searchScope: "generativeAi",
          dateRange: range,
        },
      }),
  });
  const data = report.data;
  return (
    <div className="o-area-search-performance sp-root">
      <PageFrame
        head={
          <PageHead
            title="AI Visibility"
            description="Measure actual AI search exposure from your connected webmaster data."
          />
        }
      >
        <Panel className="sp-summary">
          <PanelHead
            title="Google AI search"
            actions={
              <label className="flex items-center gap-2 text-sm">
                Period
                <select
                  className="o-btn o-btn-secondary"
                  value={range}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (
                      value === "last_7_days" ||
                      value === "last_28_days" ||
                      value === "last_3_months"
                    )
                      setRange(value);
                  }}
                >
                  <option value="last_7_days">Last 7 days</option>
                  <option value="last_28_days">Last 28 days</option>
                  <option value="last_3_months">Last 3 months</option>
                </select>
              </label>
            }
          />
          {report.isPending ? (
            <SectionMessage title="Loading Google AI search performance" />
          ) : report.isError ? (
            <SectionMessage
              tone="bad"
              title="Google AI search unavailable"
              actions={
                <button
                  className="o-btn o-btn-secondary"
                  onClick={() => void report.refetch()}
                >
                  Retry
                </button>
              }
            >
              The report could not be fetched. Check your connection or try
              again.
            </SectionMessage>
          ) : !data?.connected ? (
            <SectionMessage
              title="Connect Search Console"
              actions={
                <Link
                  className="o-btn o-btn-primary"
                  to="/p/$projectId/settings/integrations"
                  params={{ projectId }}
                >
                  Connect Google
                </Link>
              }
            >
              A verified Google property is required.
            </SectionMessage>
          ) : (
            <>
              <div className="px-4 py-2 text-sm">
                {data.range.startDate} – {data.range.endDate} compared with{" "}
                {data.range.prevStartDate} – {data.range.prevEndDate}
              </div>
              <Performance
                totals={data.totals}
                prevTotals={data.prevTotals}
                trend={data.trend}
                prevTrend={data.prevTrend}
                showPosition={false}
                initialMetrics={["impressions", "clicks"]}
              />
              {data.totals.impressions === 0 && (
                <SectionMessage
                  title="No AI impressions reported in this period"
                  compact
                >
                  Google returned no recorded exposure for this period. This is
                  limited to your connected property and Google’s AI features.
                </SectionMessage>
              )}
              <div className="px-4 py-3">
                <Link
                  className="o-btn o-btn-secondary"
                  to="/p/$projectId/search-performance"
                  params={{ projectId }}
                  search={{ scope: "generativeAi", tab: "pages", range }}
                >
                  Explore AI pages, countries and devices
                </Link>
              </div>
            </>
          )}
        </Panel>
        <Panel className="mt-4">
          <PanelHead title="Bing & Microsoft Copilot" />
          <SectionMessage
            title="Bing Webmaster Tools"
            actions={
              <a
                className="o-btn o-btn-secondary"
                href="https://www.bing.com/webmasters/"
                target="_blank"
                rel="noreferrer"
              >
                Open Bing Webmaster Tools
              </a>
            }
          >
            Bing reports citations and cited pages. Verify your site and export
            its AI Performance report. Automated citation collection requires a
            supported data source.
          </SectionMessage>
        </Panel>
        <Panel className="mt-4">
          <PanelHead title="About these measurements" />
          <SectionMessage title="First-party evidence">
            Google reports AI feature impressions, clicks and click-through
            rate. It does not provide AI prompts, individual answer citations or
            average AI ranking. Use captured answers for prompt-specific
            tracking.
          </SectionMessage>
        </Panel>
      </PageFrame>
    </div>
  );
}
