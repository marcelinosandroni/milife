import { z } from "zod";
import {
  CalendarDateSchema,
  EnergySchema,
  IdSchema,
  PrioritySchema,
} from "@/lib/domain/schemas";

export const TriageTargetSchema = z.enum(["task", "idea", "archive"]);
export type TriageTarget = z.infer<typeof TriageTargetSchema>;

/** Inbox triage: turn one pending item into a task, an idea, or archive it. */
export const TriageActionSchema = z.object({
  inboxItemId: IdSchema,
  target: TriageTargetSchema,
  priority: PrioritySchema.nullable().optional(),
  energy: EnergySchema.optional(),
  dueOn: CalendarDateSchema.nullable().optional(),
});
export type TriageActionInput = z.infer<typeof TriageActionSchema>;
