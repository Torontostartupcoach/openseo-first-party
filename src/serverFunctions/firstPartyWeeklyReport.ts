import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireProjectRead, requireProjectContext } from "./middleware";
const project = z.object({ projectId: z.string().min(1) });

export const getWeeklySeoSchedule = createServerFn({ method: "POST" })
  .middleware(requireProjectRead)
  .validator(project)
  .handler(async ({ context }) => {
    const { firstPartyReportSchedule } =
      await import("@/server/features/weekly-report/firstPartyReportSchedule");
    return firstPartyReportSchedule(context.projectId);
  });
export const setWeeklySeoSchedule = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(project.extend({ enabled: z.boolean() }))
  .handler(async ({ context, data }) => {
    const { setFirstPartyReportSchedule } =
      await import("@/server/features/weekly-report/firstPartyReportSchedule");
    await setFirstPartyReportSchedule(
      context.projectId,
      context.userId,
      data.enabled,
    );
  });
export const generateWeeklySeoReport = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(project)
  .handler(async ({ context }) => {
    const { generateFirstPartyWeeklyReport } =
      await import("@/server/features/weekly-report/firstPartyReportSchedule");
    await generateFirstPartyWeeklyReport(context.projectId, context.userId);
  });
