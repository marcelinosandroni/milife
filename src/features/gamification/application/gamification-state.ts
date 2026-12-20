import {
  type AchievementCode,
  type AchievementFacts,
  computeStreak,
  type DailyMission,
  EMPTY_ACHIEVEMENT_FACTS,
  evaluateAchievements,
  isComebackTask,
  type LevelProgress,
  levelProgress,
  missionForDay,
  type StreakState,
  xpEventFor,
} from "@/lib/domain/gamification";
import type { CalendarDate, XpEvent } from "@/lib/domain/kernel";
import { completeTask, sortTasks, type Task } from "@/lib/domain/tasks";

/**
 * Client-side gamification state: the ledger slice the widgets render.
 * Pure data — every number comes from `src/lib/domain/gamification`.
 */
export interface GamificationState {
  ownerId: string;
  today: CalendarDate;
  events: XpEvent[];
  tasks: Task[];
  unlocked: AchievementCode[];
}

export interface GamificationView {
  xpTotal: number;
  level: LevelProgress;
  streak: StreakState;
  mission: DailyMission;
  missionDoneToday: boolean;
  achievementsUnlocked: AchievementCode[];
  tasks: Task[];
}

/** A toast-worthy micro-win produced by a transition. */
export type GamificationAward =
  | { kind: "task_completed"; xp: number; title: string }
  | { kind: "mission_done"; xp: number; code: string }
  | { kind: "achievement"; xp: number; code: AchievementCode };

export interface GamificationOutcome {
  state: GamificationState;
  view: GamificationView;
  awards: GamificationAward[];
}

export type GamificationTransition =
  | { ok: true; outcome: GamificationOutcome }
  | { ok: false; error: string };

export function xpTotalOf(events: readonly XpEvent[]): number {
  return events.reduce((total, event) => total + event.points, 0);
}

/**
 * Counters the achievement catalog reads. Facts this slice does not track
 * (inbox, reviews, ideas, plans) stay at their empty defaults so eligibility
 * never invents progress the ledger does not have.
 */
export function achievementFactsOf(
  state: Pick<GamificationState, "events" | "tasks" | "today">,
  extra: Partial<AchievementFacts> = {},
): AchievementFacts {
  const count = (kind: XpEvent["kind"]): number =>
    state.events.filter((event) => event.kind === kind).length;
  const streak = computeStreak(state.events, state.today);

  return {
    ...EMPTY_ACHIEVEMENT_FACTS,
    tasksCompleted: count("task_completed"),
    streakLongest: streak.longest,
    reviewsDone: count("review_done"),
    ideasPromoted: count("idea_promoted"),
    comebacks: state.tasks.filter(isComebackTask).length,
    missionsDone: count("mission_done"),
    level: levelProgress(xpTotalOf(state.events)).level,
    ...extra,
  };
}

export function buildGamificationView(state: GamificationState): GamificationView {
  const xpTotal = xpTotalOf(state.events);
  return {
    xpTotal,
    level: levelProgress(xpTotal),
    streak: computeStreak(state.events, state.today),
    mission: missionForDay(state.ownerId, state.today),
    missionDoneToday: state.events.some(
      (event) => event.kind === "mission_done" && event.onDate === state.today,
    ),
    achievementsUnlocked: [...state.unlocked],
    tasks: sortTasks(state.tasks),
  };
}

/**
 * Builds the state from a seed ledger and settles achievements that are
 * already earned before the first interaction — those are past unlocks and
 * must not fire a toast when the screen opens.
 */
export function createGamificationState(input: {
  ownerId: string;
  today: CalendarDate;
  events: readonly XpEvent[];
  tasks: readonly Task[];
  unlocked?: readonly AchievementCode[];
}): GamificationState {
  const base: GamificationState = {
    ownerId: input.ownerId,
    today: input.today,
    events: [...input.events],
    tasks: [...input.tasks],
    unlocked: [...(input.unlocked ?? [])],
  };
  const evaluation = evaluateAchievements(
    achievementFactsOf(base),
    base.unlocked,
    base.today,
  );
  return {
    ...base,
    events: [...base.events, ...evaluation.events],
    unlocked: [...base.unlocked, ...evaluation.unlocked.map((award) => award.code)],
  };
}

function settle(
  state: GamificationState,
  events: readonly XpEvent[],
  onDate: CalendarDate,
): GamificationOutcome {
  const pending: GamificationState = { ...state, events: [...state.events, ...events] };
  const evaluation = evaluateAchievements(
    achievementFactsOf(pending),
    pending.unlocked,
    onDate,
  );
  const next: GamificationState = {
    ...pending,
    events: [...pending.events, ...evaluation.events],
    unlocked: [...pending.unlocked, ...evaluation.unlocked.map((award) => award.code)],
  };
  return {
    state: next,
    view: buildGamificationView(next),
    awards: evaluation.unlocked.map((award) => ({
      kind: "achievement" as const,
      xp: award.xp,
      code: award.code,
    })),
  };
}

export function applyCompleteTask(
  state: GamificationState,
  taskId: string,
  now: Date,
): GamificationTransition {
  const task = state.tasks.find((candidate) => candidate.id === taskId);
  if (!task) {
    return { ok: false, error: "task_not_found" };
  }
  const completed = completeTask(task, now);
  if (!completed.ok) {
    return { ok: false, error: completed.error.code };
  }

  const tasks = state.tasks.map((candidate) =>
    candidate.id === taskId ? completed.value.task : candidate,
  );
  const withTask: GamificationState = { ...state, tasks };
  const settled = settle(withTask, completed.value.events, state.today);
  const taskAwards: GamificationAward[] = completed.value.events.map((event) => ({
    kind: "task_completed",
    xp: event.points,
    title: task.title,
  }));

  return {
    ok: true,
    outcome: { ...settled, awards: [...taskAwards, ...settled.awards] },
  };
}

export function applyCompleteMission(state: GamificationState): GamificationTransition {
  const mission = missionForDay(state.ownerId, state.today);
  if (
    state.events.some(
      (event) => event.kind === "mission_done" && event.onDate === state.today,
    )
  ) {
    return { ok: false, error: "mission_already_done" };
  }

  const event = xpEventFor({ kind: "mission_done" }, state.today, null);
  const settled = settle(state, [event], state.today);
  return {
    ok: true,
    outcome: {
      ...settled,
      awards: [
        { kind: "mission_done", xp: event.points, code: mission.code },
        ...settled.awards,
      ],
    },
  };
}
