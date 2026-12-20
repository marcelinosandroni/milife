import { describe, expect, it } from "vitest";

import {
  createDemoGamificationState,
  DEMO_OWNER_ID,
  DEMO_TASK_IDS,
} from "@/features/gamification/application/demo-seed";
import {
  applyCompleteMission,
  applyCompleteTask,
  buildGamificationView,
  type GamificationState,
  xpTotalOf,
} from "@/features/gamification/application/gamification-state";
import {
  ACHIEVEMENT_BONUS_XP,
  levelProgress,
  missionForDay,
} from "@/lib/domain/gamification";
import { addDays, type CalendarDate } from "@/lib/domain/kernel";
import { createTask } from "@/lib/domain/tasks";

const TODAY: CalendarDate = "2026-12-20";
const NOON = new Date(`${TODAY}T15:00:00.000Z`);

describe("gamification state — demo seed", () => {
  it("settles the pre-earned streak achievement and starts at 30 XP, level 1", () => {
    const state = createDemoGamificationState(TODAY);
    const view = buildGamificationView(state);

    expect(view.xpTotal).toBe(30);
    expect(view.level.level).toBe(1);
    expect(view.level.progress).toBeCloseTo(0.3, 5);
    expect(view.streak.current).toBe(3);
    expect(view.streak.activeToday).toBe(true);
    expect(view.missionDoneToday).toBe(false);
    expect(view.achievementsUnlocked).toEqual(["streak_3"]);
    expect(view.tasks).toHaveLength(3);
  });

  it("derives the mission from the domain hash for owner + São Paulo date", () => {
    const view = buildGamificationView(createDemoGamificationState(TODAY));
    expect(view.mission).toEqual(missionForDay(DEMO_OWNER_ID, TODAY));
  });
});

describe("gamification state — task completion", () => {
  it("pays task XP, unlocks first_win once and shows it in the ledger", () => {
    const state = createDemoGamificationState(TODAY);
    const first = applyCompleteTask(state, DEMO_TASK_IDS.architectureRfc, NOON);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    expect(first.outcome.awards).toEqual([
      { kind: "task_completed", xp: 15, title: "Fechar RFC de arquitetura multi-região" },
      { kind: "achievement", xp: ACHIEVEMENT_BONUS_XP.first_win, code: "first_win" },
    ]);
    expect(first.outcome.view.xpTotal).toBe(55);
    expect(first.outcome.view.level.level).toBe(1);
    expect(first.outcome.view.streak.current).toBe(3);
    expect(first.outcome.view.achievementsUnlocked).toEqual(["streak_3", "first_win"]);
    expect(
      first.outcome.view.tasks.find((task) => task.id === DEMO_TASK_IDS.architectureRfc)
        ?.status,
    ).toBe("concluida");

    const second = applyCompleteTask(
      first.outcome.state,
      DEMO_TASK_IDS.etfContribution,
      NOON,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    expect(second.outcome.awards).toEqual([
      {
        kind: "task_completed",
        xp: 10,
        title: "Revisar aporte trimestral de ETFs",
      },
    ]);
    expect(second.outcome.view.xpTotal).toBe(65);
    expect(
      second.outcome.view.achievementsUnlocked.filter((code) => code === "first_win"),
    ).toHaveLength(1);
  });

  it("rejects unknown and already-completed tasks without touching the ledger", () => {
    const state = createDemoGamificationState(TODAY);
    expect(applyCompleteTask(state, "missing-id", NOON)).toEqual({
      ok: false,
      error: "task_not_found",
    });

    const first = applyCompleteTask(state, DEMO_TASK_IDS.architectureRfc, NOON);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(
      applyCompleteTask(first.outcome.state, DEMO_TASK_IDS.architectureRfc, NOON),
    ).toEqual({
      ok: false,
      error: "task_already_completed",
    });
  });

  it("levels up on the domain curve when completion crosses 100 XP", () => {
    const task = createTask(
      {
        id: DEMO_TASK_IDS.architectureRfc,
        ownerId: "owner-1",
        title: "P1",
        priority: "p1",
      },
      NOON,
    );
    if (!task.ok) throw new Error("seed failed");
    const state: GamificationState = {
      ownerId: "owner-1",
      today: TODAY,
      tasks: [task.value],
      unlocked: ["streak_3", "week_reviewed", "idea_shipped"],
      events: [
        { kind: "habit_done", points: 5, refId: null, onDate: addDays(TODAY, -2) },
        { kind: "review_done", points: 50, refId: null, onDate: addDays(TODAY, -2) },
        { kind: "idea_promoted", points: 15, refId: null, onDate: addDays(TODAY, -1) },
        { kind: "mission_done", points: 20, refId: null, onDate: TODAY },
        { kind: "habit_done", points: 5, refId: null, onDate: TODAY },
      ],
    };

    const before = buildGamificationView(state);
    expect(before.xpTotal).toBe(95);
    expect(before.level).toEqual(levelProgress(95));
    expect(before.level.level).toBe(1);
    expect(before.level.progress).toBeCloseTo(0.95, 5);

    const after = applyCompleteTask(state, DEMO_TASK_IDS.architectureRfc, NOON);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(after.outcome.view.xpTotal).toBe(120);
    expect(after.outcome.view.level.level).toBe(2);
    expect(after.outcome.view.level.levelFloor).toBe(100);
    expect(after.outcome.view.level.nextLevelAt).toBe(300);
    expect(after.outcome.view.level.progress).toBeCloseTo(0.1, 5);
  });
});

describe("gamification state — mission completion", () => {
  it("pays 20 XP once per day and keeps the streak active", () => {
    const state = createDemoGamificationState(TODAY);
    const done = applyCompleteMission(state);
    expect(done.ok).toBe(true);
    if (!done.ok) return;

    expect(done.outcome.awards).toEqual([
      { kind: "mission_done", xp: 20, code: missionForDay(DEMO_OWNER_ID, TODAY).code },
    ]);
    expect(done.outcome.view.xpTotal).toBe(50);
    expect(done.outcome.view.missionDoneToday).toBe(true);
    expect(done.outcome.view.streak.current).toBe(3);
    expect(xpTotalOf(done.outcome.state.events)).toBe(50);

    expect(applyCompleteMission(done.outcome.state)).toEqual({
      ok: false,
      error: "mission_already_done",
    });
  });
});

describe("gamification state — achievement facts", () => {
  it("keeps untracked slices at zero instead of inventing progress", () => {
    const state = createDemoGamificationState(TODAY);
    const view = buildGamificationView(state);
    expect(view.achievementsUnlocked).not.toContain("inbox_zero");
    expect(view.achievementsUnlocked).not.toContain("plan_done");
    expect(view.achievementsUnlocked).not.toContain("week_reviewed");
  });

  it("does not unlock the same code twice across repeated transitions", () => {
    let state: GamificationState = createDemoGamificationState(TODAY);
    for (const id of Object.values(DEMO_TASK_IDS)) {
      const transition = applyCompleteTask(state, id, NOON);
      if (!transition.ok) throw new Error(transition.error);
      state = transition.outcome.state;
    }
    expect(state.unlocked.filter((code) => code === "first_win")).toHaveLength(1);
    expect(state.events.filter((event) => event.kind === "achievement")).toHaveLength(2);
  });
});
