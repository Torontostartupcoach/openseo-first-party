import { sort as sortArray } from "remeda";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowClockwiseIcon,
  ChartLineIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import {
  DataGrid,
  fmtInt,
  SectionMessage,
  Spinner,
  type GridColumn,
  type GridSort,
} from "@/client/components/optic";
import { getSavedKeywordPerformance } from "@/serverFunctions/searchPerformance";
import { LOCATIONS } from "@/shared/keyword-locations";
import { searchConsoleCountryOptions } from "@/client/features/search-performance/countries";
import { ConnectSearchConsole } from "@/client/features/search-performance/Connect";
import { getStandardErrorMessage } from "@/client/lib/error-messages";

const nil = (
  <span className="o-nil" title="No reported observation">
    –
  </span>
);
type Report = Extract<
  Awaited<ReturnType<typeof getSavedKeywordPerformance>>,
  { connected: true }
>;
type Row = Report["rows"][number];
type DateRange = "last_7_days" | "last_28_days" | "last_3_months";
type Device = "DESKTOP" | "MOBILE" | "TABLET";

function positionChange(row: Row) {
  const now = row.current?.position;
  const before = row.previous?.position;
  return now != null && before != null ? before - now : null;
}

function sortValue(row: Row, field: string): number | string | null {
  switch (field) {
    case "keyword":
      return row.keyword;
    case "volume":
      return row.searchVolume;
    case "position":
      return row.current?.position ?? null;
    case "change":
      return positionChange(row);
    case "impressions":
      return row.current?.impressions ?? null;
    case "clicks":
      return row.current?.clicks ?? null;
    default:
      return null;
  }
}

export function SavedKeywordPerformance({ projectId }: { projectId: string }) {
  const [dateRange, setDateRange] = useState<DateRange>("last_28_days");
  const [device, setDevice] = useState<Device | undefined>();
  const [country, setCountry] = useState<string | undefined>();
  const [sort, setSort] = useState<GridSort>({
    field: "impressions",
    dir: "desc",
  });
  const [search, setSearch] = useState("");
  const [opportunitiesOnly, setOpportunitiesOnly] = useState(false);
  const query = useQuery({
    queryKey: [
      "savedKeywordPerformance",
      projectId,
      dateRange,
      device,
      country,
    ],
    queryFn: () =>
      getSavedKeywordPerformance({
        data: { projectId, dateRange, device, country },
      }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const report = query.data?.connected ? query.data : null;
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = (report?.rows ?? []).filter((row) => {
      const position = row.current?.position;
      return (
        row.keyword.toLowerCase().includes(term) &&
        (!opportunitiesOnly ||
          (position != null && position >= 4 && position <= 20))
      );
    });
    return sortArray(filtered, (a, b) => {
      const left = sortValue(a, sort.field);
      const right = sortValue(b, sort.field);
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      const comparison =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right));
      return sort.dir === "asc" ? comparison : -comparison;
    });
  }, [report, search, opportunitiesOnly, sort]);

  const columns: GridColumn<Row>[] = [
    {
      id: "keyword",
      header: "Keyword",
      width: "minmax(180px, 2fr)",
      sortable: true,
      cell: (row) => (
        <Link
          to="/p/$projectId/search-performance"
          params={{ projectId }}
          search={{
            tab: "queries",
            range: dateRange,
            queryText: row.keyword,
            queryMatch: "equals",
            device,
            country,
          }}
          className="o-ws-link"
        >
          {row.keyword}
        </Link>
      ),
    },
    {
      id: "volume",
      header: "Monthly volume",
      width: "110px",
      align: "end",
      sortable: true,
      help: "Imported or provider demand in the keyword's saved market. GSC country filters do not change it.",
      cell: (row) =>
        row.searchVolume != null
          ? fmtInt(row.searchVolume)
          : row.volumeRange
            ? `${fmtInt(row.volumeRange.min)}–${fmtInt(row.volumeRange.max)}`
            : nil,
    },
    {
      id: "market",
      header: "Volume market",
      width: "100px",
      cell: (row) =>
        `${LOCATIONS[row.locationCode] ?? row.locationCode} · ${row.languageCode}`,
    },
    {
      id: "position",
      header: "Avg. position",
      width: "102px",
      align: "end",
      sortable: true,
      cell: (row) =>
        row.current?.position != null ? row.current.position.toFixed(1) : nil,
    },
    {
      id: "previous",
      header: "Previous",
      width: "86px",
      align: "end",
      cell: (row) =>
        row.previous?.position != null ? row.previous.position.toFixed(1) : nil,
    },
    {
      id: "change",
      header: "Improvement",
      width: "100px",
      align: "end",
      sortable: true,
      cell: (row) => {
        const value = positionChange(row);
        return value == null ? (
          nil
        ) : (
          <span
            className={value > 0 ? "o-good" : value < 0 ? "o-bad" : undefined}
          >
            {value > 0 ? "+" : ""}
            {value.toFixed(1)}
          </span>
        );
      },
    },
    {
      id: "impressions",
      header: "Impressions",
      width: "100px",
      align: "end",
      sortable: true,
      cell: (row) => (row.current ? fmtInt(row.current.impressions) : nil),
    },
    {
      id: "clicks",
      header: "Clicks",
      width: "74px",
      align: "end",
      sortable: true,
      cell: (row) => (row.current ? fmtInt(row.current.clicks) : nil),
    },
    {
      id: "ctr",
      header: "CTR",
      width: "75px",
      align: "end",
      cell: (row) =>
        row.current ? `${(row.current.ctr * 100).toFixed(1)}%` : nil,
    },
  ];
  if (query.data?.connected === false)
    return <ConnectSearchConsole projectId={projectId} />;
  return (
    <section
      className="o-panel o-results o-thick o-cast"
      aria-label="Saved keyword search performance"
    >
      <header className="o-res-head flex-wrap">
        <h2 className="o-panel-title">Google Search Console tracking</h2>
        <span className="o-grow" />
        <select
          className="o-btn o-btn-quiet o-sm"
          aria-label="Date range"
          value={dateRange}
          onChange={(event) => {
            const value = event.target.value;
            if (
              value === "last_7_days" ||
              value === "last_28_days" ||
              value === "last_3_months"
            )
              setDateRange(value);
          }}
        >
          <option value="last_7_days">Last 7 days</option>
          <option value="last_28_days">Last 28 days</option>
          <option value="last_3_months">Last 3 months</option>
        </select>
        <select
          className="o-btn o-btn-quiet o-sm"
          aria-label="Device"
          value={device ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            setDevice(
              value === "DESKTOP" || value === "MOBILE" || value === "TABLET"
                ? value
                : undefined,
            );
          }}
        >
          <option value="">All devices</option>
          <option value="DESKTOP">Desktop</option>
          <option value="MOBILE">Mobile</option>
          <option value="TABLET">Tablet</option>
        </select>
        <select
          className="o-btn o-btn-quiet o-sm"
          aria-label="Country"
          value={country ?? ""}
          onChange={(event) => setCountry(event.target.value || undefined)}
        >
          <option value="">All countries</option>
          {searchConsoleCountryOptions.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name}
            </option>
          ))}
        </select>
        <button
          className="o-btn o-btn-secondary o-sm"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          type="button"
        >
          {query.isFetching ? (
            <Spinner size="xs" />
          ) : (
            <ArrowClockwiseIcon aria-hidden />
          )}
          Refresh
        </button>
      </header>
      {query.isError ? (
        <SectionMessage
          icon={WarningIcon}
          tone="bad"
          title="Search Console did not load"
        >
          {getStandardErrorMessage(query.error, "Refresh to try again.")}
        </SectionMessage>
      ) : null}
      {report ? (
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <span className="o-sk-field-hint">
            {report.period.startDate} – {report.period.endDate} · Previous{" "}
            {report.previous.startDate} – {report.previous.endDate}
          </span>
          <input
            className="o-field"
            aria-label="Filter keywords"
            placeholder="Filter keywords"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={opportunitiesOnly}
              onChange={(event) => setOpportunitiesOnly(event.target.checked)}
            />
            Positions 4–20
          </label>
        </div>
      ) : null}
      {report?.capped ? (
        <p className="sp-tab-note">
          Google's top-row limit was reached. Some tracked terms may be absent.
        </p>
      ) : null}
      <p className="sp-tab-note px-4 pb-3">
        Positions are average observed Google Web results. Missing values mean
        no reported observation. Demand reflects the saved market; select a
        matching country for comparison.
      </p>
      {report && rows.length === 0 ? (
        <SectionMessage icon={ChartLineIcon} title="No matching saved keywords">
          Import keywords or clear your filters.
        </SectionMessage>
      ) : (
        <DataGrid
          virtualize
          scrollX
          label="Saved keyword position comparison"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.id}
          loading={query.isPending ? 8 : false}
          sort={sort}
          onSort={(field) =>
            setSort((currentSort) => ({
              field,
              dir:
                currentSort.field === field && currentSort.dir === "desc"
                  ? "asc"
                  : "desc",
            }))
          }
        />
      )}
    </section>
  );
}
