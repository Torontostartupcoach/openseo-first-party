import { and, eq, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects, weeklySeoReportSchedules } from "@/db/schema";
import { DataRefreshClaimRepository } from "@/server/features/dashboard/repositories/DataRefreshClaimRepository";
import { ReportService } from "@/server/features/reports/services/ReportService";
import { ReportRepository } from "@/server/features/reports/repositories/ReportRepository";
import {
  buildFirstPartyWeeklyReport,
  weeklyReportAnchor,
  WEEK_MS,
} from "./firstPartyReportContent";

function nextRun(now: Date) {
  const anchor = weeklyReportAnchor(now);
  return new Date(
    anchor.getTime() > now.getTime()
      ? anchor.getTime()
      : anchor.getTime() + WEEK_MS,
  ).toISOString();
}

async function loadSchedule(projectId: string) {
  const [row] = await db
    .select()
    .from(weeklySeoReportSchedules)
    .where(eq(weeklySeoReportSchedules.projectId, projectId));
  return row ?? null;
}

export async function firstPartyReportSchedule(projectId: string) {
  const row = await loadSchedule(projectId);
  return {
    enabled: row?.enabled ?? false,
    nextRunAt: row?.nextRunAt ?? null,
    lastReportId: row?.lastReportId ?? null,
    lastError: row?.lastError ?? null,
  };
}

export async function setFirstPartyReportSchedule(
  projectId: string,
  userId: string,
  enabled: boolean,
) {
  const values = {
    enabled,
    requestedByUserId: userId,
    nextRunAt: enabled ? nextRun(new Date()) : null,
    lastError: null,
  };
  await db
    .insert(weeklySeoReportSchedules)
    .values({ projectId, ...values })
    .onConflictDoUpdate({
      target: weeklySeoReportSchedules.projectId,
      set: values,
    });
}

async function generate(
  project: typeof projects.$inferSelect,
  userId: string,
  now: Date,
  scheduled: boolean,
) {
  const key = "weekly-seo-report:" + project.id;
  const token = await DataRefreshClaimRepository.claim(
    key,
    project.organizationId,
  );
  if (!token) return;
  let delay = 0;
  try {
    const state = await loadSchedule(project.id);
    if (
      scheduled &&
      (!state?.enabled ||
        !state.nextRunAt ||
        state.nextRunAt > now.toISOString())
    )
      return;
    const anchor = weeklyReportAnchor(now);
    if (scheduled && anchor > now) anchor.setTime(anchor.getTime() - WEEK_MS);
    const reportTitle = `Weekly SEO report — ${anchor.toISOString().slice(0, 10)}`;
    const existing = await ReportRepository.findReportByTitle(
      project.id,
      reportTitle,
    );
    if (existing && !scheduled) {
      const metadata = await ReportRepository.getReport(
        project.id,
        existing.id,
      );
      if (metadata?.createdBy !== "OpenSEO weekly report")
        throw new Error("A separate report already uses this week's title.");
    }
    const report =
      (scheduled && existing) ||
      (await ReportService.saveReport({
        reportId: existing?.id,
        ...(await buildFirstPartyWeeklyReport(project, anchor, now)),
        projectId: project.id,
        organizationId: project.organizationId,
        createdBy: "OpenSEO weekly report",
        createdByUserId: userId,
        skill: "weekly-seo",
      }));
    const reportId = "id" in report ? report.id : report.reportId;
    const next = new Date(anchor.getTime() + WEEK_MS).toISOString();
    await db
      .update(weeklySeoReportSchedules)
      .set({
        lastReportId: reportId,
        lastError: null,
        nextRunAt: sql`case when ${weeklySeoReportSchedules.enabled} then ${next} else null end`,
      })
      .where(eq(weeklySeoReportSchedules.projectId, project.id));
  } catch (error) {
    delay = 30 * 60_000;
    await db
      .update(weeklySeoReportSchedules)
      .set({
        lastError:
          "Weekly report could not be generated. Check Google connections and retry.",
      })
      .where(eq(weeklySeoReportSchedules.projectId, project.id));
    if (scheduled) {
      await db
        .update(weeklySeoReportSchedules)
        .set({ nextRunAt: new Date(now.getTime() + delay).toISOString() })
        .where(
          and(
            eq(weeklySeoReportSchedules.projectId, project.id),
            eq(weeklySeoReportSchedules.enabled, true),
          ),
        );
    }
    console.error("[weekly-seo] Report generation failed", {
      projectId: project.id,
      error: error instanceof Error ? error.name : "Error",
    });
  } finally {
    await DataRefreshClaimRepository.finish(key, token, delay);
  }
}

export async function generateFirstPartyWeeklyReport(
  projectId: string,
  userId: string,
) {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.archivedAt)));
  if (!project) throw new Error("Project unavailable.");
  await db
    .insert(weeklySeoReportSchedules)
    .values({ projectId, requestedByUserId: userId })
    .onConflictDoNothing();
  await generate(project, userId, new Date(), false);
}

export async function runScheduledFirstPartyReports(now: Date) {
  const due = await db
    .select({
      project: projects,
      userId: weeklySeoReportSchedules.requestedByUserId,
    })
    .from(weeklySeoReportSchedules)
    .innerJoin(projects, eq(projects.id, weeklySeoReportSchedules.projectId))
    .where(
      and(
        eq(weeklySeoReportSchedules.enabled, true),
        lte(weeklySeoReportSchedules.nextRunAt, now.toISOString()),
        isNull(projects.archivedAt),
      ),
    )
    .orderBy(weeklySeoReportSchedules.nextRunAt)
    .limit(5);
  await Promise.all(
    due.map((row) => generate(row.project, row.userId, now, true)),
  );
}
