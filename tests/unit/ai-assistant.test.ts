import { describe, expect, it } from "vitest";

import type { AiProvider, AiRequest, TaskFact } from "@/lib/ai";
import { AiProviderError } from "@/lib/ai";
import {
  AssistantResponseSchema,
  AuditWeekResponseSchema,
  auditWeek,
  CritiqueTasksResponseSchema,
  collectDayFacts,
  collectTaskListFacts,
  collectWeekFacts,
  critiqueTasks,
  type DayFactsInput,
  DiagnoseDayResponseSchema,
  diagnoseDay,
  type TaskListFactsInput,
  type WeekFactsInput,
} from "@/lib/ai/assistant";
import type { Task } from "@/lib/domain/tasks";

const OWNER = "00000000-0000-4000-8000-000000000001";

const makeTask = (overrides: Partial<Task> & Pick<Task, "title">): Task => {
  const createdAt = overrides.createdAt ?? new Date("2026-12-19T12:00:00Z");
  return {
    id: `task-${overrides.title}`,
    ownerId: OWNER,
    notes: null,
    areaId: null,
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

const fakeProvider = (text: string): { provider: AiProvider; requests: AiRequest[] } => {
  const requests: AiRequest[] = [];
  const provider: AiProvider = {
    name: "fake",
    async complete(request) {
      requests.push(request);
      return { text, model: "fake-model" };
    },
    async *stream() {
      yield "";
    },
  };
  return { provider, requests };
};

const numbersIn = (text: string): string[] => text.match(/\d+/g) ?? [];

const expectNumbersFromFacts = (texts: readonly string[], facts: unknown): void => {
  const factNumbers = new Set(numbersIn(JSON.stringify(facts)));
  for (const text of texts) {
    for (const value of numbersIn(text)) {
      expect(factNumbers.has(value)).toBe(true);
    }
  }
};

const dayInput: DayFactsInput = {
  today: "2026-12-20",
  tasks: [
    makeTask({
      title: "Atualizar currículo técnico",
      priority: "p1",
      status: "foco",
      dueOn: "2026-12-09",
    }),
    makeTask({
      title: "Revisar orçamento",
      priority: "p2",
      status: "adiada",
      postponedCount: 4,
    }),
    makeTask({ title: "Publicar post técnico", priority: "p3", status: "foco" }),
    makeTask({ title: "Enviar proposta", priority: "p1", status: "foco" }),
    makeTask({
      title: "Fechar relatório",
      status: "concluida",
      completedAt: new Date("2026-12-20T15:00:00Z"),
    }),
    makeTask({
      title: "Responder e-mails",
      status: "concluida",
      completedAt: new Date("2026-12-20T18:00:00Z"),
    }),
    makeTask({
      title: "Tarefa de ontem",
      status: "concluida",
      completedAt: new Date("2026-12-19T15:00:00Z"),
    }),
  ],
  habits: [{ done: true }, { done: true }, { done: true }, { done: false }],
  streakDays: 11,
  weekCommitments: Array.from({ length: 19 }, (_, index) => ({
    status: index < 16 ? ("concluida" as const) : ("pendente" as const),
    priority: "p1" as const,
    postponedCount: 0,
  })),
};

const listInput: TaskListFactsInput = {
  today: "2026-12-20",
  tasks: [
    makeTask({
      title: "Entregar proposta comercial",
      priority: "p1",
      status: "foco",
      createdAt: new Date("2026-12-19T12:00:00Z"),
    }),
    makeTask({
      title: "Atualizar portfólio",
      status: "adiada",
      postponedCount: 4,
      createdAt: new Date("2026-11-30T12:00:00Z"),
    }),
    makeTask({
      title: "Revisar orçamento",
      status: "pendente",
      postponedCount: 3,
      createdAt: new Date("2026-12-18T12:00:00Z"),
    }),
    makeTask({
      title: "Ler artigo de arquitetura",
      status: "backlog",
      createdAt: new Date("2026-11-20T12:00:00Z"),
    }),
    makeTask({
      title: "Planejar viagem",
      priority: "p2",
      status: "foco",
      createdAt: new Date("2026-12-20T12:00:00Z"),
    }),
    makeTask({
      title: "Pagar conta de luz",
      status: "concluida",
      completedAt: new Date("2026-12-18T15:00:00Z"),
    }),
  ],
};

const weekInput: WeekFactsInput = {
  weekStart: "2026-12-14",
  today: "2026-12-20",
  tasks: [
    makeTask({
      title: "Publicar plano Q1",
      priority: "p1",
      status: "concluida",
      areaId: "area-carreira",
      dueOn: "2026-12-16",
      completedAt: new Date("2026-12-15T15:00:00Z"),
    }),
    makeTask({
      title: "Fechar orçamento",
      priority: "p1",
      status: "concluida",
      areaId: "area-financas",
      dueOn: "2026-12-17",
      completedAt: new Date("2026-12-16T15:00:00Z"),
      postponedCount: 4,
    }),
    makeTask({
      title: "Revisar currículo",
      priority: "p1",
      status: "concluida",
      areaId: "area-carreira",
      dueOn: "2026-12-18",
      completedAt: new Date("2026-12-17T15:00:00Z"),
      postponedCount: 2,
    }),
    makeTask({
      title: "Montar portfólio",
      priority: "p1",
      status: "pendente",
      dueOn: "2026-12-18",
    }),
    makeTask({
      title: "Preparar entrevista",
      priority: "p1",
      status: "pendente",
      dueOn: "2026-12-19",
    }),
  ],
  review: {
    advances: ["Comentei sobre a semana"],
    blockers: "Falta de foco à tarde",
    drops: "Curso de Rust",
    nextWeek: "Publicar portfólio",
  },
  ideas: Array.from({ length: 9 }, (_, index) => ({
    status: index < 2 ? ("promoted" as const) : ("incubating" as const),
  })),
  focusEntries: [
    { onDate: "2026-12-15", minutes: 500 },
    { onDate: "2026-12-16", minutes: 360 },
  ],
  weekCommitments: Array.from({ length: 19 }, (_, index) => ({
    status: index < 16 ? ("concluida" as const) : ("pendente" as const),
    priority: "p1" as const,
    postponedCount: 0,
  })),
  habits: [{ done: true }, { done: true }, { done: true }, { done: false }],
  areaWeights: [
    { areaId: "area-carreira", weight: 34 },
    { areaId: "area-financas", weight: 34 },
    { areaId: "area-outras", weight: 32 },
  ],
  streakDays: 11,
};

describe("assistant facts collectors", () => {
  it("collects day facts with domain numbers only", () => {
    const facts = collectDayFacts(dayInput);

    expect(facts.overdueDays).toBe(11);
    expect(facts.overdueTask).toBe("Atualizar currículo técnico");
    expect(facts.postponedCount).toBe(4);
    expect(facts.postponedTask).toBe("Revisar orçamento");
    expect(facts.priorities).toEqual([
      "Atualizar currículo técnico",
      "Enviar proposta",
      "Revisar orçamento",
    ]);
    expect(facts.completedToday).toBe(2);
    expect(facts.habitsDone).toBe(3);
    expect(facts.habitsTotal).toBe(4);
    expect(facts.streakDays).toBe(11);
    expect(facts.consistencyPct).toBe(84);
  });

  it("collects task list facts: stalled, postponed and ages", () => {
    const facts = collectTaskListFacts(listInput);

    expect(facts.totalTasks).toBe(6);
    expect(facts.openTasks).toBe(5);
    expect(facts.completedTasks).toBe(1);
    expect(facts.stalledCount).toBe(3);
    expect(facts.stalledTasks).toEqual([
      "Atualizar portfólio",
      "Ler artigo de arquitetura",
      "Revisar orçamento",
    ]);
    expect(facts.postponedTotal).toBe(7);
    expect(facts.overdueCount).toBe(0);

    const rows: TaskFact[] = facts.tasks ?? [];
    expect(rows).toHaveLength(6);
    expect(rows.find((row) => row.title === "Atualizar portfólio")).toMatchObject({
      status: "adiada",
      postponed: 4,
      ageDays: 20,
    });
  });

  it("collects week facts: review, deliverables, plan and metrics", () => {
    const facts = collectWeekFacts(weekInput);

    expect(facts.weekStart).toBe("2026-12-14");
    expect(facts.delivered).toEqual([
      "Publicar plano Q1",
      "Fechar orçamento",
      "Revisar currículo",
      "Comentei sobre a semana",
    ]);
    expect(facts.planned).toBe(5);
    expect(facts.done).toBe(3);
    expect(facts.blockers).toBe("Falta de foco à tarde");
    expect(facts.dropped).toBe("Curso de Rust");
    expect(facts.nextWeek).toBe("Publicar portfólio");
    expect(facts.streakDays).toBe(11);
    expect(facts.metrics).toEqual({
      procrastination: "2,0x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
    expect(facts.consistencyPct).toBe(84);
  });

  it("omits missing data instead of inventing it", () => {
    const week = collectWeekFacts({
      weekStart: "2026-12-14",
      today: "2026-12-20",
      tasks: [],
    });

    expect(week.delivered).toEqual([]);
    expect(week.blockers).toBeUndefined();
    expect(week.planned).toBeUndefined();
    expect(week.done).toBeUndefined();
    expect(week.nextWeek).toBeUndefined();
  });
});

describe("assistant services with the offline deterministic provider", () => {
  it("turns day facts into a pt-BR diagnosis with the domain numbers", async () => {
    const response = await diagnoseDay(dayInput);

    expect(response.task).toBe("diagnose_day");
    expect(response.locale).toBe("pt-BR");
    expect(response.provider).toBe("deterministic");
    expect(response.model).toBe("deterministic-offline");
    expect(response.output.headline).toBe(
      '11 dias de atraso em "Atualizar currículo técnico"',
    );
    expect(response.output.diagnosis).toContain(
      '11 dias de atraso em "Atualizar currículo técnico"',
    );
    expect(response.output.diagnosis).toContain('Você adiou "Revisar orçamento" 4 vezes');
    expect(response.output.diagnosis).toContain("2 concluída(s) hoje");
    expect(response.output.diagnosis).toContain("Hábitos em 3/4");
    expect(response.output.diagnosis).toContain("Streak de 11 dias");
    expect(response.output.diagnosis).toContain("Consistência em 84%");
    expect(response.output.evidence).toContain(
      "Prioridades de hoje: Atualizar currículo técnico, Enviar proposta, Revisar orçamento",
    );
    expect(response.output.evidence).toContain("Hábitos: 3/4");
    expect(response.output.evidence).toContain("Consistência: 84%");

    expectNumbersFromFacts(
      [response.output.headline, ...response.output.evidence],
      response.facts,
    );
  });

  it("turns day facts into an en-US diagnosis when locale is en-US", async () => {
    const response = await diagnoseDay(dayInput, { locale: "en-US" });

    expect(response.locale).toBe("en-US");
    expect(response.output.headline).toBe(
      '11 days overdue on "Atualizar currículo técnico"',
    );
    expect(response.output.diagnosis).toContain("11 days overdue");
    expect(response.output.diagnosis).toContain(
      'You postponed "Revisar orçamento" 4 times',
    );
    expect(response.output.diagnosis).toContain("Habits at 3/4");
    expect(response.output.diagnosis).toContain("Consistency at 84%");

    expectNumbersFromFacts(
      [response.output.headline, ...response.output.evidence],
      response.facts,
    );
  });

  it("turns task list facts into a pt-BR critique citing titles and counts", async () => {
    const response = await critiqueTasks(listInput);

    expect(response.task).toBe("critique_tasks");
    expect(response.output.headline).toBe("6 tarefas, 2 adiadas 3x ou mais");
    expect(response.output.diagnosis).toContain("2 tarefa(s) adiada(s) 3 vezes ou mais");
    expect(response.output.evidence).toContain("6 tarefas na lista");
    expect(response.output.evidence).toContain("2 adiadas 3x ou mais");
    expect(response.output.evidence).toContain("1 no backlog");
    expect(response.output.evidence).toContain(
      '"Atualizar portfólio": adiada 4x, 20 dias de idade',
    );
    expect(response.output.evidence).toContain(
      '"Revisar orçamento": adiada 3x, 2 dias de idade',
    );
    expect(response.output.diagnosis).toContain("Atualizar portfólio");
  });

  it("turns week facts into a pt-BR review audit with plan, blockers and metrics", async () => {
    const response = await auditWeek(weekInput);

    expect(response.task).toBe("audit_week");
    expect(response.output.headline).toBe("3/5 entregues na semana");
    expect(response.output.diagnosis).toContain(
      "Ficaram 2 de 5 itens planejados pelo caminho (3 entregues).",
    );
    expect(response.output.diagnosis).toContain(
      "Trava declarada: Falta de foco à tarde.",
    );
    expect(response.output.diagnosis).toContain("Você largou: Curso de Rust.");
    expect(response.output.diagnosis).toContain("Próxima semana: Publicar portfólio.");
    expect(response.output.evidence).toContain("Semana de 2026-12-14");
    expect(response.output.evidence).toContain("3/5 entregues");
    expect(response.output.evidence).toContain("Entrega: Publicar plano Q1");
    expect(response.output.evidence).toContain("Entrega: Fechar orçamento");
    expect(response.output.evidence).toContain("Entrega: Revisar currículo");
    expect(response.facts.metrics).toEqual({
      procrastination: "2,0x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
  });

  it('says "sem dados"/"no data" when the review has no facts to audit', async () => {
    const empty: WeekFactsInput = {
      weekStart: "2026-12-14",
      today: "2026-12-20",
      tasks: [],
    };

    const pt = await auditWeek(empty);
    const en = await auditWeek(empty, { locale: "en-US" });

    expect(pt.output.headline).toBe("Sem dados");
    expect(en.output.headline).toBe("No data");
  });
});

describe("assistant zod contract and fake provider", () => {
  it("validates a pt-BR persona answer against the schema and sends FACTS to the provider", async () => {
    const text = JSON.stringify({
      headline: '11 dias de atraso em "Atualizar currículo técnico"',
      diagnosis: 'Você adiou "Revisar orçamento" 4 vezes. Consistência em 84%.',
      evidence: ["Hábitos: 3/4", "Streak: 11 dias"],
      action: 'Conclua "Atualizar currículo técnico" em 25 minutos.',
      roast: "A tarefa não vai se concluir por osmose.",
    });
    const { provider, requests } = fakeProvider(text);

    const response = await diagnoseDay(dayInput, { provider });

    expect(response).toMatchObject({
      task: "diagnose_day",
      locale: "pt-BR",
      provider: "fake",
      model: "fake-model",
    });
    expect(response.output.headline).toBe(
      '11 dias de atraso em "Atualizar currículo técnico"',
    );
    expect(response.output.evidence).toEqual(["Hábitos: 3/4", "Streak: 11 dias"]);
    expect(response.output.roast).toBe("A tarefa não vai se concluir por osmose.");
    expect(response.facts.overdueDays).toBe(11);
    expect(DiagnoseDayResponseSchema.parse(response)).toEqual(response);
    expect(AssistantResponseSchema.parse(response)).toEqual(response);

    expect(requests).toHaveLength(1);
    const request = requests[0];
    expect(request?.task).toBe("diagnose_day");
    expect(request?.locale).toBe("pt-BR");
    expect(request?.responseFormat).toBe("json");
    expect(request?.facts).toEqual(response.facts);

    const system = request?.messages.find((message) => message.role === "system");
    const user = request?.messages.find((message) => message.role === "user");
    expect(system?.content).toContain("Sincero & sem filtro");
    expect(system?.content).toContain("Nunca invente número");
    expect(user?.content).toContain("FACTS:");
    expect(user?.content).toContain('"overdueDays": 11');
    expect(user?.content).toContain('"consistencyPct": 84');
  });

  it("validates an en-US persona answer against the schema", async () => {
    const text = JSON.stringify({
      headline: "6 tasks, 2 postponed 3x or more",
      diagnosis: 'Cut "Atualizar portfólio". Archive "Ler artigo de arquitetura".',
      evidence: ["6 tasks on the list", "2 postponed 3x or more"],
      action: 'Start with "Entregar proposta comercial": 25 minutes now.',
    });
    const { provider, requests } = fakeProvider(text);

    const response = await critiqueTasks(listInput, { provider, locale: "en-US" });

    expect(response.task).toBe("critique_tasks");
    expect(response.locale).toBe("en-US");
    expect(response.provider).toBe("fake");
    expect(response.output.headline).toBe("6 tasks, 2 postponed 3x or more");
    expect(response.output.roast).toBeUndefined();
    expect(CritiqueTasksResponseSchema.parse(response)).toEqual(response);
    expect(AssistantResponseSchema.parse(response)).toEqual(response);

    const system = requests[0]?.messages.find((message) => message.role === "system");
    const user = requests[0]?.messages.find((message) => message.role === "user");
    expect(system?.content).toContain("Sincere & unfiltered");
    expect(system?.content).toContain("Never invent a number");
    expect(user?.content).toContain("FACTS:");
    expect(user?.content).toContain('"stalledCount": 3');
  });

  it("accepts a fenced JSON answer from the provider for audit_week", async () => {
    const output = {
      headline: "3/5 entregues na semana",
      diagnosis: "Ficaram 2 de 5 itens planejados pelo caminho (3 entregues).",
      evidence: ["3/5 entregues"],
      action: "Reserve 25 minutos para destravar a trava.",
    };
    const { provider } = fakeProvider(`\`\`\`json\n${JSON.stringify(output)}\n\`\`\``);

    const response = await auditWeek(weekInput, { provider });

    expect(response.task).toBe("audit_week");
    expect(response.output).toEqual(output);
    expect(AuditWeekResponseSchema.parse(response)).toEqual(response);
  });

  it("rejects provider answers that are not JSON or violate the zod schema", async () => {
    const notJson = fakeProvider("not json at all");
    await expect(diagnoseDay(dayInput, { provider: notJson.provider })).rejects.toThrow(
      AiProviderError,
    );
    await expect(
      diagnoseDay(dayInput, { provider: notJson.provider }),
    ).rejects.toMatchObject({ code: "invalid_json" });

    const missingAction = fakeProvider(
      JSON.stringify({ headline: "x", diagnosis: "y", evidence: [] }),
    );
    await expect(
      diagnoseDay(dayInput, { provider: missingAction.provider }),
    ).rejects.toMatchObject({ code: "invalid_response" });

    const wrongEvidence = fakeProvider(
      JSON.stringify({
        headline: "x",
        diagnosis: "y",
        evidence: "not an array",
        action: "z",
      }),
    );
    await expect(
      critiqueTasks(listInput, { provider: wrongEvidence.provider }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("validates every response schema in pt-BR and en-US", () => {
    const output = {
      headline: "Headline",
      diagnosis: "Diagnosis",
      evidence: ["Evidence"],
      action: "Action",
    };
    const facts = { overdueDays: 11 };

    const rows = [
      ["diagnose_day", DiagnoseDayResponseSchema],
      ["critique_tasks", CritiqueTasksResponseSchema],
      ["audit_week", AuditWeekResponseSchema],
    ] as const;

    for (const [task, schema] of rows) {
      for (const locale of ["pt-BR", "en-US"] as const) {
        const valid = { task, locale, provider: "fake", facts, output };
        expect(schema.safeParse(valid).success).toBe(true);
        expect(AssistantResponseSchema.safeParse(valid).success).toBe(true);
        expect(schema.safeParse({ ...valid, locale: "es-ES" }).success).toBe(false);
        expect(
          schema.safeParse({ ...valid, output: { ...output, action: "" } }).success,
        ).toBe(false);
        expect(
          schema.safeParse({ ...valid, output: { ...output, evidence: [""] } }).success,
        ).toBe(false);
        expect(
          schema.safeParse({
            ...valid,
            task: task === "audit_week" ? "diagnose_day" : "audit_week",
          }).success,
        ).toBe(false);
      }
    }
  });
});
