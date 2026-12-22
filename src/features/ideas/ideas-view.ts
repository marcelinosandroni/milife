import type { Area } from "@/lib/domain/areas";
import type { Idea, IdeaKind, IdeaStatus } from "@/lib/domain/ideas";
import type { Locale, TranslationKey } from "@/lib/i18n/dictionary";

/**
 * Pure view model for the /ideias screen (TASK-10.4). No React, no I/O: the
 * filters, ordering and labels are testable without a DOM.
 */

export const IDEAS_FILTERS = ["all", "incubating", "converted", "archived"] as const;
export type IdeasFilter = (typeof IDEAS_FILTERS)[number];

export const IDEA_KIND_KEYS: Record<IdeaKind, TranslationKey> = {
  produto: "ideas.kind.produto",
  conteudo: "ideas.kind.conteudo",
  carreira: "ideas.kind.carreira",
  estudo: "ideas.kind.estudo",
  outro: "ideas.kind.outro",
};

export const IDEA_STATUS_KEYS: Record<IdeaStatus, TranslationKey> = {
  incubating: "ideas.status.incubating",
  promoted: "ideas.status.promoted",
  tasked: "ideas.status.tasked",
  archived: "ideas.status.archived",
};

export const IDEAS_FILTER_KEYS: Record<IdeasFilter, TranslationKey> = {
  all: "ideas.filter.all",
  incubating: "ideas.filter.incubating",
  converted: "ideas.filter.converted",
  archived: "ideas.filter.archived",
};

/**
 * Open ideas first, resolved ones after, newest first inside each group. A
 * promoted or archived card therefore visibly moves out of the incubating
 * block when its action lands.
 */
const STATUS_RANK: Record<IdeaStatus, number> = {
  incubating: 0,
  promoted: 1,
  tasked: 2,
  archived: 3,
};

export function sortIdeasForDisplay(ideas: readonly Idea[]): Idea[] {
  return [...ideas].sort(
    (left, right) =>
      STATUS_RANK[left.status] - STATUS_RANK[right.status] ||
      right.createdAt.getTime() - left.createdAt.getTime(),
  );
}

export function matchesIdeasFilter(
  idea: Pick<Idea, "status">,
  filter: IdeasFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "converted")
    return idea.status === "promoted" || idea.status === "tasked";
  return idea.status === filter;
}

export function filterIdeas(ideas: readonly Idea[], filter: IdeasFilter): Idea[] {
  return sortIdeasForDisplay(ideas.filter((idea) => matchesIdeasFilter(idea, filter)));
}

export function countIdeas(ideas: readonly Idea[], filter: IdeasFilter): number {
  return ideas.reduce(
    (total, idea) => total + (matchesIdeasFilter(idea, filter) ? 1 : 0),
    0,
  );
}

export function areaNameFor(
  idea: Pick<Idea, "areaId">,
  areas: readonly Area[],
  locale: Locale,
): string | null {
  if (idea.areaId === null) return null;
  const area = areas.find((candidate) => candidate.id === idea.areaId);
  if (!area) return null;
  return locale === "pt-BR" ? area.namePt : area.nameEn;
}

export function ideaMetaLabel(
  areaName: string | null,
  kindLabel: string,
  noAreaLabel: string,
): string {
  return `${areaName ?? noAreaLabel} · ${kindLabel}`;
}

/** Statuses that render the resolved badge instead of the action row. */
export function isResolvedIdea(status: IdeaStatus): boolean {
  return status !== "incubating";
}
