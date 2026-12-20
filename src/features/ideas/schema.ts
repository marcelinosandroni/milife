import { z } from "zod";
import { IdSchema } from "@/lib/domain/schemas";

export const PromoteIdeaActionSchema = z.object({
  ideaId: IdSchema,
  target: z.enum(["project", "task"]),
});

export const ArchiveIdeaActionSchema = z.object({ ideaId: IdSchema });
