import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { E2E_TASKS_EMAIL, ensureE2eUser } from "./session";

type AreaSlug = "carreira" | "estudos" | "financas" | "saude" | "relacoes" | "casa";

/**
 * Deterministic uuid scoped to the owner: the shared E2E project keeps rows
 * from other runs (and orphaned rows of deleted E2E identities), so a fixed
 * literal id would collide on `areas_pkey` / `tasks_pkey`.
 */
function fixtureId(ownerId: string, key: string): string {
  const hex = createHash("sha1").update(`${ownerId}:${key}`).digest("hex");
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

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

/** Stable logical keys; the DB ids are derived from the owner via fixtureId. */
const TASK_KEY_PREFIX = "dddddddd-0000-4000-8000-0000000005";

/** The 14 active tasks of the Stitch "Tarefas" screen. */
export const TASK_FIXTURES: Array<{
  key: string;
  title: string;
  area: AreaSlug;
  energy: "alta" | "media" | "baixa";
  status: "foco" | "adiada" | "pendente" | "backlog";
  priority: "p1" | "p2" | "p3" | null;
  dueOffsetDays: number | null;
  postponedCount: number;
}> = [
  {
    key: `${TASK_KEY_PREFIX}01`,
    title: "Fechar RFC de arquitetura multi-região",
    area: "carreira",
    energy: "alta",
    status: "foco",
    priority: "p1",
    dueOffsetDays: 0,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}02`,
    title: "Atualizar currículo técnico e portfólio",
    area: "carreira",
    energy: "media",
    status: "adiada",
    priority: "p2",
    dueOffsetDays: -11,
    postponedCount: 4,
  },
  {
    key: `${TASK_KEY_PREFIX}03`,
    title: "Revisar aporte trimestral de ETFs",
    area: "financas",
    energy: "media",
    status: "pendente",
    priority: "p2",
    dueOffsetDays: 0,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}04`,
    title: "Rascunhar post sobre arquitetura multi-região",
    area: "carreira",
    energy: "media",
    status: "pendente",
    priority: null,
    dueOffsetDays: 2,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}05`,
    title: "Revisar proposta de promoção para Staff+",
    area: "carreira",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOffsetDays: null,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}06`,
    title: "Implementar parser async em Rust (cap. 4)",
    area: "estudos",
    energy: "alta",
    status: "backlog",
    priority: null,
    dueOffsetDays: 3,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}07`,
    title: "Publicar benchmark Go vs Rust",
    area: "estudos",
    energy: "media",
    status: "adiada",
    priority: null,
    dueOffsetDays: -10,
    postponedCount: 3,
  },
  {
    key: `${TASK_KEY_PREFIX}08`,
    title: "Ler post-mortem do incidente do Ledger Core",
    area: "estudos",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 1,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}09`,
    title: "Automatizar conciliação de faturas CSV",
    area: "financas",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOffsetDays: 21,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}10`,
    title: "Agendar check-up anual e revisar vitamina D",
    area: "saude",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 7,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}11`,
    title: "Planejar semana de treinos (força 4x)",
    area: "saude",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 1,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}12`,
    title: "Confirmar jantar com Lucas e Marina",
    area: "relacoes",
    energy: "media",
    status: "pendente",
    priority: null,
    dueOffsetDays: 2,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}13`,
    title: "Renovar seguro residencial e revisar apólice",
    area: "casa",
    energy: "baixa",
    status: "pendente",
    priority: null,
    dueOffsetDays: 7,
    postponedCount: 0,
  },
  {
    key: `${TASK_KEY_PREFIX}14`,
    title: "Trocar lâmpada 4000K e filtro da água da cozinha",
    area: "casa",
    energy: "baixa",
    status: "backlog",
    priority: null,
    dueOffsetDays: 16,
    postponedCount: 0,
  },
];

export const FOCO_TASK_KEY = `${TASK_KEY_PREFIX}01`;
export const PENDING_TASK_KEY = `${TASK_KEY_PREFIX}10`;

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

export interface TasksFixture {
  ownerId: string;
  focoTaskId: string;
  pendingTaskId: string;
}

/**
 * Rebuilds the 6 areas and 14 active tasks for the current E2E owner.
 *
 * Ids are derived from the owner id, so rows left by a deleted identity (or a
 * sibling run on the shared Supabase project) can never collide with this
 * run's rows. Areas are reused by slug when they already exist, and the tasks
 * are upserted after an owner-scoped reset — no delete-then-insert on ids that
 * another run may be using. Idempotent.
 */
export async function seedTasksScreenFixtures(): Promise<TasksFixture> {
  const admin = adminClient();
  const ownerId = await ensureE2eUser(E2E_TASKS_EMAIL);
  const taskIds = TASK_FIXTURES.map((row) => fixtureId(ownerId, `task:${row.key}`));

  const xpCleanup = await admin.from("xp_events").delete().in("ref_id", taskIds);
  if (xpCleanup.error) {
    throw new Error(`xp cleanup failed: ${xpCleanup.error.message}`);
  }
  const tasksCleanup = await admin.from("tasks").delete().eq("owner_id", ownerId);
  if (tasksCleanup.error) {
    throw new Error(`tasks cleanup failed: ${tasksCleanup.error.message}`);
  }

  const { data: existingAreas, error: areasReadError } = await admin
    .from("areas")
    .select("id, slug")
    .eq("owner_id", ownerId);
  if (areasReadError) {
    throw new Error(`areas lookup failed: ${areasReadError.message}`);
  }
  const areaIdBySlug = new Map<string, string>(
    ((existingAreas ?? []) as { id: string; slug: string }[]).map((row) => [
      row.slug,
      row.id,
    ]),
  );
  const missingAreas = AREA_FIXTURES.filter((row) => !areaIdBySlug.has(row.slug)).map(
    (row, index) => ({
      id: fixtureId(ownerId, `area:${row.slug}`),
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
  if (missingAreas.length > 0) {
    const areasInsert = await admin
      .from("areas")
      .upsert(missingAreas, { onConflict: "owner_id,slug", ignoreDuplicates: true });
    if (areasInsert.error) {
      throw new Error(`areas seed failed: ${areasInsert.error.message}`);
    }
    const { data: areasAfter, error: areasAfterError } = await admin
      .from("areas")
      .select("id, slug")
      .eq("owner_id", ownerId)
      .in(
        "slug",
        missingAreas.map((row) => row.slug),
      );
    if (areasAfterError) {
      throw new Error(`areas lookup failed: ${areasAfterError.message}`);
    }
    for (const row of (areasAfter ?? []) as { id: string; slug: string }[]) {
      areaIdBySlug.set(row.slug, row.id);
    }
  }
  const areaIdFor = (slug: AreaSlug): string => {
    const id = areaIdBySlug.get(slug);
    if (!id) throw new Error(`areas seed left no row for slug ${slug}`);
    return id;
  };

  const tasks = TASK_FIXTURES.map((row, index) => ({
    id: taskIds[index] as string,
    owner_id: ownerId,
    title: row.title,
    notes: null,
    area_id: areaIdFor(row.area),
    energy: row.energy,
    status: row.status,
    priority: row.priority,
    due_on: row.dueOffsetDays === null ? null : saoPauloDate(row.dueOffsetDays),
    postponed_count: row.postponedCount,
    completed_at: null,
  }));
  const tasksUpsert = await admin.from("tasks").upsert(tasks, { onConflict: "id" });
  if (tasksUpsert.error) {
    throw new Error(`tasks seed failed: ${tasksUpsert.error.message}`);
  }

  return {
    ownerId,
    focoTaskId: fixtureId(ownerId, `task:${FOCO_TASK_KEY}`),
    pendingTaskId: fixtureId(ownerId, `task:${PENDING_TASK_KEY}`),
  };
}

/** Restores one fixture row to its seeded status and removes its XP events. */
export async function restoreTaskFixture(taskId: string): Promise<void> {
  const admin = adminClient();
  const { data: rows, error: readError } = await admin
    .from("tasks")
    .select("title")
    .eq("id", taskId)
    .limit(1);
  if (readError) throw new Error(`task restore read failed: ${readError.message}`);
  const title = (rows?.[0] as { title?: string } | undefined)?.title;
  const fixture = TASK_FIXTURES.find((row) => row.title === title);
  if (!fixture) throw new Error(`task restore found no row for ${taskId}`);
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
