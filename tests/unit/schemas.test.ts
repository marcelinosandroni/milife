import { describe, expect, it } from "vitest";
import {
  CalendarDateSchema,
  CaptureDraftSchema,
  IdSchema,
  TaskSchema,
  XpEventSchema,
} from "@/lib/domain/schemas";
import type { Task } from "@/lib/domain/tasks";

const ID = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2026-12-20T13:00:00.000Z");

const validTask: Task = {
  id: ID,
  ownerId: "00000000-0000-4000-8000-000000000002",
  title: "Estudar SQL",
  notes: null,
  areaId: "00000000-0000-4000-8000-000000000003",
  energy: "alta",
  status: "foco",
  priority: "p1",
  dueOn: "2026-12-20",
  postponedCount: 0,
  completedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

describe("domain schemas", () => {
  it("validates ids and real calendar dates", () => {
    expect(IdSchema.safeParse(ID).success).toBe(true);
    expect(IdSchema.safeParse("task-1").success).toBe(false);
    expect(CalendarDateSchema.safeParse("2026-12-20").success).toBe(true);
    expect(CalendarDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(CalendarDateSchema.safeParse("20/12/2026").success).toBe(false);
  });

  it("accepts a valid task and rejects boundary violations", () => {
    expect(TaskSchema.safeParse(validTask).success).toBe(true);
    expect(TaskSchema.safeParse({ ...validTask, status: "archived" }).success).toBe(
      false,
    );
    expect(TaskSchema.safeParse({ ...validTask, energy: "turbo" }).success).toBe(false);
    expect(TaskSchema.safeParse({ ...validTask, priority: "p4" }).success).toBe(false);
    expect(TaskSchema.safeParse({ ...validTask, title: "   " }).success).toBe(false);
    expect(TaskSchema.safeParse({ ...validTask, dueOn: "2026-02-30" }).success).toBe(
      false,
    );
    expect(TaskSchema.safeParse({ ...validTask, postponedCount: -1 }).success).toBe(
      false,
    );
  });

  it("validates XP events and their positive points", () => {
    const event = {
      kind: "task_completed",
      points: 15,
      refId: ID,
      onDate: "2026-12-20",
    };

    expect(XpEventSchema.safeParse(event).success).toBe(true);
    expect(XpEventSchema.safeParse({ ...event, points: 0 }).success).toBe(false);
    expect(XpEventSchema.safeParse({ ...event, kind: "bonus" }).success).toBe(false);
    expect(XpEventSchema.safeParse({ ...event, onDate: "2026-13-01" }).success).toBe(
      false,
    );
  });

  it("validates capture drafts, including the token-only empty text", () => {
    const draft = {
      rawText: "#estudos !alta /hoje",
      text: "",
      areaSlug: "estudos",
      energy: "alta",
      dueOn: "2026-12-20",
    };

    expect(CaptureDraftSchema.safeParse(draft).success).toBe(true);
    expect(CaptureDraftSchema.safeParse({ ...draft, areaSlug: "Estudos!" }).success).toBe(
      false,
    );
    expect(CaptureDraftSchema.safeParse({ ...draft, energy: "turbo" }).success).toBe(
      false,
    );
  });
});
