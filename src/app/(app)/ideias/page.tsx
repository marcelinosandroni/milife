import type { Metadata } from "next";
import { Suspense } from "react";
import { IdeasBoard } from "@/features/ideas/IdeasBoard";
import { createActionContext } from "@/lib/server/action-context";

export const metadata: Metadata = {
  title: "Ideias",
};

async function IdeasScreen() {
  const ctx = await createActionContext();
  const [ideas, areas] = await Promise.all([
    ctx.repos.ideas.list(),
    ctx.repos.areas.list(),
  ]);
  return <IdeasBoard ideas={ideas} areas={areas} />;
}

export default function IdeasPage() {
  return (
    <Suspense
      fallback={
        <div
          aria-hidden="true"
          className="col-span-12 grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {Array.from({ length: 6 }, (_, index) => `skeleton-${index}`).map((key) => (
            <div key={key} className="card h-44 animate-pulse" />
          ))}
        </div>
      }
    >
      <IdeasScreen />
    </Suspense>
  );
}
