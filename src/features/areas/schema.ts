import { z } from "zod";
import { IdSchema } from "@/lib/domain/schemas";

/** Create form: only a pt-BR name plus an optional parent; slug is derived. */
export const CreateAreaActionSchema = z.object({
  namePt: z.string().trim().min(1).max(60),
  parentId: IdSchema.nullish(),
});

export const RenameAreaActionSchema = z.object({
  areaId: IdSchema,
  namePt: z.string().trim().min(1).max(60),
});
