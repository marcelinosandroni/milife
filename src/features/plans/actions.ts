"use server";

import { revalidatePath } from "next/cache";
import type { PlanProgress } from "@/lib/domain/plans";
import { toggleMilestone as toggleMilestoneDomain } from "@/lib/domain/plans";
import { awardAchievementIfNew } from "@/lib/server/achievements";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { ToggleMilestoneActionSchema } from "./schema";

export interface ToggleMilestoneActionData {
  milestoneId: string;
  done: boolean;
  progress: PlanProgress;
  /** Achievement bonus when this check closed the plan (`plan_done` +30). */
  xp: number;
}

/**
 * Toggles one milestone and recomputes its plan progress. Closing every
 * milestone unlocks the `plan_done` achievement (+30 XP) once.
 */
export async function toggleMilestone(
  input: unknown,
): Promise<ActionResult<ToggleMilestoneActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = ToggleMilestoneActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const milestone = await ctx.repos.plans.findMilestone(parsed.data.milestoneId);
    if (!milestone) {
      return actionFailure({ code: "not_found", detail: "milestone_not_found" });
    }

    const milestones = await ctx.repos.plans.listMilestones(milestone.planId);
    const result = toggleMilestoneDomain(milestones, milestone.id, ctx.now);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const updated = result.value.milestones.find((item) => item.id === milestone.id);
    if (!updated) {
      return actionFailure({ code: "not_found", detail: "milestone_not_found" });
    }
    const saved = await ctx.repos.plans.saveMilestone(updated);

    let xp = 0;
    if (
      saved.done &&
      result.value.progress.total > 0 &&
      result.value.progress.percent === 100
    ) {
      xp = await awardAchievementIfNew(
        ctx.repos,
        ctx.userId,
        "plan_done",
        ctx.now,
        milestone.planId,
      );
    }

    revalidatePath("/planos");
    revalidatePath("/");
    return actionOk({
      milestoneId: saved.id,
      done: saved.done,
      progress: result.value.progress,
      xp,
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
