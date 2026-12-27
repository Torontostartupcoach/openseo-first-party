import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import {
  gscConnections,
  gscKeywordSyncState,
  gscKeywordDailySnapshots,
  projects,
} from "@/db/schema";
import {
  GscConnectionRepository,
  type GscConnection,
} from "@/server/features/gsc/repositories/GscConnectionRepository";
import { DataRefreshClaimRepository } from "@/server/features/dashboard/repositories/DataRefreshClaimRepository";
import { connectorIsMember } from "@/server/features/google/connectorIsMember";
import { GscService } from "./GscService";
import { resolveDateRange } from "../searchAnalytics";

const ROW_LIMIT = 1000;
const RETRY_MS = 30 * 60_000;
const snapshotRows = z.array(
  z.object({
    query: z.string(),
    position: z.number().nullable(),
    impressions: z.number(),
    clicks: z.number(),
  }),
);

async function websiteConnection(projectId: string) {
  const connection = await GscConnectionRepository.getByProjectId(projectId);
  return connection && !connection.platform ? connection : null;
}

async function loadState(connectionId: string) {
  const [state] = await db
    .select()
    .from(gscKeywordSyncState)
    .where(eq(gscKeywordSyncState.connectionId, connectionId));
  return state ?? null;
}

export async function dailyKeywordStatus(projectId: string, date?: string) {
  const connection = await websiteConnection(projectId);
  if (!connection) return null;
  const [state, dates] = await Promise.all([
    loadState(connection.id),
    db
      .select({
        date: gscKeywordDailySnapshots.date,
        queryCount: gscKeywordDailySnapshots.queryCount,
      })
      .from(gscKeywordDailySnapshots)
      .where(eq(gscKeywordDailySnapshots.connectionId, connection.id))
      .orderBy(desc(gscKeywordDailySnapshots.date))
      .limit(90),
  ]);
  const selectedDate = date ?? dates[0]?.date;
  const [snapshot] = selectedDate
    ? await db
        .select()
        .from(gscKeywordDailySnapshots)
        .where(
          and(
            eq(gscKeywordDailySnapshots.connectionId, connection.id),
            eq(gscKeywordDailySnapshots.date, selectedDate),
          ),
        )
    : [];
  return {
    enabled: state?.enabled ?? false,
    lastSyncedDate: state?.lastSyncedDate ?? null,
    lastSyncedAt: state?.lastSyncedAt ?? null,
    lastError: state?.lastError ?? null,
    dates,
    selectedDate: selectedDate ?? null,
    rows: snapshot ? snapshotRows.parse(JSON.parse(snapshot.rowsJson)) : [],
    rowLimit: ROW_LIMIT,
  };
}

export async function setDailyKeywordSync(projectId: string, enabled: boolean) {
  const connection = await websiteConnection(projectId);
  if (!connection)
    throw new Error("Connect a website Search Console property first.");
  await db
    .insert(gscKeywordSyncState)
    .values({ connectionId: connection.id, enabled })
    .onConflictDoUpdate({
      target: gscKeywordSyncState.connectionId,
      set: { enabled },
    });
}

// Google final data is delayed. Resume missed dates, starting at the latest
// available date when first enabled, with a bounded catch-up after downtime.
function nextDate(last: string | null, latest: string) {
  if (!last || last >= latest) return latest;
  const next = new Date(last + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const floor = new Date(latest + "T00:00:00Z");
  floor.setUTCDate(floor.getUTCDate() - 30);
  return (next < floor ? floor : next).toISOString().slice(0, 10);
}

async function syncConnection(
  connection: GscConnection,
  now: Date,
  manual = false,
) {
  const key = "gsc-daily-keywords:" + connection.id;
  const token = await DataRefreshClaimRepository.claim(
    key,
    connection.organizationId,
  );
  if (!token) return;
  let delay = 0;
  try {
    const state = await loadState(connection.id);
    const latest = resolveDateRange({ dateRange: "last_7_days" }, now).endDate;
    if (!state?.enabled || (!manual && state.lastSyncedDate === latest)) return;
    const date = nextDate(state.lastSyncedDate, latest);
    await db
      .update(gscKeywordSyncState)
      .set({ lastAttemptAt: now.toISOString() })
      .where(eq(gscKeywordSyncState.connectionId, connection.id));
    const result = await GscService.getPerformance({
      projectId: connection.projectId,
      startDate: date,
      endDate: date,
      dimensions: ["query"],
      type: "web",
      dataState: "final",
      rowLimit: ROW_LIMIT,
    });
    if (result.siteUrl !== connection.siteUrl)
      throw new Error("Search Console property changed.");
    const rows = result.rows.flatMap((row) => {
      const query = row.keys?.[0];
      if (!query) return [];
      return [
        {
          query,
          clicks: row.clicks,
          impressions: row.impressions,
          position:
            row.impressions > 0 &&
            row.position !== undefined &&
            Number.isFinite(row.position) &&
            row.position >= 1
              ? row.position
              : null,
        },
      ];
    });
    const snapshot = {
      connectionId: connection.id,
      date,
      queryCount: rows.length,
      rowsJson: JSON.stringify(rows),
    };
    await runBatch((tx) => [
      tx
        .insert(gscKeywordDailySnapshots)
        .values(snapshot)
        .onConflictDoUpdate({
          target: [
            gscKeywordDailySnapshots.connectionId,
            gscKeywordDailySnapshots.date,
          ],
          set: { queryCount: snapshot.queryCount, rowsJson: snapshot.rowsJson },
        }),
      tx
        .update(gscKeywordSyncState)
        .set({
          lastSyncedDate: date,
          lastSyncedAt: now.toISOString(),
          lastError: null,
        })
        .where(eq(gscKeywordSyncState.connectionId, connection.id)),
    ]);
  } catch {
    delay = RETRY_MS;
    await db
      .update(gscKeywordSyncState)
      .set({
        lastError:
          "Search Console sync failed. Check the connection and try again.",
      })
      .where(eq(gscKeywordSyncState.connectionId, connection.id));
  } finally {
    await DataRefreshClaimRepository.finish(key, token, delay);
  }
}

export async function syncDailyKeywords(projectId: string) {
  const connection = await websiteConnection(projectId);
  if (!connection)
    throw new Error("Connect a website Search Console property first.");
  await syncConnection(connection, new Date(), true);
}

export async function runScheduledDailyKeywords(now: Date) {
  const date = resolveDateRange({ dateRange: "last_7_days" }, now).endDate;
  const retryBefore = new Date(now.getTime() - RETRY_MS).toISOString();
  const due = await db
    .select({ connection: gscConnections })
    .from(gscKeywordSyncState)
    .innerJoin(
      gscConnections,
      eq(gscConnections.id, gscKeywordSyncState.connectionId),
    )
    .innerJoin(
      projects,
      and(
        eq(projects.id, gscConnections.projectId),
        eq(projects.organizationId, gscConnections.organizationId),
      ),
    )
    .where(
      and(
        eq(gscKeywordSyncState.enabled, true),
        isNull(projects.archivedAt),
        isNull(gscConnections.platform),
        or(
          isNull(gscKeywordSyncState.lastSyncedDate),
          lt(gscKeywordSyncState.lastSyncedDate, date),
        ),
        or(
          isNull(gscKeywordSyncState.lastAttemptAt),
          lt(gscKeywordSyncState.lastAttemptAt, retryBefore),
          isNull(gscKeywordSyncState.lastError),
        ),
        await connectorIsMember(gscConnections),
      ),
    )
    .orderBy(gscKeywordSyncState.lastAttemptAt)
    .limit(5);
  await Promise.all(
    due.map(({ connection }) => syncConnection(connection, now)),
  );
}
