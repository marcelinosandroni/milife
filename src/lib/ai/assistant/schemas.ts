import { z } from "zod";

import { AiLocaleSchema, PersonaOutputSchema } from "../provider";

/**
 * Zod contract for the assistant services. Every provider answer passes through
 * the persona output schema before it leaves the service, in pt-BR and en-US.
 */
const responseShape = {
  locale: AiLocaleSchema,
  provider: z.string().trim().min(1),
  facts: z.record(z.string(), z.unknown()),
  output: PersonaOutputSchema,
  model: z.string().trim().min(1).optional(),
};

export const DiagnoseDayResponseSchema = z.object({
  task: z.literal("diagnose_day"),
  ...responseShape,
});

export const CritiqueTasksResponseSchema = z.object({
  task: z.literal("critique_tasks"),
  ...responseShape,
});

export const AuditWeekResponseSchema = z.object({
  task: z.literal("audit_week"),
  ...responseShape,
});

export const AssistantResponseSchema = z.discriminatedUnion("task", [
  DiagnoseDayResponseSchema,
  CritiqueTasksResponseSchema,
  AuditWeekResponseSchema,
]);

export type DiagnoseDayResponse = z.infer<typeof DiagnoseDayResponseSchema>;
export type CritiqueTasksResponse = z.infer<typeof CritiqueTasksResponseSchema>;
export type AuditWeekResponse = z.infer<typeof AuditWeekResponseSchema>;
export type AssistantResponse = z.infer<typeof AssistantResponseSchema>;
