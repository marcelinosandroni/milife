import "server-only";
import { toCalendarDate } from "@/lib/domain/kernel";
import { createActionContext } from "@/lib/server/action-context";
import { TasksBoard } from "./TasksBoard";
import { selectQueueTasks } from "./task-view";

/**
 * Loads the signed-in owner's task queue on the server and hands it to the
 * client board. Reads cookies (via the action context), so callers must render
 * it inside <Suspense> for `cacheComponents`.
 */
export async function TasksScreen() {
  const context = await createActionContext();
  const [tasks, areas] = await Promise.all([
    context.repos.tasks.list(),
    context.repos.areas.list(),
  ]);
  const today = toCalendarDate(context.now);

  return (
    <TasksBoard tasks={selectQueueTasks(tasks, today)} areas={areas} today={today} />
  );
}
