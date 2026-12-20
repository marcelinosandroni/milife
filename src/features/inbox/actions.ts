"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { parseCapture } from "@/lib/domain/capture";
import { FIXED_ACTION_XP, xpEventFor } from "@/lib/domain/gamification";
import { createIdea } from "@/lib/domain/ideas";
import { type CalendarDate, toCalendarDate } from "@/lib/domain/kernel";
import { createTask, type Energy } from "@/lib/domain/tasks";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { TriageActionSchema, type TriageTarget } from "./schema";

export interface TriageActionData {
  inboxItemId: string;
  target: TriageTarget;
  /** Id of the created task/idea, or null when archived. */
  createdId: string | null;
  xp: number;
}

function titleFromRaw(
  rawText: string,
  now: Date,
): { title: string; energy: Energy | null; dueOn: CalendarDate | null } {
  const draft = parseCapture(rawText, now);
  if (!draft.ok) return { title: rawText, energy: null, dueOn: null };
  const text = draft.value.text.trim();
  return {
    title: text.length > 0 ? text : rawText,
    energy: draft.value.energy,
    dueOn: draft.value.dueOn,
  };
}

/**
 * Triages a pending inbox item. `task` builds a task (with optional priority,
 * energy and due date overrides), `idea` hides it in the incubator, `archive`
 * discards it. Every path marks the item triaged/archived and awards `+2` XP.
 */
export async function triage(input: unknown): Promise<ActionResult<TriageActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = TriageActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);
    const { inboxItemId, target, priority, energy, dueOn } = parsed.data;

    const item = await ctx.repos.inbox.findById(inboxItemId);
    if (!item)
      return actionFailure({ code: "not_found", detail: "inbox_item_not_found" });
    if (item.status !== "pending") {
      return actionFailure({ code: "domain_error", detail: "inbox_item_not_pending" });
    }

    const derived = titleFromRaw(item.rawText, ctx.now);
    let createdId: string | null = null;

    if (target === "task") {
      const result = createTask(
        {
          id: randomUUID(),
          ownerId: ctx.userId,
          title: derived.title,
          areaId: item.areaId,
          energy: energy ?? derived.energy ?? undefined,
          priority: priority ?? null,
          dueOn: dueOn === undefined ? derived.dueOn : dueOn,
        },
        ctx.now,
      );
      if (!result.ok) {
        return actionFailure({ code: "domain_error", detail: result.error.code });
      }
      const saved = await ctx.repos.tasks.create(result.value);
      createdId = saved.id;
    } else if (target === "idea") {
      const result = createIdea({
        id: randomUUID(),
        ownerId: ctx.userId,
        title: derived.title,
        areaId: item.areaId,
        createdAt: ctx.now,
      });
      if (!result.ok) {
        return actionFailure({ code: "domain_error", detail: result.error.code });
      }
      const saved = await ctx.repos.ideas.create(result.value);
      createdId = saved.id;
    }

    const savedItem = await ctx.repos.inbox.save({
      ...item,
      status: target === "archive" ? "archived" : "triaged",
      triagedKind: target === "task" || target === "idea" ? target : null,
      triagedId: createdId,
      triagedAt: ctx.now,
    });

    await ctx.repos.gamification.record([
      xpEventFor({ kind: "triage" }, toCalendarDate(ctx.now), savedItem.id),
    ]);

    revalidatePath("/inbox");
    revalidatePath("/");
    if (target === "task") revalidatePath("/tarefas");
    if (target === "idea") revalidatePath("/ideias");

    return actionOk({
      inboxItemId: savedItem.id,
      target,
      createdId,
      xp: FIXED_ACTION_XP.triage,
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
