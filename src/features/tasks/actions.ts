"use server";

import { revalidatePath } from "next/cache";
import { COMEBACK_POSTPONE_THRESHOLD } from "@/lib/domain/gamification";
import type { CalendarDate } from "@/lib/domain/kernel";
import {
  completeTask as completeTaskDomain,
  postponeTask as postponeTaskDomain,
  type TaskStatus,
} from "@/lib/domain/tasks";
import { awardAchievementIfNew } from "@/lib/server/achievements";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { CompleteTaskActionSchema, PostponeTaskActionSchema } from "./schema";

export interface CompleteTaskActionData {
  taskId: string;
  status: TaskStatus;
  /** XP of the completion plus any achievement bonus unlocked by it. */
  xp: number;
}

/**
 * Completes a task: marks it done, records the priority-based `task_completed`
 * XP event and unlocks `comeback` when a thrice-postponed task finally ships.
 */
export async function completeTask(
  input: unknown,
): Promise<ActionResult<CompleteTaskActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = CompleteTaskActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const task = await ctx.repos.tasks.findById(parsed.data.taskId);
    if (!task) return actionFailure({ code: "not_found", detail: "task_not_found" });

    const result = completeTaskDomain(task, ctx.now);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.tasks.save(result.value.task);
    await ctx.repos.gamification.record(result.value.events);

    let xp = result.value.events.reduce((sum, event) => sum + event.points, 0);
    if (task.postponedCount >= COMEBACK_POSTPONE_THRESHOLD) {
      xp += await awardAchievementIfNew(
        ctx.repos,
        ctx.userId,
        "comeback",
        ctx.now,
        saved.id,
      );
    }

    revalidatePath("/");
    revalidatePath("/tarefas");
    return actionOk({ taskId: saved.id, status: saved.status, xp });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}

export interface PostponeTaskActionData {
  taskId: string;
  postponedCount: number;
  dueOn: CalendarDate | null;
}

/** Postpones a task: moves it to `adiada`, bumps the counter and optionally re-dates it. */
export async function postponeTask(
  input: unknown,
): Promise<ActionResult<PostponeTaskActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = PostponeTaskActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const task = await ctx.repos.tasks.findById(parsed.data.taskId);
    if (!task) return actionFailure({ code: "not_found", detail: "task_not_found" });

    const result = postponeTaskDomain(task, ctx.now, parsed.data.dueOn);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.tasks.save(result.value);
    revalidatePath("/");
    revalidatePath("/tarefas");
    return actionOk({
      taskId: saved.id,
      postponedCount: saved.postponedCount,
      dueOn: saved.dueOn,
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
