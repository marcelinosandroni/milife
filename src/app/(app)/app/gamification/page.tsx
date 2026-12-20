import { Suspense } from "react";

import { GamificationDemo } from "@/features/gamification/ui/GamificationDemo";
import { getLocale } from "@/lib/i18n/server";

async function GamificationBoard() {
  const locale = await getLocale();
  return <GamificationDemo locale={locale} />;
}

export default function GamificationPage() {
  return (
    <main className="container-grid py-16">
      <h1 className="text-headline-lg">Gamification</h1>
      <p className="mt-3 text-body-md text-text-secondary">
        XP bar, level ring, streak flame, daily mission and micro-win toasts — driven by{" "}
        <code className="text-code-inline text-primary">src/lib/domain/gamification</code>
        .
      </p>

      <div className="mt-8">
        {/* `getLocale()` reads cookies, so it needs a Suspense boundary under
            `cacheComponents`. See SDD/stacks/next.md §6. */}
        <Suspense fallback={<div className="card h-32 animate-pulse" />}>
          <GamificationBoard />
        </Suspense>
      </div>
    </main>
  );
}
