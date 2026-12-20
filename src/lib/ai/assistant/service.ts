import { createDeterministicProvider } from "../deterministic";
import { buildPrompt } from "../prompts";
import {
  type AiLocale,
  type AiProvider,
  type AiTask,
  type PersonaFacts,
  type PersonaOutput,
  parsePersonaOutput,
} from "../provider";
import {
  collectDayFacts,
  collectTaskListFacts,
  collectWeekFacts,
  type DayFactsInput,
  type TaskListFactsInput,
  type WeekFactsInput,
} from "./facts";
import {
  type AuditWeekResponse,
  AuditWeekResponseSchema,
  type CritiqueTasksResponse,
  CritiqueTasksResponseSchema,
  type DiagnoseDayResponse,
  DiagnoseDayResponseSchema,
} from "./schemas";

export interface AssistantOptions {
  /** AI port; defaults to the offline deterministic provider (no network). */
  provider?: AiProvider;
  /** Output language; defaults to pt-BR. */
  locale?: AiLocale;
  temperature?: number;
  maxTokens?: number;
}

interface PersonaCompletion {
  task: AiTask;
  locale: AiLocale;
  provider: string;
  facts: PersonaFacts;
  output: PersonaOutput;
  model?: string;
}

const completePersona = async (
  task: AiTask,
  facts: PersonaFacts,
  options: AssistantOptions,
): Promise<PersonaCompletion> => {
  const provider = options.provider ?? createDeterministicProvider();
  const locale = options.locale ?? "pt-BR";
  const prompt = buildPrompt(task, locale, facts);
  const result = await provider.complete({
    messages: prompt.messages,
    task,
    locale,
    facts,
    responseFormat: "json",
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
  });

  return {
    task,
    locale,
    provider: provider.name,
    facts,
    output: parsePersonaOutput(result.text),
    ...(result.model ? { model: result.model } : {}),
  };
};

/** Day diagnosis: collect day facts, run the persona, validate the answer. */
export const diagnoseDay = async (
  input: DayFactsInput,
  options: AssistantOptions = {},
): Promise<DiagnoseDayResponse> => {
  const facts = collectDayFacts(input);
  const response = await completePersona("diagnose_day", facts, options);
  return DiagnoseDayResponseSchema.parse(response);
};

/** Task list critique: collect stalled/postponed facts, run persona, validate. */
export const critiqueTasks = async (
  input: TaskListFactsInput,
  options: AssistantOptions = {},
): Promise<CritiqueTasksResponse> => {
  const facts = collectTaskListFacts(input);
  const response = await completePersona("critique_tasks", facts, options);
  return CritiqueTasksResponseSchema.parse(response);
};

/** Weekly review audit: collect review + metrics facts, run persona, validate. */
export const auditWeek = async (
  input: WeekFactsInput,
  options: AssistantOptions = {},
): Promise<AuditWeekResponse> => {
  const facts = collectWeekFacts(input);
  const response = await completePersona("audit_week", facts, options);
  return AuditWeekResponseSchema.parse(response);
};
