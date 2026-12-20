import { ArrowUpRight, Flame } from "lucide-react";
import Link from "next/link";

import type { TranslationKey } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import type { TodayPriority } from "./today-view";

export interface TodayPrioritiesProps {
  priorities: readonly TodayPriority[];
  today: string;
  doneToday: number;
  translate: (key: TranslationKey) => string;
}

const ENERGY_KEYS: Record<TodayPriority["energy"], TranslationKey> = {
  alta: "tasks.energy.high",
  media: "tasks.energy.medium",
  baixa: "tasks.energy.low",
};

function dueLabel(
  priority: TodayPriority,
  today: string,
  translate: (key: TranslationKey) => string,
): string {
  if (priority.overdueDays > 0) {
    return `${priority.overdueDays}${translate("today.overdueShort")}`;
  }
  if (priority.dueOn === today) return translate("today.dueToday");
  return priority.dueOn ?? "—";
}

/**
 * Non-negotiable execution (Stitch 01): at most three priority tasks, P1
 * highlighted with its primary CTA, then a ghost CTA on P2. The count reflects
 * priorities completed today.
 */
export function TodayPriorities({
  priorities,
  today,
  doneToday,
  translate,
}: TodayPrioritiesProps) {
  return (
    <section
      data-testid="today-priorities"
      aria-labelledby="today-priorities-heading"
      className="rounded-lg border border-border-subtle bg-surface-raised p-4 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            id="today-priorities-heading"
            className="text-headline-sm font-semibold text-text-primary"
          >
            {translate("today.execution")}
          </h2>
          <p className="mt-0.5 text-body-sm text-text-secondary">
            {translate("today.executionSub")}
          </p>
        </div>
        <span
          data-testid="today-priorities-count"
          className="rounded-full border border-border-subtle px-2.5 py-1 font-mono text-label-mono text-text-secondary"
        >
          {doneToday} / {priorities.length} {translate("today.prioritiesDone")}
        </span>
      </div>

      {priorities.length === 0 ? (
        <p
          data-testid="today-priorities-empty"
          className="mt-4 rounded-md border border-dashed border-border-subtle px-4 py-6 text-body-sm text-text-secondary"
        >
          {translate("today.prioritiesEmpty")}
        </p>
      ) : (
        <ol className="mt-4 flex flex-col gap-2.5">
          {priorities.map((priority, index) => (
            <li
              key={priority.id}
              data-testid="today-priority"
              data-priority={priority.priority}
              data-task-id={priority.id}
              className={cn(
                "rounded-lg border p-3.5 md:p-4",
                index === 0
                  ? "border-primary-container/50 bg-kpi-accent-glow"
                  : "border-border-subtle bg-surface-base",
              )}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-label-mono uppercase">
                <span className="flex items-center gap-2 text-text-secondary">
                  <span
                    className={cn(
                      "rounded-sm px-1.5 py-0.5",
                      index === 0
                        ? "bg-primary-container text-on-primary"
                        : "border border-border-subtle text-text-secondary",
                    )}
                  >
                    {priority.priority.toUpperCase()}
                  </span>
                  {priority.areaName ? <span>{priority.areaName}</span> : null}
                </span>
                <span
                  className={cn(
                    priority.overdueDays > 0 ? "text-error" : "text-text-secondary",
                  )}
                >
                  {dueLabel(priority, today, translate)}
                </span>
              </div>

              <h3 className="mt-2 text-body-lg font-semibold text-text-primary">
                {priority.title}
              </h3>
              {priority.notes ? (
                <p className="mt-0.5 text-body-sm text-text-secondary">
                  {priority.notes}
                </p>
              ) : null}

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-code-inline text-text-secondary">
                  {translate("tasks.energy")} · {translate(ENERGY_KEYS[priority.energy])}
                </span>
                {index === 0 ? (
                  <Link
                    href="/tarefas"
                    data-testid="today-priority-cta"
                    className="btn-primary min-h-11 px-4 text-body-sm"
                  >
                    <Flame aria-hidden="true" className="h-4 w-4" />
                    {translate("today.startFocus")}
                  </Link>
                ) : null}
                {index === 1 ? (
                  <Link
                    href="/planos"
                    className="inline-flex min-h-11 items-center gap-1.5 font-mono text-label-mono uppercase text-text-secondary transition-colors hover:text-primary"
                  >
                    {translate("today.openPlan")}
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
