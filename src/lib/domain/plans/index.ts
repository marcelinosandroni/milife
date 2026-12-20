import {
  type CalendarDate,
  diffCalendarDays,
  err,
  type Id,
  isCalendarDate,
  ok,
  type Result,
} from "../kernel";

export const PLAN_STATUSES = ["active", "done", "paused"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export interface Plan {
  id: Id;
  ownerId: Id;
  title: string;
  areaId: Id;
  horizon: string;
  dueOn: CalendarDate | null;
  status: PlanStatus;
}

export interface NewPlan {
  id: Id;
  ownerId: Id;
  title: string;
  areaId: Id;
  horizon: string;
  dueOn?: CalendarDate | null;
  status?: PlanStatus;
}

export interface Milestone {
  id: Id;
  planId: Id;
  ownerId: Id;
  title: string;
  done: boolean;
  doneAt: Date | null;
  sort: number;
}

export interface NewMilestone {
  id: Id;
  planId: Id;
  ownerId: Id;
  title: string;
  done?: boolean;
  doneAt?: Date | null;
  sort?: number;
}

export type PlanError =
  | { code: "title_required" }
  | { code: "horizon_required" }
  | { code: "invalid_due_on"; dueOn: string }
  | { code: "milestone_not_found"; milestoneId: Id };

export function createPlan(input: NewPlan): Result<Plan, PlanError> {
  const title = input.title.trim();
  if (title.length === 0) {
    return err({ code: "title_required" });
  }
  const horizon = input.horizon.trim();
  if (horizon.length === 0) {
    return err({ code: "horizon_required" });
  }
  const dueOn = input.dueOn ?? null;
  if (dueOn !== null && !isCalendarDate(dueOn)) {
    return err({ code: "invalid_due_on", dueOn });
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    title,
    areaId: input.areaId,
    horizon,
    dueOn,
    status: input.status ?? "active",
  });
}

export function createMilestone(input: NewMilestone): Result<Milestone, PlanError> {
  const title = input.title.trim();
  if (title.length === 0) {
    return err({ code: "title_required" });
  }
  const done = input.done ?? false;
  return ok({
    id: input.id,
    planId: input.planId,
    ownerId: input.ownerId,
    title,
    done,
    doneAt: done ? (input.doneAt ?? null) : null,
    sort: input.sort ?? 0,
  });
}

export interface PlanProgress {
  total: number;
  done: number;
  /** Rounded `done / total` percentage, always 0..100; 0 when no milestones. */
  percent: number;
}

/** Progress is done milestones over total milestones, rounded and clamped to 100. */
export function planProgress(
  milestones: readonly Pick<Milestone, "done">[],
): PlanProgress {
  const total = milestones.length;
  const done = milestones.reduce((sum, milestone) => sum + (milestone.done ? 1 : 0), 0);
  if (total === 0) {
    return { total: 0, done: 0, percent: 0 };
  }
  const percent = Math.min(100, Math.round((done / total) * 100));
  return { total, done, percent };
}

/** Sorts milestones by `sort` then id. */
export function sortMilestones(milestones: readonly Milestone[]): Milestone[] {
  return [...milestones].sort((a, b) => {
    if (a.sort !== b.sort) return a.sort - b.sort;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  });
}

/** Sets one milestone's done flag; `doneAt` is stamped on check and cleared on uncheck. */
export function setMilestoneDone(
  milestone: Milestone,
  done: boolean,
  now: Date,
): Milestone {
  if (done === milestone.done) {
    return milestone;
  }
  return { ...milestone, done, doneAt: done ? now : null };
}

export interface MilestoneToggle {
  milestones: Milestone[];
  progress: PlanProgress;
}

/** Toggles one milestone by id and recomputes the plan progress. */
export function toggleMilestone(
  milestones: readonly Milestone[],
  milestoneId: Id,
  now: Date,
): Result<MilestoneToggle, PlanError> {
  const current = milestones.find((milestone) => milestone.id === milestoneId);
  if (!current) {
    return err({ code: "milestone_not_found", milestoneId });
  }
  const updated = setMilestoneDone(current, !current.done, now);
  const next = sortMilestones(
    milestones.map((milestone) => (milestone.id === milestoneId ? updated : milestone)),
  );
  return ok({ milestones: next, progress: planProgress(next) });
}

/** Whole days past `dueOn` for an active plan; 0 when not late or not active. */
export function planDelayDays(plan: Plan, today: CalendarDate): number {
  if (plan.status !== "active" || plan.dueOn === null) {
    return 0;
  }
  const lateBy = diffCalendarDays(plan.dueOn, today);
  return lateBy > 0 ? lateBy : 0;
}

export interface PlanSummary {
  progress: PlanProgress;
  dueOn: CalendarDate | null;
  delayDays: number;
  overdue: boolean;
  /** Done status or every milestone checked; a plan without milestones is not complete. */
  complete: boolean;
}

export function planSummary(
  plan: Plan,
  milestones: readonly Milestone[],
  today: CalendarDate,
): PlanSummary {
  const progress = planProgress(milestones);
  const delayDays = planDelayDays(plan, today);
  const allMilestonesDone = progress.total > 0 && progress.done === progress.total;
  return {
    progress,
    dueOn: plan.dueOn,
    delayDays,
    overdue: delayDays > 0,
    complete: plan.status === "done" || allMilestonesDone,
  };
}
