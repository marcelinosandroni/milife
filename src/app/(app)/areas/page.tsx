import type { Metadata } from "next";
import { Suspense } from "react";
import { AreasScreen } from "@/features/areas/AreasScreen";
import { AreasSkeleton } from "@/features/areas/AreasSkeleton";

export const metadata: Metadata = {
  title: "Áreas da Vida",
  description: "Os 6 pilares da vida com pulso, intenção e contadores.",
};

/**
 * Route `/areas` (Stitch screen 05). `AreasScreen` reads cookies (session +
 * locale) and the owner's repositories, so it renders inside Suspense under
 * `cacheComponents`.
 */
export default function AreasPage() {
  return (
    <Suspense fallback={<AreasSkeleton />}>
      <AreasScreen />
    </Suspense>
  );
}
