"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  archiveIdea as archiveIdeaDomain,
  type IdeaStatus,
  promoteIdea as promoteIdeaDomain,
} from "@/lib/domain/ideas";
import { createTask } from "@/lib/domain/tasks";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { ArchiveIdeaActionSchema, PromoteIdeaActionSchema } from "./schema";

export interface PromoteIdeaActionData {
  ideaId: string;
  status: IdeaStatus;
  /** Task spun off when the target is `task`; null for a project promotion. */
  taskId: string | null;
  xp: number;
}

/**
 * Promotes an incubating idea to a project or a task (+15 XP). Target `task`
 * also creates the task from the idea's title and area.
 */
export async function promoteIdea(
  input: unknown,
): Promise<ActionResult<PromoteIdeaActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = PromoteIdeaActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const idea = await ctx.repos.ideas.findById(parsed.data.ideaId);
    if (!idea) return actionFailure({ code: "not_found", detail: "idea_not_found" });

    const result = promoteIdeaDomain(idea, parsed.data.target, ctx.now);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.ideas.save(result.value.idea);
    await ctx.repos.gamification.record(result.value.events);

    let taskId: string | null = null;
    if (parsed.data.target === "task") {
      const taskResult = createTask(
        {
          id: randomUUID(),
          ownerId: ctx.userId,
          title: idea.title,
          notes: idea.body.trim().length > 0 ? idea.body : null,
          areaId: idea.areaId,
        },
        ctx.now,
      );
      if (!taskResult.ok) {
        return actionFailure({ code: "domain_error", detail: taskResult.error.code });
      }
      const task = await ctx.repos.tasks.create(taskResult.value);
      taskId = task.id;
    }

    revalidatePath("/ideias");
    revalidatePath("/");
    if (taskId) revalidatePath("/tarefas");

    return actionOk({
      ideaId: saved.id,
      status: saved.status,
      taskId,
      xp: result.value.events.reduce((sum, event) => sum + event.points, 0),
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}

export interface ArchiveIdeaActionData {
  ideaId: string;
  status: IdeaStatus;
}

/** Archives an incubating idea. No XP: discarding an idea is not rewarded. */
export async function archiveIdea(
  input: unknown,
): Promise<ActionResult<ArchiveIdeaActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = ArchiveIdeaActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const idea = await ctx.repos.ideas.findById(parsed.data.ideaId);
    if (!idea) return actionFailure({ code: "not_found", detail: "idea_not_found" });

    const result = archiveIdeaDomain(idea);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.ideas.save(result.value);
    revalidatePath("/ideias");
    return actionOk({ ideaId: saved.id, status: saved.status });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
