import type { Metadata } from "next";
import { Suspense } from "react";
import { loadReviewScreenData } from "@/features/reviews/load";
import { ReviewSkeleton, ReviewWizard } from "@/features/reviews/ui/review-wizard";

export const metadata: Metadata = {
  title: "Revisão semanal · milife",
  description: "Wizard semanal de 4 etapas com auditoria da IA.",
};

async function ReviewScreen() {
  const initial = await loadReviewScreenData();
  return <ReviewWizard initial={initial} />;
}

/** `/revisao` — weekly review wizard (Stitch screen 08). */
export default function ReviewPage() {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <ReviewScreen />
    </Suspense>
  );
}
