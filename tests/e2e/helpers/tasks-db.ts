import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { E2E_EMAIL } from "./session";

/**
 * Fixed UUIDs for the /tarefas fixtures so parallel runs upsert the same rows
 * instead of multiplying them: the queue always shows 14 active tasks.
 */
const AREA_IDS = {
  carreira: "dddddddd-0000-4000-8000-000000000401",
  estudos: "dddddddd-0000-4000-8000-000000000402",
  financas: "dddddddd-0000-4000-8000-000000000403",
  saude: "dddddddd-0000-4000-8000-000000000404",
  relacoes: "dddddddd-0000-4000-8000-000000000405",
  casa: "dddddddd-0000-4000-8000-000000000406",
} as const;

type AreaSlug = keyof typeof AREA_IDS;

const AREA_FIXTURES: Array<{
  slug: AreaSlug;
  namePt: string;
  nameEn: string;
  pulse: "em_alta" | "atencao" | "estavel";
}> = [
  { slug: "carreira", namePt: "Carreira", nameEn: "Career", pulse: "em_alta" },
  { slug: "estudos", namePt: "Estudos", nameEn: "Studies", pulse: "estavel" },
  { slug: "financas", namePt: "Finanças", nameEn: "Finances", pulse: "atencao" },
  { slug: "saude", namePt: "Saúde", nameEn: "Health", pulse: "estavel" },
  { slug: "relacoes", namePt: "Relações", nameEn: "Relationships", pulse: "estavel" },
  { slug: "casa", namePt: "Casa", nameEn: "Home", pulse: "estavel" },
];

const TASK_ID_PREFIX = "dddddddd-0000-4000-8000-0000000005";

/** The 14 active tasks of the Stitch "Tarefas" screen. */
export const TASK_FIXTURES: Array<{
  id: string;
  title: string;
  area: AreaSlug;
  energy: "alta" | "media" | "baixa";
  status: "foco" | "adiada" | "pendente" | "backlog";
  priority: "p1" | "p2" | "p3" | null;
  dueOffsetDays: number | null;
  postponedCount: number;
}> = [
  {
    id: `${TASK_ID_PREFIX}01`,
    title: "Fechar RFC de arquitetura multi-região",
    area: "carreira",
    energy: "alta",
    status: "foco",
    priority: "p1",
    dueOffsetDays: 0,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}02`,
    title: "Atualizar currículo técnico e portfólio",
    area: "carreira",
    energy: "media",
    status: "adiada",
    priority: "p2",
    dueOffsetDays: -11,
    postponedCount: 4,
  },
  {
    id: `${TASK_ID_PREFIX}03`,
    title: "Revisar aporte trimestral de ETFs",
    area: "financas",
    energy: "media",
    status: "pendente",
    priority: "p2",
    dueOffsetDays: 0,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}04`,
    title: "Rascunhar post sobre arquitetura multi-região",
    area: "carreira",
    energy: "media",
    status: "pendente",
    priority: null,
    dueOffsetDays: 2,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}05`,
    title: "Revisar proposta de promoção para Staff+",
    area: "carreira",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOffsetDays: null,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}06`,
    title: "Implementar parser async em Rust (cap. 4)",
    area: "estudos",
    energy: "alta",
    status: "backlog",
    priority: null,
    dueOffsetDays: 3,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}07`,
    title: "Publicar benchmark Go vs Rust",
    area: "estudos",
    energy: "media",
    status: "adiada",
    priority: null,
    dueOffsetDays: -10,
    postponedCount: 3,
  },
  {
    id: `${TASK_ID_PREFIX}08`,
    title: "Ler post-mortem do incidente do Ledger Core",
    area: "estudos",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 1,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}09`,
    title: "Automatizar conciliação de faturas CSV",
    area: "financas",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOffsetDays: 21,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}10`,
    title: "Agendar check-up anual e revisar vitamina D",
    area: "saude",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 7,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}11`,
    title: "Planejar semana de treinos (força 4x)",
    area: "saude",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 1,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}12`,
    title: "Confirmar jantar com Lucas e Marina",
    area: "relacoes",
    energy: "media",
    status: "pendente",
    priority: null,
    dueOffsetDays: 2,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}13`,
    title: "Renovar seguro residencial e revisar apólice",
    area: "casa",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 7,
    postponedCount: 0,
  },
  {
    id: `${TASK_ID_PREFIX}14`,
    title: "Trocar lâmpada 4000K e filtro da água da cozinha",
    area: "casa",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOffsetDays: 16,
    postponedCount: 0,
  },
];

export const FOCO_TASK_ID = `${TASK_ID_PREFIX}01`;
export const PENDING_TASK_ID = `${TASK_ID_PREFIX}10`;

const TASKS_LOCK = join(tmpdir(), "milife-e2e-tasks.lock");
const LOCK_TIMEOUT_MS = 90_000;

/**
 * The queue is shared state (complete/postpone mutate rows), and Playwright
 * runs browsers in parallel. Serialize every /tarefas test across processes so
 * one browser never observes the row another just completed.
 */
export async function withTasksLock<T>(run: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(TASKS_LOCK);
      await writeFile(join(TASKS_LOCK, "pid"), String(process.pid));
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (await lockIsStale()) {
        await rm(TASKS_LOCK, { recursive: true, force: true });
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the E2E tasks lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 80));
    }
  }
  try {
    return await run();
  } finally {
    await rm(TASKS_LOCK, { recursive: true, force: true });
  }
}

/**
 * A lock left behind by a killed worker would block every later run until the
 * mtime threshold. The owner writes its pid, so a missing process frees it at
 * once; the mtime threshold still covers a hung-but-alive owner.
 */
async function lockIsStale(): Promise<boolean> {
  try {
    const info = await stat(TASKS_LOCK);
    if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) return true;
  } catch {
    return true;
  }
  try {
    const pid = Number((await readFile(join(TASKS_LOCK, "pid"), "utf8")).trim());
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
        return false;
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ESRCH";
      }
    }
  } catch {
    return false;
  }
  return false;
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error("E2E needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: process.env.SUPABASE_DB_SCHEMA ?? "milife" },
  });
}

async function ensureE2eUser(admin: ReturnType<typeof adminClient>): Promise<string> {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const match = data.users.find(
      (user) => user.email?.toLowerCase() === E2E_EMAIL.toLowerCase(),
    );
    if (match) return match.id;
    if (data.users.length < 200) break;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: E2E_EMAIL,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(error?.message ?? "could not create E2E user");
  return data.user.id;
}

/** São Paulo calendar date shifted by `offsetDays`, as YYYY-MM-DD. */
function saoPauloDate(offsetDays: number): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/**
 * Rebuilds the 6 areas and 14 active tasks for the current E2E owner.
 *
 * Global teardown deletes the E2E auth user after every run, so rows left by
 * a previous run still carry the old owner_id. Upserting them would rewrite
 * owner_id and trip the composite `tasks_area_fkey` (owner_id, area_id). Delete
 * the fixtures and insert them fresh for the current owner instead. Idempotent.
 */
export async function seedTasksScreenFixtures(): Promise<void> {
  const admin = adminClient();
  const ownerId = await ensureE2eUser(admin);
  const taskIds = TASK_FIXTURES.map((row) => row.id);
  const areaIds = Object.values(AREA_IDS);

  const xpCleanup = await admin.from("xp_events").delete().in("ref_id", taskIds);
  if (xpCleanup.error) {
    throw new Error(`xp cleanup failed: ${xpCleanup.error.message}`);
  }
  const tasksCleanup = await admin.from("tasks").delete().in("id", taskIds);
  if (tasksCleanup.error) {
    throw new Error(`tasks cleanup failed: ${tasksCleanup.error.message}`);
  }
  const areasCleanup = await admin.from("areas").delete().in("id", areaIds);
  if (areasCleanup.error) {
    throw new Error(`areas cleanup failed: ${areasCleanup.error.message}`);
  }

  const existingAreas = await admin
    .from("areas")
    .select("id,slug")
    .eq("owner_id", ownerId)
    .in(
      "slug",
      AREA_FIXTURES.map((row) => row.slug),
    );
  if (existingAreas.error) {
    throw new Error(`areas lookup failed: ${existingAreas.error.message}`);
  }
  const areaIdBySlug: Record<string, string> = {};
  for (const row of (existingAreas.data ?? []) as Array<{ id: string; slug: string }>) {
    areaIdBySlug[row.slug] = row.id;
  }
  const areas = AREA_FIXTURES.filter((row) => !(row.slug in areaIdBySlug)).map(
    (row, index) => ({
      id: AREA_IDS[row.slug],
      owner_id: ownerId,
      slug: row.slug,
      name_pt: row.namePt,
      name_en: row.nameEn,
      intention_pt: "Intenção de teste.",
      intention_en: "Test intention.",
      pulse: row.pulse,
      sort: index + 1,
    }),
  );
  if (areas.length > 0) {
    const areasInsert = await admin.from("areas").insert(areas);
    if (areasInsert.error) {
      throw new Error(`areas seed failed: ${areasInsert.error.message}`);
    }
    for (const row of areas) areaIdBySlug[row.slug] = row.id;
  }

  const tasks = TASK_FIXTURES.map((row) => ({
    id: row.id,
    owner_id: ownerId,
    title: row.title,
    notes: null,
    area_id: areaIdBySlug[row.area],
    energy: row.energy,
    status: row.status,
    priority: row.priority,
    due_on: row.dueOffsetDays === null ? null : saoPauloDate(row.dueOffsetDays),
    postponed_count: row.postponedCount,
    completed_at: null,
  }));
  const tasksInsert = await admin.from("tasks").insert(tasks);
  if (tasksInsert.error) {
    throw new Error(`tasks seed failed: ${tasksInsert.error.message}`);
  }
}

/** Restores one fixture row to its seeded status and removes its XP events. */
export async function restoreTaskFixture(taskId: string): Promise<void> {
  const admin = adminClient();
  const fixture = TASK_FIXTURES.find((row) => row.id === taskId);
  if (!fixture) throw new Error(`unknown task fixture ${taskId}`);
  const { data, error } = await admin
    .from("tasks")
    .update({
      status: fixture.status,
      postponed_count: fixture.postponedCount,
      due_on: fixture.dueOffsetDays === null ? null : saoPauloDate(fixture.dueOffsetDays),
      completed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", taskId)
    .select("owner_id");
  if (error) throw new Error(`task restore failed: ${error.message}`);
  const ownerId = (data?.[0] as { owner_id?: string } | undefined)?.owner_id;
  if (!ownerId) throw new Error(`task restore found no row for ${taskId}`);
  const xpDelete = await admin.from("xp_events").delete().eq("ref_id", taskId);
  if (xpDelete.error) throw new Error(`xp restore failed: ${xpDelete.error.message}`);
}

export interface TaskRowState {
  status: string;
  postponedCount: number;
  completedAt: string | null;
}

export async function readTaskRow(taskId: string): Promise<TaskRowState> {
  const { data, error } = await adminClient()
    .from("tasks")
    .select("status, postponed_count, completed_at")
    .eq("id", taskId)
    .single();
  if (error || !data) throw new Error(error?.message ?? "task row not found");
  const row = data as {
    status: string;
    postponed_count: number;
    completed_at: string | null;
  };
  return {
    status: row.status,
    postponedCount: row.postponed_count,
    completedAt: row.completed_at,
  };
}

export interface XpEventState {
  kind: string;
  points: number;
}

export async function readXpEventsForTask(taskId: string): Promise<XpEventState[]> {
  const { data, error } = await adminClient()
    .from("xp_events")
    .select("kind, points")
    .eq("ref_id", taskId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<{ kind: string; points: number }>).map((row) => ({
    kind: row.kind,
    points: row.points,
  }));
}
