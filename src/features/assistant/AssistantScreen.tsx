"use client";

import {
  createInputHistory,
  createStickToBottom,
  type StickToBottom,
} from "@ui-sdk/core";
import { Brain } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";

import { type Translator, useLocale, useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  type ChatErrorCode,
  type ChatMessageView,
  formatChatTime,
  streamChatReply,
} from "./chat-client";
import type { DayContextSummary } from "./day-context";

const SUGGESTIONS: readonly TranslationKey[] = [
  "assistant.suggestion.backlog",
  "assistant.suggestion.stuck",
  "assistant.suggestion.audit",
];

export interface AssistantScreenProps {
  initialMessages: ChatMessageView[];
  context: DayContextSummary;
}

function contextParts(context: DayContextSummary, t: Translator): string[] {
  const parts: string[] = [];
  if (context.priorities > 0) {
    parts.push(`${context.priorities} ${t("assistant.contextPriorities")}`);
  }
  if (context.completedToday > 0) {
    parts.push(`${context.completedToday} ${t("assistant.contextCompleted")}`);
  }
  if (context.habitsTotal !== null && context.habitsTotal > 0) {
    parts.push(
      `${context.habitsDone ?? 0}/${context.habitsTotal} ${t("assistant.contextHabits")}`,
    );
  }
  if (context.streakDays > 0) {
    parts.push(`${context.streakDays} ${t("assistant.contextStreak")}`);
  }
  return parts;
}

function AssistantAvatar() {
  return (
    <span
      aria-hidden="true"
      className="hidden h-9 w-9 shrink-0 place-items-center rounded-md border border-primary-container/40 bg-primary/10 text-primary-container md:grid"
    >
      <Brain className="h-4 w-4" />
    </span>
  );
}

/**
 * The `/ia` chat surface, faithful to Stitch screen 09: persona header,
 * persisted thread, quick suggestions that fill the input, and a streaming
 * send to `/api/ai/chat` with empty, pending and error states.
 */
export function AssistantScreen({ initialMessages, context }: AssistantScreenProps) {
  const t = useT();
  const locale = useLocale();
  const [messages, setMessages] = useState<ChatMessageView[]>(initialMessages);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ChatErrorCode | null>(null);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<StickToBottom | null>(null);
  const userMessagesRef = useRef<readonly string[]>([]);

  const [history] = useState(() =>
    createInputHistory<string>({
      entries: () => userMessagesRef.current,
      read: () => inputRef.current?.value ?? "",
      write: (value) => {
        setInput(value);
        if (inputRef.current) inputRef.current.value = value;
        return true;
      },
    }),
  );

  useEffect(() => {
    userMessagesRef.current = messages
      .filter((message) => message.role === "user")
      .map((message) => message.content);
  }, [messages]);

  useEffect(() => {
    const element = threadRef.current;
    if (!element) return;
    const stick = createStickToBottom();
    const disconnect = stick.connect(element);
    stick.scrollToBottom();
    stickRef.current = stick;
    return () => {
      disconnect();
      stickRef.current = null;
    };
  }, []);

  async function sendMessage(raw: string, keepUserBubble = false) {
    const message = raw.trim();
    if (message.length === 0 || pending) return;

    const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const assistantId = `local-assistant-${stamp}`;
    const userMessage: ChatMessageView = {
      id: `local-user-${stamp}`,
      role: "user",
      content: message,
      createdAt: new Date().toISOString(),
    };
    const assistantMessage: ChatMessageView = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: userMessage.createdAt,
    };

    setError(null);
    setFailedMessage(null);
    setInput("");
    setPending(true);
    history.reset();
    setMessages((current) => [
      ...current,
      ...(keepUserBubble ? [] : [userMessage]),
      assistantMessage,
    ]);
    requestAnimationFrame(() => stickRef.current?.scrollToBottom({ behavior: "smooth" }));

    const result = await streamChatReply({
      message,
      locale,
      onChunk: (chunk) => {
        setMessages((current) =>
          current.map((item) =>
            item.id === assistantId ? { ...item, content: item.content + chunk } : item,
          ),
        );
      },
    });

    setPending(false);
    if (!result.ok) {
      setMessages((current) => current.filter((item) => item.id !== assistantId));
      setError(result.error);
      setFailedMessage(message);
      return;
    }
    stickRef.current?.scrollToBottom({ behavior: "smooth" });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function handleRetry() {
    if (failedMessage) void sendMessage(failedMessage, true);
  }

  function handleSuggestion(suggestion: string) {
    setInput(suggestion);
    requestAnimationFrame(() => {
      const element = inputRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(suggestion.length, suggestion.length);
    });
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    history.keydown(event.nativeEvent);
  }

  const parts = contextParts(context, t);
  const contextText = parts.length > 0 ? parts.join(" · ") : t("assistant.noData");
  const canSend = !pending && input.trim().length > 0;

  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label-mono hidden text-text-secondary md:block">
            {t("assistant.eyebrow")}
          </p>
          <h1
            id="assistant-heading"
            className="text-headline-md text-text-primary md:text-headline-lg"
          >
            {t("assistant.title")}
          </h1>
        </div>
        <span className="label-mono rounded border border-primary-container/40 bg-primary/10 px-3 py-1.5 text-primary-container">
          {t("assistant.persona")}
        </span>
      </header>

      <p
        data-testid="day-context"
        className="label-mono flex flex-wrap items-center gap-x-3 gap-y-1 text-text-secondary"
      >
        <span className="text-text-muted">{t("assistant.contextLabel")}</span>
        <span>{contextText}</span>
      </p>

      <section
        aria-labelledby="assistant-heading"
        className="card flex flex-1 flex-col gap-5 p-4 md:min-h-[62vh] md:p-6"
      >
        <div
          ref={threadRef}
          role="log"
          aria-live="polite"
          aria-label={t("assistant.threadLabel")}
          className="flex max-h-[56vh] min-h-[16rem] flex-1 flex-col gap-5 overflow-y-auto overscroll-contain pr-1"
        >
          <ol className="flex flex-col gap-5">
            {messages.length === 0 ? (
              <li className="flex items-start gap-3 md:gap-4" data-role="assistant">
                <AssistantAvatar />
                <div className="flex max-w-3xl flex-1 flex-col gap-2 rounded-lg border border-border-subtle bg-surface-base p-3.5 md:p-4">
                  <span className="label-mono text-primary-container">
                    {t("assistant.aiName")}
                  </span>
                  <p className="text-pretty text-body-md text-text-primary">
                    {t("assistant.emptyTitle")}
                  </p>
                  <p className="text-pretty text-body-sm text-text-secondary">
                    {t("assistant.emptyBody")}
                  </p>
                </div>
              </li>
            ) : null}

            {messages.map((message) => {
              const time = formatChatTime(message.createdAt, locale);
              if (message.role === "user") {
                return (
                  <li key={message.id} className="flex justify-end" data-role="user">
                    <article className="flex max-w-[85%] flex-col gap-1.5 rounded-lg border border-border-prominent bg-surface-overlay p-3.5 md:max-w-2xl md:p-4">
                      <span className="label-mono text-text-secondary">
                        {t("assistant.you")} · {time}
                      </span>
                      <p
                        data-message-body=""
                        className="whitespace-pre-wrap text-pretty break-words text-body-sm text-text-primary md:text-body-md"
                      >
                        {message.content}
                      </p>
                    </article>
                  </li>
                );
              }
              return (
                <li
                  key={message.id}
                  className="flex items-start gap-3 md:gap-4"
                  data-role="assistant"
                >
                  <AssistantAvatar />
                  <article className="flex max-w-3xl flex-1 flex-col gap-2 rounded-lg border border-border-subtle bg-surface-base p-3.5 md:p-4">
                    <span className="label-mono text-primary-container">
                      {t("assistant.aiName")} · {time}
                    </span>
                    {message.content.length > 0 ? (
                      <p
                        data-message-body=""
                        className="whitespace-pre-wrap text-pretty break-words text-body-sm text-text-primary md:text-body-md"
                      >
                        {message.content}
                      </p>
                    ) : (
                      <p className="text-body-sm text-text-secondary">
                        {t("assistant.thinking")}
                      </p>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="mt-auto flex flex-col gap-3 border-t border-border-subtle pt-4">
          <fieldset
            aria-label={t("assistant.suggestionsLabel")}
            className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0"
          >
            {SUGGESTIONS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleSuggestion(t(key))}
                className="label-mono tap-target inline-flex items-center rounded-md border border-border-subtle bg-surface-base px-3 text-text-secondary transition-colors hover:border-border-prominent hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {t(key)}
              </button>
            ))}
          </fieldset>

          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error/40 bg-error/10 px-3 py-2"
            >
              <p className="text-body-sm text-error">
                {error === "rate_limited"
                  ? t("assistant.rateLimited")
                  : t("assistant.failed")}
              </p>
              {failedMessage ? (
                <Button type="button" variant="secondary" size="sm" onClick={handleRetry}>
                  {t("common.retry")}
                </Button>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex items-center gap-2 md:gap-3">
            <Input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleInputKeyDown}
              aria-label={t("assistant.inputLabel")}
              placeholder={t("assistant.placeholder")}
              autoComplete="off"
              className="min-h-12 flex-1"
            />
            <Button
              type="submit"
              className="min-h-12 shrink-0 px-5"
              disabled={!canSend}
              aria-busy={pending}
            >
              {t("assistant.send")}
            </Button>
          </form>
        </div>
      </section>
    </div>
  );
}
