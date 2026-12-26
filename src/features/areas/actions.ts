"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  areaSlugFromName,
  createArea as createAreaDomain,
  uniqueAreaSlug,
  updateArea as updateAreaDomain,
} from "@/lib/domain/areas";
import { createActionContext } from "@/lib/server/action-context";
import {
  type ActionResult,
  actionFailure,
  actionInvalid,
  actionOk,
  actionUnexpected,
} from "@/lib/server/action-result";
import { CreateAreaActionSchema, RenameAreaActionSchema } from "./schema";

export interface AreaActionData {
  id: string;
  slug: string;
  parentId: string | null;
  namePt: string;
}

/** Postgres unique/foreign-key violations surface as the adapter's `code`. */
function pgCode(cause: unknown): string | null {
  if (typeof cause !== "object" || cause === null) return null;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

function failureFor(cause: unknown): ActionResult<never> {
  const code = pgCode(cause);
  if (code === "23505") {
    return actionFailure({ code: "domain_error", detail: "slug_taken" });
  }
  if (code === "23503") {
    return actionFailure({ code: "domain_error", detail: "unknown_parent" });
  }
  if (code === "23514") {
    return actionFailure({ code: "domain_error", detail: "cycle" });
  }
  return actionUnexpected(cause);
}

/**
 * Creates an area (root or subarea) for the signed-in owner. The slug is
 * derived from the pt-BR name and de-duplicated among siblings; cycle, parent
 * ownership and slug rules live in the domain, not here.
 */
export async function createAreaAction(
  input: unknown,
): Promise<ActionResult<AreaActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = CreateAreaActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const areas = await ctx.repos.areas.list();
    const parentId = parsed.data.parentId ?? null;
    const siblings = areas.filter((area) => area.parentId === parentId);
    const namePt = parsed.data.namePt.trim();
    const slug = uniqueAreaSlug(areaSlugFromName(namePt), siblings);

    const result = createAreaDomain(
      {
        id: randomUUID(),
        ownerId: ctx.userId,
        parentId,
        slug,
        namePt,
        nameEn: namePt,
        intentionPt: `Foco em ${namePt}.`,
        intentionEn: `Focus on ${namePt}.`,
      },
      areas,
    );
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.areas.create(result.value);
    revalidatePath("/areas");
    return actionOk({
      id: saved.id,
      slug: saved.slug,
      parentId: saved.parentId,
      namePt: saved.namePt,
    });
  } catch (cause) {
    return failureFor(cause);
  }
}

/** Renames an area (pt-BR display name; en follows the same name). */
export async function renameAreaAction(
  input: unknown,
): Promise<ActionResult<AreaActionData>> {
  try {
    const ctx = await createActionContext();

    const parsed = RenameAreaActionSchema.safeParse(input);
    if (!parsed.success) return actionInvalid(parsed.error);

    const areas = await ctx.repos.areas.list();
    const target = areas.find((area) => area.id === parsed.data.areaId);
    if (!target) return actionFailure({ code: "not_found", detail: "area_not_found" });

    const namePt = parsed.data.namePt.trim();
    const result = updateAreaDomain(target, { namePt, nameEn: namePt }, areas);
    if (!result.ok) {
      return actionFailure({ code: "domain_error", detail: result.error.code });
    }

    const saved = await ctx.repos.areas.save(result.value);
    revalidatePath("/areas");
    return actionOk({
      id: saved.id,
      slug: saved.slug,
      parentId: saved.parentId,
      namePt: saved.namePt,
    });
  } catch (cause) {
    return failureFor(cause);
  }
}
