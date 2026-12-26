/**
 * Golden demo dataset mirroring the Stitch design (screens 03–10, week 51 of
 * 2026). Pure fixtures: deterministic ids, dates and content — no I/O.
 *
 * The numbers the design shows (14 active tasks / 7 inbox / 9 ideas / 6 areas /
 * 12 skills · 84% · 4,2x · 14h20m · 22% · 68/32 · 3/4 habits · 75/92/40/60%
 * plans) are contracts validated by `tests/unit/seed.test.ts` and the live
 * golden test — never constants in UI code.
 */
import type { Area } from "../domain/areas";
import type { Experience } from "../domain/experiences";
import { FIXED_ACTION_XP } from "../domain/gamification/xp";
import type { Habit, HabitLog } from "../domain/habits";
import type { Idea } from "../domain/ideas";
import type { FocusEntry } from "../domain/insights";
import { addDays, type CalendarDate, type Id, toCalendarDate } from "../domain/kernel";
import type { Milestone, Plan } from "../domain/plans";
import type { Review } from "../domain/reviews";
import type { Skill } from "../domain/skills";
import { type Task, taskCompletionXp } from "../domain/tasks";

/** Stitch anchor: "DOM, 20 DEZ 2026 · SEMANA 51". */
export const SEED_TODAY: CalendarDate = "2026-12-20";
export const SEED_WEEK_START: CalendarDate = "2026-12-14";
export const SEED_WINDOW_START: CalendarDate = "2026-11-21";
export const SEED_OWNER_EMAIL = "demo@milife.local";
export const SEED_OWNER_PASSWORD = "milife-demo";

/** Deterministic UUID v4-shaped id: `00000000-0000-4000-8000-<prefix><index>`. */
export function seedId(prefix: number, index: number): Id {
  const prefixHex = prefix.toString(16).padStart(2, "0");
  const indexHex = index.toString(16).padStart(10, "0");
  return `00000000-0000-4000-8000-${prefixHex}${indexHex}`;
}

/** Fixed owner id for the demo profile created by `supabase/seed.sql`. */
export const DEMO_OWNER_ID: Id = seedId(0, 1);

const ID_PREFIX = {
  area: 1,
  task: 2,
  inbox: 3,
  idea: 4,
  skill: 5,
  experience: 6,
  plan: 7,
  milestone: 8,
  habit: 9,
  habitLog: 10,
  review: 11,
  xpEvent: 12,
  snapshot: 13,
  identity: 14,
} as const;

export interface SeedProfile {
  id: Id;
  displayName: string;
  locale: "pt-BR";
  timezone: "America/Sao_Paulo";
  streakCurrent: number;
  streakLongest: number;
  lastActiveOn: CalendarDate;
  createdAt: Date;
}

export interface SeedInboxItem {
  id: Id;
  ownerId: Id;
  rawText: string;
  areaId: Id | null;
  status: "pending" | "triaged" | "archived";
  createdAt: Date;
}

export interface SeedHabitLog extends HabitLog {
  id: Id;
  ownerId: Id;
  createdAt: Date;
}

export interface SeedXpEvent {
  id: Id;
  ownerId: Id;
  kind: string;
  points: number;
  refId: Id | null;
  onDate: CalendarDate;
  createdAt: Date;
}

export interface SeedInsightsSnapshot {
  id: Id;
  ownerId: Id;
  computedOn: CalendarDate;
  windowDays: number;
  createdAt: Date;
}

export interface SeedDataset {
  ownerId: Id;
  email: string;
  identityId: Id;
  today: CalendarDate;
  profile: SeedProfile;
  areas: Area[];
  tasks: Task[];
  inboxItems: SeedInboxItem[];
  ideas: Idea[];
  skills: Skill[];
  experiences: Experience[];
  plans: Plan[];
  milestones: Milestone[];
  habits: Habit[];
  habitLogs: SeedHabitLog[];
  review: Review;
  xpEvents: SeedXpEvent[];
  focusEntries: FocusEntry[];
  /** Row for `insights_snapshots`; its `metrics` comes from the golden helper. */
  snapshot: SeedInsightsSnapshot;
}

/** SP-local timestamp on a calendar date, expressed as UTC ISO. `hhmm` like "15:00". */
function at(date: CalendarDate, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00.000-03:00`);
}

function dateRange(from: CalendarDate, to: CalendarDate): CalendarDate[] {
  const out: CalendarDate[] = [];
  let cursor = from;
  while (cursor <= to) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}

function buildAreas(ownerId: Id): Area[] {
  const rows = [
    {
      slug: "carreira",
      namePt: "Carreira",
      nameEn: "Career",
      intentionPt: "Trabalho que importa, sem ruído.",
      intentionEn: "Work that matters, without noise.",
      pulse: "em_alta",
    },
    {
      slug: "estudos",
      namePt: "Estudos",
      nameEn: "Studies",
      intentionPt: "Aprender algo difícil toda semana.",
      intentionEn: "Learn something hard every week.",
      pulse: "atencao",
    },
    {
      slug: "saude",
      namePt: "Saúde",
      nameEn: "Health",
      intentionPt: "Corpo forte, mente calma.",
      intentionEn: "Strong body, calm mind.",
      pulse: "estavel",
    },
    {
      slug: "financas",
      namePt: "Finanças",
      nameEn: "Finance",
      intentionPt: "Liberdade comprada em silêncio.",
      intentionEn: "Freedom bought in silence.",
      pulse: "estavel",
    },
    {
      slug: "relacoes",
      namePt: "Relações",
      nameEn: "Relationships",
      intentionPt: "Presença em vez de pressa.",
      intentionEn: "Presence over hurry.",
      pulse: "atencao",
    },
    {
      slug: "casa",
      namePt: "Casa",
      nameEn: "Home",
      intentionPt: "Base pronta para o foco.",
      intentionEn: "A base that is ready for focus.",
      pulse: "estavel",
    },
  ] as const;
  return rows.map((row, index) => ({
    id: seedId(ID_PREFIX.area, index + 1),
    ownerId,
    parentId: null,
    slug: row.slug,
    namePt: row.namePt,
    nameEn: row.nameEn,
    intentionPt: row.intentionPt,
    intentionEn: row.intentionEn,
    pulse: row.pulse,
    sort: index + 1,
  }));
}

interface TaskSpec {
  title: string;
  notes?: string;
  area: "carreira" | "estudos" | "saude" | "financas" | "relacoes" | "casa";
  energy: "alta" | "media" | "baixa";
  status: "foco" | "adiada" | "pendente" | "backlog" | "concluida";
  priority?: "p1" | "p2" | "p3" | null;
  dueOn?: CalendarDate | null;
  postponedCount?: number;
  completedAt?: Date | null;
  createdAt: Date;
}

/** 14 active tasks (queue) + 16 delivered this week + 9 earlier deliveries. */
const TASK_SPECS: TaskSpec[] = [
  // --- 14 active tasks -----------------------------------------------------
  {
    title: "Fechar RFC de arquitetura multi-região",
    notes: "Validar limites de latência p99 e enviar para revisão do comitê até 17:00.",
    area: "carreira",
    energy: "alta",
    status: "foco",
    priority: "p1",
    dueOn: "2026-12-20",
    createdAt: at("2026-12-15", "09:00"),
  },
  {
    title: "Atualizar currículo técnico e portfólio",
    notes: "Quebrar em bloco de 15 min às 09:00 antes das reuniões.",
    area: "carreira",
    energy: "media",
    status: "adiada",
    priority: "p2",
    dueOn: "2026-12-09",
    postponedCount: 4,
    createdAt: at("2026-12-01", "08:30"),
  },
  {
    title: "Revisar aporte trimestral de ETFs",
    notes: "Conferir alocação alvo 35% internacional e agendar o aporte de janeiro.",
    area: "financas",
    energy: "media",
    status: "pendente",
    priority: "p2",
    dueOn: "2026-12-20",
    createdAt: at("2026-12-14", "10:00"),
  },
  {
    title: "Rascunhar post sobre arquitetura multi-região",
    area: "carreira",
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: "2026-12-22",
    createdAt: at("2026-12-17", "11:00"),
  },
  {
    title: "Revisar proposta de promoção para Staff+",
    area: "carreira",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOn: null,
    createdAt: at("2026-12-16", "16:00"),
  },
  {
    title: "Implementar parser async em Rust (cap. 4)",
    notes:
      "Avançar capítulo 4 do livro de Rust async e publicar commit no log-slicer-rs.",
    area: "estudos",
    energy: "alta",
    status: "backlog",
    priority: null,
    dueOn: "2026-12-23",
    createdAt: at("2026-12-13", "20:00"),
  },
  {
    title: "Publicar benchmark Go vs Rust",
    area: "estudos",
    energy: "media",
    status: "adiada",
    priority: null,
    dueOn: "2026-12-10",
    postponedCount: 3,
    createdAt: at("2026-12-04", "09:30"),
  },
  {
    title: "Ler post-mortem do incidente do Ledger Core",
    area: "estudos",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOn: "2026-12-21",
    createdAt: at("2026-12-19", "15:00"),
  },
  {
    title: "Automatizar conciliação de faturas CSV",
    area: "financas",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOn: "2027-01-10",
    createdAt: at("2026-12-18", "10:15"),
  },
  {
    title: "Agendar check-up anual e revisar vitamina D",
    area: "saude",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOn: "2026-12-27",
    createdAt: at("2026-12-15", "19:00"),
  },
  {
    title: "Planejar semana de treinos (força 4x)",
    area: "saude",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOn: "2026-12-21",
    createdAt: at("2026-12-19", "17:30"),
  },
  {
    title: "Confirmar jantar com Lucas e Marina",
    area: "relacoes",
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: "2026-12-22",
    createdAt: at("2026-12-17", "13:00"),
  },
  {
    title: "Renovar seguro residencial e revisar apólice",
    area: "casa",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOn: "2026-12-27",
    createdAt: at("2026-12-16", "09:00"),
  },
  {
    title: "Trocar lâmpada 4000K e filtro da água da cozinha",
    area: "casa",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOn: "2027-01-05",
    createdAt: at("2026-12-18", "18:00"),
  },

  // --- 16 deliveries of week 51 (Dec 14–20), all critical and on time -----
  {
    title: "Simulação de failover em staging validada",
    notes: "Latência p99 estável durante a virada de região.",
    area: "carreira",
    energy: "alta",
    status: "concluida",
    priority: "p1",
    completedAt: at("2026-12-18", "16:30"),
    createdAt: at("2026-12-11", "10:00"),
  },
  {
    title: "Benchmark de replicação ativa-ativa",
    area: "carreira",
    energy: "media",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-15", "14:00"),
    createdAt: at("2026-12-10", "10:00"),
  },
  {
    title: "Revisão semanal de segurança do Ledger Core",
    area: "carreira",
    energy: "media",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-14", "11:30"),
    createdAt: at("2026-12-09", "10:00"),
  },
  {
    title: "Fechar RFC de observabilidade de custos",
    area: "carreira",
    energy: "media",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-16", "15:00"),
    createdAt: at("2026-12-11", "13:00"),
  },
  {
    title: "Apresentar arquitetura multi-região no comitê",
    area: "carreira",
    energy: "alta",
    status: "concluida",
    priority: "p1",
    completedAt: at("2026-12-17", "17:00"),
    createdAt: at("2026-12-12", "09:00"),
  },
  {
    title: "Documentar runbook de failover",
    area: "carreira",
    energy: "baixa",
    status: "concluida",
    priority: "p3",
    completedAt: at("2026-12-19", "11:00"),
    createdAt: at("2026-12-16", "09:00"),
  },
  {
    title: "Fechar conciliação de dezembro",
    area: "financas",
    energy: "media",
    status: "concluida",
    priority: "p1",
    completedAt: at("2026-12-14", "15:00"),
    createdAt: at("2026-12-09", "09:00"),
  },
  {
    title: "Confirmar aporte automático de ETFs",
    area: "financas",
    energy: "baixa",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-15", "10:00"),
    createdAt: at("2026-12-12", "09:00"),
  },
  {
    title: "Revisar custo fixo de dezembro",
    area: "financas",
    energy: "baixa",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-16", "11:00"),
    createdAt: at("2026-12-12", "10:00"),
  },
  {
    title: "Renegociar plano de internet",
    area: "financas",
    energy: "baixa",
    status: "concluida",
    priority: "p3",
    completedAt: at("2026-12-17", "12:00"),
    createdAt: at("2026-12-14", "09:00"),
  },
  {
    title: "Revisar metas do Q4 de investimentos",
    area: "financas",
    energy: "media",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-19", "14:00"),
    createdAt: at("2026-12-15", "09:00"),
  },
  {
    title: "CLI log-slicer-rs publicada e documentada no GitHub",
    area: "estudos",
    energy: "alta",
    status: "concluida",
    priority: "p1",
    completedAt: at("2026-12-16", "19:00"),
    createdAt: at("2026-12-09", "20:00"),
  },
  {
    title: "Resolver capítulo 3 do livro de Rust async",
    area: "estudos",
    energy: "media",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-18", "20:00"),
    createdAt: at("2026-12-13", "20:00"),
  },
  {
    title: "Treino de força + mobilidade (45 min)",
    area: "saude",
    energy: "media",
    status: "concluida",
    priority: "p3",
    completedAt: at("2026-12-20", "07:45"),
    createdAt: at("2026-12-19", "21:00"),
  },
  {
    title: "Treino de força sem falhar nenhum dia útil",
    area: "saude",
    energy: "media",
    status: "concluida",
    priority: "p2",
    completedAt: at("2026-12-19", "08:00"),
    createdAt: at("2026-12-14", "08:00"),
  },
  {
    title: "Confirmar encontro com antigo colega de time",
    area: "relacoes",
    energy: "media",
    status: "concluida",
    priority: "p3",
    completedAt: at("2026-12-17", "13:30"),
    createdAt: at("2026-12-15", "12:00"),
  },

  // --- 9 earlier deliveries in the 30-day window (postponed, non-critical) -
  {
    title: "Refatorar site pessoal (versão final)",
    area: "carreira",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 12,
    completedAt: at("2026-11-28", "16:00"),
    createdAt: at("2026-11-05", "10:00"),
  },
  {
    title: "Revisar orçamento familiar do 2º semestre",
    area: "financas",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 12,
    completedAt: at("2026-11-22", "15:00"),
    createdAt: at("2026-11-01", "10:00"),
  },
  {
    title: "Atualizar README do portfólio com projetos 2026",
    area: "carreira",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 12,
    completedAt: at("2026-11-24", "14:00"),
    createdAt: at("2026-11-02", "10:00"),
  },
  {
    title: "Publicar post sobre outbox pattern",
    area: "estudos",
    energy: "media",
    status: "concluida",
    priority: null,
    postponedCount: 12,
    completedAt: at("2026-11-26", "19:00"),
    createdAt: at("2026-11-03", "10:00"),
  },
  {
    title: "Organizar fotos e backup da NAS",
    area: "casa",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 12,
    completedAt: at("2026-12-03", "18:00"),
    createdAt: at("2026-11-04", "10:00"),
  },
  {
    title: "Responder mensagens pendentes de mentoria",
    area: "carreira",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 12,
    completedAt: at("2026-12-06", "17:00"),
    createdAt: at("2026-11-05", "11:00"),
  },
  {
    title: "Revisar carteira de fundos e taxas",
    area: "financas",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 11,
    completedAt: at("2026-12-09", "16:00"),
    createdAt: at("2026-11-06", "11:00"),
  },
  {
    title: "Agendar encontro com antigos colegas",
    area: "relacoes",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 11,
    completedAt: at("2026-12-12", "15:00"),
    createdAt: at("2026-11-07", "11:00"),
  },
  {
    title: "Atualizar seção 'Sobre' no site pessoal",
    area: "carreira",
    energy: "baixa",
    status: "concluida",
    priority: null,
    postponedCount: 11,
    completedAt: at("2026-12-13", "14:00"),
    createdAt: at("2026-11-08", "11:00"),
  },
];

const TASK_COUNT_ACTIVE = 14;
const TASK_COUNT_COMPLETED_THIS_WEEK = 16;

function buildTasks(ownerId: Id, areaBySlug: Map<string, Id>): Task[] {
  return TASK_SPECS.map((spec, index) => {
    const completedAt = spec.completedAt ?? null;
    const areaId = areaBySlug.get(spec.area);
    if (!areaId) throw new Error(`seed: unknown area ${spec.area}`);
    return {
      id: seedId(ID_PREFIX.task, index + 1),
      ownerId,
      title: spec.title,
      notes: spec.notes ?? null,
      areaId,
      energy: spec.energy,
      status: spec.status,
      priority: spec.priority ?? null,
      dueOn: spec.dueOn ?? null,
      postponedCount: spec.postponedCount ?? 0,
      completedAt,
      createdAt: spec.createdAt,
      updatedAt: completedAt ?? spec.createdAt,
    };
  });
}

function buildInboxItems(ownerId: Id): SeedInboxItem[] {
  const rows = [
    {
      rawText: "Testar DuckDB em memória para análise dos gastos mensais sem subir banco",
      createdAt: at("2026-12-20", "11:42"),
    },
    {
      rawText: "Agendar exame de check-up anual e revisar vitamina D",
      createdAt: at("2026-12-20", "10:00"),
    },
    {
      rawText: "Artigo: times pequenos mantendo SLA de 99,99% sem SRE dedicado",
      createdAt: at("2026-12-19", "21:40"),
    },
    {
      rawText: "Trocar filtro de água da cozinha e comprar lâmpada 4000K",
      createdAt: at("2026-12-18", "14:12"),
    },
    {
      rawText: "Convidar Lucas e Marina para jantar na sexta antes do recesso",
      createdAt: at("2026-12-17", "09:05"),
    },
    {
      rawText: "Pesquisar seguro viagem para a viagem de janeiro",
      createdAt: at("2026-12-16", "20:15"),
    },
    {
      rawText: "Rascunhar retrospectiva do trimestre para a revisão semanal",
      createdAt: at("2026-12-15", "08:30"),
    },
  ];
  return rows.map((row, index) => ({
    id: seedId(ID_PREFIX.inbox, index + 1),
    ownerId,
    rawText: row.rawText,
    areaId: null,
    status: "pending",
    createdAt: row.createdAt,
  }));
}

interface IdeaSpec {
  title: string;
  body: string;
  area: "carreira" | "estudos" | "saude" | "financas" | "relacoes" | "casa";
  kind: "produto" | "conteudo" | "carreira" | "estudo" | "outro";
  status: "incubating" | "promoted" | "tasked";
  createdAt: Date;
}

function buildIdeas(ownerId: Id, areaBySlug: Map<string, Id>): Idea[] {
  const specs: IdeaSpec[] = [
    {
      title: "Benchmark de latência em Go vs Rust",
      body: "Comparar p99 e alocação em um serviço de parsing de logs.",
      area: "carreira",
      kind: "conteudo",
      status: "incubating",
      createdAt: at("2026-12-14", "09:00"),
    },
    {
      title: "CLI de conciliação de faturas CSV",
      body: "Um comando só: lê o CSV do banco, cruza com o ledger e cospe o diff.",
      area: "financas",
      kind: "produto",
      status: "incubating",
      createdAt: at("2026-12-11", "09:00"),
    },
    {
      title: "Grupo de leitura de System Design",
      body: "Encontros quinzenais, um capítulo por vez, nota pública no fim.",
      area: "estudos",
      kind: "estudo",
      status: "incubating",
      createdAt: at("2026-12-09", "09:00"),
    },
    {
      title: "Sensor de CO2 no escritório",
      body: "Medir a qualidade do ar e acender um alerta quando passar de 1000 ppm.",
      area: "casa",
      kind: "produto",
      status: "incubating",
      createdAt: at("2026-12-06", "09:00"),
    },
    {
      title: "Protocolo de corrida Zona 2",
      body: "Duas sessões por semana, 40 min, ritmo conversável.",
      area: "saude",
      kind: "estudo",
      status: "incubating",
      createdAt: at("2026-12-03", "09:00"),
    },
    {
      title: "Fim de semana offline na Serra",
      body: "Sair da cidade na sexta e voltar domingo sem notebook.",
      area: "relacoes",
      kind: "outro",
      status: "incubating",
      createdAt: at("2026-12-01", "09:00"),
    },
    {
      title: "Newsletter mensal de arquitetura de sistemas",
      body: "Um ensaio curto por mês sobre decisões reais de arquitetura.",
      area: "carreira",
      kind: "conteudo",
      status: "incubating",
      createdAt: at("2026-12-10", "09:00"),
    },
    {
      title: "Publicar artigo: Outbox Pattern em Escala",
      body: "Virou projeto de escrita: o que aprendi operando o outbox em 100M msg/dia.",
      area: "estudos",
      kind: "conteudo",
      status: "promoted",
      createdAt: at("2026-11-28", "09:00"),
    },
    {
      title: "Migrar portfólio para Astro + MDX",
      body: "Virou tarefa: portfólio estático, rápido e versionado no GitHub.",
      area: "carreira",
      kind: "produto",
      status: "tasked",
      createdAt: at("2026-12-07", "09:00"),
    },
  ];
  return specs.map((spec, index) => {
    const areaId = areaBySlug.get(spec.area) ?? null;
    return {
      id: seedId(ID_PREFIX.idea, index + 1),
      ownerId,
      title: spec.title,
      body: spec.body,
      areaId,
      kind: spec.kind,
      status: spec.status,
      createdAt: spec.createdAt,
    };
  });
}

function buildSkills(ownerId: Id): Skill[] {
  const rows: Array<{
    name: string;
    level: 1 | 2 | 3 | 4 | 5;
    description: string | null;
    evidence: string;
  }> = [
    {
      name: "Sistemas Distribuídos & Event-Driven",
      level: 5,
      description: "Desenho de sistemas tolerantes a falha e entrega exactly-once.",
      evidence: "Projeto Ledger Core (2025) · Artigo: Outbox Pattern em Escala",
    },
    {
      name: "Go & Observabilidade",
      level: 4,
      description: "Serviços de alta vazão com tracing e métricas acionáveis.",
      evidence: "Gateway PIX v3 · 100M msgs/dia em produção",
    },
    {
      name: "Rust & WebAssembly",
      level: 2,
      description: "CLI tools e parsing de alto desempenho.",
      evidence: "Repo: log-slicer-rs (GitHub)",
    },
    {
      name: "PostgreSQL & Modelagem de Dados",
      level: 4,
      description: "Particionamento, índices e consistência transacional.",
      evidence: "Migração Ledger Core para particionamento por tenant",
    },
    {
      name: "Arquitetura Hexagonal & DDD",
      level: 4,
      description: "Fronteiras explícitas entre domínio e infraestrutura.",
      evidence: "PayStream: monólito → hexagonal (−68% incidentes)",
    },
    {
      name: "Kubernetes & Infraestrutura Cloud",
      level: 3,
      description: "Deploy multi-região, custos e confiabilidade.",
      evidence: "Rollout multi-região ativo-ativo em staging",
    },
    {
      name: "Kafka & Streaming de Dados",
      level: 4,
      description: "Pipelines idempotentes e replay seguro.",
      evidence: "Pipeline de 100M msgs/dia com exactly-once",
    },
    {
      name: "TypeScript & Next.js",
      level: 3,
      description: "Produto próprio de ponta a ponta.",
      evidence: "milife OS (este app) · App Router + Supabase",
    },
    {
      name: "SQL Analítico & DuckDB",
      level: 2,
      description: "Análises locais sem subir infraestrutura.",
      evidence: "Estudo de gastos mensais com DuckDB em memória",
    },
    {
      name: "Liderança Técnica & Mentoria",
      level: 4,
      description: "Times pequenos com autonomia e alto padrão.",
      evidence: "Time de 8 engenheiros · 3 promoções em 2 anos",
    },
    {
      name: "Finanças Pessoais & Investimentos",
      level: 3,
      description: "Carteira internacional e disciplina de aportes.",
      evidence: "Carteira 35% internacional · meta Q4 92%",
    },
    {
      name: "Escrita Técnica",
      level: 3,
      description: "Ensaios que explicam decisões de engenharia com clareza.",
      evidence: "Série Outbox Pattern em Escala · 4 posts",
    },
  ];
  return rows.map((row, index) => ({
    id: seedId(ID_PREFIX.skill, index + 1),
    ownerId,
    name: row.name,
    level: row.level,
    description: row.description,
    evidence: row.evidence,
    sort: index + 1,
  }));
}

function buildExperiences(ownerId: Id): Experience[] {
  const rows: Array<{
    role: string;
    company: string;
    startYear: number;
    endYear: number | null;
    impact: string;
  }> = [
    {
      role: "Staff Software Engineer",
      company: "FinCore",
      startYear: 2024,
      endYear: null,
      impact:
        "Liderança técnica da plataforma de liquidação com R$ 24M/ano economizados em infraestrutura cloud.",
    },
    {
      role: "Tech Lead",
      company: "PayStream",
      startYear: 2021,
      endYear: 2024,
      impact:
        "Migração de monólito para arquitetura hexagonal e redução de incidentes críticos em 68%.",
    },
    {
      role: "Senior Backend Engineer",
      company: "CloudOps",
      startYear: 2019,
      endYear: 2021,
      impact: "APIs de telemetria em tempo real e pipelines de ingestão distribuídos.",
    },
    {
      role: "Backend Engineer",
      company: "Banco Aurora",
      startYear: 2017,
      endYear: 2019,
      impact: "Microsserviços de pagamentos e conciliação financeira diária.",
    },
    {
      role: "Desenvolvedor Júnior",
      company: "LabWare",
      startYear: 2015,
      endYear: 2017,
      impact: "Sistemas de faturamento e integrações com parceiros.",
    },
    {
      role: "Estágio em Engenharia de Software",
      company: "Nuvem Labs",
      startYear: 2014,
      endYear: 2015,
      impact: "Automação de deploy e monitoramento interno.",
    },
  ];
  return rows.map((row, index) => ({
    id: seedId(ID_PREFIX.experience, index + 1),
    ownerId,
    role: row.role,
    company: row.company,
    startYear: row.startYear,
    endYear: row.endYear,
    impact: row.impact,
    sort: index + 1,
  }));
}

interface MilestoneSpec {
  title: string;
  done: boolean;
  doneOn?: CalendarDate;
}

interface PlanSpec {
  title: string;
  area: "carreira" | "financas" | "estudos" | "saude";
  horizon: string;
  dueOn: CalendarDate;
  milestones: MilestoneSpec[];
}

/**
 * Milestone counts target the Stitch progress exactly:
 * 75% = 6/8 · 92% = 11/12 · 40% = 2/5 · 60% = 3/5.
 */
const PLAN_SPECS: PlanSpec[] = [
  {
    title: "Arquitetura Multi-Região",
    area: "carreira",
    horizon: "Q4 2026",
    dueOn: "2026-12-31",
    milestones: [
      {
        title: "Definir região secundária e orçamento",
        done: true,
        doneOn: "2026-10-10",
      },
      {
        title: "Provisionar banco replicado em staging",
        done: true,
        doneOn: "2026-10-24",
      },
      {
        title: "Configurar roteamento global por latência",
        done: true,
        doneOn: "2026-11-07",
      },
      { title: "Validar plano de rollback com SRE", done: true, doneOn: "2026-11-21" },
      { title: "Benchmark de replicação ativa-ativa", done: true, doneOn: "2026-12-15" },
      { title: "Simulação de failover em staging", done: true, doneOn: "2026-12-18" },
      { title: "Fechar RFC e aprovar no comitê", done: false },
      { title: "Rollout gradual 10% do tráfego", done: false },
    ],
  },
  {
    title: "Reserva Internacional 35%",
    area: "financas",
    horizon: "Q4 2026",
    dueOn: "2027-01-15",
    milestones: [
      { title: "Aporte mensal — janeiro", done: true, doneOn: "2026-01-31" },
      { title: "Aporte mensal — fevereiro", done: true, doneOn: "2026-02-28" },
      { title: "Aporte mensal — março", done: true, doneOn: "2026-03-31" },
      { title: "Aporte mensal — abril", done: true, doneOn: "2026-04-30" },
      { title: "Aporte mensal — maio", done: true, doneOn: "2026-05-31" },
      { title: "Aporte mensal — junho", done: true, doneOn: "2026-06-30" },
      { title: "Aporte mensal — julho", done: true, doneOn: "2026-07-31" },
      { title: "Aporte mensal — agosto", done: true, doneOn: "2026-08-31" },
      { title: "Aporte mensal — setembro", done: true, doneOn: "2026-09-30" },
      { title: "Aporte mensal — outubro", done: true, doneOn: "2026-10-31" },
      { title: "Aportes Q1–Q3 executados", done: true, doneOn: "2026-12-14" },
      { title: "Revisar aporte trimestral de ETFs", done: false },
    ],
  },
  {
    title: "Domínio Prático de Rust Async",
    area: "estudos",
    horizon: "Q4 2026 / Q1 2027",
    dueOn: "2027-02-28",
    milestones: [
      {
        title: "Configurar toolchain e ambiente async",
        done: true,
        doneOn: "2026-11-02",
      },
      { title: "CLI log-slicer-rs v0.1 publicada", done: true, doneOn: "2026-12-16" },
      { title: "Implementar parser async (cap. 4)", done: false },
      { title: "Publicar benchmark Go vs Rust", done: false },
      { title: "Escrever série de posts sobre async em produção", done: false },
    ],
  },
  {
    title: "Base Aeróbica & 10km Sub-48min",
    area: "saude",
    horizon: "Q4 2026 / Q1 2027",
    dueOn: "2027-03-30",
    milestones: [
      { title: "Definir periodização de 16 semanas", done: true, doneOn: "2026-10-12" },
      { title: "Ajustar sono para 7h30 por noite", done: true, doneOn: "2026-11-01" },
      { title: "8 semanas consecutivas de força", done: true, doneOn: "2026-12-19" },
      { title: "Iniciar protocolo Zona 2 (2x/semana)", done: false },
      { title: "Correr 10km em ritmo alvo sub-48min", done: false },
    ],
  },
];

function buildPlans(
  ownerId: Id,
  areaBySlug: Map<string, Id>,
): { plans: Plan[]; milestones: Milestone[] } {
  const plans: Plan[] = [];
  const milestones: Milestone[] = [];
  let milestoneIndex = 0;
  for (const [planIndex, spec] of PLAN_SPECS.entries()) {
    const areaId = areaBySlug.get(spec.area);
    if (!areaId) throw new Error(`seed: unknown area ${spec.area}`);
    const planId = seedId(ID_PREFIX.plan, planIndex + 1);
    plans.push({
      id: planId,
      ownerId,
      title: spec.title,
      areaId,
      horizon: spec.horizon,
      dueOn: spec.dueOn,
      status: "active",
    });
    for (const [sortIndex, milestone] of spec.milestones.entries()) {
      milestoneIndex += 1;
      milestones.push({
        id: seedId(ID_PREFIX.milestone, milestoneIndex),
        planId,
        ownerId,
        title: milestone.title,
        done: milestone.done,
        doneAt: milestone.done && milestone.doneOn ? at(milestone.doneOn, "12:00") : null,
        sort: sortIndex + 1,
      });
    }
  }
  return { plans, milestones };
}

function buildHabits(
  ownerId: Id,
  areaBySlug: Map<string, Id>,
): { habits: Habit[]; habitLogs: SeedHabitLog[] } {
  const specs: Array<{
    name: string;
    area: "saude" | "estudos" | "casa";
    dates: CalendarDate[];
  }> = [
    {
      name: "Zero tela na 1ª hora",
      area: "saude",
      // 10 earlier days, gap Dec 1–8, then 12 consecutive days → streak 12.
      dates: [
        ...dateRange("2026-11-21", "2026-11-30"),
        ...dateRange("2026-12-09", "2026-12-20"),
      ],
    },
    {
      name: "2,5L de água",
      area: "saude",
      // Only Dec 1 missing → streak 19.
      dates: [
        ...dateRange("2026-11-21", "2026-11-30"),
        ...dateRange("2026-12-02", "2026-12-20"),
      ],
    },
    {
      name: "Leitura técnica (20 min)",
      area: "estudos",
      // 6 consecutive days → streak 6.
      dates: [
        ...dateRange("2026-11-21", "2026-11-30"),
        ...dateRange("2026-12-15", "2026-12-20"),
      ],
    },
    {
      name: "Revisar Inbox antes de dormir",
      area: "casa",
      // Done Dec 16–19, still open today → 3/4 done today, streak 4 alive.
      dates: [
        ...dateRange("2026-11-21", "2026-11-30"),
        ...dateRange("2026-12-16", "2026-12-19"),
      ],
    },
  ];

  const habits: Habit[] = [];
  const habitLogs: SeedHabitLog[] = [];
  let logIndex = 0;
  for (const [habitIndex, spec] of specs.entries()) {
    const areaId = areaBySlug.get(spec.area);
    if (!areaId) throw new Error(`seed: unknown area ${spec.area}`);
    const habitId = seedId(ID_PREFIX.habit, habitIndex + 1);
    habits.push({
      id: habitId,
      ownerId,
      name: spec.name,
      areaId,
      cadence: "daily",
      targetPerWeek: 7,
      active: true,
      sort: habitIndex + 1,
    });
    for (const onDate of spec.dates) {
      logIndex += 1;
      habitLogs.push({
        id: seedId(ID_PREFIX.habitLog, logIndex),
        ownerId,
        habitId,
        onDate,
        done: true,
        createdAt: at(onDate, "21:30"),
      });
    }
  }
  return { habits, habitLogs };
}

function buildReview(ownerId: Id): Review {
  return {
    id: seedId(ID_PREFIX.review, 1),
    ownerId,
    weekStart: SEED_WEEK_START,
    advances: [
      "Simulação de failover em staging validada com latência p99 estável",
      "4 treinos de força concluídos sem falhar nenhum dia útil",
      "CLI log-slicer-rs publicada e documentada no GitHub",
    ],
    blockers: "",
    drops: "",
    nextWeek: "",
    aiAudit:
      "Você entregou 92% das demandas de trabalho no prazo, mas adiou tarefas de portfólio 4 vezes em média. O padrão não é falta de foco, é falta de bloco de tempo para o que não tem cobrança externa.",
    status: "draft",
    completedAt: null,
  };
}

const IDEA_PROMOTION_DAYS: Record<number, CalendarDate> = {
  // index (1-based idea number) → day the idea became project/task.
  8: "2026-12-03",
  9: "2026-12-12",
};

function buildXpEvents(
  ownerId: Id,
  tasks: Task[],
  habitLogs: SeedHabitLog[],
  ideas: Idea[],
): SeedXpEvent[] {
  const events: SeedXpEvent[] = [];
  let index = 0;
  const push = (event: Omit<SeedXpEvent, "id" | "ownerId">) => {
    index += 1;
    events.push({ id: seedId(ID_PREFIX.xpEvent, index), ownerId, ...event });
  };

  for (const log of habitLogs) {
    if (!log.done) continue;
    push({
      kind: "habit_done",
      points: FIXED_ACTION_XP.habit_done,
      refId: log.habitId,
      onDate: log.onDate,
      createdAt: at(log.onDate, "21:45"),
    });
  }

  for (const task of tasks) {
    if (task.status !== "concluida" || task.completedAt === null) continue;
    push({
      kind: "task_completed",
      points: taskCompletionXp(task.priority),
      refId: task.id,
      onDate: toCalendarDate(task.completedAt),
      createdAt: task.completedAt,
    });
  }

  for (const idea of ideas) {
    const ideaIndex = Number.parseInt(idea.id.slice(-4), 16);
    const promotedOn = IDEA_PROMOTION_DAYS[ideaIndex];
    if (!promotedOn) continue;
    push({
      kind: "idea_promoted",
      points: FIXED_ACTION_XP.idea_promoted,
      refId: idea.id,
      onDate: promotedOn,
      createdAt: at(promotedOn, "12:00"),
    });
  }

  // Dec 1 is a rest day: only a capture (never counts toward streak), so the
  // ledger still spans 30 days while the active streak stays 19 days (Dec 2–20).
  push({
    kind: "capture",
    points: FIXED_ACTION_XP.capture,
    refId: null,
    onDate: "2026-12-01",
    createdAt: at("2026-12-01", "11:00"),
  });

  return events;
}

const WEEKDAY_FOCUS_MINUTES = [30, 150, 135, 120, 150, 105, 45] as const; // Sun..Sat
const CURRENT_WEEK_FOCUS_MINUTES: Record<CalendarDate, number> = {
  "2026-12-14": 180,
  "2026-12-15": 150,
  "2026-12-16": 140,
  "2026-12-17": 120,
  "2026-12-18": 150,
  "2026-12-19": 60,
  "2026-12-20": 60,
};

/** Focus minutes per day across the 30-day window; week 51 sums to 860 (14h20m). */
export function buildFocusEntries(): FocusEntry[] {
  const entries: FocusEntry[] = [];
  for (const onDate of dateRange(SEED_WINDOW_START, SEED_TODAY)) {
    const fixed = CURRENT_WEEK_FOCUS_MINUTES[onDate];
    if (fixed !== undefined) {
      entries.push({ onDate, minutes: fixed });
      continue;
    }
    const weekday = new Date(`${onDate}T12:00:00.000Z`).getUTCDay();
    entries.push({ onDate, minutes: WEEKDAY_FOCUS_MINUTES[weekday] ?? 60 });
  }
  return entries;
}

/**
 * Builds the complete demo dataset for an owner. Deterministic: same owner id
 * always yields the same rows, so the SQL artifact and the golden test agree.
 */
export function buildSeedDataset(ownerId: Id = DEMO_OWNER_ID): SeedDataset {
  const areas = buildAreas(ownerId);
  const areaBySlug = new Map(areas.map((area) => [area.slug, area.id]));
  const tasks = buildTasks(ownerId, areaBySlug);
  const inboxItems = buildInboxItems(ownerId);
  const ideas = buildIdeas(ownerId, areaBySlug);
  const skills = buildSkills(ownerId);
  const experiences = buildExperiences(ownerId);
  const { plans, milestones } = buildPlans(ownerId, areaBySlug);
  const { habits, habitLogs } = buildHabits(ownerId, areaBySlug);
  const review = buildReview(ownerId);
  const xpEvents = buildXpEvents(ownerId, tasks, habitLogs, ideas);
  const focusEntries = buildFocusEntries();
  const profile: SeedProfile = {
    id: ownerId,
    displayName: "Rafael Mendes",
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
    streakCurrent: 19,
    streakLongest: 19,
    lastActiveOn: SEED_TODAY,
    createdAt: at("2026-11-01", "10:00"),
  };

  return {
    ownerId,
    email: SEED_OWNER_EMAIL,
    identityId: seedId(ID_PREFIX.identity, 1),
    today: SEED_TODAY,
    profile,
    areas,
    tasks,
    inboxItems,
    ideas,
    skills,
    experiences,
    plans,
    milestones,
    habits,
    habitLogs,
    review,
    xpEvents,
    focusEntries,
    snapshot: {
      id: seedId(ID_PREFIX.snapshot, 1),
      ownerId,
      computedOn: SEED_TODAY,
      windowDays: 30,
      createdAt: at(SEED_TODAY, "12:00"),
    },
  };
}

/** Row counts asserted by the golden contract. */
export const SEED_COUNTS = {
  areas: 6,
  activeTasks: TASK_COUNT_ACTIVE,
  completedThisWeek: TASK_COUNT_COMPLETED_THIS_WEEK,
  completedInWindow: 25,
  inbox: 7,
  ideas: 9,
  skills: 12,
  experiences: 6,
  plans: 4,
  habits: 4,
} as const;

/** Timestamp used by rows whose table has no domain-level createdAt. */
export const SEED_BASE_CREATED_AT = "2026-11-01T10:00:00.000Z";
/** Review draft opened on the anchor day. */
export const SEED_REVIEW_CREATED_AT = "2026-12-20T12:05:00.000-03:00";
