import "server-only";

import {
  computeInsights,
  type FocusEntry,
  habitsTodayFacts,
  INSIGHTS_WINDOW_DAYS,
  type Insights,
  weekCommitmentsFor,
} from "@/lib/domain/insights";
import { type CalendarDate, toCalendarDate } from "@/lib/domain/kernel";
import type { InsightsSnapshotRecord } from "@/lib/domain/ports";
import type { ActionContext } from "@/lib/server/action-context";
import type { InsightsAreaName } from "./application/area-names";

export interface InsightsScreenData {
  insights: Insights;
  areas: InsightsAreaName[];
}

/**
 * Reads the 30-day snapshot for focus telemetry. The snapshot stores the full
 * `Insights` shape; only `focus.minutes` is an input here because every other
 * number is recomputed live from the owner's rows. Missing or malformed
 * telemetry reads as zero minutes — never a guessed value.
 */
export function focusEntriesFromSnapshot(
  snapshot: InsightsSnapshotRecord | null,
  today: CalendarDate,
): FocusEntry[] {
  const metrics = snapshot?.metrics as
    | { focus?: { minutes?: unknown } }
    | null
    | undefined;
  const raw = metrics?.focus?.minutes;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return [];
  return [{ onDate: today, minutes: Math.round(raw) }];
}

/**
 * Loads every fact `computeInsights` needs under the owner's RLS session:
 * tasks, areas, ideas, active habits + today's logs, and today's snapshot.
 */
export async function loadInsightsScreen(
  ctx: Pick<ActionContext, "userId" | "repos" | "now">,
): Promise<InsightsScreenData> {
  const today = toCalendarDate(ctx.now);
  const [tasks, areas, ideas, habits, logs, snapshot] = await Promise.all([
    ctx.repos.tasks.list(),
    ctx.repos.areas.list(),
    ctx.repos.ideas.list(),
    ctx.repos.content.listHabits({ active: true }),
    ctx.repos.content.listHabitLogs({ from: today, to: today }),
    ctx.repos.insights.findSnapshot(ctx.userId, today, INSIGHTS_WINDOW_DAYS),
  ]);

  const insights = computeInsights({
    today,
    windowDays: INSIGHTS_WINDOW_DAYS,
    tasks,
    focusEntries: focusEntriesFromSnapshot(snapshot, today),
    ideas,
    weekCommitments: weekCommitmentsFor(tasks, today),
    habits: habitsTodayFacts(
      habits,
      logs.map((log) => ({ habitId: log.habitId, onDate: log.onDate, done: log.done })),
      today,
    ),
  });

  return {
    insights,
    areas: areas.map((area) => ({
      id: area.id,
      namePt: area.namePt,
      nameEn: area.nameEn,
    })),
  };
}
