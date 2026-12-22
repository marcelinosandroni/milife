// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { AssistantScreen } from "@/features/assistant/AssistantScreen";
import type { ChatMessageView } from "@/features/assistant/chat-client";
import { formatChatTime, streamChatReply } from "@/features/assistant/chat-client";
import type { DayContextSummary } from "@/features/assistant/day-context";

const EMPTY_CONTEXT: DayContextSummary = {
  priorities: 0,
  completedToday: 0,
  habitsDone: null,
  habitsTotal: null,
  streakDays: 0,
};

const PT = "pt-BR" as const;

function streamResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status });
}

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  if (typeof HTMLElement.prototype.scrollTo !== "function") {
    HTMLElement.prototype.scrollTo = () => {};
  }
  if (typeof globalThis.requestAnimationFrame !== "function") {
    globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0)) as unknown as typeof requestAnimationFrame;
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("formatChatTime", () => {
  it("prints a 24-hour São Paulo clock matching the Stitch labels", () => {
    expect(formatChatTime("2026-12-20T13:42:00.000Z", PT)).toBe("10:42");
    expect(formatChatTime("2026-12-20T02:05:00.000Z", PT)).toBe("23:05");
  });
});

describe("streamChatReply", () => {
  it("posts message + locale and streams chunks in order", async () => {
    const fetchImpl = vi.fn(async () =>
      streamResponse(["Olá, ", "sem filtro", " nenhum."]),
    );
    const chunks: string[] = [];

    const result = await streamChatReply({
      message: "e aí?",
      locale: PT,
      onChunk: (chunk) => chunks.push(chunk),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ ok: true, text: "Olá, sem filtro nenhum." });
    expect(chunks).toEqual(["Olá, ", "sem filtro", " nenhum."]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/ai/chat",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "e aí?", locale: PT }),
      }),
    );
  });

  it("maps 429 to rate_limited and any other failure to failed", async () => {
    const rateLimited = await streamChatReply({
      message: "oi",
      locale: PT,
      fetchImpl: vi.fn(
        async () => new Response("{}", { status: 429 }),
      ) as unknown as typeof fetch,
    });
    expect(rateLimited).toEqual({ ok: false, error: "rate_limited" });

    const serverError = await streamChatReply({
      message: "oi",
      locale: PT,
      fetchImpl: vi.fn(
        async () => new Response("{}", { status: 500 }),
      ) as unknown as typeof fetch,
    });
    expect(serverError).toEqual({ ok: false, error: "failed" });

    const offline = await streamChatReply({
      message: "oi",
      locale: PT,
      fetchImpl: vi.fn(async () => {
        throw new TypeError("network down");
      }) as unknown as typeof fetch,
    });
    expect(offline).toEqual({ ok: false, error: "failed" });

    const empty = await streamChatReply({
      message: "oi",
      locale: PT,
      fetchImpl: vi.fn(async () => streamResponse(["   "])) as unknown as typeof fetch,
    });
    expect(empty).toEqual({ ok: false, error: "failed" });
  });
});

describe("AssistantScreen", () => {
  const input = () => screen.getByRole("textbox", { name: "Mensagem para a IA" });
  const send = () => screen.getByRole("button", { name: "Enviar" });

  it("shows the empty state, day context and suggestions that fill the input", async () => {
    const user = userEvent.setup();
    render(
      <AssistantScreen
        initialMessages={[]}
        context={{
          ...EMPTY_CONTEXT,
          priorities: 2,
          completedToday: 1,
          habitsDone: 1,
          habitsTotal: 4,
          streakDays: 3,
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Assistente IA" })).toBeInTheDocument();
    expect(screen.getByText("Sincero & sem filtro")).toBeInTheDocument();
    expect(screen.getByText("Ainda sem conversa.")).toBeInTheDocument();
    expect(screen.getByTestId("day-context")).toHaveTextContent(
      "2 prioridades · 1 concluídas hoje · 1/4 hábitos · 3 dias de sequência",
    );
    expect(send()).toBeDisabled();

    const suggestions = screen.getByRole("group", { name: "Sugestões rápidas" });
    expect(suggestions.querySelectorAll("button")).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "Cortar meu backlog" }));
    expect(input()).toHaveValue("Cortar meu backlog");
    await waitFor(() => expect(input()).toHaveFocus());
    expect(send()).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Auditar minhas ideias" }));
    expect(input()).toHaveValue("Auditar minhas ideias");
    expect(send()).toBeEnabled();
  });

  it("falls back to the no-data context and renders persisted history with clock labels", () => {
    const messages: ChatMessageView[] = [
      {
        id: "m1",
        role: "user",
        content: "E aí?",
        createdAt: "2026-12-20T13:42:00.000Z",
      },
      {
        id: "m2",
        role: "assistant",
        content: '2 dias de atraso em "Fechar RFC". Ação: faça em 25 minutos.',
        createdAt: "2026-12-20T13:43:00.000Z",
      },
    ];
    render(<AssistantScreen initialMessages={messages} context={EMPTY_CONTEXT} />);

    expect(screen.getByTestId("day-context")).toHaveTextContent("Sem dados suficientes.");
    expect(screen.queryByText("Ainda sem conversa.")).not.toBeInTheDocument();
    expect(screen.getByText("Você · 10:42")).toBeInTheDocument();
    expect(screen.getByText("Milife AI · 10:43")).toBeInTheDocument();
    expect(
      screen.getByText('2 dias de atraso em "Fechar RFC". Ação: faça em 25 minutos.'),
    ).toBeInTheDocument();
  });

  it("streams the reply chunk by chunk, clears the input and shows the user bubble", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      streamResponse(["Sem dados ", "suficientes. ", "Ação: capture uma tarefa agora."]),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<AssistantScreen initialMessages={[]} context={EMPTY_CONTEXT} />);
    await user.type(input(), "Por que estou travando?");
    await user.click(send());

    await waitFor(() =>
      expect(
        screen.getByText("Sem dados suficientes. Ação: capture uma tarefa agora."),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("Por que estou travando?")).toBeInTheDocument();
    expect(input()).toHaveValue("");
    expect(screen.queryByText("Pensando…")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({ message: "Por que estou travando?", locale: PT });
  });

  it("shows the rate-limit alert, drops the empty assistant bubble and retries once on demand", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(streamResponse(['Ação: conclua "Fechar RFC" hoje.']));
    vi.stubGlobal("fetch", fetchMock);

    render(<AssistantScreen initialMessages={[]} context={EMPTY_CONTEXT} />);
    await user.type(input(), "Me critique");
    await user.click(send());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Limite de mensagens por hora atingido. Tente de novo mais tarde.",
    );
    expect(screen.queryByText("Pensando…")).not.toBeInTheDocument();
    expect(screen.getAllByText("Me critique")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() =>
      expect(screen.getByText('Ação: conclua "Fechar RFC" hoje.')).toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByText("Me critique")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
