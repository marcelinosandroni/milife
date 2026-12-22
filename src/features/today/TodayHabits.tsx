"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { logHabit } from "@/features/habits/actions";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/shared/lib/cn";
import type { TodayHabit } from "./today-view";

export interface TodayHabitsProps {
  habits: readonly TodayHabit[];
}

/**
 * "Hábitos do dia" (Stitch 01): 1×/day checklist. Checking an open habit calls
 * the `logHabit` Server Action, flips the row optimistically (count included),
 * rolls back if the action fails, and refreshes from the server on success.
 * Already-done rows stay checked and inert — a habit cannot be logged twice.
 */
export function TodayHabits({ habits }: TodayHabitsProps) {
  const t = useT();
  const router = useRouter();
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const isDone = (habit: TodayHabit) => habit.doneToday || checked.has(habit.id);
  const doneCount = habits.filter(isDone).length;

  async function toggle(habit: TodayHabit) {
    if (habit.doneToday || pendingId !== null || checked.has(habit.id)) return;
    setPendingId(habit.id);
    setFailed(false);
    setChecked((previous) => new Set(previous).add(habit.id));

    const result = await logHabit({ habitId: habit.id });
    setPendingId(null);
    if (!result.ok) {
      setChecked((previous) => {
        const next = new Set(previous);
        next.delete(habit.id);
        return next;
      });
      setFailed(true);
      return;
    }
    router.refresh();
  }

  return (
    <section
      data-testid="today-habits"
      aria-labelledby="today-habits-heading"
      className="flex h-full flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 md:p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="today-habits-heading"
          className="text-headline-sm font-semibold text-text-primary"
        >
          {t("today.habitsOfDay")}
        </h2>
        <span
          data-testid="today-habits-count"
          className="rounded-full border border-border-subtle px-2.5 py-1 font-mono text-label-mono text-primary-container"
        >
          {doneCount}/{habits.length}
        </span>
      </div>

      {habits.length === 0 ? (
        <p data-testid="today-habits-empty" className="text-body-sm text-text-secondary">
          {t("today.habitsEmpty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {habits.map((habit) => {
            const done = isDone(habit);
            const pending = pendingId === habit.id;
            return (
              <li
                key={habit.id}
                data-testid="today-habit-row"
                data-habit-id={habit.id}
                data-done={done ? "true" : "false"}
              >
                <label className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={done}
                      disabled={done || pending}
                      onChange={() => void toggle(habit)}
                      aria-label={`${t("today.habitToggle")}: ${habit.name}`}
                      className="h-5 w-5 shrink-0 cursor-pointer accent-primary-container disabled:cursor-default"
                    />
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block truncate text-body-md",
                          done
                            ? "text-text-secondary line-through decoration-border-prominent"
                            : "text-text-primary",
                        )}
                      >
                        {habit.name}
                      </span>
                      {habit.areaName ? (
                        <span className="block font-mono text-label-mono uppercase text-text-secondary">
                          {habit.areaName}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2.5 font-mono text-code-inline">
                    <span className="text-text-secondary">
                      {habit.weekCount}/{habit.targetPerWeek}
                    </span>
                    <span
                      data-testid="today-habit-streak"
                      className="text-primary-container"
                    >
                      {habit.streakDays.toString().padStart(2, "0")}d
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {failed ? (
        <p role="alert" className="text-body-sm text-error">
          {t("today.habitFailed")}
        </p>
      ) : null}
    </section>
  );
}
