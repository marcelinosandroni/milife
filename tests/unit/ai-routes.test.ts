import { describe, expect, it } from "vitest";
import { loadDayFactsInput, weekCommitmentsOf } from "@/lib/ai/assistant/load";
import { createDeterministicProvider } from "@/lib/ai/deterministic";
import {
  type AiProvider,
  AiProviderError,
  type AiRequest,
  type PersonaOutput,
} from "@/lib/ai/provider";
import { createChatHandler } from "@/lib/ai/routes/chat";
import type { AiRouteContext, AiRouteRepos } from "@/lib/ai/routes/context";
import { createDiagnoseHandler } from "@/lib/ai/routes/diagnose";
import { createReviewAuditHandler, renderAuditText } from "@/lib/ai/routes/review-audit";
import { AI_CHAT_HOURLY_LIMIT, CHAT_MESSAGE_MAX_LENGTH } from "@/lib/ai/routes/schemas";
import type { Habit } from "@/lib/domain/habits";
import type { Idea } from "@/lib/domain/ideas";
import type { CalendarDate, Id } from "@/lib/domain/kernel";
import type { NewAiMessage, AiMessage as PersistedAiMessage } from "@/lib/domain/ports";
import type { Review } from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";

const OWNER = "00000000-0000-4000-8000-000000000001";
const AREA = "00000000-0000-4000-8000-0000000000aa";
/** Sunday 2026-12-20 in America/Sao_Paulo; the ISO week starts Monday 2026-12-14. */
const NOW = new Date("2026-12-20T14:00:00.000Z");
const TODAY = "2026-12-20";
const WEEK_START = "2026-12-14";

const makeTask = (overrides: Partial<Task> & Pick<Task, "title">): Task => {
  const createdAt = overrides.createdAt ?? new Date("2026-12-01T12:00:00.000Z");
  return {
    id: `task-${overrides.title}`,
    ownerId: OWNER,
    notes: null,
    areaId: AREA,
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
};

const makeHabit = (name: string, overrides: Partial<Habit> = {}): Habit => ({
  id: `habit-${name}`,
  ownerId: OWNER,
  name,
  areaId: AREA,
  cadence: "daily",
  targetPerWeek: 7,
  active: true,
  sort: 0,
  ...overrides,
});

const makeIdea = (title: string, status: Idea["status"]): Idea => ({
  id: `idea-${title}`,
  ownerId: OWNER,
  title,
  body: `body ${title}`,
  areaId: AREA,
  kind: "produto",
  status,
  createdAt: new Date("2026-12-10T12:00:00.000Z"),
});

const makeReview = (overrides: Partial<Review> = {}): Review => ({
  id: "review-1",
  ownerId: OWNER,
  weekStart: WEEK_START,
  advances: ["Entregou o orçamento"],
  blockers: "Faltou foco na quarta",
  drops: "Redes sociais",
  nextWeek: "Fechar proposta",
  aiAudit: null,
  status: "draft",
  completedAt: null,
  ...overrides,
});

const personaOutput: PersonaOutput = {
  headline: "11 dias de atraso em 'Atualizar currículo técnico'",
  diagnosis: "Você adiou 4 vezes.",
  evidence: ["11 dias de atraso", "4 adiamentos"],
  action: "Abra a tarefa e faça 25 minutos agora.",
  roast: "O currículo não se atualiza sozinho.",
};

const seedTasks = (): Task[] => [
  makeTask({
    title: "Atualizar currículo técnico",
    status: "pendente",
    priority: "p1",
    dueOn: "2026-12-09",
    postponedCount: 4,
  }),
  makeTask({
    title: "Revisar orçamento",
    status: "concluida",
    priority: "p2",
    dueOn: "2026-12-16",
    completedAt: new Date("2026-12-16T15:00:00.000Z"),
  }),
  makeTask({ title: "Escrever proposta", status: "pendente", dueOn: TODAY }),
];

const seedHabits = (): Habit[] => [makeHabit("Ler"), makeHabit("Treinar")];

const seedHabitLogs = () => [
  { ownerId: OWNER, habitId: "habit-Ler", onDate: TODAY, done: true },
];

interface FakeProviderOptions {
  chunks?: string[];
  completeText?: string;
  failWith?: AiProviderError;
  streamFailAfter?: string;
}

interface FakeProvider extends AiProvider {
  requests: AiRequest[];
}

const createFakeProvider = (options: FakeProviderOptions = {}): FakeProvider => {
  const requests: AiRequest[] = [];
  return {
    name: "fake",
    requests,
    async complete(request) {
      requests.push(request);
      if (options.failWith) throw options.failWith;
      return {
        text: options.completeText ?? JSON.stringify(personaOutput),
        model: "fake-model",
      };
    },
    async *stream(request) {
      requests.push(request);
      if (options.streamFailAfter !== undefined) {
        yield options.streamFailAfter;
        throw (
          options.failWith ??
          new AiProviderError("stream broke", "network_error", undefined, true)
        );
      }
      for (const chunk of options.chunks ?? ["Fala ", "direito."]) yield chunk;
    },
  };
};

interface FakeSeed {
  tasks?: Task[];
  habits?: Habit[];
  habitLogs?: Array<{ ownerId: Id; habitId: Id; onDate: CalendarDate; done: boolean }>;
  ideas?: Idea[];
  review?: Review | null;
  messages?: PersistedAiMessage[];
  streak?: { current: number; longest: number; lastActiveOn: CalendarDate | null };
}

interface FakeState {
  messages: PersistedAiMessage[];
  review: Review | null;
  savedReviews: Review[];
  streakCalls: Id[];
  listMessageLimits: Array<number | undefined>;
  countSinceCalls: Date[];
}

const createFakeRepos = (seed: FakeSeed = {}) => {
  const state: FakeState = {
    messages: [...(seed.messages ?? [])],
    review: seed.review ?? null,
    savedReviews: [],
    streakCalls: [],
    listMessageLimits: [],
    countSinceCalls: [],
  };
  let nextId = 1;
  const streak = seed.streak ?? { current: 5, longest: 9, lastActiveOn: TODAY };

  const repos = {
    tasks: { list: async () => seed.tasks ?? [] },
    ideas: { list: async () => seed.ideas ?? [] },
    content: {
      listHabits: async () => seed.habits ?? [],
      listHabitLogs: async () => seed.habitLogs ?? [],
    },
    reviews: {
      findByWeek: async () => state.review,
      save: async (review: Review) => {
        state.review = review;
        state.savedReviews.push(review);
        return review;
      },
    },
    gamification: {
      getStreak: async (ownerId: Id) => {
        state.streakCalls.push(ownerId);
        return streak;
      },
    },
    ai: {
      listMessages: async (limit?: number) => {
        state.listMessageLimits.push(limit);
        const size = limit ?? 50;
        return state.messages.slice(-size);
      },
      saveMessage: async (message: NewAiMessage) => {
        nextId += 1;
        const saved: PersistedAiMessage = {
          id: `msg-${nextId}`,
          ownerId: message.ownerId,
          role: message.role,
          content: message.content,
          context: message.context ?? null,
          createdAt: new Date(NOW.getTime() + nextId),
        };
        state.messages.push(saved);
        return saved;
      },
      countMessagesSince: async (since: Date) => {
        state.countSinceCalls.push(since);
        return state.messages.filter(
          (item) => item.createdAt.getTime() >= since.getTime(),
        ).length;
      },
    },
  } as unknown as AiRouteRepos;

  return { repos, state };
};

const persisted = (
  role: PersistedAiMessage["role"],
  content: string,
  minutesAgo = 5,
): PersistedAiMessage => ({
  id: `seed-${role}-${minutesAgo}`,
  ownerId: OWNER,
  role,
  content,
  context: null,
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
});

const contextFor = (
  provider: AiProvider,
  repos: AiRouteRepos,
  overrides: Partial<AiRouteContext> = {},
): AiRouteContext => ({ ownerId: OWNER, repos, provider, now: NOW, ...overrides });

const jsonPost = (body: unknown, path = "/api/ai/chat"): Request =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const emptyPost = (path: string): Request =>
  new Request(`http://localhost${path}`, { method: "POST" });

const resolveTo = (context: AiRouteContext | null) => async () => context;

describe("POST /api/ai/chat", () => {
  it("streams the provider text and persists user + assistant in ai_messages", async () => {
    const { repos, state } = createFakeRepos({
      tasks: seedTasks(),
      habits: seedHabits(),
      habitLogs: seedHabitLogs(),
      messages: [persisted("user", "bom dia", 10), persisted("assistant", "bom dia", 9)],
    });
    const provider = createFakeProvider({ chunks: ["Fala ", "direito."] });
    const handler = createChatHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ message: "Fala comigo", locale: "pt-BR" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("x-ai-provider")).toBe("fake");
    expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
    await expect(response.text()).resolves.toBe("Fala direito.");

    expect(state.messages).toHaveLength(4);
    const userRow = state.messages[2];
    const assistantRow = state.messages[3];
    expect(userRow?.role).toBe("user");
    expect(userRow?.content).toBe("Fala comigo");
    expect(userRow?.context).toEqual({ kind: "chat", locale: "pt-BR" });
    expect(assistantRow?.role).toBe("assistant");
    expect(assistantRow?.content).toBe("Fala direito.");
    expect(assistantRow?.context).toEqual({
      kind: "chat",
      locale: "pt-BR",
      provider: "fake",
    });

    expect(provider.requests).toHaveLength(1);
    const request = provider.requests[0];
    expect(request?.responseFormat).toBe("text");
    expect(request?.locale).toBe("pt-BR");
    expect(request?.facts).toMatchObject({
      overdueDays: 11,
      overdueTask: "Atualizar currículo técnico",
      postponedCount: 4,
      priorities: ["Atualizar currículo técnico"],
      completedToday: 0,
      habitsDone: 1,
      habitsTotal: 2,
      streakDays: 5,
    });
    const messages = request?.messages ?? [];
    expect(messages[0]?.role).toBe("system");
    expect(messages[0]?.content).toContain("FACTS:");
    expect(messages.at(-1)).toEqual({ role: "user", content: "Fala comigo" });
    expect(messages.filter((item) => item.role === "user")).toHaveLength(2);
    expect(messages.map((item) => item.content)).toContain("bom dia");
    expect(state.listMessageLimits[0]).toBe(20);
  });

  it("rejects an invalid body with zod field errors and stores nothing", async () => {
    const { repos, state } = createFakeRepos();
    const provider = createFakeProvider();
    const handler = createChatHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const empty = await handler(jsonPost({}));
    expect(empty.status).toBe(400);
    const emptyBody = (await empty.json()) as {
      error: string;
      fields: Record<string, string>;
    };
    expect(emptyBody.error).toBe("invalid_request");
    expect(emptyBody.fields.message).toBeTruthy();

    const tooLong = await handler(
      jsonPost({ message: "x".repeat(CHAT_MESSAGE_MAX_LENGTH + 1) }),
    );
    expect(tooLong.status).toBe(400);

    const badLocale = await handler(jsonPost({ message: "oi", locale: "fr-FR" }));
    expect(badLocale.status).toBe(400);
    const badLocaleBody = (await badLocale.json()) as { fields: Record<string, string> };
    expect(badLocaleBody.fields.locale).toBeTruthy();

    const broken = await handler(
      new Request("http://localhost/api/ai/chat", { method: "POST", body: "{not json" }),
    );
    expect(broken.status).toBe(400);
    expect(((await broken.json()) as { error: string }).error).toBe("invalid_json");

    expect(state.messages).toHaveLength(0);
    expect(provider.requests).toHaveLength(0);
  });

  it("returns 401 without a session", async () => {
    const provider = createFakeProvider();
    const handler = createChatHandler({ resolveContext: resolveTo(null) });

    const response = await handler(jsonPost({ message: "oi" }));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
    expect(provider.requests).toHaveLength(0);
  });

  it("enforces the hourly limit of 20 messages per owner", async () => {
    const messages = Array.from({ length: AI_CHAT_HOURLY_LIMIT }, (_, index) =>
      persisted("user", `msg ${index}`, 1),
    );
    const { repos, state } = createFakeRepos({ messages });
    const provider = createFakeProvider();
    const handler = createChatHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ message: "mais uma" }));

    expect(response.status).toBe(429);
    const body = (await response.json()) as {
      error: string;
      limit: number;
      windowMinutes: number;
      used: number;
    };
    expect(body).toEqual({
      error: "rate_limited",
      limit: 20,
      windowMinutes: 60,
      used: 20,
    });
    expect(provider.requests).toHaveLength(0);
    expect(state.messages).toHaveLength(AI_CHAT_HOURLY_LIMIT);
    expect(state.countSinceCalls[0]?.getTime()).toBe(NOW.getTime() - 60 * 60 * 1000);
  });

  it("ignores messages older than one hour for the rate limit", async () => {
    const messages = Array.from({ length: AI_CHAT_HOURLY_LIMIT }, (_, index) =>
      persisted("user", `old ${index}`, 90),
    );
    const { repos } = createFakeRepos({ messages });
    const provider = createFakeProvider({ chunks: ["ok"] });
    const handler = createChatHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ message: "nova" }));
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("ok");
  });

  it("keeps the user message when the provider stream fails", async () => {
    const { repos, state } = createFakeRepos({ tasks: seedTasks() });
    const provider = createFakeProvider({
      streamFailAfter: "primeiro pedaço",
      failWith: new AiProviderError("upstream down", "http_error", 500, true),
    });
    const handler = createChatHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ message: "e agora?" }));
    expect(response.status).toBe(200);
    await expect(response.text()).rejects.toThrow();
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.role).toBe("user");
    expect(state.messages[0]?.content).toBe("e agora?");
  });

  it("works offline with the deterministic provider as fallback", async () => {
    const { repos, state } = createFakeRepos({
      tasks: seedTasks(),
      habits: seedHabits(),
      habitLogs: seedHabitLogs(),
    });
    const provider = createDeterministicProvider();
    const handler = createChatHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ message: "como está meu dia?" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-ai-provider")).toBe("deterministic");
    const text = await response.text();
    expect(text).toContain("11 dias de atraso");
    expect(text).toContain("Ação:");
    expect(state.messages).toHaveLength(2);
    expect(state.messages[1]?.content).toBe(text);
    expect(state.messages[1]?.role).toBe("assistant");
  });
});

describe("POST /api/ai/diagnose", () => {
  it("answers with the provider using real day facts and returns zod-validated output", async () => {
    const { repos } = createFakeRepos({
      tasks: seedTasks(),
      habits: seedHabits(),
      habitLogs: seedHabitLogs(),
    });
    const provider = createFakeProvider();
    const handler = createDiagnoseHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ locale: "pt-BR" }, "/api/ai/diagnose"));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-ai-provider")).toBe("fake");
    const body = (await response.json()) as {
      task: string;
      locale: string;
      provider: string;
      model?: string;
      facts: Record<string, unknown>;
      output: PersonaOutput;
    };
    expect(body.task).toBe("diagnose_day");
    expect(body.locale).toBe("pt-BR");
    expect(body.provider).toBe("fake");
    expect(body.model).toBe("fake-model");
    expect(body.output).toEqual(personaOutput);
    expect(body.facts.overdueDays).toBe(11);
    expect(body.facts.habitsDone).toBe(1);
    expect(body.facts.habitsTotal).toBe(2);

    const request = provider.requests[0];
    expect(request?.responseFormat).toBe("json");
    const prompt = request?.messages[1]?.content ?? "";
    expect(prompt).toContain("TASK: diagnose_day");
    expect(prompt).toContain("Atualizar currículo técnico");
  });

  it("defaults to pt-BR and accepts an empty body", async () => {
    const { repos } = createFakeRepos({ tasks: seedTasks() });
    const provider = createFakeProvider();
    const handler = createDiagnoseHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(emptyPost("/api/ai/diagnose"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { locale: string; task: string };
    expect(body.task).toBe("diagnose_day");
    expect(body.locale).toBe("pt-BR");
  });

  it("rejects an unknown locale with 400", async () => {
    const { repos } = createFakeRepos();
    const provider = createFakeProvider();
    const handler = createDiagnoseHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(jsonPost({ locale: "de-DE" }, "/api/ai/diagnose"));
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: string;
      fields: Record<string, string>;
    };
    expect(body.error).toBe("invalid_request");
    expect(body.fields.locale).toBeTruthy();
    expect(provider.requests).toHaveLength(0);
  });

  it("maps a non-JSON persona answer to 502 provider_invalid_response", async () => {
    const { repos } = createFakeRepos({ tasks: seedTasks() });
    const provider = createFakeProvider({ completeText: "só texto, sem json" });
    const handler = createDiagnoseHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(emptyPost("/api/ai/diagnose"));
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "provider_invalid_response",
    });
  });

  it("maps provider errors to safe statuses without leaking messages", async () => {
    const { repos } = createFakeRepos({ tasks: seedTasks() });
    const timeout = createDiagnoseHandler({
      resolveContext: resolveTo(
        contextFor(
          createFakeProvider({
            failWith: new AiProviderError("secret upstream", "timeout"),
          }),
          repos,
        ),
      ),
    });
    const timeoutResponse = await timeout(emptyPost("/api/ai/diagnose"));
    expect(timeoutResponse.status).toBe(504);
    const timeoutBody = (await timeoutResponse.json()) as { error: string };
    expect(timeoutBody).toEqual({ error: "provider_timeout" });

    const httpError = createDiagnoseHandler({
      resolveContext: resolveTo(
        contextFor(
          createFakeProvider({
            failWith: new AiProviderError("secret upstream", "http_error", 500, true),
          }),
          repos,
        ),
      ),
    });
    const httpResponse = await httpError(emptyPost("/api/ai/diagnose"));
    expect(httpResponse.status).toBe(502);
    await expect(httpResponse.json()).resolves.toEqual({ error: "provider_error" });
  });
});

describe("POST /api/ai/review-audit", () => {
  it("audits the weekly review, returns facts and persists ai_audit on a draft", async () => {
    const review = makeReview();
    const { repos, state } = createFakeRepos({
      tasks: seedTasks(),
      habits: seedHabits(),
      habitLogs: seedHabitLogs(),
      ideas: [makeIdea("Curso de espanhol", "incubating"), makeIdea("Blog", "promoted")],
      review,
    });
    const provider = createFakeProvider();
    const handler = createReviewAuditHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(emptyPost("/api/ai/review-audit"));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-ai-audit-persisted")).toBe("true");
    const body = (await response.json()) as {
      task: string;
      weekStart?: string;
      facts: Record<string, unknown>;
      output: PersonaOutput;
    };
    expect(body.task).toBe("audit_week");
    expect(body.facts.weekStart).toBe(WEEK_START);
    expect(body.facts.blockers).toBe("Faltou foco na quarta");
    expect(body.facts.delivered).toContain("Entregou o orçamento");
    expect(body.facts.delivered).toContain("Revisar orçamento");

    expect(state.savedReviews).toHaveLength(1);
    expect(state.review?.aiAudit).toBe(renderAuditText(personaOutput));
    expect(state.review?.aiAudit).toContain("Abra a tarefa e faça 25 minutos agora.");
    expect(state.review?.advances).toEqual(review.advances);

    const prompt = provider.requests[0]?.messages[1]?.content ?? "";
    expect(prompt).toContain("TASK: audit_week");
  });

  it("accepts an explicit Monday weekStart and rejects a non-Monday", async () => {
    const { repos } = createFakeRepos({ review: makeReview() });
    const provider = createFakeProvider();
    const handler = createReviewAuditHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const ok = await handler(jsonPost({ weekStart: WEEK_START }, "/api/ai/review-audit"));
    expect(ok.status).toBe(200);

    const bad = await handler(
      jsonPost({ weekStart: "2026-12-15" }, "/api/ai/review-audit"),
    );
    expect(bad.status).toBe(400);
    const body = (await bad.json()) as { error: string; fields: Record<string, string> };
    expect(body.error).toBe("invalid_request");
    expect(body.fields.weekStart).toBeTruthy();
  });

  it("does not persist when the review is already done", async () => {
    const { repos, state } = createFakeRepos({
      review: makeReview({
        status: "done",
        completedAt: new Date("2026-12-20T12:00:00.000Z"),
      }),
      tasks: seedTasks(),
    });
    const provider = createFakeProvider();
    const handler = createReviewAuditHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(emptyPost("/api/ai/review-audit"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-ai-audit-persisted")).toBe("false");
    expect(state.savedReviews).toHaveLength(0);
    expect(state.review?.aiAudit).toBeNull();
  });

  it("returns the audit even when no review exists for the week", async () => {
    const { repos, state } = createFakeRepos({ tasks: seedTasks(), review: null });
    const provider = createFakeProvider();
    const handler = createReviewAuditHandler({
      resolveContext: resolveTo(contextFor(provider, repos)),
    });

    const response = await handler(emptyPost("/api/ai/review-audit"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-ai-audit-persisted")).toBe("false");
    const body = (await response.json()) as { task: string };
    expect(body.task).toBe("audit_week");
    expect(state.savedReviews).toHaveLength(0);
  });
});

describe("assistant fact loaders", () => {
  it("scopes week commitments to priority tasks due or completed in the week", () => {
    const weekStart = WEEK_START;
    const tasks = [
      ...seedTasks(),
      makeTask({
        title: "Tarefa antiga",
        priority: "p2",
        dueOn: "2026-12-09",
        status: "concluida",
        completedAt: new Date("2026-12-10T12:00:00.000Z"),
      }),
      makeTask({
        title: "Concluída sem prazo",
        priority: "p3",
        status: "concluida",
        completedAt: new Date("2026-12-18T12:00:00.000Z"),
      }),
    ];

    const commitments = weekCommitmentsOf(tasks, weekStart);

    expect(commitments).toHaveLength(2);
    expect(commitments.map((item) => item.priority).sort()).toEqual(["p2", "p3"]);
  });

  it("loads day facts input from repositories with the owner streak", async () => {
    const { repos, state } = createFakeRepos({
      tasks: seedTasks(),
      habits: seedHabits(),
      habitLogs: seedHabitLogs(),
    });

    const input = await loadDayFactsInput(repos, { ownerId: OWNER, now: NOW });

    expect(input.today).toBe(TODAY);
    expect(input.streakDays).toBe(5);
    expect(input.habits).toEqual([{ done: true }, { done: false }]);
    expect(input.weekCommitments).toHaveLength(1);
    expect(state.streakCalls).toEqual([OWNER]);
  });
});
