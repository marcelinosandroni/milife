import { toCalendarDate } from "@/lib/domain/kernel";
import type { Repositories } from "@/lib/domain/ports";
import type { ShellCounters } from "./shell-nav";

export const EMPTY_SHELL_COUNTERS: ShellCounters = {
  today: 0,
  inbox: 0,
  tasks: 0,
  ideas: 0,
};

/**
 * Loads the sidebar counters from the owner's repositories. Filters are applied
 * here (not left to the repo) so every backend, including the in-memory fake,
 * returns the same numbers:
 * - today: open tasks with a priority due today, overdue, or without a date;
 * - inbox: items still pending triage;
 * - tasks: open (not concluded) tasks — Stitch shows the active queue (14);
 * - ideas: the full idea list.
 */
export async function loadShellCounters(
  repos: Repositories,
  now: Date,
): Promise<ShellCounters> {
  const today = toCalendarDate(now);
  const [tasks, inbox, ideas] = await Promise.all([
    repos.tasks.list(),
    repos.inbox.list({ status: "pending" }),
    repos.ideas.list(),
  ]);

  return {
    today: tasks.filter(
      (task) =>
        task.priority !== null &&
        task.status !== "concluida" &&
        (task.dueOn === null || task.dueOn <= today),
    ).length,
    inbox: inbox.filter((item) => item.status === "pending").length,
    tasks: tasks.filter((task) => task.status !== "concluida").length,
    ideas: ideas.length,
  };
}
