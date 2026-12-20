import type { CalendarDate, XpEvent } from "../kernel";

/**
 * Achievement catalog from plan §6: each code unlocks once per owner and pays
 * the bonus below (`achievement` XP events range 10–50; `plan_done` pays 30).
 */
export const ACHIEVEMENT_CODES = [
  "first_win",
  "streak_3",
  "streak_7",
  "tasks_10",
  "inbox_zero",
  "week_reviewed",
  "idea_shipped",
  "comeback",
  "mission_5",
  "level_5",
  "plan_done",
] as const;

export type AchievementCode = (typeof ACHIEVEMENT_CODES)[number];

export const ACHIEVEMENT_BONUS_XP: Record<AchievementCode, number> = {
  first_win: 10,
  streak_3: 15,
  streak_7: 25,
  tasks_10: 20,
  inbox_zero: 25,
  week_reviewed: 20,
  idea_shipped: 25,
  comeback: 20,
  mission_5: 20,
  level_5: 30,
  plan_done: 30,
};

export const COMEBACK_POSTPONE_THRESHOLD = 3;

export function achievementXp(code: AchievementCode): number {
  return ACHIEVEMENT_BONUS_XP[code];
}

/**
 * Facts the application reads from the ledger/missions before asking which
 * achievements become eligible. Pure counters keep evaluation deterministic:
 * no time, no randomness, no I/O.
 */
export interface AchievementFacts {
  tasksCompleted: number;
  streakLongest: number;
  inboxPending: number;
  inboxTriaged: number;
  reviewsDone: number;
  ideasPromoted: number;
  comebacks: number;
  missionsDone: number;
  level: number;
  plansCompleted: number;
}

export const EMPTY_ACHIEVEMENT_FACTS: AchievementFacts = {
  tasksCompleted: 0,
  streakLongest: 0,
  inboxPending: 0,
  inboxTriaged: 0,
  reviewsDone: 0,
  ideasPromoted: 0,
  comebacks: 0,
  missionsDone: 0,
  level: 1,
  plansCompleted: 0,
};

export type TaskLike = {
  status: string;
  postponedCount: number;
};

/** A completed task that had been postponed three or more times is a comeback. */
export function isComebackTask(task: TaskLike): boolean {
  return (
    task.status === "concluida" && task.postponedCount >= COMEBACK_POSTPONE_THRESHOLD
  );
}

const ELIGIBILITY: Record<AchievementCode, (facts: AchievementFacts) => boolean> = {
  first_win: (facts) => facts.tasksCompleted >= 1,
  streak_3: (facts) => facts.streakLongest >= 3,
  streak_7: (facts) => facts.streakLongest >= 7,
  tasks_10: (facts) => facts.tasksCompleted >= 10,
  inbox_zero: (facts) => facts.inboxTriaged >= 1 && facts.inboxPending === 0,
  week_reviewed: (facts) => facts.reviewsDone >= 1,
  idea_shipped: (facts) => facts.ideasPromoted >= 1,
  comeback: (facts) => facts.comebacks >= 1,
  mission_5: (facts) => facts.missionsDone >= 5,
  level_5: (facts) => facts.level >= 5,
  plan_done: (facts) => facts.plansCompleted >= 1,
};

export function isAchievementEligible(
  code: AchievementCode,
  facts: AchievementFacts,
): boolean {
  return ELIGIBILITY[code](facts);
}

export interface AchievementAward {
  code: AchievementCode;
  xp: number;
}

export interface AchievementEvaluation {
  /** Newly unlocked achievements, in catalog order. */
  unlocked: AchievementAward[];
  /** XP events to persist; one per `unlocked` entry. */
  events: XpEvent[];
}

/**
 * Evaluates the catalog against current facts. Codes already in
 * `alreadyUnlocked` are skipped, so each achievement unlocks and pays once.
 */
export function evaluateAchievements(
  facts: AchievementFacts,
  alreadyUnlocked: readonly AchievementCode[],
  onDate: CalendarDate,
): AchievementEvaluation {
  const seen = new Set(alreadyUnlocked);
  const unlocked: AchievementAward[] = [];
  const events: XpEvent[] = [];

  for (const code of ACHIEVEMENT_CODES) {
    if (seen.has(code) || !isAchievementEligible(code, facts)) {
      continue;
    }
    const xp = achievementXp(code);
    seen.add(code);
    unlocked.push({ code, xp });
    events.push({ kind: "achievement", points: xp, refId: null, onDate });
  }

  return { unlocked, events };
}
