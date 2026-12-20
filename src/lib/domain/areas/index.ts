import type { Idea } from "../ideas";
import {
  type CalendarDate,
  diffCalendarDays,
  err,
  type Id,
  ok,
  type Result,
} from "../kernel";
import type { Plan } from "../plans";
import type { Task } from "../tasks";

export const PULSES = ["em_alta", "atencao", "estavel"] as const;
export type Pulse = (typeof PULSES)[number];

export type Locale = "pt-BR" | "en-US";

export interface Area {
  id: Id;
  ownerId: Id;
  slug: string;
  namePt: string;
  nameEn: string;
  intentionPt: string;
  intentionEn: string;
  pulse: Pulse;
  sort: number;
}

export interface NewArea {
  id: Id;
  ownerId: Id;
  slug: string;
  namePt: string;
  nameEn: string;
  intentionPt: string;
  intentionEn: string;
  pulse?: Pulse;
  sort?: number;
}

export type AreaError =
  | { code: "name_required" }
  | { code: "intention_required" }
  | { code: "invalid_slug"; slug: string };

const SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export function createArea(input: NewArea): Result<Area, AreaError> {
  const namePt = input.namePt.trim();
  const nameEn = input.nameEn.trim();
  const intentionPt = input.intentionPt.trim();
  const intentionEn = input.intentionEn.trim();
  if (namePt.length === 0 || nameEn.length === 0) {
    return err({ code: "name_required" });
  }
  if (intentionPt.length === 0 || intentionEn.length === 0) {
    return err({ code: "intention_required" });
  }
  const slug = input.slug.trim();
  if (!SLUG_PATTERN.test(slug)) {
    return err({ code: "invalid_slug", slug });
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    slug,
    namePt,
    nameEn,
    intentionPt,
    intentionEn,
    pulse: input.pulse ?? "estavel",
    sort: input.sort ?? 0,
  });
}

/**
 * Pulse policy (screen 05, Áreas da Vida):
 * - `atencao`: the area is bleeding — any overdue task, an active task
 *   postponed at least 3 times ("3 sessões adiadas"), or 14+ idle days.
 * - `em_alta`: no alert and momentum — at least one active task and one
 *   active plan.
 * - `estavel`: no alert and no momentum (or no signals at all).
 */
export const ATTENTION_POSTPONED_COUNT = 3;
export const ATTENTION_IDLE_DAYS = 14;

export interface AreaSignals {
  /** Open tasks (anything but `concluida`). */
  activeTasks: number;
  /** Open tasks whose due date is before today. */
  overdueTasks: number;
  /** Highest `postponedCount` among open tasks; 0 when none. */
  maxPostponedCount: number;
  /** Plans with status `active`. */
  activePlans: number;
  /** Days since the area's last activity; `null` when unknown. */
  idleDays: number | null;
}

export function pulseFor(signals: AreaSignals): Pulse {
  const alert =
    signals.overdueTasks > 0 ||
    signals.maxPostponedCount >= ATTENTION_POSTPONED_COUNT ||
    (signals.idleDays !== null && signals.idleDays >= ATTENTION_IDLE_DAYS);
  if (alert) {
    return "atencao";
  }
  if (signals.activeTasks > 0 && signals.activePlans > 0) {
    return "em_alta";
  }
  return "estavel";
}

export interface AreaSignalSources {
  tasks: readonly Task[];
  plans: readonly Plan[];
  /** São Paulo day of the area's last activity, `null` when unknown. */
  lastActivityOn: CalendarDate | null;
  today: CalendarDate;
}

/** Derives the pulse inputs for one area from its tasks and plans. */
export function areaSignals(areaId: Id, sources: AreaSignalSources): AreaSignals {
  const tasks = sources.tasks.filter((task) => task.areaId === areaId);
  const active = tasks.filter((task) => task.status !== "concluida");
  const overdueTasks = active.filter(
    (task) => task.dueOn !== null && diffCalendarDays(task.dueOn, sources.today) > 0,
  ).length;
  const maxPostponedCount = active.reduce(
    (max, task) => Math.max(max, task.postponedCount),
    0,
  );
  const activePlans = sources.plans.filter(
    (plan) => plan.areaId === areaId && plan.status === "active",
  ).length;
  const idleDays =
    sources.lastActivityOn === null
      ? null
      : Math.max(0, diffCalendarDays(sources.lastActivityOn, sources.today));
  return {
    activeTasks: active.length,
    overdueTasks,
    maxPostponedCount,
    activePlans,
    idleDays,
  };
}

/** Returns the area with its pulse recomputed from the current signals. */
export function updateAreaPulse(area: Area, sources: AreaSignalSources): Area {
  const pulse = pulseFor(areaSignals(area.id, sources));
  return pulse === area.pulse ? area : { ...area, pulse };
}

export interface AreaCounters {
  activeTasks: number;
  completedTasks: number;
  activePlans: number;
  totalPlans: number;
  incubatingIdeas: number;
}

export interface AreaCounterSources {
  tasks: readonly Task[];
  plans: readonly Plan[];
  ideas: readonly Idea[];
}

/** Header counters shown on each pillar card (screen 05). */
export function areaCounters(areaId: Id, sources: AreaCounterSources): AreaCounters {
  const tasks = sources.tasks.filter((task) => task.areaId === areaId);
  const plans = sources.plans.filter((plan) => plan.areaId === areaId);
  const ideas = sources.ideas.filter((idea) => idea.areaId === areaId);
  const completedTasks = tasks.filter((task) => task.status === "concluida").length;
  return {
    activeTasks: tasks.length - completedTasks,
    completedTasks,
    activePlans: plans.filter((plan) => plan.status === "active").length,
    totalPlans: plans.length,
    incubatingIdeas: ideas.filter((idea) => idea.status === "incubating").length,
  };
}

/** Intention phrase in the requested locale; falls back to pt-BR. */
export function localizedIntention(area: Area, locale: Locale): string {
  return locale === "en-US" ? area.intentionEn : area.intentionPt;
}

/** Sorts areas by `sort` then slug. */
export function sortAreas(areas: readonly Area[]): Area[] {
  return [...areas].sort((a, b) => {
    if (a.sort !== b.sort) return a.sort - b.sort;
    if (a.slug === b.slug) return 0;
    return a.slug < b.slug ? -1 : 1;
  });
}
