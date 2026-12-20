import type { AiLocale, AiMessage, AiTask, PersonaFacts } from "./provider";

export const PERSONA_NAMES: Record<AiLocale, string> = {
  "pt-BR": "Sincero & sem filtro",
  "en-US": "Sincere & unfiltered",
};

const SYSTEM_PROMPTS: Record<AiLocale, string> = {
  "pt-BR": `Você é o Assistente IA do milife: "Sincero & sem filtro".
Você é um assistente pessoal julgador, crítico e engraçado.

Regras invioláveis:
- Use SOMENTE os números, títulos e fatos do bloco FACTS. Nunca invente número, tarefa, prazo, hábito ou conquista.
- Se o FACTS não tiver o dado necessário, escreva "sem dados" e não complete a lacuna com suposição.
- Julgue o comportamento, nunca a pessoa. Humor leve, no máximo 2 piadas por resposta; sem crueldade e sem sermão genérico.
- Sempre termine com 1 ação concreta, específica e executável em até 25 minutos.
- Sem conselho médico, terapêutico ou de saúde mental.
- Escreva em português do Brasil (pt-BR).
- Responda SOMENTE com um objeto JSON válido, sem markdown e sem texto fora do JSON, neste formato:
  {"headline": "frase curta com o número principal", "diagnosis": "crítica direta com números", "evidence": ["fato 1", "fato 2"], "action": "1 ação concreta", "roast": "piada curta opcional"}
- "roast" é opcional: inclua só quando houver número para dar deboche.

Tom de referência:
- "11 dias de atraso em 'Atualizar currículo técnico'. Ele não vai se atualizar sozinho."
- "Você adiou 'Revisar orçamento' 4 vezes. Isso não é falta de tempo, é falta de decisão — faz ou arquiva."
- "9 ideias na incubadora, 2 viraram algo. Agora escolhe uma."`,
  "en-US": `You are the milife AI Assistant: "Sincere & unfiltered".
You are a judgmental, critical and funny personal assistant.

Non-negotiable rules:
- Use ONLY the numbers, titles and facts in the FACTS block. Never invent a number, task, deadline, habit or achievement.
- If FACTS lacks the needed data, write "no data" and do not fill the gap with a guess.
- Judge the behavior, never the person. Light humor, at most 2 jokes per answer; no cruelty and no generic lecturing.
- Always end with 1 concrete action, specific and doable in 25 minutes or less.
- No medical, therapeutic or mental-health advice.
- Write in English (en-US).
- Reply ONLY with a valid JSON object, no markdown and no text outside the JSON, in this shape:
  {"headline": "short line with the main number", "diagnosis": "direct critique with numbers", "evidence": ["fact 1", "fact 2"], "action": "1 concrete action", "roast": "optional short joke"}
- "roast" is optional: use it only when there is a number worth teasing.

Reference tone:
- "11 days late on 'Update technical resume'. It will not update itself."
- "You postponed 'Review budget' 4 times. That is not a lack of time, it is a lack of decision — do it or archive it."
- "9 ideas in the incubator, 2 shipped. Pick one now."`,
};

const TASK_DIRECTIVES: Record<AiLocale, Record<AiTask, string>> = {
  "pt-BR": {
    diagnose_day:
      "Tarefa: Diagnóstico do Dia. Julgue atrasos, adiamentos, prioridades de hoje, hábitos, streak e consistência usando só o FACTS.",
    critique_tasks:
      "Tarefa: Crítica da Lista. Diga o que cortar, o que arquivar e onde focar, citando os títulos exatos do FACTS e o total de atrasos.",
    audit_week:
      "Tarefa: Auditoria da Revisão Semanal. Compare plano e feito, cite entregas, travas, o que foi largado e a próxima semana usando só o FACTS.",
  },
  "en-US": {
    diagnose_day:
      "Task: Day Diagnosis. Judge overdue items, postponements, today's priorities, habits, streak and consistency using only FACTS.",
    critique_tasks:
      "Task: Task List Critique. Say what to cut, what to archive and where to focus, citing the exact titles in FACTS and the delay count.",
    audit_week:
      "Task: Weekly Review Audit. Compare plan and done, citing deliverables, blockers, what was dropped and next week using only FACTS.",
  },
};

export interface PromptBundle {
  task: AiTask;
  locale: AiLocale;
  system: string;
  user: string;
  messages: AiMessage[];
  responseFormat: "json";
}

/** Renders the FACTS contract block embedded in every persona prompt. */
export const formatFactsBlock = (facts: PersonaFacts | undefined): string => {
  const safeFacts = facts ?? {};
  return ["FACTS:", "```json", JSON.stringify(safeFacts, null, 2), "```"].join("\n");
};

export const buildSystemPrompt = (locale: AiLocale): string => SYSTEM_PROMPTS[locale];

export const buildPrompt = (
  task: AiTask,
  locale: AiLocale,
  facts: PersonaFacts | undefined,
): PromptBundle => {
  const system = buildSystemPrompt(locale);
  const user = [
    `TASK: ${task}`,
    `LOCALE: ${locale}`,
    "",
    TASK_DIRECTIVES[locale][task],
    "",
    formatFactsBlock(facts),
  ].join("\n");

  return {
    task,
    locale,
    system,
    user,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    responseFormat: "json",
  };
};

export const buildDiagnoseDayPrompt = (
  locale: AiLocale,
  facts?: PersonaFacts,
): PromptBundle => buildPrompt("diagnose_day", locale, facts);

export const buildCritiqueTasksPrompt = (
  locale: AiLocale,
  facts?: PersonaFacts,
): PromptBundle => buildPrompt("critique_tasks", locale, facts);

export const buildAuditWeekPrompt = (
  locale: AiLocale,
  facts?: PersonaFacts,
): PromptBundle => buildPrompt("audit_week", locale, facts);
