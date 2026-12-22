"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { useEffect, useState } from "react";
import { planProgress } from "@/lib/domain/plans";
import { useT } from "@/lib/i18n/client";
import { toggleMilestone } from "./actions";
import type { PlanAccent, PlanMilestoneView, PlanView } from "./view";

const ACCENT_CLASSES: Record<
  PlanAccent,
  { percent: string; bar: string; kicker: string }
> = {
  lime: {
    percent: "text-primary-container",
    bar: "bg-primary-container",
    kicker: "text-text-secondary",
  },
  mint: {
    percent: "text-secondary",
    bar: "bg-secondary",
    kicker: "text-text-secondary",
  },
  neutral: {
    percent: "text-text-primary",
    bar: "bg-primary-container",
    kicker: "text-primary-container",
  },
};

/**
 * Stitch 07 (Planos): four plan cards with area · deadline, big percent, a
 * progress bar and the milestone checkboxes. Checking a milestone updates the
 * card optimistically, calls the `toggleMilestone` Server Action (which
 * persists and recomputes progress) and rolls back on failure. The action
 * revalidates `/planos`, so the next navigation/reload reads the saved state.
 */
export function PlansBoard({ plans: initialPlans }: { plans: PlanView[] }) {
  const t = useT();
  const [plans, setPlans] = useState(initialPlans);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPlans(initialPlans);
  }, [initialPlans]);

  async function handleToggle(planId: string, milestone: PlanMilestoneView) {
    if (pendingId !== null) return;
    const previous = plans;
    const optimistic = plans.map((plan) =>
      plan.id === planId
        ? {
            ...plan,
            milestones: plan.milestones.map((item) =>
              item.id === milestone.id ? { ...item, done: !item.done } : item,
            ),
          }
        : plan,
    );

    setPlans(optimistic);
    setPendingId(milestone.id);
    setError(null);

    try {
      const result = await toggleMilestone({ milestoneId: milestone.id });
      if (!result.ok) {
        setPlans(previous);
        setError(t("plans.toggleError"));
        return;
      }
      setPlans((current) =>
        current.map((plan) =>
          plan.id === planId
            ? {
                ...plan,
                milestones: plan.milestones.map((item) =>
                  item.id === milestone.id ? { ...item, done: result.data.done } : item,
                ),
              }
            : plan,
        ),
      );
    } catch {
      setPlans(previous);
      setError(t("plans.toggleError"));
    } finally {
      setPendingId(null);
    }
  }

  if (plans.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6">
        <PlanHeading />
        <p className="text-body-md text-text-secondary">{t("plans.empty")}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="label-mono uppercase text-text-secondary">
          <span className="md:hidden">{t("plans.kickerMobile")}</span>
          <span className="hidden md:inline">{t("plans.kicker")}</span>
        </p>
        <PlanHeading />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-error/40 bg-error/10 px-4 py-3 text-body-sm text-error"
        >
          {error}
        </p>
      ) : null}

      <div
        data-plans-grid=""
        className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 md:gap-6"
      >
        {plans.map((plan) => {
          const percent = planProgress(plan.milestones).percent;
          const accent = ACCENT_CLASSES[plan.accent];
          const titleId = `plan-title-${plan.id}`;
          const kicker = plan.dueLabel
            ? `${plan.areaName} · ${t("plans.duePrefix")} ${plan.dueLabel}`
            : plan.areaName;
          const firstPendingId =
            plan.milestones.find((milestone) => !milestone.done)?.id ?? null;

          return (
            <article
              key={plan.id}
              aria-labelledby={titleId}
              data-plan-id={plan.id}
              className="flex h-full flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 md:justify-between md:gap-5 md:p-6"
            >
              <div className="flex flex-col gap-3 md:gap-4">
                <div className="flex items-start justify-between gap-3 md:gap-4">
                  <div className="min-w-0">
                    <span className={`label-mono uppercase ${accent.kicker}`}>
                      {kicker}
                    </span>
                    <h2
                      id={titleId}
                      className="mt-0.5 text-headline-sm font-semibold text-text-primary md:mt-1 md:text-headline-md"
                    >
                      {plan.title}
                    </h2>
                  </div>
                  <span
                    data-plan-percent={plan.id}
                    className={`shrink-0 text-headline-md font-semibold tabular-nums md:text-headline-lg ${accent.percent}`}
                  >
                    {percent}%
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  aria-label={`${t("plans.progress")} — ${plan.title}`}
                  className="h-1.5 w-full overflow-hidden rounded-full border border-border-subtle bg-surface-base md:h-2"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${accent.bar}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>

                <ul
                  aria-label={t("plans.milestones")}
                  className="flex flex-col gap-1 pt-1 md:gap-2.5 md:pt-2"
                >
                  {plan.milestones.map((milestone) => {
                    const isFirstPending = milestone.id === firstPendingId;
                    return (
                      <li key={milestone.id}>
                        <label
                          className={`flex min-h-11 cursor-pointer items-center gap-2.5 text-body-sm md:min-h-6 ${
                            milestone.done
                              ? "text-text-secondary"
                              : isFirstPending
                                ? "font-semibold text-text-primary"
                                : "text-text-secondary"
                          }`}
                        >
                          <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center">
                            <input
                              type="checkbox"
                              checked={milestone.done}
                              disabled={pendingId !== null}
                              onChange={() => handleToggle(plan.id, milestone)}
                              className="peer h-5 w-5 cursor-pointer appearance-none rounded-full disabled:cursor-wait"
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary"
                            >
                              {milestone.done ? (
                                <CheckCircle2 className="h-[18px] w-[18px] text-secondary" />
                              ) : (
                                <Circle
                                  className={`h-[18px] w-[18px] ${
                                    isFirstPending
                                      ? "text-primary-container"
                                      : "text-text-secondary"
                                  }`}
                                />
                              )}
                            </span>
                          </span>
                          <span className={milestone.done ? "line-through" : undefined}>
                            {milestone.title}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function PlanHeading() {
  const t = useT();
  return (
    <h1 className="text-headline-md font-semibold text-text-primary">
      <span className="md:hidden">{t("plans.title")}</span>
      <span className="hidden md:inline">{t("plans.heading")}</span>
    </h1>
  );
}
