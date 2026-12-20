"use client";

import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import type { TriageTarget } from "./schema";
import type { InboxQueueItem } from "./types";

const ACTION_LABELS: Record<TriageTarget, TranslationKey> = {
  task: "inbox.triage.task",
  idea: "inbox.triage.idea",
  archive: "inbox.triage.archive",
};

const ACTION_TONES: Record<TriageTarget, string> = {
  task: "text-text-primary hover:border-primary-container hover:text-primary-container",
  idea: "text-text-secondary hover:border-secondary hover:text-secondary",
  archive:
    "ml-auto text-text-secondary hover:border-border-prominent hover:text-text-primary md:ml-0",
};

export interface InboxItemCardProps {
  item: InboxQueueItem;
  onTriage: (item: InboxQueueItem, target: TriageTarget) => void;
}

/**
 * One pending inbox row. Mobile shows a standalone card with the three triage
 * actions wrapping below the text; from 768px up the card becomes a divided
 * list row with the actions right-aligned.
 */
export function InboxItemCard({ item, onTriage }: InboxItemCardProps) {
  const t = useT();
  const textId = `inbox-text-${item.id}`;

  return (
    <li
      data-inbox-item={item.id}
      className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 transition-colors hover:bg-surface-container-low md:flex-row md:items-center md:justify-between md:gap-6 md:rounded-none md:border-0 md:p-5"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={cn(
              "label-mono uppercase",
              item.recent ? "text-primary-container" : "text-text-secondary",
            )}
          >
            {item.createdAtLabel}
          </span>
          {item.areaName ? (
            <span className="font-mono text-code-inline text-text-secondary">
              #{item.areaName}
            </span>
          ) : null}
        </div>
        <p
          id={textId}
          className="break-words text-body-sm text-text-primary md:text-body-md"
        >
          {item.rawText}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap">
        {(["task", "idea", "archive"] as const).map((target) => (
          <button
            key={target}
            type="button"
            onClick={() => onTriage(item, target)}
            aria-describedby={textId}
            className={cn(
              "inline-flex min-h-11 items-center justify-center rounded-md border border-border-subtle bg-transparent px-3 label-mono uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              ACTION_TONES[target],
            )}
          >
            {t(ACTION_LABELS[target])}
          </button>
        ))}
      </div>
    </li>
  );
}
