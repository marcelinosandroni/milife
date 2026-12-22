import { describe, expect, it } from "vitest";
import {
  buildTodayView,
  criticalAlertCount,
  HABIT_STREAK_LOOKBACK_DAYS,
  habitStreakDays,
  weekCommitmentsOf,
} from "@/features/today/today-view";
import { diagnoseDay } from "@/lib/ai/assistant";
import { computeStreak, missionForDay } from "@/lib/domain/gamification";
import { type HabitLog, habitsOfDay } from "@/lib/domain/habits";
import type { XpEventKind } from "@/lib/domain/kernel";
import type { Task } from "@/lib/domain/tasks";
import { buildSeedDataset } from "@/lib/seed/dataset";
import { GOLDEN, weekCommitmentsFor } from "@/lib/seed/golden";

const locale = "pt-BR" as const;

async function seedView() {
  const dataset = buildSeedDataset();
  const today = dataset.today;
  const logs = dataset.habitLogs as readonly HabitLog[];
  const xpEvents = dataset.xpEvents.map((event) => ({
    kind: event.kind as XpEventKind,
    points: event.points,
    onDate: event.onDate,
  }));
  const dayHabits = habitsOfDay(dataset.habits, logs, today);
  const streak = computeStreak(xpEvents, today);
  const diagnosis = await diagnoseDay(
    {
      today,
      tasks: dataset.tasks,
      habits: dayHabits.map((status) => ({ done: status.doneToday })),
      streakDays: streak.current,
      weekCommitments: weekCommitmentsFor(dataset.tasks, today),
    },
    { locale },
  );
  const mission = missionForDay(dataset.ownerId, today);
  const view = buildTodayView({
    today,
    ownerId: dataset.ownerId,
    locale,
    tasks: dataset.tasks,
    areas: dataset.areas,
    plans: dataset.plans,
    habits: dataset.habits,
    habitLogs: logs,
    xpEvents,
    mission,
    missionDone: false,
    diagnostic: diagnosis.output,
  });
  return { dataset, view, diagnosis };
}

describe("today view — golden seed contract", () => {
  it("reproduces the Stitch numbers from the seed facts", async () => {
    const { view } = await seedView();

    expect(view.priorities).toHaveLength(3);
    expect(view.priorities[0]?.priority).toBe("p1");
    expect(view.priorities.every((priority) => priority.title.length > 0)).toBe(true);
    expect(view.priorities.some((priority) => priority.overdueDays === 11)).toBe(true);
    expect(view.prioritiesDoneToday).toBe(1);

    expect(view.consistency.percent).toBe(GOLDEN.insights.consistencyPercent);
    expect(view.consistency.delivered).toBe(GOLDEN.insights.delivered);
    expect(view.consistency.commitments).toBe(GOLDEN.insights.commitments);

    expect(view.habits).toHaveLength(GOLDEN.counts.habits);
    expect(view.habitsSummary).toMatchObject({
      done: GOLDEN.insights.habitsDone,
      total: GOLDEN.insights.habitsTotal,
    });

    expect(view.areas).toHaveLength(GOLDEN.counts.areas);
    expect(view.areas.every((area) => area.activeTasks >= 0)).toBe(true);
    expect(view.areas.filter((area) => area.pulse === "atencao").length).toBeGreaterThan(
      0,
    );

    expect(view.streak.current).toBe(GOLDEN.streak.current);
    expect(view.streak.longest).toBe(GOLDEN.streak.longest);
    expect(view.xpTotal).toBeGreaterThan(0);
    expect(view.mission.titlePt.length).toBeGreaterThan(0);
    expect(view.empty).toBe(false);
  });

  it("grounds the diagnosis in the 11-day overdue task", async () => {
    const { view, diagnosis } = await seedView();

    expect(view.alerts).toBeGreaterThan(0);
    expect(view.alerts).toBe(
      criticalAlertCount((await seedView()).dataset.tasks, view.today),
    );
    expect(diagnosis.output.headline).toContain("11 dias");
    expect(view.diagnostic.headline).toBe(diagnosis.output.headline);
    expect(view.diagnostic.diagnosis.length).toBeGreaterThan(0);
    expect(view.diagnostic.evidence.length).toBeGreaterThan(0);
    expect(view.diagnostic.action.length).toBeGreaterThan(0);
  });

  it("computes habit streaks from consecutive done days", async () => {
    const { dataset, view } = await seedView();
    const doneHabit = view.habits.find((habit) => habit.doneToday);
    const openHabit = view.habits.find((habit) => !habit.doneToday);

    expect(doneHabit).toBeDefined();
    expect(openHabit).toBeDefined();
    if (doneHabit) expect(doneHabit.streakDays).toBeGreaterThanOrEqual(1);
    if (openHabit) expect(openHabit.streakDays).toBeGreaterThanOrEqual(0);
    expect(view.habits.filter((habit) => habit.streakDays > 0).length).toBeGreaterThan(0);
    expect(dataset.habits).toHaveLength(4);
  });

  it("week commitments helper matches the golden rule", async () => {
    const { dataset, view } = await seedView();
    const golden = weekCommitmentsFor(dataset.tasks, dataset.today);
    const ours = weekCommitmentsOf(dataset.tasks, dataset.today);

    expect(ours).toHaveLength(golden.length);
    expect(view.consistency.commitments).toBe(golden.length);
  });
});

describe("today view — pure helpers", () => {
  const makeLog = (habitId: string, onDate: string): HabitLog => ({
    habitId,
    onDate,
    done: true,
  });

  it("counts a streak that survives an open today when yesterday was done", () => {
    const logs = [makeLog("h", "2026-12-19"), makeLog("h", "2026-12-18")];
    expect(habitStreakDays(logs, "h", "2026-12-20")).toBe(2);
    expect(habitStreakDays(logs, "h", "2026-12-21")).toBe(0);
  });

  it("caps the habit streak lookback", () => {
    expect(HABIT_STREAK_LOOKBACK_DAYS).toBe(60);
    const logs = [makeLog("h", "2026-12-20"), makeLog("h", "2026-12-19")];
    expect(habitStreakDays(logs, "h", "2026-12-20")).toBe(2);
  });

  const task = (overrides: Partial<Task>): Task => ({
    id: "t",
    ownerId: "owner",
    title: "Tarefa",
    notes: null,
    areaId: null,
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: new Date("2026-12-01T12:00:00Z"),
    updatedAt: new Date("2026-12-01T12:00:00Z"),
    ...overrides,
  });

  it("counts only open overdue tasks as critical alerts", () => {
    const tasks = [
      task({ id: "a", dueOn: "2026-12-09" }),
      task({ id: "b", dueOn: "2026-12-10" }),
      task({
        id: "c",
        dueOn: "2026-12-09",
        status: "concluida",
        completedAt: new Date("2026-12-11T12:00:00Z"),
      }),
      task({ id: "d", dueOn: "2026-12-20" }),
      task({ id: "e", dueOn: null }),
    ];
    expect(criticalAlertCount(tasks, "2026-12-20")).toBe(2);
  });

  it("returns an empty view when the owner has nothing yet", async () => {
    const diagnosis = await diagnoseDay(
      { today: "2026-12-20", tasks: [], habits: [], streakDays: 0, weekCommitments: [] },
      { locale },
    );
    const today = "2026-12-20";
    const view = buildTodayView({
      today,
      ownerId: "owner",
      locale,
      tasks: [],
      areas: [],
      plans: [],
      habits: [],
      habitLogs: [],
      xpEvents: [],
      mission: missionForDay("owner", today),
      missionDone: false,
      diagnostic: diagnosis.output,
    });

    expect(view.empty).toBe(true);
    expect(view.alerts).toBe(0);
    expect(view.priorities).toEqual([]);
    expect(view.habits).toEqual([]);
    expect(view.areas).toEqual([]);
    expect(view.consistency.percent).toBe(0);
    expect(view.streak.current).toBe(0);
  });
});
