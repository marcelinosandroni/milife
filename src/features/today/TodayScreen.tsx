import { AlertTriangle } from "lucide-react";
import { type TranslationKey, t } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";
import { CaptureCta } from "./CaptureCta";
import { DiagnosticCard } from "./DiagnosticCard";
import { TodayConsistency } from "./TodayConsistency";
import { TodayHabits } from "./TodayHabits";
import { TodayMomentum } from "./TodayMomentum";
import { TodayPanorama } from "./TodayPanorama";
import { TodayPriorities } from "./TodayPriorities";
import { loadTodayView } from "./today-data";

/**
 * Screen 01 — Hoje (Stitch command panel). Async Server Component: loads the
 * owner's view inside Suspense (see `page.tsx`) and renders the diagnosis,
 * the three non-negotiable priorities, week consistency, today's habits, the
 * six areas panorama and the momentum column. Every value is data-driven.
 */
export async function TodayScreen() {
  const locale = await getLocale();
  const view = await loadTodayView();
  const translate = (key: TranslationKey) => t(locale, key);
  const alertsLabel =
    view.alerts === 1 ? translate("today.alertsOne") : translate("today.alertsMany");

  return (
    <section
      data-testid="today-screen"
      aria-labelledby="today-heading"
      className="flex flex-col gap-4 md:gap-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h1
            id="today-heading"
            className="text-headline-md font-semibold text-text-primary md:text-headline-lg"
          >
            <span className="md:hidden">{translate("today.mobileHeading")}</span>
            <span className="hidden md:inline">{translate("today.commandPanel")}</span>
          </h1>
          {view.alerts > 0 ? (
            <p
              data-testid="today-alerts"
              className="inline-flex w-fit items-center gap-1.5 rounded-full border border-error/40 bg-error/10 px-2.5 py-1 font-mono text-label-mono uppercase text-error"
            >
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
              IA: {view.alerts} {alertsLabel}
            </p>
          ) : null}
        </div>
        <CaptureCta />
      </header>

      {view.empty ? (
        <div
          data-testid="today-empty"
          className="rounded-lg border border-dashed border-border-subtle bg-surface-raised px-4 py-8 text-center"
        >
          <p className="text-headline-sm font-semibold text-text-primary">
            {translate("today.emptyTitle")}
          </p>
          <p className="mt-1 text-body-sm text-text-secondary">
            {translate("today.emptyBody")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-5">
          <div className="flex flex-col gap-4 md:col-span-8 md:gap-5">
            <DiagnosticCard diagnostic={view.diagnostic} translate={translate} />
            <TodayPriorities
              priorities={view.priorities}
              today={view.today}
              doneToday={view.prioritiesDoneToday}
              translate={translate}
            />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <TodayConsistency consistency={view.consistency} translate={translate} />
              <TodayHabits habits={view.habits} />
            </div>
          </div>
          <aside className="flex flex-col gap-4 md:col-span-4 md:gap-5">
            <TodayPanorama areas={view.areas} translate={translate} />
            <TodayMomentum
              streak={view.streak}
              level={view.level}
              mission={view.mission}
              missionDone={view.missionDone}
              locale={locale}
            />
          </aside>
        </div>
      )}
    </section>
  );
}
