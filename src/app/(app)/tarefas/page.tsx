import type { Metadata } from "next";
import { Suspense } from "react";
import { TasksScreen } from "@/features/tasks/TasksScreen";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = {
  title: "Tarefas",
  description: "Fila operacional de tarefas por área, energia e status.",
};

function TasksLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-80 max-w-full" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-11 w-24" />
        <Skeleton className="h-11 w-28" />
        <Skeleton className="h-11 w-28" />
        <Skeleton className="h-11 w-24" />
      </div>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function TarefasPage() {
  return (
    <Suspense fallback={<TasksLoading />}>
      <TasksScreen />
    </Suspense>
  );
}
