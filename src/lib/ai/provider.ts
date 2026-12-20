import { z } from "zod";

export const AI_LOCALES = ["pt-BR", "en-US"] as const;
export type AiLocale = (typeof AI_LOCALES)[number];

export const AI_TASKS = ["diagnose_day", "critique_tasks", "audit_week"] as const;
export type AiTask = (typeof AI_TASKS)[number];

export const AI_ROLES = ["system", "user", "assistant"] as const;
export type AiRole = (typeof AI_ROLES)[number];

export const AiLocaleSchema = z.enum(AI_LOCALES);
export const AiTaskSchema = z.enum(AI_TASKS);

export interface AiMessage {
  role: AiRole;
  content: string;
}

/** A single task row as read by the offline task-list heuristics. */
export interface TaskFact {
  title: string;
  status?: string;
  postponed?: number;
  ageDays?: number;
  area?: string;
  energy?: string;
}

/**
 * Domain facts handed to the persona. The fields below drive the offline
 * heuristics; any extra key is still serialized verbatim into the `FACTS`
 * block, so new domain metrics reach the model without touching this layer.
 * Nothing here is invented by the AI: missing data stays missing.
 */
export interface PersonaFacts {
  // diagnose_day
  overdueDays?: number;
  overdueTask?: string;
  postponedCount?: number;
  postponedTask?: string;
  priorities?: string[];
  completedToday?: number;
  habitsDone?: number;
  habitsTotal?: number;
  streakDays?: number;
  consistencyPct?: number;
  // critique_tasks
  tasks?: TaskFact[];
  // audit_week
  weekStart?: string;
  delivered?: string[];
  planned?: number;
  done?: number;
  blockers?: string | null;
  dropped?: string | null;
  nextWeek?: string | null;
  [key: string]: unknown;
}

/** Structured persona answer. Every service validates the model against this. */
export const PersonaOutputSchema = z.object({
  headline: z.string().trim().min(1),
  diagnosis: z.string().trim().min(1),
  evidence: z.array(z.string().trim().min(1)).default([]),
  action: z.string().trim().min(1),
  roast: z.preprocess(
    (value) => (value === null || value === "" ? undefined : value),
    z.string().trim().min(1).optional(),
  ),
});
export type PersonaOutput = z.infer<typeof PersonaOutputSchema>;

export interface AiRequest {
  /** Full chat payload (system + user), built by prompts.ts. */
  messages: AiMessage[];
  /** Persona task; selects JSON persona output and offline heuristics. */
  task?: AiTask;
  locale?: AiLocale;
  /** Structured facts that the prompts embed and the offline adapter reads. */
  facts?: PersonaFacts;
  /** "json" for persona outputs; "text" for chat. Defaults from `task`. */
  responseFormat?: "json" | "text";
  temperature?: number;
  maxTokens?: number;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface AiResult {
  text: string;
  model?: string;
  usage?: AiUsage;
}

/** Port every AI adapter implements. Services depend on this, never on a vendor. */
export interface AiProvider {
  readonly name: string;
  complete(request: AiRequest): Promise<AiResult>;
  stream(request: AiRequest): AsyncIterable<string>;
}

export type AiErrorCode =
  | "invalid_config"
  | "network_error"
  | "timeout"
  | "http_error"
  | "invalid_response"
  | "invalid_json";

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly code: AiErrorCode,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

const JSON_FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

/** Parses and validates a persona completion, tolerating a single markdown fence. */
export const parsePersonaOutput = (text: string): PersonaOutput => {
  const trimmed = text.trim();
  const fenced = trimmed.match(JSON_FENCE);
  const candidate = fenced?.[1] ?? trimmed;

  let raw: unknown;
  try {
    raw = JSON.parse(candidate);
  } catch {
    throw new AiProviderError("AI response was not valid JSON", "invalid_json");
  }

  const parsed = PersonaOutputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AiProviderError(
      "AI response did not match the persona schema",
      "invalid_response",
    );
  }
  return parsed.data;
};
