import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DataGrid,
  fmtInt,
  SectionMessage,
  type GridColumn,
} from "@/client/components/optic";
import {
  getDailyKeywordStatus,
  runDailyKeywordSync,
  setDailyKeywordSchedule,
} from "@/serverFunctions/dailyKeywordSync";
import { getStandardErrorMessage } from "@/client/lib/error-messages";

type Status = NonNullable<Awaited<ReturnType<typeof getDailyKeywordStatus>>>;
type Row = Status["rows"][number];
const columns: GridColumn<Row>[] = [
  {
    id: "query",
    header: "Search query",
    width: "minmax(200px, 2fr)",
    cell: (row) => row.query,
  },
  {
    id: "position",
    header: "Avg. position",
    width: "120px",
    align: "end",
    cell: (row) => row.position?.toFixed(1) ?? "–",
  },
  {
    id: "impressions",
    header: "Impressions",
    width: "110px",
    align: "end",
    cell: (row) => fmtInt(row.impressions),
  },
  {
    id: "clicks",
    header: "Clicks",
    width: "90px",
    align: "end",
    cell: (row) => fmtInt(row.clicks),
  },
];

export function DailyKeywordUpdates({ projectId }: { projectId: string }) {
  const [date, setDate] = useState<string>();
  const client = useQueryClient();
  const key = ["dailyKeywordStatus", projectId];
  const query = useQuery({
    queryKey: [...key, date],
    queryFn: () => getDailyKeywordStatus({ data: { projectId, date } }),
    refetchInterval: 30_000,
  });
  const mutation = useMutation({
    mutationFn: (enabled?: boolean) =>
      enabled === undefined
        ? runDailyKeywordSync({ data: { projectId } })
        : setDailyKeywordSchedule({ data: { projectId, enabled } }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const status = query.data;
  if (!status)
    return query.isError ? (
      <SectionMessage title="Daily ranking updates unavailable">
        {getStandardErrorMessage(query.error, "Refresh to try again.")}
      </SectionMessage>
    ) : null;
  return (
    <section
      className="o-panel o-results o-thick o-cast"
      aria-label="Daily ranking updates"
    >
      <header className="o-res-head flex-wrap">
        <h2 className="o-panel-title">Daily ranking updates</h2>
        <span className="o-grow" />
        <button
          type="button"
          className="o-btn o-btn-secondary o-sm"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate(!status.enabled)}
        >
          {status.enabled
            ? "Pause automatic updates"
            : "Enable automatic updates"}
        </button>
        <button
          type="button"
          className="o-btn o-btn-secondary o-sm"
          disabled={!status.enabled || mutation.isPending}
          onClick={() => mutation.mutate(undefined)}
        >
          Sync now
        </button>
      </header>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <strong>
          {status.enabled
            ? "Automatic updates enabled"
            : "Automatic updates paused"}
        </strong>
        <span className="o-sk-field-hint">
          Google Search Console · Daily final data · Up to{" "}
          {fmtInt(status.rowLimit)} reported queries per day
        </span>
        {status.lastSyncedDate ? (
          <span>Last observation {status.lastSyncedDate}</span>
        ) : (
          <span>Awaiting first daily sync</span>
        )}
        {status.dates.length > 0 && (
          <select
            className="o-field"
            aria-label="Observation date"
            value={status.selectedDate ?? ""}
            onChange={(event) => setDate(event.target.value)}
          >
            {status.dates.map((item) => (
              <option key={item.date} value={item.date}>
                {item.date} ({fmtInt(item.queryCount)} queries)
              </option>
            ))}
          </select>
        )}
      </div>
      {status.lastError || mutation.isError ? (
        <SectionMessage tone="bad" title="Daily sync needs attention">
          {status.lastError ??
            getStandardErrorMessage(mutation.error, "Try again.")}
        </SectionMessage>
      ) : null}
      {status.rows.length ? (
        <DataGrid
          label="Daily observed search positions"
          columns={columns}
          rows={status.rows}
          getRowId={(row) => row.query}
          virtualize
          scrollX
        />
      ) : null}
    </section>
  );
}
