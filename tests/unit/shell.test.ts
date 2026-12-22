import { describe, expect, it } from "vitest";
import { loadShellCounters } from "@/features/shell/shell-counters";
import {
  formatCounter,
  SHELL_BOTTOM_NAV,
  SHELL_MORE_NAV,
  SHELL_NAV,
  shellSection,
} from "@/features/shell/shell-nav";
import type { Idea } from "@/lib/domain/ideas";
import type { InboxItem } from "@/lib/domain/ports";
import type { Task } from "@/lib/domain/tasks";
import { createFakeRepos, createFakeState } from "./helpers/fake-repos";

function task(overrides: Partial<Task>): Task {
  const now = new Date("2026-12-20T12:00:00.000Z");
  return {
    id: "task",
    ownerId: "owner",
    title: "Task",
    notes: null,
    areaId: null,
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function inboxItem(overrides: Partial<InboxItem>): InboxItem {
  return {
    id: "inbox",
    ownerId: "owner",
    rawText: "Capture",
    areaId: null,
    status: "pending",
    triagedKind: null,
    triagedId: null,
    createdAt: new Date("2026-12-20T12:00:00.000Z"),
    triagedAt: null,
    ...overrides,
  };
}

function idea(id: string, status: Idea["status"]): Idea {
  return {
    id,
    ownerId: "owner",
    title: id,
    body: "",
    areaId: null,
    kind: "outro",
    status,
    createdAt: new Date("2026-12-20T12:00:00.000Z"),
  };
}

describe("shell navigation model", () => {
  it("keeps the ten Stitch destinations in order", () => {
    expect(SHELL_NAV.map((item) => item.id)).toEqual([
      "today",
      "inbox",
      "tasks",
      "ideas",
      "areas",
      "skills",
      "plans",
      "review",
      "assistant",
      "insights",
    ]);
    expect(SHELL_NAV.map((item) => item.href)).toEqual([
      "/",
      "/inbox",
      "/tarefas",
      "/ideias",
      "/areas",
      "/habilidades",
      "/planos",
      "/revisao",
      "/ia",
      "/insights",
    ]);
  });

  it("puts Hoje, Inbox, Tarefas and IA in the mobile tabs and the rest in Mais", () => {
    expect(SHELL_BOTTOM_NAV.map((item) => item.id)).toEqual([
      "today",
      "inbox",
      "tasks",
      "assistant",
    ]);
    expect(SHELL_MORE_NAV.map((item) => item.id)).toEqual([
      "ideas",
      "areas",
      "skills",
      "plans",
      "review",
      "insights",
    ]);
  });

  it("resolves the active section without matching unrelated prefixes", () => {
    expect(shellSection("/")?.id).toBe("today");
    expect(shellSection("/inbox")?.id).toBe("inbox");
    expect(shellSection("/inbox/item-1")?.id).toBe("inbox");
    expect(shellSection("/insights")?.id).toBe("insights");
    expect(shellSection("/app")).toBeNull();
    expect(shellSection("/in")).toBeNull();
  });

  it("formats counters with at least two digits", () => {
    expect(formatCounter(0)).toBe("00");
    expect(formatCounter(3)).toBe("03");
    expect(formatCounter(14)).toBe("14");
    expect(formatCounter(137)).toBe("137");
    expect(formatCounter(-4)).toBe("00");
  });
});

describe("loadShellCounters", () => {
  it("counts open priority tasks for today, pending inbox, open tasks and all ideas", async () => {
    const state = createFakeState();
    state.tasks = [
      task({ id: "t1", priority: "p1", status: "foco", dueOn: "2026-12-20" }),
      task({ id: "t2", priority: "p2", status: "pendente", dueOn: "2026-12-18" }),
      task({ id: "t3", priority: "p3", status: "concluida", dueOn: "2026-12-20" }),
      task({ id: "t4", priority: "p3", status: "backlog", dueOn: null }),
      task({ id: "t5", priority: "p3", status: "foco", dueOn: "2026-12-21" }),
      task({ id: "t6", priority: null, status: "foco", dueOn: "2026-12-20" }),
      task({ id: "t7", priority: "p1", status: "adiada", dueOn: "2026-12-19" }),
    ];
    state.inbox = [
      inboxItem({ id: "i1" }),
      inboxItem({ id: "i2" }),
      inboxItem({ id: "i3" }),
      inboxItem({ id: "i4", status: "triaged", triagedKind: "task" }),
      inboxItem({ id: "i5", status: "archived" }),
    ];
    state.ideas = [
      idea("d1", "incubating"),
      idea("d2", "incubating"),
      idea("d3", "promoted"),
    ];

    const { repos } = createFakeRepos(state);
    const counters = await loadShellCounters(repos, new Date("2026-12-20T15:00:00.000Z"));

    expect(counters).toEqual({ today: 4, inbox: 3, tasks: 6, ideas: 3 });
  });

  it("returns zeros on an empty owner", async () => {
    const { repos } = createFakeRepos(createFakeState());
    const counters = await loadShellCounters(repos, new Date("2026-12-20T15:00:00.000Z"));
    expect(counters).toEqual({ today: 0, inbox: 0, tasks: 0, ideas: 0 });
  });
});
