import { describe, expect, it } from "vitest";

import {
  type AiProvider,
  AiProviderError,
  type AiRequest,
  type AiResult,
  buildAuditWeekPrompt,
  buildCritiqueTasksPrompt,
  buildDiagnoseDayPrompt,
  buildPrompt,
  createAiProvider,
  createDeterministicProvider,
  createOpenAiProvider,
  type FetchLike,
  getAiProviderStatus,
  PERSONA_NAMES,
  PersonaOutputSchema,
  parsePersonaOutput,
} from "@/lib/ai";

interface RecordedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyText: string;
}

const SECRET_KEY = "sk-test-secret-never-leak";

const collect = async (iterable: AsyncIterable<string>): Promise<string> => {
  let output = "";
  for await (const chunk of iterable) output += chunk;
  return output;
};

const jsonFetch = (
  status: number,
  payload: unknown,
): { calls: RecordedCall[]; fetchImpl: FetchLike } => {
  const calls: RecordedCall[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init.method,
      headers: init.headers,
      bodyText: init.body,
    });
    return new Response(JSON.stringify(payload), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  return { calls, fetchImpl };
};

const streamFetch = (
  chunks: string[],
  status = 200,
): { calls: RecordedCall[]; fetchImpl: FetchLike } => {
  const calls: RecordedCall[] = [];
  const encoder = new TextEncoder();
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init.method,
      headers: init.headers,
      bodyText: init.body,
    });
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
    return new Response(body, {
      status,
      headers: { "content-type": "text/event-stream" },
    });
  };
  return { calls, fetchImpl };
};

const dayFacts = {
  overdueDays: 11,
  overdueTask: "Atualizar currículo técnico",
  postponedCount: 4,
  postponedTask: "Revisar orçamento",
  priorities: ["Atualizar currículo técnico", "Fechar onboarding"],
  completedToday: 2,
  habitsDone: 3,
  habitsTotal: 4,
  streakDays: 6,
  consistencyPct: 84,
};

const taskFacts = {
  tasks: [
    {
      title: "Revisar orçamento",
      status: "foco",
      postponed: 4,
      ageDays: 11,
      area: "finanças",
    },
    { title: "Ler artigo sobre RAG", status: "backlog", area: "estudos" },
    { title: "Organizar notas", status: "pending", postponed: 1, energy: "baixa" },
    { title: "Ship landing page", status: "done" },
  ],
};

const weekFacts = {
  weekStart: "2026-12-14",
  delivered: ["ConsigPort em produção", "Bench Hub ranking v1"],
  planned: 5,
  done: 3,
  blockers: "Acesso ao Supabase bloqueado",
  dropped: "Podcast semanal",
  nextWeek: "Fechar onboarding do milife",
  streakDays: 12,
};

const personaText = JSON.stringify({
  headline: "11 dias de atraso",
  diagnosis: "O item mais antigo continua parado.",
  evidence: ["11 dias de atraso"],
  action: "Conclua ou arquive hoje.",
});

const chatRequest: AiRequest = {
  messages: [{ role: "user", content: "Por que eu travo em Estudos?" }],
  locale: "pt-BR",
  responseFormat: "text",
};

describe("persona prompts", () => {
  it("builds a pt-BR system prompt with the persona and the FACTS guardrail", () => {
    const bundle = buildDiagnoseDayPrompt("pt-BR", dayFacts);

    expect(bundle.locale).toBe("pt-BR");
    expect(bundle.task).toBe("diagnose_day");
    expect(bundle.responseFormat).toBe("json");
    expect(bundle.system).toContain(PERSONA_NAMES["pt-BR"]);
    expect(bundle.system).toContain("FACTS");
    expect(bundle.system).toContain("Nunca invente");
    expect(bundle.system).toContain("sem dados");
    expect(bundle.system).toContain("português do Brasil");
    expect(bundle.messages.map((message) => message.role)).toEqual(["system", "user"]);
    expect(bundle.messages[1]?.content).toContain("FACTS:");
    expect(bundle.messages[1]?.content).toContain('"overdueDays": 11');
    expect(bundle.messages[1]?.content).toContain("Atualizar currículo técnico");
    expect(bundle.messages[1]?.content).toContain("Diagnóstico do Dia");
  });

  it("builds an en-US system prompt with the English persona and tone", () => {
    const bundle = buildCritiqueTasksPrompt("en-US", taskFacts);

    expect(bundle.locale).toBe("en-US");
    expect(bundle.task).toBe("critique_tasks");
    expect(bundle.system).toContain(PERSONA_NAMES["en-US"]);
    expect(bundle.system).toContain("Sincere & unfiltered");
    expect(bundle.system).toContain("no data");
    expect(bundle.system).toContain("English");
    expect(bundle.system).toContain("concrete action");
    expect(bundle.messages[1]?.content).toContain("TASK: critique_tasks");
    expect(bundle.messages[1]?.content).toContain("Task List Critique");
    expect(bundle.messages[1]?.content).toContain("Revisar orçamento");
  });

  it("keeps the two locales distinct for every persona task", () => {
    for (const task of ["diagnose_day", "critique_tasks", "audit_week"] as const) {
      const pt = buildPrompt(task, "pt-BR", {});
      const en = buildPrompt(task, "en-US", {});
      expect(pt.system).not.toBe(en.system);
      expect(pt.user).not.toBe(en.user);
      expect(pt.user).toContain(`TASK: ${task}`);
      expect(en.user).toContain(`TASK: ${task}`);
      expect(pt.user).toContain("FACTS:");
      expect(en.user).toContain("FACTS:");
    }
  });

  it("embeds the audit-week facts and directive in the user message", () => {
    const bundle = buildAuditWeekPrompt("pt-BR", weekFacts);

    expect(bundle.task).toBe("audit_week");
    expect(bundle.messages[1]?.content).toContain("Auditoria da Revisão Semanal");
    expect(bundle.messages[1]?.content).toContain("Fechar onboarding do milife");
    expect(bundle.messages[1]?.content).toContain('"planned": 5');
  });

  it("renders an empty FACTS object when no facts were collected", () => {
    const bundle = buildDiagnoseDayPrompt("pt-BR");
    expect(bundle.messages[1]?.content).toContain("FACTS:\n```json\n{}\n```");
  });

  it("parses a fenced persona completion and rejects invalid output", () => {
    const fenced = `\`\`\`json\n${personaText}\n\`\`\``;
    const parsed = parsePersonaOutput(fenced);
    expect(parsed.headline).toBe("11 dias de atraso");
    expect(PersonaOutputSchema.safeParse(parsed).success).toBe(true);

    expect(() => parsePersonaOutput("not json")).toThrow(AiProviderError);
    expect(() => parsePersonaOutput(JSON.stringify({ headline: "x" }))).toThrow(
      AiProviderError,
    );
  });
});

describe("deterministic provider", () => {
  const provider = createDeterministicProvider();

  it("diagnoses the day with the domain numbers, in pt-BR", async () => {
    const result = await provider.complete({
      messages: buildDiagnoseDayPrompt("pt-BR", dayFacts).messages,
      task: "diagnose_day",
      locale: "pt-BR",
      facts: dayFacts,
      responseFormat: "json",
    });
    const output = parsePersonaOutput(result.text);

    expect(output.headline).toContain("11 dias de atraso");
    expect(output.headline).toContain("Atualizar currículo técnico");
    expect(output.diagnosis).toContain("11 dias de atraso");
    expect(output.diagnosis).toContain("4 vezes");
    expect(output.diagnosis).toContain("Hábitos em 3/4");
    expect(output.evidence).toContain(
      '11 dias de atraso em "Atualizar currículo técnico"',
    );
    expect(output.evidence).toContain('"Revisar orçamento" adiada 4x');
    expect(output.evidence).toContain("Hábitos: 3/4");
    expect(output.evidence).toContain("Streak: 6 dias");
    expect(output.evidence).toContain("Consistência: 84%");
    expect(output.action).toContain("Atualizar currículo técnico");
    expect(output.roast).toBeTruthy();
  });

  it("diagnoses the day in en-US with the same numbers", async () => {
    const result = await provider.complete({
      messages: buildDiagnoseDayPrompt("en-US", dayFacts).messages,
      task: "diagnose_day",
      locale: "en-US",
      facts: dayFacts,
      responseFormat: "json",
    });
    const output = parsePersonaOutput(result.text);

    expect(output.headline).toContain("11 days overdue");
    expect(output.diagnosis).toContain("4 times");
    expect(output.diagnosis).toContain("It will not fix itself");
    expect(output.diagnosis).toContain("You postponed");
    expect(output.diagnosis).toContain("Habits at 3/4");
    expect(output.evidence).toContain("Habits: 3/4");
    expect(output.action).toContain("Atualizar currículo técnico");
    expect(output.diagnosis).not.toContain("dias de atraso");
  });

  it("never invents data: missing facts answer 'sem dados' / 'no data'", async () => {
    const pt = await provider.complete({
      messages: buildDiagnoseDayPrompt("pt-BR", {}).messages,
      task: "diagnose_day",
      locale: "pt-BR",
      facts: {},
      responseFormat: "json",
    });
    const ptOut = parsePersonaOutput(pt.text);
    expect(ptOut.headline).toBe("Sem dados");
    expect(ptOut.diagnosis).toMatch(/sem dados/i);
    expect(ptOut.evidence).toEqual([]);
    expect(ptOut.action.length).toBeGreaterThan(0);

    const en = await provider.complete({
      messages: buildCritiqueTasksPrompt("en-US", {}).messages,
      task: "critique_tasks",
      locale: "en-US",
      facts: {},
      responseFormat: "json",
    });
    const enOut = parsePersonaOutput(en.text);
    expect(enOut.headline).toBe("No data");
    expect(enOut.diagnosis).toMatch(/no data/i);
    expect(enOut.evidence).toEqual([]);
  });

  it("is deterministic: the same request yields the same bytes", async () => {
    const request: AiRequest = {
      messages: buildDiagnoseDayPrompt("pt-BR", dayFacts).messages,
      task: "diagnose_day",
      locale: "pt-BR",
      facts: dayFacts,
      responseFormat: "json",
    };
    const first = await provider.complete(request);
    const second = await provider.complete(request);
    expect(first.text).toBe(second.text);
    expect(first.model).toBe(second.model);
  });

  it("critiques the list: cuts, archives and focuses on real titles", async () => {
    const result = await provider.complete({
      messages: buildCritiqueTasksPrompt("pt-BR", taskFacts).messages,
      task: "critique_tasks",
      locale: "pt-BR",
      facts: taskFacts,
      responseFormat: "json",
    });
    const output = parsePersonaOutput(result.text);

    expect(output.headline).toBe("4 tarefas, 1 adiadas 3x ou mais");
    expect(output.diagnosis).toContain('Corte: "Revisar orçamento"');
    expect(output.diagnosis).toContain('Arquive: "Ler artigo sobre RAG"');
    expect(output.diagnosis).toContain('Foque: "Organizar notas"');
    expect(output.evidence).toContain('"Revisar orçamento": adiada 4x, 11 dias de idade');
    expect(output.evidence).toContain("4 tarefas na lista");
    expect(output.evidence).toContain("1 concluída(s)");
    expect(output.action).toContain("Organizar notas");
    for (const title of [
      "Revisar orçamento",
      "Ler artigo sobre RAG",
      "Organizar notas",
    ]) {
      expect(JSON.stringify(output)).toContain(title);
    }
  });

  it("critiques the list in en-US and handles an empty list", async () => {
    const en = await provider.complete({
      messages: buildCritiqueTasksPrompt("en-US", taskFacts).messages,
      task: "critique_tasks",
      locale: "en-US",
      facts: taskFacts,
      responseFormat: "json",
    });
    const enOut = parsePersonaOutput(en.text);
    expect(enOut.headline).toBe("4 tasks, 1 postponed 3x or more");
    expect(enOut.diagnosis).toContain('Cut: "Revisar orçamento"');
    expect(enOut.diagnosis).toContain('Archive: "Ler artigo sobre RAG"');
    expect(enOut.diagnosis).toContain('Focus: "Organizar notas"');

    const empty = await provider.complete({
      messages: buildCritiqueTasksPrompt("en-US", { tasks: [] }).messages,
      task: "critique_tasks",
      locale: "en-US",
      facts: { tasks: [] },
    });
    expect(parsePersonaOutput(empty.text).headline).toBe("No data");
  });

  it("handles a fully completed list without inventing open tasks", async () => {
    const doneFacts = { tasks: [{ title: "Ship landing page", status: "done" }] };
    const result = await provider.complete({
      messages: buildCritiqueTasksPrompt("pt-BR", doneFacts).messages,
      task: "critique_tasks",
      locale: "pt-BR",
      facts: doneFacts,
      responseFormat: "json",
    });
    const output = parsePersonaOutput(result.text);
    expect(output.headline).toBe("1 tarefas concluídas");
    expect(output.diagnosis).toContain("Lista zerada");
    expect(output.action).not.toContain("Corte:");
  });

  it("audits the weekly review from plan, done and blockers", async () => {
    const result = await provider.complete({
      messages: buildAuditWeekPrompt("pt-BR", weekFacts).messages,
      task: "audit_week",
      locale: "pt-BR",
      facts: weekFacts,
      responseFormat: "json",
    });
    const output = parsePersonaOutput(result.text);

    expect(output.headline).toBe("3/5 entregues na semana");
    expect(output.diagnosis).toContain("Ficaram 2 de 5 itens planejados");
    expect(output.diagnosis).toContain("Acesso ao Supabase bloqueado");
    expect(output.diagnosis).toContain("Podcast semanal");
    expect(output.diagnosis).toContain("Fechar onboarding do milife");
    expect(output.evidence).toContain("Semana de 2026-12-14");
    expect(output.evidence).toContain("Entrega: ConsigPort em produção");
    expect(output.evidence).toContain("Trava: Acesso ao Supabase bloqueado");
    expect(output.action).toContain("Acesso ao Supabase bloqueado");
    expect(output.roast).toBeTruthy();
  });

  it("audits the week in en-US and says no data when facts are absent", async () => {
    const en = await provider.complete({
      messages: buildAuditWeekPrompt("en-US", weekFacts).messages,
      task: "audit_week",
      locale: "en-US",
      facts: weekFacts,
      responseFormat: "json",
    });
    const enOut = parsePersonaOutput(en.text);
    expect(enOut.headline).toBe("3/5 delivered this week");
    expect(enOut.diagnosis).toContain("2 of 5 planned items");
    expect(enOut.action).toContain("Acesso ao Supabase bloqueado");

    const empty = await provider.complete({
      messages: buildAuditWeekPrompt("pt-BR", {}).messages,
      task: "audit_week",
      locale: "pt-BR",
      facts: {},
      responseFormat: "json",
    });
    expect(parsePersonaOutput(empty.text).headline).toBe("Sem dados");
  });

  it("answers free chat without facts with a guardrail and a concrete action", async () => {
    const result = await provider.complete(chatRequest);
    expect(result.text).toContain("Sem dados");
    expect(result.text).toContain("Ação:");
    expect(result.text).toContain("Por que eu travo em Estudos?");

    const withFacts = await provider.complete({
      ...chatRequest,
      facts: dayFacts,
    });
    expect(withFacts.text).toContain("11 dias de atraso");
    expect(withFacts.text).not.toContain("Sem dados");
    // Regression (dogfood P2): the headline must not repeat the diagnosis' lead sentence.
    expect(
      withFacts.text.split('11 dias de atraso em "Atualizar currículo técnico"').length -
        1,
    ).toBe(1);
  });

  it("streams the same text it completes, chunk by chunk", async () => {
    const result = await provider.complete(chatRequest);
    const streamed = await collect(provider.stream(chatRequest));
    expect(streamed).toBe(result.text);
  });
});

class FakeAiProvider implements AiProvider {
  readonly name = "fake";
  readonly requests: AiRequest[] = [];

  constructor(private readonly reply: string) {}

  async complete(request: AiRequest): Promise<AiResult> {
    this.requests.push(request);
    return { text: this.reply, model: "fake-model" };
  }

  async *stream(request: AiRequest): AsyncIterable<string> {
    this.requests.push(request);
    yield this.reply.slice(0, 7);
    yield this.reply.slice(7);
  }
}

describe("fake provider (no network)", () => {
  it("plugs into the port, receives the prompt and returns schema-valid output", async () => {
    const fake = new FakeAiProvider(personaText);
    const bundle = buildDiagnoseDayPrompt("pt-BR", dayFacts);
    const request: AiRequest = {
      messages: bundle.messages,
      task: bundle.task,
      locale: bundle.locale,
      facts: dayFacts,
      responseFormat: bundle.responseFormat,
    };

    const result = await fake.complete(request);
    const output = parsePersonaOutput(result.text);

    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.messages[0]?.role).toBe("system");
    expect(fake.requests[0]?.messages[0]?.content).toContain("Sincero & sem filtro");
    expect(fake.requests[0]?.messages[1]?.content).toContain('"overdueDays": 11');
    expect(fake.requests[0]?.responseFormat).toBe("json");
    expect(output.headline).toBe("11 dias de atraso");
    expect(result.model).toBe("fake-model");

    const streamed = await collect(fake.stream(request));
    expect(streamed).toBe(personaText);
    expect(fake.requests).toHaveLength(2);
  });
});

describe("OpenAI-compatible adapter", () => {
  it("posts to /chat/completions with the key in the header and serializes the prompt", async () => {
    const { calls, fetchImpl } = jsonFetch(200, {
      model: "test-model-2026",
      choices: [{ message: { content: personaText } }],
      usage: { prompt_tokens: 120, completion_tokens: 45 },
    });
    const provider = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1/",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl,
    });
    const bundle = buildDiagnoseDayPrompt("pt-BR", dayFacts);

    const result = await provider.complete({
      messages: bundle.messages,
      task: "diagnose_day",
      locale: "pt-BR",
      facts: dayFacts,
      responseFormat: "json",
      temperature: 0.2,
      maxTokens: 300,
    });

    expect(provider.name).toBe("openai-compatible");
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe("https://api.example.test/v1/chat/completions");
    expect(call?.method).toBe("POST");
    expect(call?.headers.Authorization).toBe(`Bearer ${SECRET_KEY}`);
    expect(call?.headers["Content-Type"]).toBe("application/json");
    expect(call?.bodyText).toContain('"model":"test-model"');
    expect(call?.bodyText).toContain('"stream":false');
    expect(call?.bodyText).toContain('"response_format":{"type":"json_object"}');
    expect(call?.bodyText).toContain('"max_tokens":300');
    expect(call?.bodyText).toContain('"temperature":0.2');
    expect(call?.bodyText).toContain("FACTS:");

    expect(result.text).toBe(personaText);
    expect(result.model).toBe("test-model-2026");
    expect(result.usage).toEqual({ inputTokens: 120, outputTokens: 45 });
    expect(parsePersonaOutput(result.text).headline).toBe("11 dias de atraso");
  });

  it("accepts a full chat/completions URL and omits JSON mode for chat", async () => {
    const { calls, fetchImpl } = jsonFetch(200, {
      choices: [{ message: { content: "resposta" } }],
    });
    const provider = createOpenAiProvider({
      baseUrl: "https://gateway.example.test/openai/chat/completions/",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl,
    });

    const result = await provider.complete(chatRequest);

    expect(calls[0]?.url).toBe("https://gateway.example.test/openai/chat/completions");
    expect(calls[0]?.bodyText).not.toContain("response_format");
    expect(result.text).toBe("resposta");
    expect(result.model).toBe("test-model");
  });

  it("maps HTTP errors to a retryable provider error without leaking the key", async () => {
    const failure = jsonFetch(500, { error: "boom" });
    const provider = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl: failure.fetchImpl,
    });

    const error = await provider.complete(chatRequest).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiProviderError);
    if (error instanceof AiProviderError) {
      expect(error.code).toBe("http_error");
      expect(error.status).toBe(500);
      expect(error.retryable).toBe(true);
      expect(error.message).not.toContain(SECRET_KEY);
      expect(JSON.stringify({ message: error.message, code: error.code })).not.toContain(
        SECRET_KEY,
      );
    }

    const clientError = jsonFetch(400, { error: "bad request" });
    const strict = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl: clientError.fetchImpl,
    });
    await expect(strict.complete(chatRequest)).rejects.toMatchObject({
      code: "http_error",
      status: 400,
      retryable: false,
    });
  });

  it("maps network failures and timeouts to retryable provider errors", async () => {
    const network: FetchLike = async () => {
      throw new Error("socket hang up");
    };
    const provider = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl: network,
    });
    await expect(provider.complete(chatRequest)).rejects.toMatchObject({
      code: "network_error",
      retryable: true,
    });

    const timeout: FetchLike = async () => {
      const error = new Error("timed out");
      error.name = "TimeoutError";
      throw error;
    };
    const slow = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl: timeout,
      timeoutMs: 50,
    });
    await expect(slow.complete(chatRequest)).rejects.toMatchObject({
      code: "timeout",
      retryable: true,
    });
  });

  it("rejects malformed completions and an empty message", async () => {
    const empty = jsonFetch(200, { choices: [{ message: { content: null } }] });
    const provider = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl: empty.fetchImpl,
    });
    await expect(provider.complete(chatRequest)).rejects.toMatchObject({
      code: "invalid_response",
    });

    const notJson: FetchLike = async () =>
      new Response("upstream exploded", { status: 200 });
    const broken = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl: notJson,
    });
    await expect(broken.complete(chatRequest)).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("streams SSE deltas across chunk boundaries and stops at [DONE]", async () => {
    const { calls, fetchImpl } = streamFetch([
      ": keep-alive\n\n",
      'data: {"choices":[{"delta":{"content":"Olá, "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"Marcel',
      'ino!"}}]}\n\n',
      "data: [DONE]\n\n",
      'data: {"choices":[{"delta":{"content":"ignored"}}]}\n\n',
    ]);
    const provider = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl,
    });

    const streamed = await collect(provider.stream(chatRequest));

    expect(streamed).toBe("Olá, Marcelino!");
    expect(calls[0]?.bodyText).toContain('"stream":true');
    expect(calls[0]?.headers.Accept).toBe("text/event-stream");
  });

  it("rejects a malformed SSE payload", async () => {
    const { fetchImpl } = streamFetch(["data: {not-json}\n\n"]);
    const provider = createOpenAiProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: SECRET_KEY,
      model: "test-model",
      fetchImpl,
    });
    await expect(collect(provider.stream(chatRequest))).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("validates its configuration and never echoes the key", () => {
    const bad = (config: { baseUrl: string; apiKey: string; model: string }) =>
      createOpenAiProvider(config);

    for (const config of [
      { baseUrl: "", apiKey: SECRET_KEY, model: "m" },
      { baseUrl: "https://api.example.test/v1", apiKey: " ", model: "m" },
      { baseUrl: "https://api.example.test/v1", apiKey: SECRET_KEY, model: "" },
      { baseUrl: "not a url", apiKey: SECRET_KEY, model: "m" },
      { baseUrl: "ftp://api.example.test/v1", apiKey: SECRET_KEY, model: "m" },
    ]) {
      const error = (() => {
        try {
          bad(config);
          return undefined;
        } catch (caught: unknown) {
          return caught;
        }
      })();
      expect(error).toBeInstanceOf(AiProviderError);
      if (error instanceof AiProviderError) {
        expect(error.code).toBe("invalid_config");
        expect(error.message).not.toContain(SECRET_KEY);
      }
    }
  });
});

describe("provider factory from env", () => {
  it("falls back to deterministic when the key is missing or incomplete", () => {
    expect(createAiProvider({}).name).toBe("deterministic");
    expect(createAiProvider({ AI_API_KEY: "only-key" }).name).toBe("deterministic");
    expect(
      createAiProvider({
        AI_PROVIDER_BASE_URL: "https://api.example.test/v1",
        AI_API_KEY: "key",
      }).name,
    ).toBe("deterministic");
    expect(
      createAiProvider({
        AI_PROVIDER_BASE_URL: "  ",
        AI_API_KEY: "  ",
        AI_MODEL: "",
      }).name,
    ).toBe("deterministic");
  });

  it("builds the OpenAI-compatible adapter when base URL, key and model exist", async () => {
    const { calls, fetchImpl } = jsonFetch(200, {
      choices: [{ message: { content: "ok" } }],
    });
    const provider = createAiProvider(
      {
        AI_PROVIDER_BASE_URL: "https://llm.example.test/v1",
        AI_API_KEY: SECRET_KEY,
        AI_MODEL: "env-model",
      },
      { fetchImpl },
    );

    expect(provider.name).toBe("openai-compatible");
    await provider.complete(chatRequest);
    expect(calls[0]?.url).toBe("https://llm.example.test/v1/chat/completions");
    expect(calls[0]?.bodyText).toContain('"model":"env-model"');
  });

  it("accepts AI_BASE_URL as alias and prefers AI_PROVIDER_BASE_URL", async () => {
    const alias = jsonFetch(200, { choices: [{ message: { content: "ok" } }] });
    const fromAlias = createAiProvider(
      {
        AI_BASE_URL: "https://alias.example.test/v1",
        AI_API_KEY: SECRET_KEY,
        AI_MODEL: "m",
      },
      { fetchImpl: alias.fetchImpl },
    );
    await fromAlias.complete(chatRequest);
    expect(alias.calls[0]?.url).toBe("https://alias.example.test/v1/chat/completions");

    const preferred = jsonFetch(200, { choices: [{ message: { content: "ok" } }] });
    const both = createAiProvider(
      {
        AI_PROVIDER_BASE_URL: "https://primary.example.test/v1",
        AI_BASE_URL: "https://alias.example.test/v1",
        AI_API_KEY: SECRET_KEY,
        AI_MODEL: "m",
      },
      { fetchImpl: preferred.fetchImpl },
    );
    await both.complete(chatRequest);
    expect(preferred.calls[0]?.url).toBe(
      "https://primary.example.test/v1/chat/completions",
    );
  });

  it("reports provider status without ever carrying the secret", () => {
    const configured = getAiProviderStatus({
      AI_PROVIDER_BASE_URL: "https://api.example.test/v1",
      AI_API_KEY: SECRET_KEY,
      AI_MODEL: "env-model",
    });
    expect(configured).toEqual({
      provider: "openai-compatible",
      reason: "configured",
      model: "env-model",
      baseUrlConfigured: true,
    });

    const incomplete = getAiProviderStatus({ AI_API_KEY: SECRET_KEY, AI_MODEL: "m" });
    expect(incomplete).toEqual({
      provider: "deterministic",
      reason: "incomplete_config",
      model: "m",
      baseUrlConfigured: false,
    });

    const missing = getAiProviderStatus({});
    expect(missing.provider).toBe("deterministic");
    expect(missing.reason).toBe("missing_api_key");

    for (const status of [configured, incomplete, missing]) {
      expect(JSON.stringify(status)).not.toContain(SECRET_KEY);
    }
  });
});
