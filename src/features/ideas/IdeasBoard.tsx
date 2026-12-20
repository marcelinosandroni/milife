"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { archiveIdea, promoteIdea } from "@/features/ideas/actions";
import type { Area } from "@/lib/domain/areas";
import { type Idea, type IdeaPromotionTarget, ideaConversion } from "@/lib/domain/ideas";
import { useLocale, useT } from "@/lib/i18n/client";
import { formatDayMonth, formatPercent } from "@/lib/i18n/formatters";
import { cn } from "@/shared/lib/cn";
import { IdeaCard } from "./IdeaCard";
import {
  areaNameFor,
  countIdeas,
  filterIdeas,
  IDEA_KIND_KEYS,
  IDEA_STATUS_KEYS,
  IDEAS_FILTER_KEYS,
  IDEAS_FILTERS,
  type IdeasFilter,
  ideaMetaLabel,
  isResolvedIdea,
} from "./ideas-view";

export interface IdeasBoardProps {
  ideas: Idea[];
  areas: Area[];
}

const STATUS_AFTER_PROMOTION = {
  project: "promoted",
  task: "tasked",
} as const;

/**
 * Client board for screen 04. Server keeps the source of truth: the action's
 * `revalidatePath("/ideias")` plus `router.refresh()` brings the new list,
 * conversion rate and counters. The local optimistic flip makes the card move
 * immediately and rolls back on failure.
 */
export function IdeasBoard({ ideas, areas }: IdeasBoardProps) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState(ideas);
  const [filter, setFilter] = useState<IdeasFilter>("all");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setItems(ideas);
  }, [ideas]);

  const conversion = ideaConversion(items);
  const visible = filterIdeas(items, filter);
  const rateLabel = formatPercent(conversion.rate / 100, locale);

  async function handlePromote(idea: Idea, target: IdeaPromotionTarget) {
    if (pendingId !== null) return;
    setPendingId(idea.id);
    setFailed(false);
    setNotice(null);
    setItems((previous) =>
      previous.map((candidate) =>
        candidate.id === idea.id
          ? { ...candidate, status: STATUS_AFTER_PROMOTION[target] }
          : candidate,
      ),
    );

    const result = await promoteIdea({ ideaId: idea.id, target });
    setPendingId(null);

    if (!result.ok) {
      setItems((previous) =>
        previous.map((candidate) => (candidate.id === idea.id ? idea : candidate)),
      );
      setFailed(true);
      return;
    }

    setNotice(t(target === "project" ? "ideas.notice.promoted" : "ideas.notice.tasked"));
    router.refresh();
  }

  async function handleArchive(idea: Idea) {
    if (pendingId !== null) return;
    setPendingId(idea.id);
    setFailed(false);
    setNotice(null);
    setItems((previous) =>
      previous.map((candidate) =>
        candidate.id === idea.id ? { ...candidate, status: "archived" } : candidate,
      ),
    );

    const result = await archiveIdea({ ideaId: idea.id });
    setPendingId(null);

    if (!result.ok) {
      setItems((previous) =>
        previous.map((candidate) => (candidate.id === idea.id ? idea : candidate)),
      );
      setFailed(true);
      return;
    }

    setNotice(t("ideas.notice.archived"));
    router.refresh();
  }

  return (
    <div className="col-span-12 flex flex-col">
      <header className="flex flex-col gap-2">
        <p className="label-mono text-primary">
          {t("ideas.eyebrow")} &middot; {items.length} {t("ideas.unit")}
        </p>
        <h1 className="text-headline-lg text-text-primary">{t("ideas.headline")}</h1>
      </header>

      <section
        aria-label={t("ideas.conversion")}
        data-ideas-summary=""
        className="card-metric mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
      >
        <div className="flex flex-col gap-2">
          <p className="label-mono">{t("ideas.conversion")}</p>
          <div className="flex items-end gap-3">
            <p
              data-ideas-conversion=""
              className="font-mono text-headline-lg font-bold leading-none text-primary"
            >
              {rateLabel}
            </p>
            <p className="pb-1 text-body-sm text-text-secondary">
              {conversion.converted} / {conversion.total} {t("ideas.conversionDetail")}
            </p>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={conversion.rate}
            aria-label={t("ideas.conversion")}
            className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high"
          >
            <div
              className="h-full rounded-full bg-primary-container transition-[width] duration-300"
              style={{ width: `${conversion.rate}%` }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-4 md:min-w-72 md:gap-6">
          <div>
            <dt className="label-mono">{t("ideas.filter.incubating")}</dt>
            <dd
              data-ideas-count="incubating"
              className="mt-1 font-mono text-headline-sm text-text-primary"
            >
              {conversion.incubating}
            </dd>
          </div>
          <div>
            <dt className="label-mono">{t("ideas.filter.converted")}</dt>
            <dd
              data-ideas-count="converted"
              className="mt-1 font-mono text-headline-sm text-secondary"
            >
              {conversion.converted}
            </dd>
          </div>
          <div>
            <dt className="label-mono">{t("ideas.filter.archived")}</dt>
            <dd
              data-ideas-count="archived"
              className="mt-1 font-mono text-headline-sm text-text-secondary"
            >
              {conversion.archived}
            </dd>
          </div>
        </dl>
      </section>

      <fieldset className="m-0 mt-5 flex flex-wrap items-center gap-2 border-0 p-0">
        <legend className="sr-only">{t("ideas.filter.label")}</legend>
        {IDEAS_FILTERS.map((candidate) => {
          const active = candidate === filter;
          return (
            <button
              key={candidate}
              type="button"
              aria-pressed={active}
              data-ideas-filter={candidate}
              onClick={() => setFilter(candidate)}
              className={cn(
                "chip min-h-11 cursor-pointer gap-1.5 px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                active && "chip-active",
              )}
            >
              <span>{t(IDEAS_FILTER_KEYS[candidate])}</span>
              <span
                data-ideas-filter-count={candidate}
                className="font-mono text-body-sm"
              >
                {countIdeas(items, candidate)}
              </span>
            </button>
          );
        })}
      </fieldset>

      {notice ? (
        <p
          role="status"
          data-ideas-notice=""
          className="mt-4 text-body-sm text-secondary"
        >
          {notice}
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="mt-4 text-body-sm text-error">
          {t("ideas.actionFailed")}
        </p>
      ) : null}

      {items.length === 0 ? (
        <EmptyIdeasBlock
          title={t("ideas.emptyTitle")}
          description={t("ideas.emptyDescription")}
          actionLabel={t("ideas.emptyAction")}
        />
      ) : visible.length === 0 ? (
        <EmptyIdeasBlock
          title={t("ideas.emptyFilterTitle")}
          description={t("ideas.emptyFilterDescription")}
        />
      ) : (
        <div data-ideas-grid="" className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              metaLabel={ideaMetaLabel(
                areaNameFor(idea, areas, locale),
                t(IDEA_KIND_KEYS[idea.kind]),
                t("ideas.noArea"),
              )}
              dateLabel={formatDayMonth(idea.createdAt, locale)}
              statusLabel={t(IDEA_STATUS_KEYS[idea.status])}
              resolved={isResolvedIdea(idea.status)}
              pending={pendingId === idea.id}
              labels={{
                promoteProject: t("ideas.promote.project"),
                promoteTask: t("ideas.promote.task"),
                archive: t("ideas.archive"),
              }}
              onPromote={handlePromote}
              onArchive={handleArchive}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyIdeasBlock({
  title,
  description,
  actionLabel,
}: {
  title: string;
  description: string;
  actionLabel?: string;
}) {
  return (
    <div data-ideas-empty="" className="card mt-5 flex flex-col items-start gap-3 py-10">
      <p className="label-mono flex items-center gap-2">
        <span className="status-dot" aria-hidden="true" />
        {title}
      </p>
      <p className="max-w-md text-body-sm text-text-secondary">{description}</p>
      {actionLabel ? (
        <Link
          href="/inbox"
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary-container px-4 text-body-sm font-semibold text-on-primary-container transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
