import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_BONUS_XP,
  ACHIEVEMENT_CODES,
  type AchievementFacts,
  achievementXp,
  activeStreakDates,
  computeStreak,
  computeStreakFromEvents,
  DAILY_MISSION_XP,
  EMPTY_ACHIEVEMENT_FACTS,
  evaluateAchievements,
  FIXED_ACTION_XP,
  isComebackTask,
  isStreakActiveKind,
  levelForXp,
  levelProgress,
  levelThreshold,
  MISSION_TEMPLATES,
  missionForDay,
  STREAK_BROKEN_MESSAGE,
  xpEventFor,
  xpForAction,
} from "@/lib/domain/gamification";
import { type CalendarDate, toCalendarDate } from "@/lib/domain/kernel";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_OWNER_ID = "00000000-0000-4000-8000-000000000002";
const TODAY: CalendarDate = "2026-12-20";

function facts(overrides: Partial<AchievementFacts> = {}): AchievementFacts {
  return { ...EMPTY_ACHIEVEMENT_FACTS, ...overrides };
}

describe("XP per action (plan §6 table)", () => {
  it("pays the fixed table for every non-priority action", () => {
    expect(FIXED_ACTION_XP).toEqual({
      capture: 1,
      triage: 2,
      habit_done: 5,
      idea_promoted: 15,
      mission_done: 20,
      review_done: 50,
    });
    expect(xpForAction({ kind: "capture" })).toBe(1);
    expect(xpForAction({ kind: "triage" })).toBe(2);
    expect(xpForAction({ kind: "habit_done" })).toBe(5);
    expect(xpForAction({ kind: "idea_promoted" })).toBe(15);
    expect(xpForAction({ kind: "mission_done" })).toBe(20);
    expect(xpForAction({ kind: "review_done" })).toBe(50);
  });

  it("pays task_completed by priority: P1 15, P2 10, P3 8, none 5", () => {
    expect(xpForAction({ kind: "task_completed", priority: "p1" })).toBe(15);
    expect(xpForAction({ kind: "task_completed", priority: "p2" })).toBe(10);
    expect(xpForAction({ kind: "task_completed", priority: "p3" })).toBe(8);
    expect(xpForAction({ kind: "task_completed", priority: null })).toBe(5);
  });

  it("pays achievement bonuses between 10 and 50 and plan_done 30", () => {
    for (const code of ACHIEVEMENT_CODES) {
      const bonus = xpForAction({ kind: "achievement", code });
      expect(bonus).toBe(ACHIEVEMENT_BONUS_XP[code]);
      expect(bonus).toBeGreaterThanOrEqual(10);
      expect(bonus).toBeLessThanOrEqual(50);
    }
    expect(achievementXp("plan_done")).toBe(30);
  });

  it("builds the XP event to persist with the São Paulo date", () => {
    const onDate = toCalendarDate(new Date("2026-12-21T02:30:00.000Z"));
    expect(onDate).toBe("2026-12-20");
    expect(
      xpEventFor({ kind: "task_completed", priority: "p1" }, onDate, "task-1"),
    ).toEqual({
      kind: "task_completed",
      points: 15,
      refId: "task-1",
      onDate: "2026-12-20",
    });
    expect(xpEventFor({ kind: "capture" }, TODAY)).toEqual({
      kind: "capture",
      points: 1,
      refId: null,
      onDate: TODAY,
    });
  });
});

describe("level curve 50·n·(n−1) and progress bar", () => {
  it("computes the golden thresholds: L2=100, L3=300, L4=600, L5=1000, L6=1500", () => {
    expect(levelThreshold(1)).toBe(0);
    expect(levelThreshold(2)).toBe(100);
    expect(levelThreshold(3)).toBe(300);
    expect(levelThreshold(4)).toBe(600);
    expect(levelThreshold(5)).toBe(1000);
    expect(levelThreshold(6)).toBe(1500);
    for (let n = 1; n <= 20; n += 1) {
      expect(levelThreshold(n)).toBe(50 * n * (n - 1));
    }
  });

  it("returns the largest n whose threshold is ≤ total XP", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(299)).toBe(2);
    expect(levelForXp(300)).toBe(3);
    expect(levelForXp(599)).toBe(3);
    expect(levelForXp(600)).toBe(4);
    expect(levelForXp(999)).toBe(4);
    expect(levelForXp(1000)).toBe(5);
    expect(levelForXp(1_499)).toBe(5);
    expect(levelForXp(1_500)).toBe(6);
  });

  it("reports progress inside the current level", () => {
    expect(levelProgress(160)).toEqual({
      level: 2,
      xpTotal: 160,
      levelFloor: 100,
      nextLevelAt: 300,
      xpIntoLevel: 60,
      xpToNextLevel: 140,
      progress: 60 / 200,
    });
    const exact = levelProgress(100);
    expect(exact.level).toBe(2);
    expect(exact.xpIntoLevel).toBe(0);
    expect(exact.progress).toBe(0);
    expect(levelProgress(299).progress).toBeCloseTo(199 / 200);
  });

  it("rejects negative or non-finite XP and invalid levels", () => {
    expect(() => levelForXp(-1)).toThrow(RangeError);
    expect(() => levelForXp(Number.NaN)).toThrow(RangeError);
    expect(() => levelThreshold(0)).toThrow(RangeError);
    expect(() => levelThreshold(2.5)).toThrow(RangeError);
  });
});

describe("streak (São Paulo calendar days)", () => {
  const event = (
    kind: "task_completed" | "capture" | "habit_done",
    onDate: CalendarDate,
  ) => ({
    kind,
    onDate,
  });

  it("counts only task_completed, habit_done, mission_done and review_done", () => {
    expect(isStreakActiveKind("task_completed")).toBe(true);
    expect(isStreakActiveKind("habit_done")).toBe(true);
    expect(isStreakActiveKind("mission_done")).toBe(true);
    expect(isStreakActiveKind("review_done")).toBe(true);
    expect(isStreakActiveKind("capture")).toBe(false);
    expect(isStreakActiveKind("triage")).toBe(false);
    expect(isStreakActiveKind("achievement")).toBe(false);
  });

  it("ignores capture-only days when building active dates", () => {
    const events = [
      event("capture", "2026-12-18"),
      event("capture", "2026-12-19"),
      event("habit_done", "2026-12-20"),
    ];
    expect(activeStreakDates(events)).toEqual(["2026-12-20"]);
    const state = computeStreak(events, TODAY);
    expect(state.current).toBe(1);
    expect(state.longest).toBe(1);
    expect(state.activeToday).toBe(true);
  });

  it("increments across consecutive active days and tracks the longest run", () => {
    const events = [
      event("task_completed", "2026-12-16"),
      event("habit_done", "2026-12-17"),
      event("task_completed", "2026-12-18"),
      event("task_completed", "2026-12-19"),
      event("task_completed", "2026-12-20"),
    ];
    const state = computeStreakFromEvents(events, TODAY);
    expect(state).toEqual({
      current: 5,
      longest: 5,
      activeToday: true,
      broken: false,
      message: null,
    });
  });

  it("breaks the streak when a day is empty (capture-only day still breaks)", () => {
    const events = [
      event("task_completed", "2026-12-16"),
      event("task_completed", "2026-12-17"),
      event("capture", "2026-12-18"),
      event("task_completed", "2026-12-19"),
      event("task_completed", "2026-12-20"),
    ];
    const state = computeStreak(events, TODAY);
    expect(state.current).toBe(2);
    expect(state.longest).toBe(2);
    expect(state.broken).toBe(false);

    const later = computeStreak(events, "2026-12-22");
    expect(later.current).toBe(0);
    expect(later.longest).toBe(2);
    expect(later.broken).toBe(true);
    expect(later.message).toBe(STREAK_BROKEN_MESSAGE);
    expect(later.message).toBe("Recomeça. Sem drama.");
  });

  it("keeps yesterday's chain while today is still open, then breaks after an empty day", () => {
    const events = [
      event("task_completed", "2026-12-18"),
      event("task_completed", "2026-12-19"),
    ];
    const openToday = computeStreak(events, "2026-12-20");
    expect(openToday).toMatchObject({
      current: 2,
      longest: 2,
      activeToday: false,
      broken: false,
      message: null,
    });

    const afterEmptyDay = computeStreak(events, "2026-12-21");
    expect(afterEmptyDay).toMatchObject({
      current: 0,
      longest: 2,
      activeToday: false,
      broken: true,
      message: STREAK_BROKEN_MESSAGE,
    });
  });

  it("restarts at 1 on the first active day after a break and keeps longest", () => {
    const events = [
      event("task_completed", "2026-12-15"),
      event("task_completed", "2026-12-16"),
      event("task_completed", "2026-12-17"),
      event("task_completed", "2026-12-20"),
    ];
    const state = computeStreak(events, TODAY);
    expect(state.current).toBe(1);
    expect(state.longest).toBe(3);
    expect(state.broken).toBe(false);
    expect(state.message).toBeNull();
  });

  it("reports zero without drama when the owner was never active", () => {
    const state = computeStreak([], TODAY);
    expect(state).toEqual({
      current: 0,
      longest: 0,
      activeToday: false,
      broken: false,
      message: null,
    });
  });

  it("maps late-night UTC instants to the São Paulo calendar day", () => {
    const onDate = toCalendarDate(new Date("2026-12-21T02:30:00.000Z"));
    const state = computeStreak([{ kind: "task_completed", onDate }], "2026-12-20");
    expect(state.current).toBe(1);
    expect(state.activeToday).toBe(true);
  });

  it("rejects an invalid calendar date", () => {
    expect(() => computeStreak([], "2026-02-30")).toThrow(RangeError);
  });
});

describe("achievements (unlock once)", () => {
  it("defines every code from plan §6 including plan_done", () => {
    expect([...ACHIEVEMENT_CODES]).toEqual([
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
    ]);
  });

  it("maps facts to each achievement rule", () => {
    const cases: Array<[Parameters<typeof evaluateAchievements>[0], string]> = [
      [facts({ tasksCompleted: 1 }), "first_win"],
      [facts({ streakLongest: 3 }), "streak_3"],
      [facts({ streakLongest: 7 }), "streak_7"],
      [facts({ tasksCompleted: 10 }), "tasks_10"],
      [facts({ inboxTriaged: 2, inboxPending: 0 }), "inbox_zero"],
      [facts({ reviewsDone: 1 }), "week_reviewed"],
      [facts({ ideasPromoted: 1 }), "idea_shipped"],
      [facts({ comebacks: 1 }), "comeback"],
      [facts({ missionsDone: 5 }), "mission_5"],
      [facts({ level: 5 }), "level_5"],
      [facts({ plansCompleted: 1 }), "plan_done"],
    ];
    for (const [caseFacts, expectedCode] of cases) {
      const result = evaluateAchievements(caseFacts, [], TODAY);
      expect(result.unlocked.map((award) => award.code)).toContain(expectedCode);
    }
    expect(evaluateAchievements(facts(), [], TODAY).unlocked).toEqual([]);
    expect(
      evaluateAchievements(facts({ inboxPending: 1, inboxTriaged: 2 }), [], TODAY)
        .unlocked,
    ).toEqual([]);
  });

  it("unlocks and pays each achievement only once", () => {
    const eligible = facts({ tasksCompleted: 10, streakLongest: 7 });
    const first = evaluateAchievements(eligible, [], TODAY);
    const firstCodes = first.unlocked.map((award) => award.code);
    expect(firstCodes).toEqual(["first_win", "streak_3", "streak_7", "tasks_10"]);
    expect(first.events).toHaveLength(4);
    expect(first.events[0]).toEqual({
      kind: "achievement",
      points: 10,
      refId: null,
      onDate: TODAY,
    });

    const second = evaluateAchievements(eligible, firstCodes, TODAY);
    expect(second).toEqual({ unlocked: [], events: [] });
  });

  it("unlocks only the new codes when some were already unlocked", () => {
    const result = evaluateAchievements(
      facts({ tasksCompleted: 10, missionsDone: 5 }),
      ["first_win", "tasks_10"],
      TODAY,
    );
    expect(result.unlocked).toEqual([{ code: "mission_5", xp: 20 }]);
    expect(result.events).toEqual([
      { kind: "achievement", points: 20, refId: null, onDate: TODAY },
    ]);
  });

  it("flags a comeback only for a completed task postponed at least 3 times", () => {
    expect(isComebackTask({ status: "concluida", postponedCount: 3 })).toBe(true);
    expect(isComebackTask({ status: "concluida", postponedCount: 2 })).toBe(false);
    expect(isComebackTask({ status: "foco", postponedCount: 5 })).toBe(false);
  });
});

describe("daily mission (deterministic by hash(owner_id, on_date))", () => {
  it("is stable across repeated calls for the same owner and date", () => {
    const first = missionForDay(OWNER_ID, TODAY);
    for (let render = 0; render < 10; render += 1) {
      expect(missionForDay(OWNER_ID, TODAY)).toEqual(first);
    }
    expect(first).toEqual({
      onDate: "2026-12-20",
      code: "complete_p1",
      titlePt: "Conclua 1 P1",
      titleEn: "Complete 1 P1",
      xp: DAILY_MISSION_XP,
    });
  });

  it("pins golden picks for known owner/day pairs", () => {
    expect(missionForDay(OWNER_ID, "2026-12-20").code).toBe("complete_p1");
    expect(missionForDay(OWNER_ID, "2026-12-21").code).toBe("low_energy_task");
    expect(missionForDay(OWNER_ID, "2026-12-22").code).toBe("log_habit");
  });

  it("varies by date and owner, always returning a catalog template", () => {
    const codesByDay = new Set<string>();
    for (let day = 1; day <= 30; day += 1) {
      const date = `2026-12-${String(day).padStart(2, "0")}` as CalendarDate;
      const mission = missionForDay(OWNER_ID, date);
      const template = MISSION_TEMPLATES.find((item) => item.code === mission.code);
      expect(template).toBeDefined();
      expect(mission.onDate).toBe(date);
      expect(mission.xp).toBe(20);
      codesByDay.add(mission.code);
    }
    expect(codesByDay.size).toBe(MISSION_TEMPLATES.length);

    const ownerCodes = new Set(
      ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"].map(
        (date) => missionForDay(OTHER_OWNER_ID, date as CalendarDate).code,
      ),
    );
    expect(ownerCodes.size).toBeGreaterThan(1);
  });

  it("rejects an empty owner and invalid dates", () => {
    expect(() => missionForDay("", TODAY)).toThrow(RangeError);
    expect(() => missionForDay(OWNER_ID, "2026-13-01")).toThrow(RangeError);
  });
});
