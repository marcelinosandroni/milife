import type { Metadata } from "next";
import { Suspense } from "react";
import { PlansBoard } from "@/features/plans/PlansBoard";
import { buildPlanViews } from "@/features/plans/view";
import { t } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";
import { createActionContext } from "@/lib/server/action-context";

export const metadata: Metadata = {
  title: "Planos",
  description: "Planos em execução, marcos e progresso.",
};

/**
 * Stitch screen 07 (Planos). Reads the owner's active plans, milestones and
 * areas behind the session, turns them into the card model and hands the
 * interactive checklist to the client board. `cookies()` and the repositories
 * make this request dynamic, so the content sits inside Suspense for
 * `cacheComponents`.
 */
async function PlansContent() {
  const [locale, context] = await Promise.all([getLocale(), createActionContext()]);
  const [plans, milestones, areas] = await Promise.all([
    context.repos.plans.list({ status: "active" }),
    context.repos.plans.listMilestones(),
    context.repos.areas.list(),
  ]);

  const views = buildPlanViews({
    plans,
    milestones,
    areas,
    locale,
    fallbackAreaName: t(locale, "plans.noArea"),
  });

  return <PlansBoard plans={views} />;
}

export default function PlanosPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto h-64 w-full max-w-[1320px] animate-pulse rounded-lg border border-border-subtle bg-surface-raised" />
      }
    >
      <PlansContent />
    </Suspense>
  );
}
