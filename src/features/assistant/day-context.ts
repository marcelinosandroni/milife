import type { PersonaFacts } from "@/lib/ai/provider";

/**
 * The day snapshot shown on `/ia`: plain counts derived from the same facts
 * the persona receives, so the screen never invents a number. Missing data
 * stays missing (habits are `null` until the owner has habits).
 */
export interface DayContextSummary {
  priorities: number;
  completedToday: number;
  habitsDone: number | null;
  habitsTotal: number | null;
  streakDays: number;
}

export function summarizeDayFacts(facts: PersonaFacts): DayContextSummary {
  const hasHabits =
    typeof facts.habitsDone === "number" && typeof facts.habitsTotal === "number";
  return {
    priorities: facts.priorities?.length ?? 0,
    completedToday: facts.completedToday ?? 0,
    habitsDone: hasHabits ? (facts.habitsDone as number) : null,
    habitsTotal: hasHabits ? (facts.habitsTotal as number) : null,
    streakDays: facts.streakDays ?? 0,
  };
}
