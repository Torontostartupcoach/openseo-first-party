import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Panel, PanelHead, SectionMessage } from "@/client/components/optic";
import {
  getWeeklySeoSchedule,
  setWeeklySeoSchedule,
  generateWeeklySeoReport,
} from "@/serverFunctions/firstPartyWeeklyReport";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { reportsQueryKey } from "./shared";

export function WeeklySeoSchedule({
  projectId,
  readOnly,
}: {
  projectId: string;
  readOnly: boolean;
}) {
  const client = useQueryClient();
  const key = ["weeklySeoSchedule", projectId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => getWeeklySeoSchedule({ data: { projectId } }),
    refetchInterval: 30_000,
  });
  const mutation = useMutation({
    mutationFn: (enabled?: boolean) =>
      enabled === undefined
        ? generateWeeklySeoReport({ data: { projectId } })
        : setWeeklySeoSchedule({ data: { projectId, enabled } }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: reportsQueryKey(projectId) }),
      ]);
    },
  });
  const schedule = query.data;
  return (
    <Panel>
      <PanelHead title="Weekly SEO report" />
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <p>
          Saved keyword rankings, Search Console, organic Analytics and audit
          results compared with the previous week.
        </p>
        <span className="o-grow" />
        {!readOnly && (
          <>
            <button
              type="button"
              className="o-btn o-btn-secondary o-sm"
              disabled={!schedule || mutation.isPending}
              onClick={() => mutation.mutate(!schedule?.enabled)}
            >
              {schedule?.enabled
                ? "Pause weekly report"
                : "Enable weekly report"}
            </button>
            <button
              type="button"
              className="o-btn o-btn-secondary o-sm"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(undefined)}
            >
              {mutation.isPending ? "Working…" : "Generate this week's report"}
            </button>
          </>
        )}
      </div>
      {schedule && (
        <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
          <strong>
            {schedule.enabled
              ? "Weekly reports enabled"
              : "Weekly reports paused"}
          </strong>
          <span>Sunday at 16:00 UTC</span>
          {schedule.nextRunAt && (
            <span>
              Next report {new Date(schedule.nextRunAt).toLocaleString()}
            </span>
          )}
          {schedule.lastReportId && (
            <Link
              className="o-ws-link"
              to="/p/$projectId/reports/$reportId"
              params={{ projectId, reportId: schedule.lastReportId }}
            >
              Open latest weekly report
            </Link>
          )}
        </div>
      )}
      {query.isError || mutation.isError || schedule?.lastError ? (
        <SectionMessage tone="bad" title="Weekly report needs attention">
          {schedule?.lastError ??
            getStandardErrorMessage(
              query.error ?? mutation.error,
              "Refresh to try again.",
            )}
        </SectionMessage>
      ) : null}
    </Panel>
  );
}
