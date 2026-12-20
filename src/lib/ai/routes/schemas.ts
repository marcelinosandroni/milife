import { z } from "zod";
import { CalendarDateSchema } from "../../domain/schemas";
import { AiLocaleSchema } from "../provider";

/** Zod contracts for the AI route handlers: request in, error out. */

export const CHAT_MESSAGE_MAX_LENGTH = 2000;

/** Persisted `ai_messages` rows sent back to the model as conversation memory. */
export const AI_CHAT_HISTORY_LIMIT = 20;

/** Plan §7.3: the chat accepts at most 20 messages per hour per owner. */
export const AI_CHAT_HOURLY_LIMIT = 20;

export const AI_CHAT_WINDOW_MS = 60 * 60 * 1000;

export const AI_ROUTE_BODY_MAX_BYTES = 16_384;

export const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
  locale: AiLocaleSchema.default("pt-BR"),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const DiagnoseRequestSchema = z.object({
  locale: AiLocaleSchema.default("pt-BR"),
});
export type DiagnoseRequest = z.infer<typeof DiagnoseRequestSchema>;

export const ReviewAuditRequestSchema = z.object({
  weekStart: CalendarDateSchema.optional(),
  locale: AiLocaleSchema.default("pt-BR"),
});
export type ReviewAuditRequest = z.infer<typeof ReviewAuditRequestSchema>;

export const AiRouteErrorSchema = z.object({
  error: z.string().trim().min(1),
  fields: z.record(z.string(), z.string()).optional(),
});
export type AiRouteError = z.infer<typeof AiRouteErrorSchema>;
