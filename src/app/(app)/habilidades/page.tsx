import type { Metadata } from "next";
import { Suspense } from "react";
import { loadSkillsScreen } from "@/features/skills/load-skills-screen";
import { SkillsScreen } from "@/features/skills/SkillsScreen";
import { createActionContext } from "@/lib/server/action-context";

export const metadata: Metadata = {
  title: "Habilidades & Experiências",
};

async function SkillsBoard() {
  const context = await createActionContext();
  const data = await loadSkillsScreen(context.repos, context.now);

  return <SkillsScreen skills={data.skills} timeline={data.timeline} />;
}

function SkillsLoading() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="h-4 w-56 rounded bg-surface-container-low" />
      <div className="h-8 w-72 rounded bg-surface-container-low" />
      <div className="grid grid-cols-12 gap-8">
        <div className="col-span-7 h-80 rounded-lg bg-surface-raised" />
        <div className="col-span-5 h-64 rounded-lg bg-surface-raised" />
      </div>
    </div>
  );
}

export default function SkillsPage() {
  return (
    <Suspense fallback={<SkillsLoading />}>
      <SkillsBoard />
    </Suspense>
  );
}
