import { z } from "zod";
import { CalendarDateSchema, IdSchema } from "@/lib/domain/schemas";

export const CompleteTaskActionSchema = z.object({ taskId: IdSchema });

export const PostponeTaskActionSchema = z.object({
  taskId: IdSchema,
  /** Omit to keep the current due date; `null` clears it. */
  dueOn: CalendarDateSchema.nullable().optional(),
});
