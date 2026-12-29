import { Panel, PanelHead, SectionMessage } from "@/client/components/optic";
import { fmt, Metric, Metrics } from "./FirstPartyDomainMetrics";
import type { getFirstPartyDomainOverview } from "@/serverFunctions/domain";

export function BingDomainPanel({
  bing,
}: {
  bing: Awaited<ReturnType<typeof getFirstPartyDomainOverview>>["bing"];
}) {
  return (
    <Panel>
      <PanelHead
        title="Bing Webmaster Tools"
        actions={
          <a
            className="o-btn o-btn-secondary"
            href="https://www.bing.com/webmasters/"
            target="_blank"
            rel="noreferrer"
          >
            Bing Webmaster
          </a>
        }
      />
      {bing?.status === "connected" ? (
        <>
          <p className="px-4 text-sm text-muted-foreground">
            Verified: {bing.siteUrl} · All reported Bing search verticals
          </p>
          {!bing.current && !bing.previous ? (
            <SectionMessage title="Connected · No traffic rows reported yet">
              Bing has not returned observations for either period. Newly
              verified sites may require processing time.
            </SectionMessage>
          ) : (
            <>
              <Metrics>
                <Metric
                  label="Clicks"
                  value={fmt(bing.current?.clicks)}
                  previous={fmt(bing.previous?.clicks)}
                />
                <Metric
                  label="Impressions"
                  value={fmt(bing.current?.impressions)}
                  previous={fmt(bing.previous?.impressions)}
                />
                <Metric
                  label="CTR"
                  value={
                    bing.current?.ctr != null
                      ? `${fmt(bing.current.ctr * 100, 2)}%`
                      : "—"
                  }
                  previous={
                    bing.previous?.ctr != null
                      ? `${fmt(bing.previous.ctr * 100, 2)}%`
                      : "—"
                  }
                />
                <Metric
                  label="Days returned"
                  value={fmt(bing.current?.reportedDays)}
                  previous={fmt(bing.previous?.reportedDays)}
                />
              </Metrics>
              <p className="px-4 pb-3 text-sm text-muted-foreground">
                Totals are for returned days; unreported days are unknown.
              </p>
            </>
          )}
        </>
      ) : (
        <SectionMessage
          title={
            bing?.status === "not_configured"
              ? "Bing API key not configured"
              : bing?.status === "not_verified" ||
                  bing?.status === "property_required"
                ? "Matching verified property required"
                : "Bing data unavailable"
          }
        >
          Configure the server's Bing Webmaster API key and verify the matching
          Google property.
        </SectionMessage>
      )}
    </Panel>
  );
}
