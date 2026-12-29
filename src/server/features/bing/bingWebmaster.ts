import { z } from "zod";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";

type DateRange = { startDate: string; endDate: string };
const sitesSchema = z.object({
  d: z.array(z.object({ Url: z.url(), IsVerified: z.boolean() })),
});
const trafficSchema = z.object({
  d: z.array(
    z.object({
      Date: z.string(),
      Clicks: z.number().int().nonnegative(),
      Impressions: z.number().int().nonnegative(),
    }),
  ),
});

function belongsToProperty(site: string, property: string) {
  const url = new URL(site);
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (property.startsWith("sc-domain:")) {
    return (
      url.hostname === property.slice(10).toLowerCase() &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash
    );
  }
  return url.href === new URL(property).href;
}

// Microsoft returns a .NET JSON date, including the original calendar offset.
function calendarDate(value: string) {
  const match = /^\/Date\((-?\d+)([+-]\d{4})?\)\/$/.exec(value);
  if (!match) throw new Error("Unrecognized Bing traffic date");
  const offset = match[2] ?? "+0000";
  const minutes =
    (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(3))) *
    (offset[0] === "-" ? -1 : 1);
  return new Date(Number(match[1]) + minutes * 60_000)
    .toISOString()
    .slice(0, 10);
}

function summarize(rows: z.infer<typeof trafficSchema>["d"], range: DateRange) {
  const days = rows.filter((row) => {
    const date = calendarDate(row.Date);
    return date >= range.startDate && date <= range.endDate;
  });
  if (!days.length) return null;
  const clicks = days.reduce((total, row) => total + row.Clicks, 0);
  const impressions = days.reduce((total, row) => total + row.Impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : null,
    reportedDays: new Set(days.map((row) => calendarDate(row.Date))).size,
  };
}

async function request(
  method: "GetUserSites" | "GetRankAndTrafficStats",
  key: string,
  siteUrl?: string,
) {
  const url = new URL(`https://ssl.bing.com/webmaster/api.svc/json/${method}`);
  url.searchParams.set("apikey", key);
  if (siteUrl) url.searchParams.set("siteUrl", siteUrl);
  // Errors must never include the request URL because Bing requires a query-string key.
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Bing Webmaster API unavailable");
  return response.json();
}

export async function getBingDomainPerformance(
  projectId: string,
  range: DateRange,
  previous: DateRange,
) {
  const key = await getOptionalEnvValue("BING_WEBMASTER_API_KEY");
  if (!key) return { status: "not_configured" as const };
  const connection = await GscConnectionRepository.getByProjectId(projectId);
  if (!connection || connection.platform)
    return { status: "property_required" as const };
  try {
    const sites = sitesSchema.parse(await request("GetUserSites", key));
    const site = sites.d.find(
      (row) => row.IsVerified && belongsToProperty(row.Url, connection.siteUrl),
    );
    if (!site) return { status: "not_verified" as const };
    const traffic = trafficSchema.parse(
      await request("GetRankAndTrafficStats", key, site.Url),
    );
    const current = summarize(traffic.d, range);
    const earlier = summarize(traffic.d, previous);
    return {
      status: "connected" as const,
      siteUrl: site.Url,
      current,
      previous: earlier,
    };
  } catch {
    return { status: "unavailable" as const };
  }
}
