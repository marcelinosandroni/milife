import "server-only";

import { startOfWeek, toCalendarDate } from "@/lib/domain/kernel";
import { createActionContext } from "@/lib/server/action-context";
import type { ReviewScreenData } from "./view-model";
import { buildReviewScreenData } from "./view-model";

/** Loads the current ISO week's review screen data for the signed-in owner. */
export async function loadReviewScreenData(): Promise<ReviewScreenData> {
  const ctx = await createActionContext();
  const weekStart = startOfWeek(toCalendarDate(ctx.now));
  const [review, tasks, areas, ideas] = await Promise.all([
    ctx.repos.reviews.findByWeek(weekStart),
    ctx.repos.tasks.list(),
    ctx.repos.areas.list(),
    ctx.repos.ideas.list(),
  ]);

  return buildReviewScreenData({ weekStart, review, tasks, areas, ideas });
}
