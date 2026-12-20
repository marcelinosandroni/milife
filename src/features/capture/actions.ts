"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { type CaptureDraft, parseCapture } from "@/lib/domain/capture";
import { FIXED_ACTION_XP, xpEventFor } from "@/lib/domain/gamification";
import { toCalendarDate } from "@/lib/domain/kernel";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { CaptureActionSchema } from "./schema";

export interface CaptureActionData {
  inboxItemId: string;
  /** XP awarded by the capture (`+1`). */
  xp: number;
  draft: CaptureDraft;
}

/**
 * Captures one line into the inbox. The grammar (`#area`, `!energia`,
 * `/hoje|/amanha|/semana`) is parsed by the pure domain; the raw text is kept
 * verbatim so nothing typed is lost.
 */
export async function capture(input: unknown): Promise<ActionResult<CaptureActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = CaptureActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const draftResult = parseCapture(parsed.data.text, ctx.now);
    if (!draftResult.ok) {
      return actionFailure({ code: "invalid_input", detail: draftResult.error.code });
    }
    const draft = draftResult.value;

    const area = draft.areaSlug ? await ctx.repos.areas.findBySlug(draft.areaSlug) : null;
    const item = await ctx.repos.inbox.create({
      id: randomUUID(),
      ownerId: ctx.userId,
      rawText: draft.rawText,
      areaId: area?.id ?? null,
      status: "pending",
      triagedKind: null,
      triagedId: null,
      createdAt: ctx.now,
      triagedAt: null,
    });

    await ctx.repos.gamification.record([
      xpEventFor({ kind: "capture" }, toCalendarDate(ctx.now), item.id),
    ]);

    revalidatePath("/inbox");
    revalidatePath("/");
    return actionOk({ inboxItemId: item.id, xp: FIXED_ACTION_XP.capture, draft });
  } catch (cause) {
    return actionUnexpected(cause);
  }
}
