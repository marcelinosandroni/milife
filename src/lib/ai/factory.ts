import { createDeterministicProvider } from "./deterministic";
import { createOpenAiProvider, type FetchLike } from "./openai";
import type { AiProvider } from "./provider";

export type AiEnvSource = Record<string, string | undefined>;

export interface AiProviderOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

export interface AiProviderStatus {
  provider: "openai-compatible" | "deterministic";
  reason: "configured" | "missing_api_key" | "incomplete_config";
  model?: string;
  baseUrlConfigured: boolean;
}

const cleanEnv = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
};

const readAiEnv = (source: AiEnvSource) => ({
  baseUrl: cleanEnv(source.AI_PROVIDER_BASE_URL) ?? cleanEnv(source.AI_BASE_URL),
  apiKey: cleanEnv(source.AI_API_KEY),
  model: cleanEnv(source.AI_MODEL),
});

/**
 * Status safe to log or surface in health checks: it never carries the key.
 * `AI_PROVIDER_BASE_URL` is the documented name; `AI_BASE_URL` is accepted as
 * an alias for the shared plan.
 */
export const getAiProviderStatus = (
  source: AiEnvSource = process.env,
): AiProviderStatus => {
  const { baseUrl, apiKey, model } = readAiEnv(source);
  if (!apiKey) {
    return {
      provider: "deterministic",
      reason: "missing_api_key",
      model,
      baseUrlConfigured: Boolean(baseUrl),
    };
  }
  if (!baseUrl || !model) {
    return {
      provider: "deterministic",
      reason: "incomplete_config",
      model,
      baseUrlConfigured: Boolean(baseUrl),
    };
  }
  return {
    provider: "openai-compatible",
    reason: "configured",
    model,
    baseUrlConfigured: true,
  };
};

/**
 * Builds the AI adapter from env: an OpenAI-compatible provider when base URL,
 * key and model are all present, otherwise the offline deterministic provider.
 * No secret is hardcoded and an incomplete config never breaks the app.
 */
export const createAiProvider = (
  source: AiEnvSource = process.env,
  options: AiProviderOptions = {},
): AiProvider => {
  const { baseUrl, apiKey, model } = readAiEnv(source);
  if (!apiKey || !baseUrl || !model) return createDeterministicProvider();
  return createOpenAiProvider({ baseUrl, apiKey, model, ...options });
};
