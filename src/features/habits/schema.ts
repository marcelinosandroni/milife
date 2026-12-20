import { z } from "zod";
import { CalendarDateSchema, IdSchema } from "@/lib/domain/schemas";

export const LogHabitActionSchema = z.object({
  habitId: IdSchema,
  /** Defaults to today in America/Sao_Paulo. */
  onDate: CalendarDateSchema.optional(),
});
