import { z } from "zod";

import {
  type AiMessage,
  type AiProvider,
  AiProviderError,
  type AiRequest,
  type AiResult,
} from "./provider";

const DEFAULT_TIMEOUT_MS = 30_000;

export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  },
) => Promise<Response>;

export interface OpenAiCompatibleConfig {
  /** Base URL such as `https://api.openai.com/v1` (or a full chat/completions URL). */
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

interface WirePayload {
  model: string;
  messages: AiMessage[];
  stream: boolean;
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: "json_object" };
}

const CompletionSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z
          .object({
            content: z.string().nullable().optional(),
          })
          .optional(),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .optional(),
});

const StreamChunkSchema = z.object({
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullable().optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});

const DONE = Symbol("sse-done");

const chatCompletionsUrl = (baseUrl: string): string =>
  baseUrl.endsWith("/chat/completions") ? baseUrl : `${baseUrl}/chat/completions`;

const toWirePayload = (
  request: AiRequest,
  config: OpenAiCompatibleConfig,
  stream: boolean,
): WirePayload => {
  const wantsJson =
    request.responseFormat === "json" ||
    (request.responseFormat === undefined && request.task !== undefined);
  return {
    model: config.model,
    messages: request.messages.map((message) => ({
      role: message.role,
      content: message.content,
    })),
    stream,
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
    ...(wantsJson ? { response_format: { type: "json_object" as const } } : {}),
  };
};

const parseSseLine = (line: string): string | null | typeof DONE => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(":")) return null;
  if (!trimmed.startsWith("data:")) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  if (payload === "[DONE]") return DONE;

  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    throw new AiProviderError(
      "AI provider stream contained invalid JSON",
      "invalid_response",
    );
  }
  const parsed = StreamChunkSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AiProviderError(
      "AI provider stream contained an unexpected payload",
      "invalid_response",
    );
  }
  const delta = parsed.data.choices?.[0]?.delta?.content;
  return delta && delta.length > 0 ? delta : null;
};

/** OpenAI-compatible `/chat/completions` adapter; the key never leaves the header. */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly name = "openai-compatible";

  private readonly config: OpenAiCompatibleConfig;
  private readonly fetchImpl: FetchLike;
  private readonly url: string;

  constructor(config: OpenAiCompatibleConfig) {
    this.config = config;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
    this.url = chatCompletionsUrl(config.baseUrl);
  }

  async complete(request: AiRequest): Promise<AiResult> {
    const response = await this.post(request, false);
    let raw: unknown;
    try {
      raw = await response.json();
    } catch {
      throw new AiProviderError("AI provider returned invalid JSON", "invalid_response");
    }
    const parsed = CompletionSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AiProviderError(
        "AI provider returned an unexpected payload",
        "invalid_response",
      );
    }
    const content = parsed.data.choices[0]?.message?.content;
    if (!content) {
      throw new AiProviderError(
        "AI provider returned an empty completion",
        "invalid_response",
      );
    }

    const result: AiResult = {
      text: content,
      model: parsed.data.model ?? this.config.model,
    };
    if (parsed.data.usage) {
      result.usage = {
        inputTokens: parsed.data.usage.prompt_tokens,
        outputTokens: parsed.data.usage.completion_tokens,
      };
    }
    return result;
  }

  async *stream(request: AiRequest): AsyncIterable<string> {
    const response = await this.post(request, true);
    if (!response.body) {
      throw new AiProviderError(
        "AI provider returned no stream body",
        "invalid_response",
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const delta = parseSseLine(line);
          if (delta === DONE) return;
          if (delta) yield delta;
        }
      }
      buffer += decoder.decode();
      for (const line of buffer.split("\n")) {
        const delta = parseSseLine(line);
        if (delta === DONE) break;
        if (delta) yield delta;
      }
    } finally {
      reader.releaseLock();
    }
  }

  private async post(request: AiRequest, stream: boolean): Promise<Response> {
    const payload = toWirePayload(request, this.config, stream);
    let response: Response;
    try {
      response = await this.fetchImpl(this.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: stream ? "text/event-stream" : "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      throw new AiProviderError(
        timedOut ? "AI provider request timed out" : "AI provider request failed",
        timedOut ? "timeout" : "network_error",
        undefined,
        true,
      );
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new AiProviderError(
        `AI provider responded with HTTP ${response.status}`,
        "http_error",
        response.status,
        response.status === 429 || response.status >= 500,
      );
    }
    return response;
  }
}

export const createOpenAiProvider = (config: OpenAiCompatibleConfig): AiProvider => {
  const baseUrl = config.baseUrl.trim().replace(/\/+$/, "");
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();

  if (!baseUrl || !apiKey || !model) {
    throw new AiProviderError(
      "AI provider configuration is incomplete",
      "invalid_config",
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new AiProviderError(
      "AI provider base URL is not a valid URL",
      "invalid_config",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AiProviderError("AI provider base URL must use http(s)", "invalid_config");
  }

  return new OpenAiCompatibleProvider({ ...config, baseUrl, apiKey, model });
};
