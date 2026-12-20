"use server";

import { revalidatePath } from "next/cache";
import { logHabit as logHabitDomain } from "@/lib/domain/habits";
import { type CalendarDate, toCalendarDate } from "@/lib/domain/kernel";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { LogHabitActionSchema } from "./schema";

export interface LogHabitActionData {
  habitId: string;
  onDate: CalendarDate;
  /** False when the habit was already done that day (1×/day no-op). */
  created: boolean;
  xp: number;
}

/** Checks a habit for a day (default today). A repeat on the same day is a no-op. */
export async function logHabit(
  input: unknown,
): Promise<ActionResult<LogHabitActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = LogHabitActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const habit = await ctx.repos.content.findHabit(parsed.data.habitId);
    if (!habit) return actionFailure({ code: "not_found", detail: "habit_not_found" });

    const onDate = parsed.data.onDate ?? toCalendarDate(ctx.now);
    const logs = await ctx.repos.content.listHabitLogs({ habitId: habit.id });
    const result = logHabitDomain(habit, logs, onDate);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    if (result.value.created) {
      await ctx.repos.content.saveHabitLog({ ...result.value.log, ownerId: ctx.userId });
      await ctx.repos.gamification.record(result.value.events);
    }

    revalidatePath("/");
    return actionOk({
      habitId: habit.id,
      onDate,
      created: result.value.created,
      xp: result.value.events.reduce((sum, event) => sum + event.points, 0),
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
