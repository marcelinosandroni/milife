import type { TranslationKey } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import { areaIcon } from "./area-icons";
import {
  type AreaCardModel,
  plansCounterLabel,
  reviewLabel,
  tasksCounterLabel,
} from "./areas-view";

export interface AreaCardProps {
  card: AreaCardModel;
  translate: (key: TranslationKey) => string;
}

/**
 * One pillar card (Stitch 05). Desktop: 2-column grid, icon + headline, pulse
 * pill, Playfair italic intention and a bordered footer with task/plan counters
 * and the last review. Mobile: compact stack — no icon, bare pulse label and a
 * single counter line, exactly like the mobile reference.
 */
export function AreaCard({ card, translate }: AreaCardProps) {
  const attention = card.pulse === "atencao";
  const Icon = areaIcon(card.slug);

  return (
    <article
      data-area-card={card.slug}
      data-pulse={card.pulse}
      className={cn(
        "flex h-full flex-col justify-between gap-2 rounded-lg border bg-surface-raised p-4 lg:gap-5 lg:p-6",
        attention ? "border-primary-container/40" : "border-border-subtle",
      )}
    >
      <div className="flex flex-col gap-1 lg:gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon
              aria-hidden="true"
              className={cn(
                "hidden h-6 w-6 shrink-0 lg:block",
                attention ? "text-primary-container" : "text-secondary",
              )}
            />
            <h2 className="text-headline-sm font-semibold text-text-primary lg:text-headline-md">
              {card.name}
            </h2>
          </div>
          <span
            data-area-pulse=""
            className={cn(
              "shrink-0 font-mono text-label-mono uppercase",
              attention
                ? "text-primary-container lg:rounded-full lg:border lg:border-primary-container/40 lg:bg-kpi-accent-glow lg:px-2.5 lg:py-1"
                : "text-secondary lg:rounded-full lg:border lg:border-secondary/30 lg:bg-mint-accent-glow lg:px-2.5 lg:py-1",
            )}
          >
            <span className="hidden lg:inline">{translate("areas.pulseLabel")}: </span>
            {translate(card.pulseLabelKey)}
          </span>
        </div>
        <p className="font-editorial text-body-md italic text-text-primary lg:text-body-lg">
          {`"${card.intention}"`}
        </p>
      </div>
      <div className="flex items-center justify-between gap-2 border-border-subtle font-mono text-code-inline text-text-secondary lg:border-t lg:pt-4">
        <span className="flex items-center gap-1.5">
          <span
            data-area-counter="tasks"
            className={cn(attention && "max-lg:text-primary-container")}
          >
            {tasksCounterLabel(card, translate)}
          </span>
          <span aria-hidden="true">·</span>
          <span
            data-area-counter="plans"
            className={cn(attention && "max-lg:text-primary-container")}
          >
            {plansCounterLabel(card, translate)}
          </span>
        </span>
        <span
          data-area-counter="review"
          className={cn(
            "hidden lg:inline",
            attention ? "text-primary-container" : "text-text-secondary",
          )}
        >
          {reviewLabel(card.lastReviewWeek, translate)}
        </span>
      </div>
    </article>
  );
}
