import { describe, expect, it } from "vitest";
import {
  completeTask,
  createTask,
  daysOverdue,
  postponeTask,
  sortTasks,
  TASK_COMPLETION_XP,
  type Task,
  taskCompletionXp,
} from "@/lib/domain/tasks";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const AREA_ID = "00000000-0000-4000-8000-000000000002";
const NOW = new Date("2026-12-20T13:00:00.000Z");

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    ownerId: OWNER_ID,
    title: "Estudar SQL",
    notes: null,
    areaId: AREA_ID,
    energy: "alta",
    status: "foco",
    priority: "p1",
    dueOn: "2026-12-20",
    postponedCount: 0,
    completedAt: null,
    createdAt: new Date("2026-12-10T13:00:00.000Z"),
    updatedAt: new Date("2026-12-10T13:00:00.000Z"),
    ...overrides,
  };
}

describe("createTask", () => {
  it("builds a focused task when a priority is given", () => {
    const result = createTask(
      {
        id: "00000000-0000-4000-8000-000000000011",
        ownerId: OWNER_ID,
        title: "  Estudar SQL  ",
        areaId: AREA_ID,
        energy: "alta",
        priority: "p2",
        dueOn: "2026-12-21",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      value: {
        id: "00000000-0000-4000-8000-000000000011",
        ownerId: OWNER_ID,
        title: "Estudar SQL",
        notes: null,
        areaId: AREA_ID,
        energy: "alta",
        status: "foco",
        priority: "p2",
        dueOn: "2026-12-21",
        postponedCount: 0,
        completedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    });
  });

  it("defaults to pending with medium energy when no priority is given", () => {
    const result = createTask(
      { id: "id-2", ownerId: OWNER_ID, title: "Pagar conta" },
      NOW,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe("pendente");
    expect(result.value.energy).toBe("media");
    expect(result.value.priority).toBeNull();
    expect(result.value.dueOn).toBeNull();
    expect(result.value.notes).toBeNull();
  });

  it("keeps an explicit status such as backlog", () => {
    const result = createTask(
      { id: "id-3", ownerId: OWNER_ID, title: "Ler livro", status: "backlog" },
      NOW,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe("backlog");
  });

  it("trims notes and treats blank notes as absent", () => {
    const result = createTask(
      { id: "id-4", ownerId: OWNER_ID, title: "Notas", notes: "   " },
      NOW,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.notes).toBeNull();
  });

  it("rejects a blank title", () => {
    expect(createTask({ id: "id-5", ownerId: OWNER_ID, title: "   " }, NOW)).toEqual({
      ok: false,
      error: { code: "title_required" },
    });
  });

  it("rejects an impossible due date", () => {
    expect(
      createTask({ id: "id-6", ownerId: OWNER_ID, title: "X", dueOn: "2026-02-30" }, NOW),
    ).toEqual({ ok: false, error: { code: "invalid_due_on", dueOn: "2026-02-30" } });
  });
});

describe("postponeTask", () => {
  it("adds one to postponedCount and marks the task as adiada", () => {
    const task = makeTask();
    const later = new Date("2026-12-21T13:00:00.000Z");

    const result = postponeTask(task, later);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe("adiada");
    expect(result.value.postponedCount).toBe(1);
    expect(result.value.updatedAt).toBe(later);
    expect(result.value.dueOn).toBe("2026-12-20");
    expect(task.postponedCount).toBe(0);
    expect(task.status).toBe("foco");
  });

  it("accumulates across repeated postponements", () => {
    let result = postponeTask(makeTask(), NOW);
    let task = result.ok ? result.value : null;
    for (let i = 0; i < 3; i += 1) {
      result = postponeTask(task as Task, NOW);
      task = result.ok ? result.value : null;
    }

    expect(task?.postponedCount).toBe(4);
  });

  it("moves the due date when one is given and clears it with null", () => {
    const moved = postponeTask(makeTask(), NOW, "2026-12-27");
    expect(moved.ok && moved.value.dueOn).toBe("2026-12-27");

    const cleared = postponeTask(makeTask(), NOW, null);
    expect(cleared.ok && cleared.value.dueOn).toBeNull();
  });

  it("rejects postponing a completed task", () => {
    const done = makeTask({ status: "concluida", completedAt: NOW });

    expect(postponeTask(done, NOW)).toEqual({
      ok: false,
      error: { code: "task_already_completed" },
    });
  });

  it("rejects an invalid due date", () => {
    expect(postponeTask(makeTask(), NOW, "2026-02-30")).toEqual({
      ok: false,
      error: { code: "invalid_due_on", dueOn: "2026-02-30" },
    });
  });
});

describe("completeTask", () => {
  it("marks the task done and emits a task_completed XP event", () => {
    const task = makeTask({ priority: "p1" });
    const instant = new Date("2026-12-21T02:30:00.000Z");

    const result = completeTask(task, instant);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.task.status).toBe("concluida");
    expect(result.value.task.completedAt).toBe(instant);
    expect(result.value.task.updatedAt).toBe(instant);
    expect(result.value.events).toEqual([
      {
        kind: "task_completed",
        points: 15,
        refId: task.id,
        onDate: "2026-12-20",
      },
    ]);
    expect(task.status).toBe("foco");
    expect(task.completedAt).toBeNull();
  });

  it.each([
    ["p1", 15],
    ["p2", 10],
    ["p3", 8],
    [null, 5],
  ] as const)("pays the plan golden XP for priority %s (%s)", (priority, points) => {
    expect(taskCompletionXp(priority)).toBe(points);
    expect(TASK_COMPLETION_XP[priority ?? "none"]).toBe(points);

    const result = completeTask(makeTask({ priority }), NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.events).toHaveLength(1);
    expect(result.value.events[0]?.points).toBe(points);
  });

  it("emits one event with the São Paulo calendar day", () => {
    const result = completeTask(makeTask(), new Date("2026-12-21T02:30:00.000Z"));

    expect(result.ok && result.value.events).toHaveLength(1);
    expect(result.ok && result.value.events[0]?.onDate).toBe("2026-12-20");
  });

  it("rejects completing an already completed task and emits no event", () => {
    const done = makeTask({ status: "concluida", completedAt: NOW });

    expect(completeTask(done, NOW)).toEqual({
      ok: false,
      error: { code: "task_already_completed" },
    });
  });
});

describe("daysOverdue", () => {
  it("counts calendar days late in São Paulo time", () => {
    const task = makeTask({ dueOn: "2026-12-09" });

    expect(daysOverdue(task, "2026-12-20")).toBe(11);
    expect(daysOverdue(task, "2026-12-09")).toBe(0);
    expect(daysOverdue(task, "2026-12-08")).toBe(0);
  });

  it("counts across the year boundary", () => {
    const task = makeTask({ dueOn: "2025-12-30" });

    expect(daysOverdue(task, "2026-01-02")).toBe(3);
  });

  it("is zero without a due date or for completed tasks", () => {
    expect(daysOverdue(makeTask({ dueOn: null }), "2026-12-20")).toBe(0);
    expect(
      daysOverdue(makeTask({ dueOn: "2026-12-01", status: "concluida" }), "2026-12-20"),
    ).toBe(0);
  });
});

describe("sortTasks", () => {
  it("orders by priority, then energy, then due date, then id without mutating input", () => {
    const p3 = makeTask({ id: "d", priority: "p3", energy: "alta", dueOn: "2026-12-20" });
    const none = makeTask({
      id: "e",
      priority: null,
      energy: "alta",
      dueOn: "2026-12-20",
    });
    const p1Low = makeTask({ id: "c", priority: "p1", energy: "baixa", dueOn: null });
    const p1HighLater = makeTask({
      id: "b",
      priority: "p1",
      energy: "alta",
      dueOn: "2026-12-25",
    });
    const p1HighSooner = makeTask({
      id: "a",
      priority: "p1",
      energy: "alta",
      dueOn: "2026-12-21",
    });
    const input = [none, p3, p1Low, p1HighLater, p1HighSooner];

    expect(sortTasks(input).map((task) => task.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(input.map((task) => task.id)).toEqual(["e", "d", "c", "b", "a"]);
  });

  it("puts tasks without a due date after dated peers of the same rank", () => {
    const undated = makeTask({ id: "a", priority: "p2", dueOn: null });
    const dated = makeTask({ id: "b", priority: "p2", dueOn: "2026-12-21" });

    expect(sortTasks([undated, dated]).map((task) => task.id)).toEqual(["b", "a"]);
  });
});
