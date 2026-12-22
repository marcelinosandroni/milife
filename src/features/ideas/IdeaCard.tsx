"use client";

import type { Idea, IdeaPromotionTarget } from "@/lib/domain/ideas";
import { cn } from "@/shared/lib/cn";

export interface IdeaCardProps {
  idea: Idea;
  metaLabel: string;
  dateLabel: string;
  statusLabel: string;
  resolved: boolean;
  pending: boolean;
  labels: {
    promoteProject: string;
    promoteTask: string;
    archive: string;
  };
  onPromote: (idea: Idea, target: IdeaPromotionTarget) => void;
  onArchive: (idea: Idea) => void;
}

/**
 * One idea card from Stitch screen 04: area · kind eyebrow, title, date, body
 * and the three chips — Virar projeto / Virar tarefa / Arquivar. Resolved
 * ideas trade the chips for a status badge so they still read as history.
 */
export function IdeaCard({
  idea,
  metaLabel,
  dateLabel,
  statusLabel,
  resolved,
  pending,
  labels,
  onPromote,
  onArchive,
}: IdeaCardProps) {
  return (
    <article
      data-idea-id={idea.id}
      data-idea-status={idea.status}
      className={cn(
        "card flex h-full flex-col justify-between gap-4 p-5",
        resolved && "bg-surface-container-low",
      )}
    >
      <div className="flex flex-col gap-2.5">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="label-mono text-primary">{metaLabel}</p>
            <h2 className="mt-1 text-headline-sm text-text-primary">{idea.title}</h2>
          </div>
          <time
            dateTime={idea.createdAt.toISOString()}
            className="shrink-0 font-mono text-code-inline text-text-secondary"
          >
            {dateLabel}
          </time>
        </header>
        {idea.body.length > 0 ? (
          <p className="text-body-sm text-text-secondary">{idea.body}</p>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
        {resolved ? (
          <span
            data-idea-status-label=""
            className={cn(
              "label-mono",
              idea.status === "archived" ? "text-text-muted" : "text-secondary",
            )}
          >
            {statusLabel}
          </span>
        ) : (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => onPromote(idea, "project")}
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary-container px-3 text-body-sm font-semibold text-on-primary-container transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
            >
              {labels.promoteProject}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => onPromote(idea, "task")}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-border-subtle px-3 text-body-sm font-medium text-text-primary transition-colors hover:border-border-prominent hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
            >
              {labels.promoteTask}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => onArchive(idea)}
              className="ml-auto inline-flex min-h-11 items-center justify-center rounded-md px-2.5 text-body-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
            >
              {labels.archive}
            </button>
          </>
        )}
      </footer>
    </article>
  );
}
