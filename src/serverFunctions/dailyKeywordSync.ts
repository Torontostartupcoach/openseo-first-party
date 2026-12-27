import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireProjectContext, requireProjectRead } from "./middleware";

const project = z.object({ projectId: z.string().min(1) });

export const getDailyKeywordStatus = createServerFn({ method: "POST" })
  .middleware(requireProjectRead)
  .validator(
    project.extend({
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { dailyKeywordStatus } =
      await import("@/server/features/gsc/services/dailyKeywordSync");
    return dailyKeywordStatus(context.projectId, data.date);
  });

export const setDailyKeywordSchedule = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(project.extend({ enabled: z.boolean() }))
  .handler(async ({ context, data }) => {
    const { setDailyKeywordSync } =
      await import("@/server/features/gsc/services/dailyKeywordSync");
    await setDailyKeywordSync(context.projectId, data.enabled);
  });

export const runDailyKeywordSync = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(project)
  .handler(async ({ context }) => {
    const { syncDailyKeywords } =
      await import("@/server/features/gsc/services/dailyKeywordSync");
    await syncDailyKeywords(context.projectId);
  });
