import type { Area, AreaNode, Pulse } from "@/lib/domain/areas";
import {
  areaCounters,
  areaPath,
  areaTree,
  localizedIntention,
  sortAreas,
} from "@/lib/domain/areas";
import type { Idea } from "@/lib/domain/ideas";
import type { CalendarDate } from "@/lib/domain/kernel";
import type { Plan } from "@/lib/domain/plans";
import type { Review } from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";
import type { Locale, TranslationKey } from "@/lib/i18n/dictionary";

/**
 * Pure view model for screen 05 (Áreas da Vida). Every number on the card
 * comes from the domain (`areaCounters`) or from a stored row — the component
 * renders, it does not compute.
 */

export const PULSE_LABEL_KEYS: Record<Pulse, TranslationKey> = {
  em_alta: "areas.pulse.high",
  atencao: "areas.pulse.attention",
  estavel: "areas.pulse.stable",
};

export interface AreaCardModel {
  id: string;
  slug: string;
  name: string;
  intention: string;
  pulse: Pulse;
  pulseLabelKey: TranslationKey;
  activeTasks: number;
  activePlans: number;
  /** ISO week of the owner's latest review, `null` when there is none. */
  lastReviewWeek: number | null;
}

export interface AreasSources {
  areas: readonly Area[];
  tasks: readonly Task[];
  plans: readonly Plan[];
  ideas: readonly Idea[];
  reviews: readonly Review[];
}

export type Translate = (key: TranslationKey) => string;

/** Area name in the requested locale; falls back to pt-BR. */
export function localizedAreaName(area: Area, locale: Locale): string {
  return locale === "en-US" ? area.nameEn : area.namePt;
}

/** ISO-8601 week number of a calendar day (week 51 for 2026-12-14). */
export function isoWeekNumber(date: CalendarDate): number {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1, day));
  const weekday = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

/** ISO week of the most recent review by `weekStart`, `null` when empty. */
export function lastReviewWeek(reviews: readonly Review[]): number | null {
  let latest: CalendarDate | null = null;
  for (const review of reviews) {
    if (latest === null || review.weekStart > latest) latest = review.weekStart;
  }
  return latest === null ? null : isoWeekNumber(latest);
}

/** Builds the sorted card models shown by `/areas`, one per root pillar. */
export function buildAreaCards(sources: AreasSources, locale: Locale): AreaCardModel[] {
  const reviewWeek = lastReviewWeek(sources.reviews);
  const roots = sortAreas(sources.areas.filter((area) => area.parentId === null));
  return roots.map((area) => {
    const counters = areaCounters(area.id, sources);
    return {
      id: area.id,
      slug: area.slug,
      name: localizedAreaName(area, locale),
      intention: localizedIntention(area, locale),
      pulse: area.pulse,
      pulseLabelKey: PULSE_LABEL_KEYS[area.pulse],
      activeTasks: counters.activeTasks,
      activePlans: counters.activePlans,
      lastReviewWeek: reviewWeek,
    };
  });
}

export interface AreaNodeModel {
  id: string;
  slug: string;
  name: string;
  /** Slash path from the root, e.g. `trabalho/bees`. */
  path: string;
  intention: string;
}

export interface AreaGroupModel {
  root: AreaNodeModel;
  /** Every descendant of the root, depth-first, parents before children. */
  children: AreaNodeModel[];
}

function toNodeModel(areas: readonly Area[], area: Area, locale: Locale): AreaNodeModel {
  return {
    id: area.id,
    slug: area.slug,
    name: localizedAreaName(area, locale),
    path: areaPath(areas, area.id) ?? area.slug,
    intention: localizedIntention(area, locale),
  };
}

function flattenNodes(
  areas: readonly Area[],
  nodes: readonly AreaNode[],
  locale: Locale,
  out: AreaNodeModel[],
): AreaNodeModel[] {
  for (const node of nodes) {
    out.push(toNodeModel(areas, node.area, locale));
    flattenNodes(areas, node.children, locale, out);
  }
  return out;
}

/** Groups the owner's hierarchy under each root pillar, for `/areas`. */
export function buildAreaGroups(
  areas: readonly Area[],
  locale: Locale,
): AreaGroupModel[] {
  return areaTree(areas).map((node) => ({
    root: toNodeModel(areas, node.area, locale),
    children: flattenNodes(areas, node.children, locale, []),
  }));
}

/** `4 tarefas ativas` / `1 active task` — pluralised via dictionary keys. */
export function tasksCounterLabel(
  card: Pick<AreaCardModel, "activeTasks">,
  translate: Translate,
): string {
  const key: TranslationKey =
    card.activeTasks === 1 ? "areas.tasksOne" : "areas.tasksOther";
  return `${card.activeTasks} ${translate(key)}`;
}

/** `2 planos` / `1 plan`. */
export function plansCounterLabel(
  card: Pick<AreaCardModel, "activePlans">,
  translate: Translate,
): string {
  const key: TranslationKey =
    card.activePlans === 1 ? "areas.plansOne" : "areas.plansOther";
  return `${card.activePlans} ${translate(key)}`;
}

/** `Última revisão: semana 51` or the no-review fallback. */
export function reviewLabel(week: number | null, translate: Translate): string {
  return week === null
    ? translate("areas.noReview")
    : `${translate("areas.lastReviewWeek")} ${week}`;
}
