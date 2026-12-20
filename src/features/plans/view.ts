import type { Area } from "@/lib/domain/areas";
import type { CalendarDate } from "@/lib/domain/kernel";
import {
  type Milestone,
  type Plan,
  planProgress,
  sortMilestones,
} from "@/lib/domain/plans";

export type PlansLocale = "pt-BR" | "en-US";

/** Visual accent of a plan card (Stitch screen 07). */
export type PlanAccent = "lime" | "mint" | "neutral";

export interface PlanMilestoneView {
  id: string;
  title: string;
  done: boolean;
}

export interface PlanView {
  id: string;
  title: string;
  areaName: string;
  dueLabel: string | null;
  accent: PlanAccent;
  percent: number;
  milestones: PlanMilestoneView[];
}

const MONTHS_PT = [
  "JAN",
  "FEV",
  "MAR",
  "ABR",
  "MAI",
  "JUN",
  "JUL",
  "AGO",
  "SET",
  "OUT",
  "NOV",
  "DEZ",
] as const;

const MONTHS_EN = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

/** `2026-12-31` → `31 DEZ` (pt-BR) / `31 DEC` (en-US), as Stitch writes deadlines. */
export function formatDueLabel(
  dueOn: CalendarDate | null,
  locale: PlansLocale,
): string | null {
  if (dueOn === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueOn);
  if (!match) return null;
  const monthIndex = Number(match[2]) - 1;
  const months = locale === "pt-BR" ? MONTHS_PT : MONTHS_EN;
  const month = months[monthIndex];
  if (!month) return null;
  return `${Number(match[3])} ${month}`;
}

/** Accent per area slug, mirroring Stitch: Career lime, Studies neutral, money/health mint. */
export function accentForAreaSlug(slug: string | null | undefined): PlanAccent {
  if (slug === "financas" || slug === "saude") return "mint";
  if (slug === "estudos") return "neutral";
  return "lime";
}

/**
 * Cards run nearest deadline first (Stitch order: Career → Finance → Studies →
 * Health); plans without a deadline come last, ties broken by title then id.
 */
export function orderPlans(plans: readonly Plan[]): Plan[] {
  return [...plans].sort((a, b) => {
    if (a.dueOn !== b.dueOn) {
      if (a.dueOn === null) return 1;
      if (b.dueOn === null) return -1;
      return a.dueOn < b.dueOn ? -1 : 1;
    }
    if (a.title !== b.title) return a.title < b.title ? -1 : 1;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  });
}

export interface BuildPlanViewsInput {
  plans: readonly Plan[];
  milestones: readonly Milestone[];
  areas: readonly Area[];
  locale: PlansLocale;
  fallbackAreaName: string;
}

/**
 * Pure transformation from repositories to the card model: orders plans, groups
 * and sorts milestones, computes progress with the domain and localises the
 * area name and deadline.
 */
export function buildPlanViews({
  plans,
  milestones,
  areas,
  locale,
  fallbackAreaName,
}: BuildPlanViewsInput): PlanView[] {
  const areaById = new Map(areas.map((area) => [area.id, area]));
  const milestonesByPlan = new Map<string, Milestone[]>();
  for (const milestone of milestones) {
    const list = milestonesByPlan.get(milestone.planId);
    if (list) {
      list.push(milestone);
    } else {
      milestonesByPlan.set(milestone.planId, [milestone]);
    }
  }

  return orderPlans(plans).map((plan) => {
    const area = areaById.get(plan.areaId);
    const areaName = area
      ? locale === "pt-BR"
        ? area.namePt
        : area.nameEn
      : fallbackAreaName;
    const sorted = sortMilestones(milestonesByPlan.get(plan.id) ?? []);
    return {
      id: plan.id,
      title: plan.title,
      areaName,
      dueLabel: formatDueLabel(plan.dueOn, locale),
      accent: accentForAreaSlug(area?.slug),
      percent: planProgress(sorted).percent,
      milestones: sorted.map((milestone) => ({
        id: milestone.id,
        title: milestone.title,
        done: milestone.done,
      })),
    };
  });
}
