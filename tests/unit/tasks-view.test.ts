import { describe, expect, it } from "vitest";
import {
  ALL_FILTER,
  areaCounts,
  countByEnergy,
  dueInfo,
  filterTasks,
  formatDueShort,
  groupTasksByStatus,
  isCompletedOn,
  selectQueueTasks,
} from "@/features/tasks/task-view";
import type { Area } from "@/lib/domain/areas";
import type { Task } from "@/lib/domain/tasks";
import { buildSeedDataset, SEED_TODAY } from "@/lib/seed/dataset";

const OWNER = "11111111-1111-4111-8111-111111111111";

function task(overrides: Partial<Task> & Pick<Task, "id">): Task {
  return {
    ownerId: OWNER,
    title: `Tarefa ${overrides.id}`,
    notes: null,
    areaId: null,
    energy: "media",
    status: "pendente",
    priority: "p3",
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    updatedAt: new Date("2026-12-01T12:00:00.000Z"),
    ...overrides,
  };
}

function area(id: string, name: string, sort: number): Area {
  return {
    id,
    ownerId: OWNER,
    parentId: null,
    slug: id,
    namePt: name,
    nameEn: name,
    intentionPt: "",
    intentionEn: "",
    pulse: "estavel",
    sort,
  };
}

const AREA_A = area("area-a", "Carreira", 1);
const AREA_B = area("area-b", "Estudos", 2);
const AREA_C = area("area-c", "Saúde", 3);

const TASKS: Task[] = [
  task({
    id: "t1",
    title: "Fechar RFC",
    status: "foco",
    areaId: AREA_A.id,
    energy: "alta",
    priority: "p1",
    dueOn: "2026-12-20",
  }),
  task({
    id: "t2",
    title: "Atualizar currículo",
    status: "adiada",
    areaId: AREA_A.id,
    energy: "media",
    priority: "p2",
    dueOn: "2026-12-18",
    postponedCount: 1,
  }),
  task({
    id: "t3",
    title: "Ler capítulo",
    status: "pendente",
    areaId: AREA_B.id,
    energy: "alta",
    priority: "p2",
    dueOn: "2026-12-22",
  }),
  task({
    id: "t4",
    title: "Caminhar",
    status: "pendente",
    areaId: AREA_C.id,
    energy: "baixa",
  }),
  task({
    id: "t5",
    title: "Lavar roupa",
    status: "backlog",
    areaId: AREA_C.id,
    energy: "baixa",
    priority: null,
    dueOn: "2026-12-19",
  }),
  task({
    id: "t6",
    title: "Fechar contrato",
    status: "concluida",
    areaId: AREA_A.id,
    energy: "alta",
    completedAt: new Date("2026-12-20T12:00:00.000Z"),
  }),
  task({
    id: "t7",
    title: "Tarefa antiga",
    status: "concluida",
    areaId: AREA_B.id,
    completedAt: new Date("2026-12-15T12:00:00.000Z"),
  }),
];

describe("selectQueueTasks", () => {
  it("keeps active tasks plus the ones completed today, dropping older completions", () => {
    const queue = selectQueueTasks(TASKS, "2026-12-20");
    const ids = queue.map((item) => item.id);
    expect(ids).toContain("t6");
    expect(ids).not.toContain("t7");
    expect(queue).toHaveLength(6);
  });

  it("keeps the Stitch seed's 14 active tasks plus today's completion", () => {
    const dataset = buildSeedDataset();
    const queue = selectQueueTasks(dataset.tasks, SEED_TODAY);
    const active = queue.filter((item) => item.status !== "concluida");
    expect(active).toHaveLength(14);
    expect(queue).toHaveLength(15);
  });

  it("treats a completion near midnight in São Paulo by its local day", () => {
    const lateNight = task({
      id: "late",
      status: "concluida",
      completedAt: new Date("2026-12-21T02:30:00.000Z"), // 23:30 on the 20th in SP
    });
    expect(isCompletedOn(lateNight, "2026-12-20")).toBe(true);
    expect(isCompletedOn(lateNight, "2026-12-21")).toBe(false);
  });
});

describe("filterTasks", () => {
  const queue = selectQueueTasks(TASKS, "2026-12-20");

  it("filters by area and energy, and combines both", () => {
    expect(filterTasks(queue, { areaId: AREA_A.id, energy: ALL_FILTER })).toHaveLength(3);
    expect(filterTasks(queue, { areaId: ALL_FILTER, energy: "alta" })).toHaveLength(3);
    expect(
      filterTasks(queue, { areaId: AREA_A.id, energy: "alta" }).map((item) => item.id),
    ).toEqual(["t1", "t6"]);
    expect(filterTasks(queue, { areaId: AREA_C.id, energy: "alta" })).toHaveLength(0);
  });

  it("counts the seed by area and energy exactly as the Stitch screen", () => {
    const dataset = buildSeedDataset();
    const queue = selectQueueTasks(dataset.tasks, SEED_TODAY);
    const active = queue.filter((item) => item.status !== "concluida");
    const counts = areaCounts(active, dataset.areas, ALL_FILTER, "pt-BR");
    expect(Object.fromEntries(counts.map((item) => [item.name, item.count]))).toEqual({
      Carreira: 4,
      Estudos: 3,
      Finanças: 2,
      Saúde: 2,
      Relações: 1,
      Casa: 2,
    });
    expect(countByEnergy(active, "alta")).toBe(2);
    expect(countByEnergy(active, "media")).toBe(5);
    expect(countByEnergy(active, "baixa")).toBe(7);
  });

  it("honours the energy filter in the area chip counts", () => {
    const queue = selectQueueTasks(TASKS, "2026-12-20");
    const counts = areaCounts(queue, [AREA_A, AREA_B, AREA_C], "alta", "pt-BR");
    expect(counts).toEqual([
      { id: AREA_A.id, name: "Carreira", count: 2 },
      { id: AREA_B.id, name: "Estudos", count: 1 },
      { id: AREA_C.id, name: "Saúde", count: 0 },
    ]);
  });
});

describe("groupTasksByStatus", () => {
  it("orders groups FOCO → ADIADA → PENDENTE → BACKLOG → CONCLUÍDA and drops empty ones", () => {
    const groups = groupTasksByStatus(selectQueueTasks(TASKS, "2026-12-20"));
    expect(groups.map((group) => group.status)).toEqual([
      "foco",
      "adiada",
      "pendente",
      "backlog",
      "concluida",
    ]);
    expect(groups.find((group) => group.status === "pendente")?.tasks).toHaveLength(2);
    expect(groupTasksByStatus([])).toEqual([]);
  });

  it("sorts tasks inside a group by priority, energy and due date", () => {
    const groups = groupTasksByStatus(selectQueueTasks(TASKS, "2026-12-20"));
    const pending = groups.find((group) => group.status === "pendente");
    expect(pending?.tasks.map((item) => item.id)).toEqual(["t3", "t4"]);
  });

  it("shows the four Stitch statuses on the seed", () => {
    const dataset = buildSeedDataset();
    const groups = groupTasksByStatus(
      selectQueueTasks(dataset.tasks, SEED_TODAY).filter(
        (item) => item.status !== "concluida",
      ),
    );
    expect(groups.map((group) => group.status)).toEqual([
      "foco",
      "adiada",
      "pendente",
      "backlog",
    ]);
    expect(
      Object.fromEntries(groups.map((group) => [group.status, group.tasks.length])),
    ).toEqual({ foco: 1, adiada: 2, pendente: 7, backlog: 4 });
  });
});

describe("dueInfo and formatDueShort", () => {
  it("classifies missing, today, overdue and upcoming dates", () => {
    expect(dueInfo({ dueOn: null }, "2026-12-20")).toEqual({ kind: "none" });
    expect(dueInfo({ dueOn: "2026-12-20" }, "2026-12-20")).toEqual({
      kind: "today",
    });
    expect(dueInfo({ dueOn: "2026-12-09" }, "2026-12-20")).toEqual({
      kind: "overdue",
      days: 11,
    });
    expect(dueInfo({ dueOn: "2026-12-23" }, "2026-12-20")).toEqual({
      kind: "upcoming",
      days: 3,
      dueOn: "2026-12-23",
    });
  });

  it("formats short day+month in both locales", () => {
    expect(formatDueShort("2026-12-23", "pt-BR")).toBe("23 dez");
    expect(formatDueShort("2026-12-23", "en-US")).toBe("Dec 23");
  });
});
