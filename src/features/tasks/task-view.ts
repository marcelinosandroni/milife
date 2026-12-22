import type { Area, Locale } from "@/lib/domain/areas";
import { sortAreas } from "@/lib/domain/areas";
import { type CalendarDate, diffCalendarDays, toCalendarDate } from "@/lib/domain/kernel";
import { type Energy, sortTasks, type Task, type TaskStatus } from "@/lib/domain/tasks";
import type { TranslationKey } from "@/lib/i18n/dictionary";

/** Sentinel for "no filter" in the area and energy chip selectors. */
export const ALL_FILTER = "todas";

/** Visual grouping order of the queue, mirroring the Stitch "Tarefas" screen. */
export const TASK_QUEUE_STATUSES: readonly TaskStatus[] = [
  "foco",
  "adiada",
  "pendente",
  "backlog",
  "concluida",
];

export const STATUS_LABEL_KEYS: Record<TaskStatus, TranslationKey> = {
  foco: "tasks.status.focus",
  adiada: "tasks.status.postponed",
  pendente: "tasks.status.pending",
  backlog: "tasks.status.backlog",
  concluida: "tasks.status.done",
};

export const ENERGY_LABEL_KEYS: Record<Energy, TranslationKey> = {
  alta: "tasks.energy.high",
  media: "tasks.energy.medium",
  baixa: "tasks.energy.low",
};

export interface TaskFilters {
  areaId: string;
  energy: Energy | typeof ALL_FILTER;
}

export interface TaskGroup {
  status: TaskStatus;
  tasks: Task[];
}

/** A completed task stays visible on the queue only on the day it closed. */
export function isCompletedOn(task: Task, today: CalendarDate): boolean {
  return (
    task.status === "concluida" &&
    task.completedAt !== null &&
    toCalendarDate(task.completedAt) === today
  );
}

/** Active tasks plus the ones completed today, sorted priority → energy → due. */
export function selectQueueTasks(tasks: readonly Task[], today: CalendarDate): Task[] {
  return sortTasks(
    tasks.filter((task) => task.status !== "concluida" || isCompletedOn(task, today)),
  );
}

export function filterTasks(tasks: readonly Task[], filters: TaskFilters): Task[] {
  return tasks.filter((task) => {
    if (filters.areaId !== ALL_FILTER && task.areaId !== filters.areaId) {
      return false;
    }
    if (filters.energy !== ALL_FILTER && task.energy !== filters.energy) {
      return false;
    }
    return true;
  });
}

export function groupTasksByStatus(tasks: readonly Task[]): TaskGroup[] {
  const groups: TaskGroup[] = [];
  for (const status of TASK_QUEUE_STATUSES) {
    const inStatus = sortTasks(tasks.filter((task) => task.status === status));
    if (inStatus.length > 0) groups.push({ status, tasks: inStatus });
  }
  return groups;
}

/** How many queue tasks pass the energy filter (the "Todas" area chip count). */
export function countByEnergy(
  tasks: readonly Task[],
  energy: Energy | typeof ALL_FILTER,
): number {
  if (energy === ALL_FILTER) return tasks.length;
  return tasks.filter((task) => task.energy === energy).length;
}

export interface AreaCount {
  id: string;
  name: string;
  count: number;
}

/**
 * Area chip labels with counts. Counts honour the energy filter so the user
 * sees how many tasks each area holds under the current energy selection.
 */
export function areaCounts(
  tasks: readonly Task[],
  areas: readonly Area[],
  energy: Energy | typeof ALL_FILTER,
  locale: Locale,
): AreaCount[] {
  return sortAreas(areas).map((area) => ({
    id: area.id,
    name: locale === "en-US" ? area.nameEn : area.namePt,
    count: tasks.filter(
      (task) =>
        task.areaId === area.id && (energy === ALL_FILTER || task.energy === energy),
    ).length,
  }));
}

export function areaName(area: Area | undefined, locale: Locale): string | null {
  if (!area) return null;
  return locale === "en-US" ? area.nameEn : area.namePt;
}

export type DueInfo =
  | { kind: "none" }
  | { kind: "today" }
  | { kind: "overdue"; days: number }
  | { kind: "upcoming"; days: number; dueOn: CalendarDate };

export function dueInfo(task: Pick<Task, "dueOn">, today: CalendarDate): DueInfo {
  if (task.dueOn === null) return { kind: "none" };
  if (task.dueOn === today) return { kind: "today" };
  const days = diffCalendarDays(today, task.dueOn);
  return days < 0
    ? { kind: "overdue", days: -days }
    : { kind: "upcoming", days, dueOn: task.dueOn };
}

/** "23 dez" (pt-BR) / "Dec 23" (en-US); callers uppercase via `.label-mono`. */
export function formatDueShort(dueOn: CalendarDate, locale: Locale): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueOn);
  if (!match) return dueOn;
  const anchored = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12),
  );
  const formatted = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(anchored);
  return formatted
    .replace(/\s+de\s+/i, " ")
    .replace(/\./g, "")
    .trim();
}

export type TaskStatusTone = "foco" | "adiada" | "pendente" | "backlog" | "concluida";

export function statusToneClass(status: TaskStatus): string {
  switch (status) {
    case "foco":
      return "border-primary/40 bg-primary/10 text-primary";
    case "adiada":
      return "border-error/40 bg-error/10 text-error";
    case "pendente":
      return "border-border-subtle bg-secondary/10 text-secondary";
    case "backlog":
      return "border-border-subtle bg-surface-container-low text-text-secondary";
    case "concluida":
      return "border-transparent bg-transparent text-secondary";
  }
}

export function statusDotClass(status: TaskStatus): string {
  switch (status) {
    case "foco":
      return "bg-primary";
    case "adiada":
      return "bg-error";
    case "pendente":
      return "bg-secondary";
    case "backlog":
      return "bg-text-muted";
    case "concluida":
      return "bg-secondary/60";
  }
}
