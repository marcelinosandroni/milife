import type { Locale } from "@/lib/i18n/dictionary";
import { TIME_ZONE } from "@/lib/i18n/formatters";

export type ChatRole = "user" | "assistant";

/** Serialisable chat row handed from the server loader to the screen. */
export interface ChatMessageView {
  id: string;
  role: ChatRole;
  content: string;
  /** ISO instant so the server and client format the same clock time. */
  createdAt: string;
}

export type ChatErrorCode = "rate_limited" | "failed";

export type StreamChatResult =
  | { ok: true; text: string }
  | { ok: false; error: ChatErrorCode };

export interface StreamChatOptions {
  message: string;
  locale: Locale;
  onChunk?: (chunk: string) => void;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/**
 * Calls `POST /api/ai/chat` and reads the plain-text stream chunk by chunk.
 * The route answers 429 when the hourly limit is hit; every other failure
 * collapses to `failed` so the screen can show one localized message.
 */
export async function streamChatReply({
  message,
  locale,
  onChunk,
  signal,
  fetchImpl = fetch,
}: StreamChatOptions): Promise<StreamChatResult> {
  let response: Response;
  try {
    response = await fetchImpl("/api/ai/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, locale }),
      signal,
    });
  } catch {
    return { ok: false, error: "failed" };
  }

  if (!response.ok) {
    return { ok: false, error: response.status === 429 ? "rate_limited" : "failed" };
  }

  let text = "";
  try {
    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (chunk.length === 0) continue;
        text += chunk;
        onChunk?.(chunk);
      }
      const tail = decoder.decode();
      if (tail.length > 0) {
        text += tail;
        onChunk?.(tail);
      }
    } else {
      const whole = await response.text();
      if (whole.length > 0) {
        text += whole;
        onChunk?.(whole);
      }
    }
  } catch {
    return { ok: false, error: "failed" };
  }

  if (text.trim().length === 0) return { ok: false, error: "failed" };
  return { ok: true, text };
}

/** 24-hour clock in São Paulo time, matching the Stitch `10:42` labels. */
export function formatChatTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}
