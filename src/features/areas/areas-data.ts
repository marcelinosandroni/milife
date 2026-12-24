import "server-only";

import type { Locale } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";
import { createActionContext } from "@/lib/server/action-context";
import {
  type AreaCardModel,
  type AreaGroupModel,
  buildAreaCards,
  buildAreaGroups,
} from "./areas-view";

export interface AreasPageData {
  locale: Locale;
  cards: AreaCardModel[];
  /** Root pillars with their descendants, for the hierarchy manager. */
  groups: AreaGroupModel[];
}

/**
 * Loads everything `/areas` renders for the signed-in owner: the six pillars,
 * the tasks/plans/ideas behind their counters and the reviews behind the
 * "última revisão" line. Reads cookies (session + locale), so callers must
 * render it inside Suspense under `cacheComponents`.
 */
export async function loadAreasPageData(): Promise<AreasPageData> {
  const [context, locale] = await Promise.all([createActionContext(), getLocale()]);
  const [areas, tasks, plans, ideas, reviews] = await Promise.all([
    context.repos.areas.list(),
    context.repos.tasks.list(),
    context.repos.plans.list(),
    context.repos.ideas.list(),
    context.repos.reviews.list(),
  ]);

  return {
    locale,
    cards: buildAreaCards({ areas, tasks, plans, ideas, reviews }, locale),
    groups: buildAreaGroups(areas, locale),
  };
}
