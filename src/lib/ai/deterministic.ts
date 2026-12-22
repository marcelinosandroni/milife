import type {
  AiLocale,
  AiProvider,
  AiRequest,
  AiResult,
  AiTask,
  PersonaFacts,
  PersonaOutput,
  TaskFact,
} from "./provider";

const MODEL = "deterministic-offline";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const asText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const asTextList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const items: string[] = [];
  for (const item of value) {
    const text = asText(item);
    if (text) items.push(text);
  }
  return items;
};

/** Reads task rows defensively: malformed entries are dropped, not guessed. */
const asTaskList = (value: unknown): TaskFact[] => {
  if (!Array.isArray(value)) return [];
  const tasks: TaskFact[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const title = asText(item.title);
    if (!title) continue;
    tasks.push({
      title,
      status: asText(item.status),
      postponed: asNumber(item.postponed),
      ageDays: asNumber(item.ageDays),
      area: asText(item.area),
      energy: asText(item.energy),
    });
  }
  return tasks;
};

const pickTask = (
  candidates: Array<TaskFact | undefined>,
  fallback: TaskFact,
): TaskFact =>
  candidates.find((task): task is TaskFact => task !== undefined) ?? fallback;

const truncate = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 3)}...` : text;

const taskLabel: Record<AiLocale, Record<AiTask, string>> = {
  "pt-BR": {
    diagnose_day: "diagnosticar o dia",
    critique_tasks: "criticar a lista",
    audit_week: "auditar a revisão semanal",
  },
  "en-US": {
    diagnose_day: "diagnose the day",
    critique_tasks: "critique the task list",
    audit_week: "audit the weekly review",
  },
};

const noData = (locale: AiLocale, task: AiTask): PersonaOutput => {
  if (locale === "pt-BR") {
    const action =
      task === "critique_tasks"
        ? "Capture ou conclua uma tarefa para eu ter o que criticar."
        : task === "audit_week"
          ? "Preencha a revisão da semana antes de pedir auditoria."
          : "Registre uma tarefa ou hábito hoje para eu ter o que diagnosticar.";
    return {
      headline: "Sem dados",
      diagnosis: `Sem dados suficientes para ${taskLabel[locale][task]}. Não vou inventar nada.`,
      evidence: [],
      action,
    };
  }
  const action =
    task === "critique_tasks"
      ? "Capture or finish a task so I have something to critique."
      : task === "audit_week"
        ? "Fill in the weekly review before asking for an audit."
        : "Log a task or habit today so I have something to diagnose.";
  return {
    headline: "No data",
    diagnosis: `No data to ${taskLabel[locale][task]}. I will not make anything up.`,
    evidence: [],
    action,
  };
};

const diagnoseDay = (facts: PersonaFacts, locale: AiLocale): PersonaOutput => {
  const pt = locale === "pt-BR";
  const overdueDays = asNumber(facts.overdueDays);
  const overdueTask = asText(facts.overdueTask);
  const postponedCount = asNumber(facts.postponedCount);
  const postponedTask = asText(facts.postponedTask);
  const priorities = asTextList(facts.priorities);
  const completedToday = asNumber(facts.completedToday);
  const habitsDone = asNumber(facts.habitsDone);
  const habitsTotal = asNumber(facts.habitsTotal);
  const streakDays = asNumber(facts.streakDays);
  const consistencyPct = asNumber(facts.consistencyPct);

  const hasAny =
    [
      overdueDays,
      postponedCount,
      completedToday,
      habitsDone,
      habitsTotal,
      streakDays,
      consistencyPct,
    ].some((value) => value !== undefined) || priorities.length > 0;
  if (!hasAny) return noData(locale, "diagnose_day");

  const evidence: string[] = [];
  const sentences: string[] = [];

  if (overdueDays !== undefined) {
    evidence.push(
      pt
        ? overdueTask
          ? `${overdueDays} dias de atraso em "${overdueTask}"`
          : `${overdueDays} dias de atraso`
        : overdueTask
          ? `${overdueDays} days overdue: "${overdueTask}"`
          : `${overdueDays} days overdue`,
    );
    if (overdueDays > 0) {
      sentences.push(
        pt
          ? overdueTask
            ? `${overdueDays} dias de atraso em "${overdueTask}". Isso não vai se resolver sozinho.`
            : `${overdueDays} dias de atraso na sua fila. Isso não vai se resolver sozinho.`
          : overdueTask
            ? `${overdueDays} days overdue on "${overdueTask}". It will not fix itself.`
            : `${overdueDays} days overdue in your queue. It will not fix itself.`,
      );
    }
  }

  if (postponedCount !== undefined) {
    evidence.push(
      pt
        ? postponedTask
          ? `"${postponedTask}" adiada ${postponedCount}x`
          : `${postponedCount} adiamentos`
        : postponedTask
          ? `"${postponedTask}" postponed ${postponedCount}x`
          : `${postponedCount} postponements`,
    );
    if (postponedCount > 0) {
      const heavy = postponedCount >= 3;
      sentences.push(
        pt
          ? heavy
            ? postponedTask
              ? `Você adiou "${postponedTask}" ${postponedCount} vezes. Isso não é falta de tempo, é falta de decisão — faz ou arquiva.`
              : `Você adiou itens ${postponedCount} vezes. Isso não é falta de tempo, é falta de decisão — faz ou arquiva.`
            : postponedTask
              ? `"${postponedTask}" já foi adiada ${postponedCount}x. O adiamento está virando hábito.`
              : `A lista já acumula ${postponedCount} adiamentos. O adiamento está virando hábito.`
          : heavy
            ? postponedTask
              ? `You postponed "${postponedTask}" ${postponedCount} times. That is not a lack of time, it is a lack of decision — do it or archive it.`
              : `You postponed items ${postponedCount} times. That is not a lack of time, it is a lack of decision — do it or archive it.`
            : postponedTask
              ? `"${postponedTask}" has been postponed ${postponedCount}x. Postponing is becoming a habit.`
              : `The list already stacks ${postponedCount} postponements. Postponing is becoming a habit.`,
      );
    }
  }

  if (priorities.length > 0) {
    evidence.push(
      pt
        ? `Prioridades de hoje: ${priorities.join(", ")}`
        : `Today's priorities: ${priorities.join(", ")}`,
    );
  }

  if (completedToday !== undefined) {
    evidence.push(
      pt ? `${completedToday} concluída(s) hoje` : `${completedToday} completed today`,
    );
    if (completedToday > 0) {
      sentences.push(
        pt
          ? `${completedToday} concluída(s) hoje: o dia andou.`
          : `${completedToday} completed today: the day is moving.`,
      );
    } else {
      sentences.push(
        pt
          ? "Nada concluído hoje ainda — o dia está esperando."
          : "Nothing completed today yet — the day is waiting.",
      );
    }
  }

  if (habitsTotal !== undefined && habitsDone !== undefined) {
    evidence.push(
      pt
        ? `Hábitos: ${habitsDone}/${habitsTotal}`
        : `Habits: ${habitsDone}/${habitsTotal}`,
    );
    const missing = habitsTotal - habitsDone;
    if (missing > 0) {
      sentences.push(
        pt
          ? `Hábitos em ${habitsDone}/${habitsTotal}: ${missing === 1 ? "falta 1" : `faltam ${missing}`} para fechar o dia.`
          : `Habits at ${habitsDone}/${habitsTotal}: ${missing} still open before the day closes.`,
      );
    } else {
      sentences.push(
        pt
          ? `Hábitos em ${habitsDone}/${habitsTotal}: dia fechado, sem dívida.`
          : `Habits at ${habitsDone}/${habitsTotal}: day closed, nothing owed.`,
      );
    }
  }

  if (streakDays !== undefined) {
    evidence.push(pt ? `Streak: ${streakDays} dias` : `Streak: ${streakDays} days`);
    if (streakDays > 0) {
      sentences.push(
        pt
          ? `Streak de ${streakDays} dias — não quebre por preguiça de 10 minutos.`
          : `A ${streakDays}-day streak — do not break it out of 10-minute laziness.`,
      );
    } else {
      sentences.push(
        pt
          ? "Streak zerado. Recomeça. Sem drama."
          : "Streak reset. Start again. No drama.",
      );
    }
  }

  if (consistencyPct !== undefined) {
    evidence.push(
      pt ? `Consistência: ${consistencyPct}%` : `Consistency: ${consistencyPct}%`,
    );
    sentences.push(
      pt
        ? consistencyPct >= 70
          ? `Consistência em ${consistencyPct}%: o padrão está de pé.`
          : `Consistência em ${consistencyPct}%: o padrão está frouxo e dá para ver.`
        : consistencyPct >= 70
          ? `Consistency at ${consistencyPct}%: the pattern is holding.`
          : `Consistency at ${consistencyPct}%: the pattern is loose and it shows.`,
    );
  }

  if (sentences.length === 0) {
    sentences.push(
      pt
        ? `Prioridades de hoje: ${priorities.join(", ")}.`
        : `Today's priorities: ${priorities.join(", ")}.`,
    );
  }

  let headline: string;
  if (overdueDays !== undefined && overdueDays > 0) {
    headline = pt
      ? overdueTask
        ? `${overdueDays} dias de atraso em "${overdueTask}"`
        : `${overdueDays} dias de atraso`
      : overdueTask
        ? `${overdueDays} days overdue on "${overdueTask}"`
        : `${overdueDays} days overdue`;
  } else if (postponedCount !== undefined && postponedCount > 0) {
    headline = pt
      ? postponedTask
        ? `"${postponedTask}" adiada ${postponedCount}x`
        : `${postponedCount} adiamentos na lista`
      : postponedTask
        ? `"${postponedTask}" postponed ${postponedCount}x`
        : `${postponedCount} postponements on the list`;
  } else if (habitsTotal !== undefined && habitsDone !== undefined) {
    headline = pt
      ? `Hábitos em ${habitsDone}/${habitsTotal}`
      : `Habits at ${habitsDone}/${habitsTotal}`;
  } else if (streakDays !== undefined) {
    headline = pt ? `Streak de ${streakDays} dias` : `${streakDays}-day streak`;
  } else if (consistencyPct !== undefined) {
    headline = pt
      ? `Consistência em ${consistencyPct}%`
      : `Consistency at ${consistencyPct}%`;
  } else if (completedToday !== undefined) {
    headline = pt
      ? `${completedToday} concluída(s) hoje`
      : `${completedToday} completed today`;
  } else {
    headline = pt
      ? `${priorities.length} prioridades hoje`
      : `${priorities.length} priorities today`;
  }

  let action: string;
  if (overdueTask) {
    action = pt
      ? `Conclua ou arquive "${overdueTask}" hoje: 25 minutos, sem desculpa.`
      : `Finish or archive "${overdueTask}" today: 25 minutes, no excuses.`;
  } else if (overdueDays !== undefined && overdueDays > 0) {
    action = pt
      ? "Escolha o item mais atrasado e conclua ou arquive em 25 minutos."
      : "Pick the most overdue item and finish or archive it in 25 minutes.";
  } else if (postponedCount !== undefined && postponedCount >= 3) {
    action = pt
      ? postponedTask
        ? `Decida agora: "${postponedTask}" — faz ou arquiva hoje.`
        : "Decida agora: faz ou arquiva o item mais adiado hoje."
      : postponedTask
        ? `Decide now: "${postponedTask}" — do it or archive it today.`
        : "Decide now: do or archive the most postponed item today.";
  } else if (
    habitsTotal !== undefined &&
    habitsDone !== undefined &&
    habitsDone < habitsTotal
  ) {
    action = pt
      ? "Feche 1 hábito faltante antes de dormir."
      : "Close 1 missing habit before bed.";
  } else if (priorities[0]) {
    action = pt
      ? `Feche "${priorities[0]}" antes de abrir qualquer outra aba.`
      : `Close "${priorities[0]}" before opening any other tab.`;
  } else {
    action = pt
      ? "Faça a próxima tarefa da lista por 25 minutos."
      : "Work the next task on the list for 25 minutes.";
  }

  let roast: string | undefined;
  if (overdueDays !== undefined && overdueDays > 0) {
    roast = pt
      ? "A tarefa não vai se concluir por osmose."
      : "The task will not complete itself by osmosis.";
  } else if (postponedCount !== undefined && postponedCount >= 3) {
    roast = pt
      ? "Adiar de novo já conta como hobby."
      : "Postponing again is basically a hobby now.";
  }

  return {
    headline,
    diagnosis: sentences.join(" "),
    evidence,
    action,
    ...(roast ? { roast } : {}),
  };
};

const critiqueTasks = (facts: PersonaFacts, locale: AiLocale): PersonaOutput => {
  const pt = locale === "pt-BR";
  const tasks = asTaskList(facts.tasks);
  const first = tasks.at(0);
  if (!first) return noData(locale, "critique_tasks");

  const stale = tasks.filter((task) => (task.postponed ?? 0) >= 3);
  const backlog = tasks.filter((task) => task.status === "backlog");
  const finished = tasks.filter(
    (task) =>
      task.status === "done" ||
      task.status === "completed" ||
      task.status === "concluida",
  );
  const open = tasks.filter((task) => !finished.includes(task));
  const staleSet = new Set(stale);

  if (open.length === 0) {
    return {
      headline: pt
        ? `${tasks.length} tarefas concluídas`
        : `${tasks.length} tasks completed`,
      diagnosis: pt
        ? `Lista zerada: as ${tasks.length} tarefas estão concluídas. Sem dívida escondida no backlog.`
        : `List cleared: all ${tasks.length} tasks are completed. No hidden backlog debt.`,
      evidence: [
        pt ? `${tasks.length} tarefas na lista` : `${tasks.length} tasks on the list`,
        pt ? `${finished.length} concluída(s)` : `${finished.length} completed`,
      ],
      action: pt
        ? "Capture a próxima tarefa e mantenha a lista curta."
        : "Capture the next task and keep the list short.",
      roast: pt
        ? "Lista vazia: aproveite antes que a criatividade ataque."
        : "Empty list: enjoy it before creativity strikes again.",
    };
  }

  const focus = pickTask(
    [
      open.find((task) => !staleSet.has(task) && task.status !== "backlog"),
      open.find((task) => !staleSet.has(task)),
      open.at(0),
    ],
    first,
  );
  const cut = pickTask(
    [stale.at(0), backlog.at(0), open.find((task) => task !== focus)],
    first,
  );
  const archive = pickTask(
    [
      backlog.find((task) => task !== cut),
      stale.find((task) => task !== cut),
      open.find((task) => task !== cut && task !== focus),
      tasks.find((task) => task !== cut),
    ],
    first,
  );

  const staleCount = stale.length;
  const backlogCount = backlog.length;

  const evidence: string[] = [
    pt ? `${tasks.length} tarefas na lista` : `${tasks.length} tasks on the list`,
    pt ? `${staleCount} adiadas 3x ou mais` : `${staleCount} postponed 3x or more`,
  ];
  if (backlogCount > 0) {
    evidence.push(pt ? `${backlogCount} no backlog` : `${backlogCount} in the backlog`);
  }
  if (finished.length > 0) {
    evidence.push(
      pt ? `${finished.length} concluída(s)` : `${finished.length} completed`,
    );
  }
  for (const task of stale) {
    const postponed = task.postponed ?? 0;
    if (pt) {
      const age = task.ageDays !== undefined ? `, ${task.ageDays} dias de idade` : "";
      evidence.push(`"${task.title}": adiada ${postponed}x${age}`);
    } else {
      const age = task.ageDays !== undefined ? `, ${task.ageDays} days old` : "";
      evidence.push(`"${task.title}": postponed ${postponed}x${age}`);
    }
  }

  const headline = pt
    ? staleCount > 0
      ? `${tasks.length} tarefas, ${staleCount} adiadas 3x ou mais`
      : `${tasks.length} tarefas, ${open.length} em aberto`
    : staleCount > 0
      ? `${tasks.length} tasks, ${staleCount} postponed 3x or more`
      : `${tasks.length} tasks, ${open.length} open`;

  const intro = pt
    ? staleCount > 0
      ? `${staleCount} tarefa(s) adiada(s) 3 vezes ou mais: a lista está guardando o que você já decidiu não fazer.`
      : `A lista tem ${open.length} item(ns) em aberto e nenhum adiado 3x ou mais.`
    : staleCount > 0
      ? `${staleCount} task(s) postponed 3 times or more: the list is hoarding what you already decided not to do.`
      : `The list has ${open.length} open item(s) and nothing postponed 3x or more.`;

  const directive = pt
    ? `Corte: "${cut.title}". Arquive: "${archive.title}". Foque: "${focus.title}".`
    : `Cut: "${cut.title}". Archive: "${archive.title}". Focus: "${focus.title}".`;

  const action = pt
    ? `Comece por "${focus.title}": 25 minutos agora; corte ou arquive o resto depois.`
    : `Start with "${focus.title}": 25 minutes now; cut or archive the rest afterwards.`;

  let roast: string | undefined;
  if (staleCount > 0) {
    roast = pt
      ? "Adiar 3 vezes é praticamente arquivar com culpa."
      : "Postponing 3 times is basically archiving with guilt.";
  } else if (backlogCount >= 3) {
    roast = pt
      ? "Backlog não é plano, é depósito."
      : "A backlog is not a plan, it is a storage unit.";
  }

  return {
    headline,
    diagnosis: `${intro} ${directive}`,
    evidence,
    action,
    ...(roast ? { roast } : {}),
  };
};

const auditWeek = (facts: PersonaFacts, locale: AiLocale): PersonaOutput => {
  const pt = locale === "pt-BR";
  const weekStart = asText(facts.weekStart);
  const delivered = asTextList(facts.delivered);
  const planned = asNumber(facts.planned);
  const doneRaw = asNumber(facts.done);
  const done = doneRaw ?? delivered.length;
  const blockers = asText(facts.blockers);
  const dropped = asText(facts.dropped);
  const nextWeek = asText(facts.nextWeek);
  const streakDays = asNumber(facts.streakDays);

  const hasAny =
    delivered.length > 0 ||
    planned !== undefined ||
    doneRaw !== undefined ||
    Boolean(blockers) ||
    Boolean(dropped) ||
    Boolean(nextWeek) ||
    streakDays !== undefined;
  if (!hasAny) return noData(locale, "audit_week");

  const evidence: string[] = [];
  const sentences: string[] = [];

  if (weekStart) {
    evidence.push(pt ? `Semana de ${weekStart}` : `Week of ${weekStart}`);
  }
  if (planned !== undefined) {
    evidence.push(pt ? `${done}/${planned} entregues` : `${done}/${planned} delivered`);
    if (done >= planned) {
      sentences.push(
        pt
          ? `Plano batido: ${done}/${planned} entregues.`
          : `Plan met: ${done}/${planned} delivered.`,
      );
    } else {
      sentences.push(
        pt
          ? `Ficaram ${planned - done} de ${planned} itens planejados pelo caminho (${done} entregues).`
          : `${planned - done} of ${planned} planned items fell by the wayside (${done} delivered).`,
      );
    }
  } else if (delivered.length > 0) {
    sentences.push(
      pt
        ? `${delivered.length} entrega(s) registrada(s) nesta semana.`
        : `${delivered.length} deliverable(s) logged this week.`,
    );
  }

  for (const item of delivered) {
    evidence.push(pt ? `Entrega: ${item}` : `Delivered: ${item}`);
  }

  if (blockers) {
    evidence.push(pt ? `Trava: ${blockers}` : `Blocker: ${blockers}`);
    sentences.push(
      pt ? `Trava declarada: ${blockers}.` : `Declared blocker: ${blockers}.`,
    );
  }
  if (dropped) {
    evidence.push(pt ? `Largado: ${dropped}` : `Dropped: ${dropped}`);
    sentences.push(
      pt
        ? `Você largou: ${dropped}. Largar também é decisão.`
        : `You dropped: ${dropped}. Dropping is a decision too.`,
    );
  }
  if (nextWeek) {
    evidence.push(pt ? `Próxima semana: ${nextWeek}` : `Next week: ${nextWeek}`);
    sentences.push(pt ? `Próxima semana: ${nextWeek}.` : `Next week: ${nextWeek}.`);
  }
  if (streakDays !== undefined) {
    evidence.push(pt ? `Streak: ${streakDays} dias` : `Streak: ${streakDays} days`);
    sentences.push(
      pt ? `Streak em ${streakDays} dias.` : `Streak at ${streakDays} days.`,
    );
  }

  if (sentences.length === 0) {
    sentences.push(
      pt
        ? "Revisão registrada sem números de entrega."
        : "Review logged without delivery numbers.",
    );
  }

  let headline: string;
  if (planned !== undefined) {
    headline = pt
      ? `${done}/${planned} entregues na semana`
      : `${done}/${planned} delivered this week`;
  } else if (delivered.length > 0) {
    headline = pt
      ? `${delivered.length} entrega(s) na semana`
      : `${delivered.length} deliverable(s) this week`;
  } else if (blockers) {
    headline = pt
      ? `Semana travada: ${truncate(blockers, 60)}`
      : `Week blocked: ${truncate(blockers, 60)}`;
  } else if (streakDays !== undefined) {
    headline = pt ? `Streak de ${streakDays} dias` : `${streakDays}-day streak`;
  } else {
    headline = pt ? "Revisão da semana pronta" : "Weekly review ready";
  }

  let action: string;
  if (blockers) {
    action = pt
      ? `Reserve 25 minutos para destravar: ${truncate(blockers, 80)}.`
      : `Book 25 minutes to unblock: ${truncate(blockers, 80)}.`;
  } else if (nextWeek) {
    action = pt
      ? `Comece a próxima semana por "${nextWeek}" antes de qualquer outra coisa.`
      : `Start next week with "${nextWeek}" before anything else.`;
  } else if (planned !== undefined && done < planned) {
    action = pt
      ? "Escolha 1 item do plano e feche a semana com ele concluído."
      : "Pick 1 item from the plan and close the week by finishing it.";
  } else {
    action = pt
      ? "Escreva uma única prioridade para a próxima semana."
      : "Write a single priority for next week.";
  }

  let roast: string | undefined;
  if (planned !== undefined && done < planned) {
    roast = pt
      ? "O plano era ambicioso; a execução, poética."
      : "The plan was ambitious; the execution, poetic.";
  } else if (planned !== undefined && done >= planned) {
    roast = pt
      ? "Plano e realidade jogaram no mesmo time desta vez."
      : "Plan and reality finally played on the same team.";
  }

  return {
    headline,
    diagnosis: sentences.join(" "),
    evidence,
    action,
    ...(roast ? { roast } : {}),
  };
};

const renderPersonaOutput = (
  task: AiTask,
  facts: PersonaFacts,
  locale: AiLocale,
): PersonaOutput => {
  switch (task) {
    case "diagnose_day":
      return diagnoseDay(facts, locale);
    case "critique_tasks":
      return critiqueTasks(facts, locale);
    case "audit_week":
      return auditWeek(facts, locale);
  }
};

const chatText = (request: AiRequest): string => {
  const locale = request.locale ?? "pt-BR";
  const pt = locale === "pt-BR";
  const facts = request.facts;
  if (facts) {
    const output = diagnoseDay(facts, locale);
    if (output.headline !== "Sem dados" && output.headline !== "No data") {
      const label = pt ? "Ação" : "Action";
      const lead = output.diagnosis.includes(output.headline)
        ? ""
        : `${output.headline}. `;
      return `${lead}${output.diagnosis} ${label}: ${output.action}`;
    }
  }
  const lastUser = [...request.messages]
    .reverse()
    .find((message) => message.role === "user")
    ?.content.trim();
  if (pt) {
    return lastUser
      ? `Sem dados suficientes para julgar "${truncate(lastUser, 80)}". Registre o dia ou me dê um fato e eu volto com a crítica. Ação: capture uma tarefa agora.`
      : "Sem dados suficientes para responder. Ação: capture uma tarefa agora e eu julgo com números.";
  }
  return lastUser
    ? `No data to judge "${truncate(lastUser, 80)}". Log the day or give me a fact and I will come back with the critique. Action: capture a task now.`
    : "No data to answer. Action: capture a task now and I will judge it with numbers.";
};

const chunkText = (text: string, size = 24): string[] => {
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += size) {
    chunks.push(text.slice(index, index + size));
  }
  return chunks;
};

/**
 * Offline adapter: same port, no network, no clock, no randomness. The same
 * request always yields the same answer, using only numbers present in
 * `facts`; missing data becomes "sem dados"/"no data", never an estimate.
 */
export class DeterministicAiProvider implements AiProvider {
  readonly name = "deterministic";

  async complete(request: AiRequest): Promise<AiResult> {
    const locale = request.locale ?? "pt-BR";
    const wantsJson =
      request.responseFormat === "json" ||
      (request.responseFormat === undefined && request.task !== undefined);

    if (wantsJson && request.task) {
      const output = renderPersonaOutput(request.task, request.facts ?? {}, locale);
      return { text: JSON.stringify(output), model: MODEL };
    }
    return { text: chatText(request), model: MODEL };
  }

  async *stream(request: AiRequest): AsyncIterable<string> {
    const result = await this.complete({
      ...request,
      responseFormat: request.responseFormat ?? "text",
    });
    for (const chunk of chunkText(result.text)) {
      yield chunk;
    }
  }
}

export const createDeterministicProvider = (): AiProvider =>
  new DeterministicAiProvider();
