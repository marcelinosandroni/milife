"use client";

import { useEffect, useState } from "react";

import { toCalendarDate } from "@/lib/domain/kernel";
import type { Locale } from "@/lib/i18n/dictionary";

import { createDemoGamificationState } from "../application/demo-seed";
import type { GamificationState } from "../application/gamification-state";
import { GamificationPanel } from "./GamificationPanel";

export interface GamificationDemoProps {
  locale?: Locale;
}

/**
 * Client-side demo host. The seed depends on "today" in São Paulo, so it is
 * built after mount: server HTML and first client render agree on a skeleton,
 * and the widgets appear with the real calendar day (no hydration drift).
 */
export function GamificationDemo({ locale = "pt-BR" }: GamificationDemoProps) {
  const [state, setState] = useState<GamificationState | null>(null);

  useEffect(() => {
    setState(createDemoGamificationState(toCalendarDate(new Date()), locale));
  }, [locale]);

  if (!state) {
    return (
      <div
        data-testid="gamification-loading"
        className="grid gap-4 md:grid-cols-3"
        aria-busy="true"
      >
        <div className="card h-32 animate-pulse md:col-span-2" />
        <div className="card h-32 animate-pulse" />
      </div>
    );
  }

  return <GamificationPanel initialState={state} locale={locale} />;
}
