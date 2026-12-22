import type { Metadata } from "next";
import { Suspense } from "react";

import { TodayScreen } from "@/features/today/TodayScreen";
import { TodaySkeleton } from "@/features/today/TodaySkeleton";

export const metadata: Metadata = {
  title: "Hoje",
  description:
    "O painel de comando do dia: diagnóstico do assistente, prioridades, consistência, hábitos e panorama das áreas.",
};

/**
 * Route `/` (Stitch screen 01). `TodayScreen` reads session cookies, locale
 * and the owner's repositories, so it renders inside Suspense under
 * `cacheComponents`.
 */
export default function TodayPage() {
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayScreen />
    </Suspense>
  );
}
