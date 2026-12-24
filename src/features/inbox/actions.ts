"use server";

import { revalidatePath } from "next/cache";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { triageInboxItem } from "@/lib/server/inbox-triage";
import { TriageActionSchema, type TriageTarget } from "./schema";

export interface TriageActionData {
  inboxItemId: string;
  target: TriageTarget;
  /** Id of the created task/idea, or null when archived. */
  createdId: string | null;
  xp: number;
}

/**
 * Triages a pending inbox item. `task` builds a task (with optional area,
 * priority, energy and due date overrides), `idea` hides it in the incubator,
 * `archive` discards it. Every path marks the item triaged/archived and awards
 * `+2` XP. The rule lives in `triageInboxItem` (shared with MCP).
 */
export async function triage(input: unknown): Promise<ActionResult<TriageActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = TriageActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);
    const { inboxItemId, target, areaId, priority, energy, dueOn } = parsed.data;

    const result = await triageInboxItem(
      ctx.repos,
      {
        ownerId: ctx.userId,
        inboxItemId,
        target,
        ...(areaId !== undefined ? { areaId } : {}),
        ...(priority !== undefined ? { priority } : {}),
        ...(energy !== undefined ? { energy } : {}),
        ...(dueOn !== undefined ? { dueOn } : {}),
      },
      ctx.now,
    );
    if (!result.ok) {
      return result.error.code === "not_found"
        ? actionFailure({ code: "not_found", detail: result.error.detail })
        : actionFailure({ code: "domain_error", detail: result.error.detail });
    }

    revalidatePath("/inbox");
    revalidatePath("/");
    if (target === "task") revalidatePath("/tarefas");
    if (target === "idea") revalidatePath("/ideias");

    return actionOk({
      inboxItemId: result.value.item.id,
      target,
      createdId: result.value.createdId,
      xp: result.value.xp,
    });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
