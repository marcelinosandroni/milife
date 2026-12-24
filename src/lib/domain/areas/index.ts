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
  /** Parent area id; `null` for a root pillar. */
  parentId: Id | null;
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
  /** Parent area id; `null`/omitted for a root pillar. */
  parentId?: Id | null;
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
  | { code: "invalid_slug"; slug: string }
  | { code: "unknown_parent"; parentId: Id }
  | { code: "parent_other_owner"; parentId: Id }
  | { code: "cycle"; parentId: Id }
  | { code: "slug_taken"; slug: string; parentId: Id | null };

const SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function parentIdOf(value: Id | null | undefined): Id | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/** Whether `parentId` sits inside `movingId`'s subtree (a move would cycle). */
function wouldCycle(areas: readonly Area[], movingId: Id, parentId: Id): boolean {
  const seen = new Set<Id>([movingId]);
  let cursor: Id | null = parentId;
  for (let hops = 0; cursor !== null && hops <= areas.length + 1; hops += 1) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = areas.find((area) => area.id === cursor)?.parentId ?? null;
  }
  return false;
}

/**
 * Validates a new area against its siblings and ancestors (`areas` = every
 * area the caller can see, at least the owner's tree). The parent must exist
 * under the same owner, a node cannot parent itself, and the slug only has to
 * be unique among siblings — `bees` may exist under Trabalho and Consultoria.
 */
export function createArea(
  input: NewArea,
  areas: readonly Area[] = [],
): Result<Area, AreaError> {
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
  const parentId = parentIdOf(input.parentId);
  if (parentId !== null) {
    if (parentId === input.id) return err({ code: "cycle", parentId });
    const parent = areas.find((area) => area.id === parentId);
    if (!parent) return err({ code: "unknown_parent", parentId });
    if (parent.ownerId !== input.ownerId) {
      return err({ code: "parent_other_owner", parentId });
    }
  }
  const sibling = areas.find(
    (area) =>
      area.id !== input.id &&
      area.ownerId === input.ownerId &&
      area.parentId === parentId &&
      area.slug === slug,
  );
  if (sibling) return err({ code: "slug_taken", slug, parentId });
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    parentId,
    slug,
    namePt,
    nameEn,
    intentionPt,
    intentionEn,
    pulse: input.pulse ?? "estavel",
    sort: input.sort ?? 0,
  });
}

export interface AreaChanges {
  namePt?: string;
  nameEn?: string;
  intentionPt?: string;
  intentionEn?: string;
  pulse?: Pulse;
  sort?: number;
  slug?: string;
  parentId?: Id | null;
}

/**
 * Applies a partial edit to an existing area. Rejects cycles (self-parent or
 * moving under a descendant), foreign parents and slug collisions with a
 * sibling. `areas` is the owner's full tree, including `area` itself.
 */
export function updateArea(
  area: Area,
  changes: AreaChanges,
  areas: readonly Area[] = [],
): Result<Area, AreaError> {
  const namePt = (changes.namePt ?? area.namePt).trim();
  const nameEn = (changes.nameEn ?? area.nameEn).trim();
  const intentionPt = (changes.intentionPt ?? area.intentionPt).trim();
  const intentionEn = (changes.intentionEn ?? area.intentionEn).trim();
  if (namePt.length === 0 || nameEn.length === 0) {
    return err({ code: "name_required" });
  }
  if (intentionPt.length === 0 || intentionEn.length === 0) {
    return err({ code: "intention_required" });
  }
  const slug = (changes.slug ?? area.slug).trim();
  if (!SLUG_PATTERN.test(slug)) {
    return err({ code: "invalid_slug", slug });
  }
  const parentId =
    changes.parentId === undefined ? area.parentId : parentIdOf(changes.parentId);
  if (parentId !== null) {
    if (parentId === area.id) return err({ code: "cycle", parentId });
    const parent = areas.find((candidate) => candidate.id === parentId);
    if (!parent) return err({ code: "unknown_parent", parentId });
    if (parent.ownerId !== area.ownerId) {
      return err({ code: "parent_other_owner", parentId });
    }
    if (wouldCycle(areas, area.id, parentId)) {
      return err({ code: "cycle", parentId });
    }
  }
  const sibling = areas.find(
    (candidate) =>
      candidate.id !== area.id &&
      candidate.ownerId === area.ownerId &&
      candidate.parentId === parentId &&
      candidate.slug === slug,
  );
  if (sibling) return err({ code: "slug_taken", slug, parentId });
  return ok({
    ...area,
    parentId,
    slug,
    namePt,
    nameEn,
    intentionPt,
    intentionEn,
    pulse: changes.pulse ?? area.pulse,
    sort: changes.sort ?? area.sort,
  });
}

/** `"Saúde & Bem estar"` -> `"saude-bem-estar"` (ASCII, slug-safe, <= 60). */
export function areaSlugFromName(name: string): string {
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "");
  const capped = ascii.slice(0, 60).replace(/-+$/, "");
  return capped.length > 0 ? capped : "area";
}

/** First free slug among `siblings`: `bees`, `bees-2`, `bees-3`... */
export function uniqueAreaSlug(slug: string, siblings: readonly Area[]): string {
  const taken = new Set(siblings.map((area) => area.slug));
  if (!taken.has(slug)) return slug;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${slug}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${slug}-${siblings.length + 2}`;
}

/** The owner's areas, sorted — the only rows a single user may ever see. */
export function areasOfOwner(areas: readonly Area[], ownerId: Id): Area[] {
  return sortAreas(areas.filter((area) => area.ownerId === ownerId));
}

/** Direct children of `parentId` (`null` = roots), sorted. */
export function areaChildren(
  areas: readonly Area[],
  parentId: Id | null,
  ownerId?: Id,
): Area[] {
  return sortAreas(
    areas.filter(
      (area) =>
        area.parentId === parentId && (ownerId === undefined || area.ownerId === ownerId),
    ),
  );
}

export interface AreaNode {
  area: Area;
  children: AreaNode[];
}

/** Roots plus their descendants. A child whose parent is absent counts as a root. */
export function areaTree(areas: readonly Area[], ownerId?: Id): AreaNode[] {
  const scoped =
    ownerId === undefined ? [...areas] : areas.filter((area) => area.ownerId === ownerId);
  const ids = new Set(scoped.map((area) => area.id));
  const roots = scoped.filter(
    (area) => area.parentId === null || !ids.has(area.parentId),
  );
  const build = (parents: readonly Area[], path: ReadonlySet<Id>): AreaNode[] =>
    sortAreas(parents.filter((area) => !path.has(area.id))).map((area) => {
      const nextPath = new Set(path);
      nextPath.add(area.id);
      return {
        area,
        children: build(
          scoped.filter((child) => child.parentId === area.id),
          nextPath,
        ),
      };
    });
  return build(roots, new Set<Id>());
}

/** Slash-joined slug path from the root, e.g. `trabalho/bees`; null if unknown. */
export function areaPath(areas: readonly Area[], areaId: Id): string | null {
  const byId = new Map(areas.map((area) => [area.id, area]));
  const slugs: string[] = [];
  const seen = new Set<Id>();
  let cursor = byId.get(areaId);
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    slugs.unshift(cursor.slug);
    cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
  }
  return slugs.length === 0 ? null : slugs.join("/");
}

/**
 * Resolves an area reference inside the owner's tree: an area id, a full slug
 * path (`trabalho/bees`) or a bare slug (`bees`). A bare slug that exists in
 * two branches (`trabalho/bees` and `consultoria/bees`) is ambiguous and
 * returns every matching path so the caller can ask for the full one.
 */
export type AreaRefError =
  | { code: "unknown_area"; ref: string }
  | { code: "ambiguous_area"; ref: string; paths: string[] };

export function resolveAreaRef(
  areas: readonly Area[],
  ref: string,
): Result<Area, AreaRefError> {
  const trimmed = ref.trim();
  const needle = trimmed.toLowerCase();
  if (needle.length === 0) {
    return err({ code: "unknown_area", ref: trimmed });
  }
  const byId = areas.find((area) => area.id === trimmed);
  if (byId) return ok(byId);

  const pathOf = (area: Area): string => areaPath(areas, area.id) ?? area.slug;
  if (needle.includes("/")) {
    const byPath = areas.filter((area) => pathOf(area) === needle);
    if (byPath.length === 1 && byPath[0]) return ok(byPath[0]);
    if (byPath.length > 1) {
      return err({
        code: "ambiguous_area",
        ref: trimmed,
        paths: byPath.map(pathOf).sort(),
      });
    }
    return err({ code: "unknown_area", ref: trimmed });
  }

  const bySlug = areas.filter((area) => area.slug === needle);
  if (bySlug.length === 0) return err({ code: "unknown_area", ref: trimmed });
  if (bySlug.length === 1 && bySlug[0]) return ok(bySlug[0]);
  return err({
    code: "ambiguous_area",
    ref: trimmed,
    paths: bySlug.map(pathOf).sort(),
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
