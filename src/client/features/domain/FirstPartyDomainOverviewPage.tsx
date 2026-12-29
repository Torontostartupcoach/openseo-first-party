import { BingDomainPanel } from "./BingDomainPanel";
import { fmt, Metric, Metrics } from "./FirstPartyDomainMetrics";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  PageFrame,
  PageHead,
  Panel,
  PanelHead,
  SectionMessage,
} from "@/client/components/optic";
import { getFirstPartyDomainOverview } from "@/serverFunctions/domain";
import type { SearchPerformanceDateRange } from "@/types/schemas/search-performance";

export function FirstPartyDomainOverviewPage({
  projectId,
}: {
  projectId: string;
}) {
  const [range, setRange] =
    useState<SearchPerformanceDateRange>("last_28_days");
  const query = useQuery({
    queryKey: ["firstPartyDomainOverview", projectId, range],
    queryFn: () =>
      getFirstPartyDomainOverview({ data: { projectId, dateRange: range } }),
  });
  const data = query.data;
  const g = data?.google;
  const a = data?.analytics;
  const k = data?.keywords;
  const audit = data?.audit;
  return (
    <PageFrame
      head={
        <PageHead
          title="Domain Overview"
          description="Observed search, traffic, saved keywords and technical health for your verified project."
          actions={
            <label className="flex items-center gap-2 text-sm">
              Period{" "}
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
      }
    >
      {query.isPending ? (
        <Panel>
          <SectionMessage title="Loading first-party domain performance" />
        </Panel>
      ) : query.isError || !data ? (
        <Panel>
          <SectionMessage
            tone="bad"
            title="Domain overview unavailable"
            actions={
              <button
                className="o-btn o-btn-secondary"
                onClick={() => void query.refetch()}
              >
                Retry
              </button>
            }
          >
            Try again shortly.
          </SectionMessage>
        </Panel>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {data.range.startDate} – {data.range.endDate} compared with{" "}
            {data.previous.startDate} – {data.previous.endDate}
          </p>
          <Panel>
            <PanelHead
              title="Google Search Console"
              actions={
                <Link
                  className="o-btn o-btn-secondary"
                  to="/p/$projectId/search-performance"
                  params={{ projectId }}
                >
                  Search performance
                </Link>
              }
            />
            {g ? (
              <>
                <p className="px-4 text-sm text-muted-foreground">
                  {g.siteUrl} · Google web search
                </p>
                <Metrics>
                  <Metric
                    label="Clicks"
                    value={fmt(g.current.clicks)}
                    previous={fmt(g.previous.clicks)}
                  />
                  <Metric
                    label="Impressions"
                    value={fmt(g.current.impressions)}
                    previous={fmt(g.previous.impressions)}
                  />
                  <Metric
                    label="CTR"
                    value={
                      g.current.impressions
                        ? `${fmt(g.current.ctr * 100, 2)}%`
                        : "—"
                    }
                    previous={
                      g.previous.impressions
                        ? `${fmt(g.previous.ctr * 100, 2)}%`
                        : "—"
                    }
                  />
                  <Metric
                    label="Average position"
                    value={
                      g.current.position > 0 ? fmt(g.current.position, 1) : "—"
                    }
                    previous={
                      g.previous.position > 0
                        ? fmt(g.previous.position, 1)
                        : "—"
                    }
                  />
                </Metrics>
              </>
            ) : (
              <SectionMessage
                title="Google search data unavailable"
                actions={
                  <Link
                    className="o-btn o-btn-secondary"
                    to="/p/$projectId/settings/integrations"
                    params={{ projectId }}
                  >
                    Manage connection
                  </Link>
                }
              />
            )}
          </Panel>
          <BingDomainPanel bing={data.bing} />
          <Panel>
            <PanelHead title="Google Analytics · Organic search" />
            {a ? (
              <>
                <Metrics>
                  <Metric
                    label="Sessions"
                    value={fmt(a.current?.sessions)}
                    previous={fmt(a.previous?.sessions)}
                  />
                  <Metric
                    label="Active users"
                    value={fmt(a.current?.activeUsers)}
                    previous={fmt(a.previous?.activeUsers)}
                  />
                  <Metric
                    label="Engaged sessions"
                    value={fmt(a.current?.engagedSessions)}
                    previous={fmt(a.previous?.engagedSessions)}
                  />
                  <Metric
                    label="Key events"
                    value={fmt(a.current?.keyEvents)}
                    previous={fmt(a.previous?.keyEvents)}
                  />
                </Metrics>
                {a.limited && (
                  <p className="px-4 pb-3 text-sm text-muted-foreground">
                    Google reported limited data.
                  </p>
                )}
              </>
            ) : (
              <SectionMessage title="Organic analytics unavailable" />
            )}
          </Panel>
          <Panel>
            <PanelHead
              title="Target keywords"
              actions={
                <Link
                  className="o-btn o-btn-secondary"
                  to="/p/$projectId/rank-tracking"
                  params={{ projectId }}
                >
                  Rank tracking
                </Link>
              }
            />
            {k ? (
              <>
                <Metrics>
                  <Metric label="Saved targets" value={fmt(k.saved)} />
                  <Metric label="Planner imports" value={fmt(k.planner)} />
                  <Metric
                    label="Observed rankings"
                    value={fmt(k.observed)}
                    previous={fmt(k.previouslyObserved)}
                  />
                </Metrics>
                {k.capped && (
                  <p className="px-4 text-sm">
                    Google's query response reached its cap.
                  </p>
                )}
                <div className="overflow-x-auto p-4">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left">
                        <th>Keyword</th>
                        <th>Planner volume</th>
                        <th>Position</th>
                        <th>Previous</th>
                        <th>Impressions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {k.top.map((row) => (
                        <tr className="border-t" key={row.id}>
                          <td className="py-2">{row.keyword}</td>
                          <td>
                            {row.volumeRange
                              ? `${fmt(row.volumeRange.min)}–${fmt(row.volumeRange.max)}`
                              : "—"}
                          </td>
                          <td>{fmt(row.position, 1)}</td>
                          <td>{fmt(row.previousPosition, 1)}</td>
                          <td>{fmt(row.impressions)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <SectionMessage title="Keyword observations unavailable" />
            )}
          </Panel>
          <Panel>
            <PanelHead title="Top Google landing pages" />
            {g?.topPages.length ? (
              <div className="overflow-x-auto p-4">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left">
                      <th>Page</th>
                      <th>Clicks</th>
                      <th>Impressions</th>
                      <th>Position</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.topPages.map((row) => (
                      <tr className="border-t" key={row.url}>
                        <td className="max-w-xs break-all py-2">{row.url}</td>
                        <td>{fmt(row.clicks)}</td>
                        <td>{fmt(row.impressions)}</td>
                        <td>{fmt(row.position, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <SectionMessage title="No page observations available" />
            )}
          </Panel>
          <Panel>
            <PanelHead
              title="Latest completed site audit"
              actions={
                <Link
                  className="o-btn o-btn-secondary"
                  to="/p/$projectId/audit"
                  params={{ projectId }}
                >
                  Site audit
                </Link>
              }
            />
            {audit ? (
              <>
                <p className="px-4 text-sm text-muted-foreground">
                  Completed {audit.completedAt?.slice(0, 10)}
                </p>
                <Metrics>
                  <Metric label="Pages crawled" value={fmt(audit.pages)} />
                  <Metric
                    label="Issue observations"
                    value={fmt(audit.issueCount)}
                  />
                  <Metric
                    label="Lighthouse checks"
                    value={fmt(audit.lighthouseChecks)}
                  />
                </Metrics>
              </>
            ) : (
              <SectionMessage title="No completed audit available" />
            )}
          </Panel>
          <p className="text-sm text-muted-foreground">
            {data.coverage} Imported Planner demand is an estimate; Google
            average position is observed. Competitor domain metrics require a
            separate data source.
          </p>
        </div>
      )}
    </PageFrame>
  );
}
