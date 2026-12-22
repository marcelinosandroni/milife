import "server-only";

import { diagnoseDay } from "@/lib/ai/assistant";
import { computeStreak, missionForDay } from "@/lib/domain/gamification";
import { type HabitLog, habitsOfDay } from "@/lib/domain/habits";
import { addDays, toCalendarDate } from "@/lib/domain/kernel";
import { getLocale } from "@/lib/i18n/server";
import { createActionContext } from "@/lib/server/action-context";
import {
  buildTodayView,
  HABIT_STREAK_LOOKBACK_DAYS,
  type TodayView,
  weekCommitmentsOf,
} from "./today-view";

/**
 * Loads every input of the "Hoje" panel for the signed-in owner: raw domain
 * rows first, then the assistant diagnosis grounded in the same facts.
 */
export async function loadTodayView(): Promise<TodayView> {
  const ctx = await createActionContext();
  const locale = await getLocale();
  const today = toCalendarDate(ctx.now);
  const logsFrom = addDays(today, -HABIT_STREAK_LOOKBACK_DAYS);

  const [tasks, areas, plans, habits, habitLogs, xpEvents, missionRecord] =
    await Promise.all([
      ctx.repos.tasks.list(),
      ctx.repos.areas.list(),
      ctx.repos.plans.list(),
      ctx.repos.content.listHabits({ active: true }),
      ctx.repos.content.listHabitLogs({ from: logsFrom, to: today }),
      ctx.repos.gamification.listXpEvents(),
      ctx.repos.gamification.findDailyMission(ctx.userId, today),
    ]);

  const mission = missionForDay(ctx.userId, today);
  const missionDone =
    missionRecord?.done === true ||
    xpEvents.some((event) => event.kind === "mission_done" && event.onDate === today);

  const dayHabits = habitsOfDay(habits, habitLogs as readonly HabitLog[], today);
  const streakDays = computeStreak(xpEvents, today).current;

  const diagnosis = await diagnoseDay(
    {
      today,
      tasks,
      habits: dayHabits.map((status) => ({ done: status.doneToday })),
      streakDays,
      weekCommitments: weekCommitmentsOf(tasks, today),
    },
    { locale },
  );

  return buildTodayView({
    today,
    ownerId: ctx.userId,
    locale,
    tasks,
    areas,
    plans,
    habits,
    habitLogs: habitLogs as readonly HabitLog[],
    xpEvents,
    mission,
    missionDone,
    diagnostic: diagnosis.output,
  });
}
