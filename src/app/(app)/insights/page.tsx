import type { Metadata } from "next";
import { Suspense } from "react";

import { loadInsightsScreen } from "@/features/insights/load-insights";
import { InsightsScreen } from "@/features/insights/ui/InsightsScreen";
import { createActionContext } from "@/lib/server/action-context";

export const metadata: Metadata = {
  title: "Insights · milife",
  description:
    "30-day personal telemetry: procrastination, focus, idea conversion and area balance.",
};

function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="h-20 w-72 animate-pulse rounded-lg bg-surface-container" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
        {[0, 1, 2, 3].map((slot) => (
          <div key={slot} className="card h-64 animate-pulse" />
        ))}
      </div>
      <div className="card h-48 animate-pulse" />
    </div>
  );
}

/**
 * `createActionContext` reads the session cookies, so the whole read lives
 * inside Suspense for `cacheComponents`/PPR.
 */
async function InsightsBoard() {
  const context = await createActionContext();
  const data = await loadInsightsScreen(context);
  return <InsightsScreen insights={data.insights} areas={data.areas} />;
}

export default function InsightsPage() {
  return (
    <div className="py-4 md:py-6">
      <Suspense fallback={<InsightsSkeleton />}>
        <InsightsBoard />
      </Suspense>
    </div>
  );
}
