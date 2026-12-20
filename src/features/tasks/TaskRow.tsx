"use client";

import { CalendarClock, Check } from "lucide-react";
import type { Area } from "@/lib/domain/areas";
import type { CalendarDate } from "@/lib/domain/kernel";
import type { Task } from "@/lib/domain/tasks";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/shared/lib/cn";
import {
  areaName,
  dueInfo,
  ENERGY_LABEL_KEYS,
  formatDueShort,
  STATUS_LABEL_KEYS,
  statusToneClass,
} from "./task-view";

export interface TaskRowProps {
  task: Task;
  area: Area | undefined;
  today: CalendarDate;
  busy: boolean;
  onComplete: (task: Task) => void;
  onPostpone: (task: Task) => void;
}

/**
 * One queue row. Fixed height (h-20) so the virtualizer estimate is exact at
 * both breakpoints; mobile stacks the status above the postpone control.
 */
export function TaskRow({
  task,
  area,
  today,
  busy,
  onComplete,
  onPostpone,
}: TaskRowProps) {
  const t = useT();
  const locale = useLocale();

  const completed = task.status === "concluida";
  const areaLabel = areaName(area, locale) ?? t("tasks.noArea");
  const energyLabel = t(ENERGY_LABEL_KEYS[task.energy]);
  const statusLabel = t(STATUS_LABEL_KEYS[task.status]);
  const due = dueInfo(task, today);
  const dueText =
    due.kind === "none"
      ? t("tasks.noDue")
      : due.kind === "today"
        ? t("tasks.today")
        : due.kind === "overdue"
          ? `-${due.days} ${due.days === 1 ? t("tasks.day") : t("tasks.days")}`
          : formatDueShort(due.dueOn, locale);
  const dueTone =
    due.kind === "overdue" && !completed
      ? "text-error"
      : due.kind === "today" && !completed
        ? "text-primary"
        : completed
          ? "text-text-muted"
          : "text-text-primary";

  return (
    <div
      data-task-row=""
      data-task-id={task.id}
      data-status={task.status}
      className={cn(
        "flex h-20 items-center gap-2 px-3 transition-colors hover:bg-surface-overlay/50 md:grid md:grid-cols-12 md:gap-4 md:px-5",
        completed && "bg-surface-container-low/40",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 md:col-span-4 md:gap-3">
        <label className="relative grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-sm has-[:disabled]:cursor-default">
          <input
            type="checkbox"
            checked={completed}
            disabled={completed || busy}
            aria-label={`${t("tasks.complete")}: ${task.title}`}
            onChange={() => onComplete(task)}
            className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
          />
          <span
            aria-hidden="true"
            className={cn(
              "grid h-4 w-4 place-items-center rounded-sm border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
              completed
                ? "border-secondary bg-secondary text-on-secondary"
                : task.status === "foco"
                  ? "border-primary bg-primary/10"
                  : "border-border-prominent",
            )}
          >
            {completed ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
          </span>
        </label>
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "line-clamp-2 text-body-md font-semibold text-text-primary md:line-clamp-1",
              completed && "font-normal text-text-muted line-through",
            )}
          >
            {task.title}
          </p>
          <p className="label-mono mt-1 truncate text-text-secondary md:hidden">
            {areaLabel} · {energyLabel} · {dueText}
          </p>
        </div>
      </div>

      <p className="label-mono hidden truncate text-text-secondary md:col-span-2 md:block">
        {areaLabel}
      </p>

      <p
        className={cn(
          "hidden font-mono text-label-mono tabular-nums md:col-span-2 md:block",
          dueTone,
        )}
      >
        {dueText}
      </p>

      <p
        className={cn(
          "label-mono hidden md:col-span-1 md:block",
          task.energy === "alta" && !completed ? "text-primary" : "text-text-secondary",
        )}
      >
        {energyLabel}
      </p>

      <div className="flex shrink-0 flex-col items-end justify-center gap-0 md:col-span-3 md:flex-row md:items-center md:justify-end md:gap-1">
        <span
          data-status-badge=""
          className={cn(
            "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono text-label-mono font-semibold uppercase leading-4 tracking-[0.06em]",
            statusToneClass(task.status),
          )}
        >
          {statusLabel}
          {task.status === "adiada" && task.postponedCount > 0 ? (
            <span className="tabular-nums">{task.postponedCount}x</span>
          ) : null}
        </span>
        <button
          type="button"
          aria-label={`${t("tasks.postpone")}: ${task.title}`}
          title={t("tasks.postpone")}
          disabled={completed || busy}
          onClick={() => onPostpone(task)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-sm text-text-secondary transition-colors hover:bg-surface-container-low hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-30"
        >
          <CalendarClock aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
