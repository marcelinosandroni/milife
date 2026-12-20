import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  focusEntriesFromSnapshot,
  loadInsightsScreen,
} from "@/features/insights/load-insights";

const TODAY = "2026-12-20";

describe("focusEntriesFromSnapshot", () => {
  it("reads focus.minutes from today's snapshot", () => {
    const snapshot = {
      ownerId: "owner-1",
      computedOn: TODAY,
      windowDays: 30,
      metrics: { focus: { minutes: 860 } },
    };
    expect(focusEntriesFromSnapshot(snapshot, TODAY)).toEqual([
      { onDate: TODAY, minutes: 860 },
    ]);
  });

  it("reads zero minutes when the snapshot is missing or malformed", () => {
    expect(focusEntriesFromSnapshot(null, TODAY)).toEqual([]);
    expect(
      focusEntriesFromSnapshot(
        { ownerId: "o", computedOn: TODAY, windowDays: 30, metrics: {} },
        TODAY,
      ),
    ).toEqual([]);
    expect(
      focusEntriesFromSnapshot(
        {
          ownerId: "o",
          computedOn: TODAY,
          windowDays: 30,
          metrics: { focus: { minutes: -5 } },
        },
        TODAY,
      ),
    ).toEqual([]);
    expect(
      focusEntriesFromSnapshot(
        {
          ownerId: "o",
          computedOn: TODAY,
          windowDays: 30,
          metrics: { focus: { minutes: "860" as unknown as number } },
        },
        TODAY,
      ),
    ).toEqual([]);
  });
});

describe("loadInsightsScreen", () => {
  it("feeds computeInsights from the owner repos and returns only view-safe areas", async () => {
    const calls: string[] = [];
    const ctx = {
      userId: "owner-1",
      now: new Date(`${TODAY}T15:00:00.000Z`),
      repos: {
        tasks: {
          list: async () => {
            calls.push("tasks");
            return [
              {
                id: "t1",
                ownerId: "owner-1",
                title: "Tarefa",
                status: "concluida",
                priority: "p1",
                postponedCount: 0,
                completedAt: new Date("2026-12-19T12:00:00.000Z"),
                areaId: "a1",
              },
            ];
          },
        },
        areas: {
          list: async () => {
            calls.push("areas");
            return [
              {
                id: "a1",
                ownerId: "owner-1",
                namePt: "Carreira",
                nameEn: "Career",
                slug: "carreira",
              },
            ];
          },
        },
        ideas: {
          list: async () => {
            calls.push("ideas");
            return [];
          },
        },
        content: {
          listHabits: async () => {
            calls.push("habits");
            return [{ id: "h1", active: true }];
          },
          listHabitLogs: async () => {
            calls.push("habitLogs");
            return [{ habitId: "h1", onDate: TODAY, done: true }];
          },
        },
        insights: {
          findSnapshot: async (_ownerId: string, _day: string, _window: number) => {
            calls.push("snapshot");
            return {
              ownerId: "owner-1",
              computedOn: TODAY,
              windowDays: 30,
              metrics: { focus: { minutes: 860 } },
            };
          },
        },
      },
    } as unknown as Parameters<typeof loadInsightsScreen>[0];

    const data = await loadInsightsScreen(ctx);

    expect(calls.sort()).toEqual([
      "areas",
      "habitLogs",
      "habits",
      "ideas",
      "snapshot",
      "tasks",
    ]);
    expect(data.insights.labels.focus).toBe("14h20m");
    expect(data.insights.labels.consistency).toBe("100%");
    expect(data.insights.habits.done).toBe(1);
    expect(data.areas).toEqual([{ id: "a1", namePt: "Carreira", nameEn: "Career" }]);
  });
});
