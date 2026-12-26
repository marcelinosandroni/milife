import { beforeEach, describe, expect, it, vi } from "vitest";
import { capture } from "@/features/capture/actions";
import { logHabit } from "@/features/habits/actions";
import { archiveIdea, promoteIdea } from "@/features/ideas/actions";
import { triage } from "@/features/inbox/actions";
import { toggleMilestone } from "@/features/plans/actions";
import { completeReview, saveReviewDraft } from "@/features/reviews/actions";
import { completeTask, postponeTask } from "@/features/tasks/actions";
import type { Repositories } from "@/lib/domain/ports";
import { createFakeRepos, createFakeState, type FakeState } from "./helpers/fake-repos";

const NOW = new Date("2026-12-20T12:00:00.000Z"); // Sunday, 2026-12-20 in São Paulo
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const AREA_ID = "22222222-2222-4222-8222-222222222222";
const INBOX_ID = "33333333-3333-4333-8333-333333333333";
const TASK_ID = "44444444-4444-4444-8444-444444444444";
const IDEA_ID = "55555555-5555-4555-8555-555555555555";
const PLAN_ID = "66666666-6666-4666-8666-666666666666";
const MILESTONE_A = "77777777-7777-4777-8777-777777777777";
const MILESTONE_B = "88888888-8888-4888-8888-888888888888";
const HABIT_ID = "99999999-9999-4999-8999-999999999999";

const hoisted = vi.hoisted(() => ({
  context: null as { userId: string; repos: Repositories; now: Date } | null,
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/server/action-context", () => ({
  createActionContext: async () => {
    if (!hoisted.context) {
      throw Object.assign(new Error("UNAUTHORIZED"), { code: "UNAUTHORIZED" });
    }
    return hoisted.context;
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: hoisted.revalidatePath,
}));

let state: FakeState;

beforeEach(() => {
  state = createFakeState();
  const fake = createFakeRepos(state);
  hoisted.context = { userId: OWNER_ID, repos: fake.repos, now: NOW };
  hoisted.revalidatePath.mockClear();
});

function seedArea() {
  state.areas.push({
    id: AREA_ID,
    ownerId: OWNER_ID,
    parentId: null,
    slug: "estudos",
    namePt: "Estudos",
    nameEn: "Studies",
    intentionPt: "Aprender",
    intentionEn: "Learn",
    pulse: "estavel",
    sort: 1,
  });
}

function seedInboxItem(rawText = "Estudar SQL #estudos !alta /hoje") {
  seedArea();
  state.inbox.push({
    id: INBOX_ID,
    ownerId: OWNER_ID,
    rawText,
    areaId: AREA_ID,
    status: "pending",
    triagedKind: null,
    triagedId: null,
    createdAt: NOW,
    triagedAt: null,
  });
}

function seedTask(overrides: Partial<FakeState["tasks"][number]> = {}) {
  const task: FakeState["tasks"][number] = {
    id: TASK_ID,
    ownerId: OWNER_ID,
    title: "Revisar orçamento",
    notes: null,
    areaId: AREA_ID,
    energy: "media",
    status: "foco",
    priority: "p1",
    dueOn: "2026-12-20",
    postponedCount: 0,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
  state.tasks.push(task);
  return task;
}

describe("capture action", () => {
  it("rejects invalid input with zod and does not persist or revalidate", async () => {
    const result = await capture({ text: "   " });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("invalid_input");
      expect(result.error.fieldErrors?.text).toBeTruthy();
    }
    expect(state.inbox).toHaveLength(0);
    expect(state.xpEvents).toHaveLength(0);
    expect(hoisted.revalidatePath).not.toHaveBeenCalled();
  });

  it("persists the parsed inbox item, awards +1 XP and revalidates", async () => {
    seedArea();

    const result = await capture({ text: "Estudar SQL #estudos !alta /hoje" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.xp).toBe(1);
      expect(result.data.draft).toMatchObject({
        text: "Estudar SQL",
        areaSlug: "estudos",
        energy: "alta",
        dueOn: "2026-12-20",
      });
      expect(result.data.inboxItemId).toBe(state.inbox[0]?.id);
    }
    expect(state.inbox).toHaveLength(1);
    expect(state.inbox[0]).toMatchObject({
      ownerId: OWNER_ID,
      rawText: "Estudar SQL #estudos !alta /hoje",
      areaId: AREA_ID,
      status: "pending",
    });
    expect(state.xpEvents).toEqual([
      { kind: "capture", points: 1, refId: state.inbox[0]?.id, onDate: "2026-12-20" },
    ]);
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/inbox");
  });

  it("keeps the item without an area when the #slug does not match", async () => {
    const result = await capture({ text: "Ligar banco #desconhecida" });

    expect(result.ok).toBe(true);
    expect(state.inbox[0]?.areaId).toBeNull();
  });
});

describe("triage action", () => {
  it("rejects an invalid target with zod", async () => {
    seedInboxItem();

    const result = await triage({ inboxItemId: INBOX_ID, target: "project" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("invalid_input");
    expect(state.tasks).toHaveLength(0);
    expect(state.inbox[0]?.status).toBe("pending");
    expect(hoisted.revalidatePath).not.toHaveBeenCalled();
  });

  it("turns an inbox item into a task, marks it triaged and awards +2 XP", async () => {
    seedInboxItem();

    const result = await triage({
      inboxItemId: INBOX_ID,
      target: "task",
      priority: "p1",
    });

    expect(result.ok).toBe(true);
    expect(state.tasks).toHaveLength(1);
    const task = state.tasks[0];
    expect(task).toMatchObject({
      ownerId: OWNER_ID,
      title: "Estudar SQL",
      areaId: AREA_ID,
      priority: "p1",
      status: "foco",
      energy: "alta",
      dueOn: "2026-12-20",
    });
    expect(state.inbox[0]).toMatchObject({
      status: "triaged",
      triagedKind: "task",
      triagedId: task?.id,
      triagedAt: NOW,
    });
    expect(state.xpEvents[0]).toMatchObject({ kind: "triage", points: 2 });
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/inbox");
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/tarefas");
    if (result.ok) expect(result.data.createdId).toBe(task?.id);
  });

  it("turns an inbox item into an idea", async () => {
    seedInboxItem("Ideia de newsletter");

    const result = await triage({ inboxItemId: INBOX_ID, target: "idea" });

    expect(result.ok).toBe(true);
    expect(state.ideas[0]).toMatchObject({
      title: "Ideia de newsletter",
      status: "incubating",
    });
    expect(state.inbox[0]?.triagedKind).toBe("idea");
    expect(state.inbox[0]?.triagedId).toBe(state.ideas[0]?.id);
  });

  it("archives an inbox item without creating a task or idea", async () => {
    seedInboxItem();

    const result = await triage({ inboxItemId: INBOX_ID, target: "archive" });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.createdId).toBeNull();
    expect(state.tasks).toHaveLength(0);
    expect(state.ideas).toHaveLength(0);
    expect(state.inbox[0]).toMatchObject({
      status: "archived",
      triagedKind: null,
      triagedId: null,
    });
    expect(state.xpEvents[0]?.kind).toBe("triage");
  });

  it("returns not_found for an unknown item and domain_error when already triaged", async () => {
    seedInboxItem();
    const item = state.inbox[0];
    if (!item) throw new Error("missing inbox fixture");
    item.status = "triaged";

    const missing = await triage({ inboxItemId: TASK_ID, target: "task" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe("not_found");

    const repeated = await triage({ inboxItemId: INBOX_ID, target: "task" });
    expect(repeated.ok).toBe(false);
    if (!repeated.ok) {
      expect(repeated.error.code).toBe("domain_error");
      expect(repeated.error.detail).toBe("inbox_item_not_pending");
    }
  });

  it("overrides the item's area with areaId, clears it with null and rejects foreign areas", async () => {
    seedInboxItem();
    const otherAreaId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    state.areas.push({
      id: otherAreaId,
      ownerId: OWNER_ID,
      parentId: null,
      slug: "trabalho",
      namePt: "Trabalho",
      nameEn: "Work",
      intentionPt: "Entregar",
      intentionEn: "Deliver",
      pulse: "estavel",
      sort: 2,
    });
    state.areas.push({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      ownerId: "11111111-1111-4111-8111-111111111112",
      parentId: null,
      slug: "alheia",
      namePt: "Alheia",
      nameEn: "Foreign",
      intentionPt: "x",
      intentionEn: "x",
      pulse: "estavel",
      sort: 3,
    });

    const foreign = await triage({
      inboxItemId: INBOX_ID,
      target: "task",
      areaId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) {
      expect(foreign.error.code).toBe("domain_error");
      expect(foreign.error.detail).toBe("area_not_found");
    }
    expect(state.tasks).toHaveLength(0);
    expect(state.inbox[0]?.status).toBe("pending");

    const overridden = await triage({
      inboxItemId: INBOX_ID,
      target: "task",
      areaId: otherAreaId,
    });
    expect(overridden.ok).toBe(true);
    expect(state.tasks[0]?.areaId).toBe(otherAreaId);

    state.inbox.push({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      ownerId: OWNER_ID,
      rawText: "Sem area",
      areaId: AREA_ID,
      status: "pending",
      triagedKind: null,
      triagedId: null,
      createdAt: NOW,
      triagedAt: null,
    });
    const cleared = await triage({
      inboxItemId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      target: "idea",
      areaId: null,
    });
    expect(cleared.ok).toBe(true);
    expect(state.ideas[0]?.areaId).toBeNull();
  });
});

describe("completeTask action", () => {
  it("rejects a malformed task id with zod", async () => {
    seedTask();

    const result = await completeTask({ taskId: "not-a-uuid" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("invalid_input");
    expect(state.tasks[0]?.status).toBe("foco");
    expect(hoisted.revalidatePath).not.toHaveBeenCalled();
  });

  it("completes a P1 task, records +15 XP and revalidates", async () => {
    seedTask();

    const result = await completeTask({ taskId: TASK_ID });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({ taskId: TASK_ID, status: "concluida", xp: 15 });
    }
    expect(state.tasks[0]).toMatchObject({ status: "concluida", completedAt: NOW });
    expect(state.xpEvents).toEqual([
      { kind: "task_completed", points: 15, refId: TASK_ID, onDate: "2026-12-20" },
    ]);
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/tarefas");
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("unlocks comeback for a thrice-postponed task", async () => {
    seedTask({ postponedCount: 3 });

    const result = await completeTask({ taskId: TASK_ID });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.xp).toBe(15 + 20);
    expect(state.achievements.map((record) => record.code)).toContain("comeback");
  });

  it("rejects completing an already completed task", async () => {
    seedTask({ status: "concluida", completedAt: NOW });

    const result = await completeTask({ taskId: TASK_ID });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("domain_error");
      expect(result.error.detail).toBe("task_already_completed");
    }
  });
});

describe("postponeTask action", () => {
  it("rejects an invalid due date with zod", async () => {
    seedTask();

    const result = await postponeTask({ taskId: TASK_ID, dueOn: "2026-02-30" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("invalid_input");
    expect(state.tasks[0]?.postponedCount).toBe(0);
  });

  it("postpones the task, bumps the counter, re-dates it and revalidates", async () => {
    seedTask();

    const result = await postponeTask({ taskId: TASK_ID, dueOn: "2026-12-22" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({ postponedCount: 1, dueOn: "2026-12-22" });
    }
    expect(state.tasks[0]).toMatchObject({
      status: "adiada",
      postponedCount: 1,
      dueOn: "2026-12-22",
      updatedAt: NOW,
    });
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/tarefas");
  });
});

describe("idea actions", () => {
  function seedIdea() {
    state.ideas.push({
      id: IDEA_ID,
      ownerId: OWNER_ID,
      title: "Newsletter semanal",
      body: "Escrever sobre TDAH",
      areaId: AREA_ID,
      kind: "conteudo",
      status: "incubating",
      createdAt: NOW,
    });
  }

  it("promotes an idea to a task, creates the task and awards +15 XP", async () => {
    seedIdea();

    const result = await promoteIdea({ ideaId: IDEA_ID, target: "task" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.status).toBe("tasked");
      expect(result.data.taskId).toBe(state.tasks[0]?.id);
      expect(result.data.xp).toBe(15);
    }
    expect(state.tasks[0]).toMatchObject({
      title: "Newsletter semanal",
      notes: "Escrever sobre TDAH",
      areaId: AREA_ID,
      status: "pendente",
    });
    expect(state.xpEvents[0]).toMatchObject({ kind: "idea_promoted", points: 15 });
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/ideias");
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/tarefas");
  });

  it("promotes an idea to a project without creating a task", async () => {
    seedIdea();

    const result = await promoteIdea({ ideaId: IDEA_ID, target: "project" });

    expect(result.ok).toBe(true);
    if (result.ok)
      expect(result.data).toMatchObject({ status: "promoted", taskId: null });
    expect(state.tasks).toHaveLength(0);
  });

  it("rejects an invalid promotion target and archives an idea", async () => {
    seedIdea();

    const invalid = await promoteIdea({ ideaId: IDEA_ID, target: "project-x" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.code).toBe("invalid_input");

    const archived = await archiveIdea({ ideaId: IDEA_ID });
    expect(archived.ok).toBe(true);
    expect(state.ideas[0]?.status).toBe("archived");
    expect(state.xpEvents).toHaveLength(0);
  });
});

describe("toggleMilestone action", () => {
  function seedMilestones(doneA: boolean, doneB: boolean) {
    state.milestones.push(
      {
        id: MILESTONE_A,
        planId: PLAN_ID,
        ownerId: OWNER_ID,
        title: "Publicar portfólio",
        done: doneA,
        doneAt: doneA ? NOW : null,
        sort: 1,
      },
      {
        id: MILESTONE_B,
        planId: PLAN_ID,
        ownerId: OWNER_ID,
        title: "Aplicar para 5 vagas",
        done: doneB,
        doneAt: doneB ? NOW : null,
        sort: 2,
      },
    );
  }

  it("rejects a malformed milestone id with zod", async () => {
    const result = await toggleMilestone({ milestoneId: "x" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("invalid_input");
    expect(hoisted.revalidatePath).not.toHaveBeenCalled();
  });

  it("toggles a milestone and recomputes plan progress", async () => {
    seedMilestones(false, false);

    const result = await toggleMilestone({ milestoneId: MILESTONE_B });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({ done: true, xp: 0 });
      expect(result.data.progress).toEqual({ total: 2, done: 1, percent: 50 });
    }
    expect(state.milestones.find((m) => m.id === MILESTONE_B)).toMatchObject({
      done: true,
      doneAt: NOW,
    });
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/planos");
  });

  it("unlocks plan_done once when the last milestone closes the plan", async () => {
    seedMilestones(true, false);

    const first = await toggleMilestone({ milestoneId: MILESTONE_B });
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.data.xp).toBe(30);
    expect(state.achievements.map((record) => record.code)).toEqual(["plan_done"]);
    expect(state.xpEvents).toEqual([
      { kind: "achievement", points: 30, refId: PLAN_ID, onDate: "2026-12-20" },
    ]);

    const reopen = await toggleMilestone({ milestoneId: MILESTONE_B });
    expect(reopen.ok).toBe(true);
    if (reopen.ok) expect(reopen.data.done).toBe(false);

    const reclose = await toggleMilestone({ milestoneId: MILESTONE_B });
    expect(reclose.ok).toBe(true);
    if (reclose.ok) expect(reclose.data.xp).toBe(0);
    expect(state.xpEvents).toHaveLength(1);
  });
});

describe("logHabit action", () => {
  function seedHabit() {
    state.habits.push({
      id: HABIT_ID,
      ownerId: OWNER_ID,
      name: "Ler 20 min",
      areaId: AREA_ID,
      cadence: "daily",
      targetPerWeek: 7,
      active: true,
      sort: 1,
    });
  }

  it("rejects an invalid date with zod", async () => {
    seedHabit();

    const result = await logHabit({ habitId: HABIT_ID, onDate: "20-12-2026" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("invalid_input");
    expect(state.habitLogs).toHaveLength(0);
  });

  it("logs the habit for today, awards +5 XP and revalidates", async () => {
    seedHabit();

    const result = await logHabit({ habitId: HABIT_ID });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({
        onDate: "2026-12-20",
        created: true,
        xp: 5,
      });
    }
    expect(state.habitLogs).toEqual([
      { ownerId: OWNER_ID, habitId: HABIT_ID, onDate: "2026-12-20", done: true },
    ]);
    expect(state.xpEvents[0]).toMatchObject({ kind: "habit_done", points: 5 });
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("is a no-op on a second log of the same day", async () => {
    seedHabit();

    await logHabit({ habitId: HABIT_ID });
    const second = await logHabit({ habitId: HABIT_ID });

    expect(second.ok).toBe(true);
    if (second.ok) expect(second.data).toMatchObject({ created: false, xp: 0 });
    expect(state.habitLogs).toHaveLength(1);
    expect(state.xpEvents).toHaveLength(1);
  });
});

describe("review actions", () => {
  const WEEK_START = "2026-12-14"; // Monday of the week containing 2026-12-20

  it("creates and then updates the draft review of the week", async () => {
    const created = await saveReviewDraft({
      weekStart: WEEK_START,
      advances: ["Entreguei o portal"],
      blockers: "Faltei ao treino",
    });

    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.data).toMatchObject({
        weekStart: WEEK_START,
        status: "draft",
        created: true,
      });
    }
    expect(state.reviews).toHaveLength(1);
    expect(state.reviews[0]).toMatchObject({
      advances: ["Entreguei o portal"],
      blockers: "Faltei ao treino",
      status: "draft",
    });
    expect(hoisted.revalidatePath).toHaveBeenCalledWith("/revisao");

    const updated = await saveReviewDraft({
      weekStart: WEEK_START,
      blockers: "Faltei ao treino",
      drops: "Newsletter",
      nextWeek: "Fechar currículo",
    });

    expect(updated.ok).toBe(true);
    if (updated.ok) expect(updated.data.created).toBe(false);
    expect(state.reviews).toHaveLength(1);
    expect(state.reviews[0]).toMatchObject({
      drops: "Newsletter",
      nextWeek: "Fechar currículo",
    });
  });

  it("rejects an invalid weekStart with zod and a non-Monday with domain_error", async () => {
    const invalid = await saveReviewDraft({ weekStart: "2026-12-20x" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.code).toBe("invalid_input");

    const tuesday = await saveReviewDraft({ weekStart: "2026-12-15" });
    expect(tuesday.ok).toBe(false);
    if (!tuesday.ok) {
      expect(tuesday.error.code).toBe("domain_error");
      expect(tuesday.error.detail).toBe("week_start_not_monday");
    }
    expect(state.reviews).toHaveLength(0);
  });

  it("completes a fully answered review (+50 XP and week_reviewed achievement)", async () => {
    await saveReviewDraft({
      weekStart: WEEK_START,
      advances: ["Entreguei o portal"],
      blockers: "Faltei ao treino",
      drops: "Newsletter",
      nextWeek: "Fechar currículo",
    });

    const result = await completeReview({ weekStart: WEEK_START });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({ status: "done", xp: 50 + 20 });
    }
    expect(state.reviews[0]?.status).toBe("done");
    expect(state.reviews[0]?.completedAt).toBe(NOW);
    expect(state.xpEvents.map((event) => event.kind)).toEqual([
      "review_done",
      "achievement",
    ]);
    expect(state.achievements.map((record) => record.code)).toEqual(["week_reviewed"]);
  });

  it("refuses to complete an incomplete review", async () => {
    await saveReviewDraft({ weekStart: WEEK_START, advances: ["Algo"] });

    const result = await completeReview({ weekStart: WEEK_START });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("domain_error");
      expect(result.error.detail).toBe("review_incomplete");
    }
    expect(state.reviews[0]?.status).toBe("draft");
  });
});

describe("action error mapping", () => {
  it("maps an unauthenticated context to unauthorized without throwing", async () => {
    hoisted.context = null;

    const result = await capture({ text: "Teste" });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("unauthorized");
    expect(state.inbox).toHaveLength(0);
    expect(hoisted.revalidatePath).not.toHaveBeenCalled();
  });
});
