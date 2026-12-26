import {
  type CalendarDate,
  diffCalendarDays,
  err,
  type Id,
  isCalendarDate,
  ok,
  type Result,
  toCalendarDate,
  type XpEvent,
} from "./kernel";

export const TASK_STATUSES = [
  "foco",
  "adiada",
  "pendente",
  "backlog",
  "concluida",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const ENERGIES = ["alta", "media", "baixa"] as const;
export type Energy = (typeof ENERGIES)[number];

export const PRIORITIES = ["p1", "p2", "p3"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface Task {
  id: Id;
  ownerId: Id;
  title: string;
  notes: string | null;
  areaId: Id | null;
  energy: Energy;
  status: TaskStatus;
  priority: Priority | null;
  dueOn: CalendarDate | null;
  postponedCount: number;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewTask {
  id: Id;
  ownerId: Id;
  title: string;
  notes?: string | null;
  areaId?: Id | null;
  energy?: Energy;
  priority?: Priority | null;
  dueOn?: CalendarDate | null;
  status?: TaskStatus;
}

export type TaskError =
  | { code: "title_required" }
  | { code: "invalid_due_on"; dueOn: string }
  | { code: "task_already_completed" }
  | { code: "no_changes" };

/** Editable task fields for `updateTask`; omitted keys keep their value. */
export interface TaskPatch {
  title?: string;
  notes?: string | null;
  areaId?: Id | null;
  energy?: Energy;
  priority?: Priority | null;
  dueOn?: CalendarDate | null;
}

/** Plan §6 golden table for `task_completed`: P1 +15 · P2 +10 · P3 +8 · none +5. */
export const TASK_COMPLETION_XP = {
  p1: 15,
  p2: 10,
  p3: 8,
  none: 5,
} as const satisfies Record<Priority | "none", number>;

export const taskCompletionXp = (priority: Priority | null): number =>
  priority === null ? TASK_COMPLETION_XP.none : TASK_COMPLETION_XP[priority];

/** Builds a task. Priority puts it in focus; otherwise it waits as pending. */
export function createTask(input: NewTask, now: Date): Result<Task, TaskError> {
  const title = input.title.trim();
  if (title.length === 0) {
    return err({ code: "title_required" });
  }
  const dueOn = input.dueOn ?? null;
  if (dueOn !== null && !isCalendarDate(dueOn)) {
    return err({ code: "invalid_due_on", dueOn });
  }
  const priority = input.priority ?? null;
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    title,
    notes: input.notes?.trim() || null,
    areaId: input.areaId ?? null,
    energy: input.energy ?? "media",
    status: input.status ?? (priority === null ? "pendente" : "foco"),
    priority,
    dueOn,
    postponedCount: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Postponing always adds one to `postponedCount` and moves the task to
 * `adiada`. A completed task cannot be postponed. When `dueOn` is omitted the
 * current due date is kept; `null` clears it.
 */
export function postponeTask(
  task: Task,
  now: Date,
  dueOn?: CalendarDate | null,
): Result<Task, TaskError> {
  if (task.status === "concluida") {
    return err({ code: "task_already_completed" });
  }
  if (dueOn !== undefined && dueOn !== null && !isCalendarDate(dueOn)) {
    return err({ code: "invalid_due_on", dueOn });
  }
  return ok({
    ...task,
    status: "adiada",
    postponedCount: task.postponedCount + 1,
    dueOn: dueOn === undefined ? task.dueOn : dueOn,
    updatedAt: now,
  });
}

/**
 * Applies a partial edit to a task. Omitted keys keep their value; `null`
 * clears `notes`, `areaId`, `priority` or `dueOn`. A completed task is frozen
 * (`task_already_completed`).
 *
 * Priority and status stay consistent the same way `createTask` sets them:
 * giving a `pendente` task a priority moves it to `foco`, clearing the
 * priority of a `foco` task sends it back to `pendente`. Other statuses
 * (`adiada`, `backlog`) are never touched by an edit.
 */
export function updateTask(
  task: Task,
  patch: TaskPatch,
  now: Date,
): Result<Task, TaskError> {
  if (task.status === "concluida") {
    return err({ code: "task_already_completed" });
  }
  if (Object.values(patch).every((value) => value === undefined)) {
    return err({ code: "no_changes" });
  }

  let title = task.title;
  if (patch.title !== undefined) {
    title = patch.title.trim();
    if (title.length === 0) {
      return err({ code: "title_required" });
    }
  }

  let dueOn = task.dueOn;
  if (patch.dueOn !== undefined) {
    if (patch.dueOn !== null && !isCalendarDate(patch.dueOn)) {
      return err({ code: "invalid_due_on", dueOn: patch.dueOn });
    }
    dueOn = patch.dueOn;
  }

  let notes = task.notes;
  if (patch.notes !== undefined) {
    notes = patch.notes === null ? null : patch.notes.trim() || null;
  }

  const priority = patch.priority === undefined ? task.priority : patch.priority;

  let status = task.status;
  if (patch.priority !== undefined) {
    if (patch.priority !== null && task.status === "pendente") status = "foco";
    if (patch.priority === null && task.status === "foco") status = "pendente";
  }

  return ok({
    ...task,
    title,
    notes,
    areaId: patch.areaId === undefined ? task.areaId : patch.areaId,
    energy: patch.energy === undefined ? task.energy : patch.energy,
    priority,
    status,
    dueOn,
    updatedAt: now,
  });
}

export interface TaskCompletion {
  task: Task;
  events: XpEvent[];
}

/**
 * Completing a task marks it done and emits one `task_completed` XP event for
 * the application to persist through its port. No I/O happens here.
 */
export function completeTask(task: Task, now: Date): Result<TaskCompletion, TaskError> {
  if (task.status === "concluida") {
    return err({ code: "task_already_completed" });
  }
  return ok({
    task: {
      ...task,
      status: "concluida",
      completedAt: now,
      updatedAt: now,
    },
    events: [
      {
        kind: "task_completed",
        points: taskCompletionXp(task.priority),
        refId: task.id,
        onDate: toCalendarDate(now),
      },
    ],
  });
}

/** Days past `dueOn` in São Paulo calendar days; 0 when not late or completed. */
export function daysOverdue(task: Task, today: CalendarDate): number {
  if (task.status === "concluida" || task.dueOn === null) {
    return 0;
  }
  const lateBy = diffCalendarDays(task.dueOn, today);
  return lateBy > 0 ? lateBy : 0;
}

const PRIORITY_RANK: Record<Priority | "none", number> = {
  p1: 0,
  p2: 1,
  p3: 2,
  none: 3,
};

const ENERGY_RANK: Record<Energy, number> = {
  alta: 0,
  media: 1,
  baixa: 2,
};

/** Priority first, then energy, then earliest due date, then id. */
export function compareTasks(a: Task, b: Task): number {
  const priority =
    PRIORITY_RANK[a.priority ?? "none"] - PRIORITY_RANK[b.priority ?? "none"];
  if (priority !== 0) return priority;

  const energy = ENERGY_RANK[a.energy] - ENERGY_RANK[b.energy];
  if (energy !== 0) return energy;

  if (a.dueOn !== b.dueOn) {
    if (a.dueOn === null) return 1;
    if (b.dueOn === null) return -1;
    return a.dueOn < b.dueOn ? -1 : 1;
  }

  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export function sortTasks(tasks: readonly Task[]): Task[] {
  return [...tasks].sort(compareTasks);
}
