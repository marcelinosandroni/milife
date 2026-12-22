import Link from "next/link";

import type { Pulse } from "@/lib/domain/areas";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import type { TodayArea } from "./today-view";

export interface TodayPanoramaProps {
  areas: readonly TodayArea[];
  translate: (key: TranslationKey) => string;
}

const PULSE_KEYS: Record<Pulse, TranslationKey> = {
  em_alta: "areas.pulse.high",
  atencao: "areas.pulse.attention",
  estavel: "areas.pulse.stable",
};

/**
 * Life areas overview (Stitch 01): the six pillars side-by-side with their
 * pulse and task/plan counters, linking to the full Áreas screen.
 */
export function TodayPanorama({ areas, translate }: TodayPanoramaProps) {
  return (
    <section
      data-testid="today-panorama"
      aria-labelledby="today-panorama-heading"
      className="rounded-lg border border-border-subtle bg-surface-raised p-4 md:p-6"
    >
      <div className="flex items-start justify-between gap-2">
        <h2
          id="today-panorama-heading"
          className="text-headline-sm font-semibold text-text-primary"
        >
          {translate("today.panorama")}
        </h2>
        <Link
          href="/areas"
          className="shrink-0 font-mono text-label-mono uppercase text-primary-container hover:underline"
        >
          {translate("today.panoramaAll")}
        </Link>
      </div>

      {areas.length === 0 ? (
        <p
          data-testid="today-panorama-empty"
          className="mt-3 text-body-sm text-text-secondary"
        >
          {translate("today.areasEmpty")}
        </p>
      ) : (
        <ul data-testid="today-panorama-grid" className="mt-3 grid grid-cols-2 gap-2.5">
          {areas.map((area) => {
            const attention = area.pulse === "atencao";
            const quiet = area.activeTasks === 0 && area.activePlans === 0;
            return (
              <li key={area.id}>
                <Link
                  href="/areas"
                  data-testid="today-area-card"
                  data-area-slug={area.slug}
                  data-pulse={area.pulse}
                  className={cn(
                    "flex h-full flex-col justify-between gap-2 rounded-md border p-3 transition-colors",
                    attention
                      ? "border-primary-container/40 bg-kpi-accent-glow"
                      : "border-border-subtle bg-surface-base hover:border-border-prominent",
                  )}
                >
                  <span className="text-body-md font-medium text-text-primary">
                    {area.name}
                  </span>
                  <span
                    data-testid="today-area-pulse"
                    className={cn(
                      "w-fit rounded-full px-2 py-0.5 font-mono text-label-mono uppercase",
                      attention
                        ? "border border-primary-container/40 text-primary-container"
                        : "border border-secondary/30 text-secondary",
                    )}
                  >
                    {translate(PULSE_KEYS[area.pulse])}
                  </span>
                  <span className="font-mono text-code-inline text-text-secondary">
                    {quiet
                      ? translate("today.areaNoSignal")
                      : `${area.activeTasks} ${translate("today.areaTasks")} · ${area.activePlans} ${translate("today.areaPlans")}`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
