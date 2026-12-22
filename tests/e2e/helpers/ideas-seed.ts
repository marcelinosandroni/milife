import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { IDEAS_E2E_EMAIL } from "./session";

/**
 * Deterministic dataset for the /ideias E2E suite. It mirrors the demo seed
 * (7 incubating + 1 promoted + 1 tasked = 22% conversion) under its own
 * allowlisted owner (`IDEAS_E2E_EMAIL`), so the shell/auth specs never see it.
 *
 * Fixed UUIDs let seed and cleanup be idempotent; Playwright runs chromium and
 * firefox in parallel against one Supabase project, so the suite serializes on
 * a filesystem lock around seed → test → cleanup.
 */

const IDEAS_LOCK = join(tmpdir(), "milife-e2e-ideas-suite.lock");
const LOCK_TIMEOUT_MS = 180_000;

const AREA_IDS = {
  carreira: "a0ea0000-0000-4000-8000-000000000001",
  estudos: "a0ea0000-0000-4000-8000-000000000002",
  saude: "a0ea0000-0000-4000-8000-000000000003",
  financas: "a0ea0000-0000-4000-8000-000000000004",
  relacoes: "a0ea0000-0000-4000-8000-000000000005",
  casa: "a0ea0000-0000-4000-8000-000000000006",
} as const;

export const IDEA_IDS = {
  benchmark: "1dea0000-0000-4000-8000-000000000001",
  cli: "1dea0000-0000-4000-8000-000000000002",
  readingGroup: "1dea0000-0000-4000-8000-000000000003",
  co2Sensor: "1dea0000-0000-4000-8000-000000000004",
  zone2: "1dea0000-0000-4000-8000-000000000005",
  offline: "1dea0000-0000-4000-8000-000000000006",
  newsletter: "1dea0000-0000-4000-8000-000000000007",
  article: "1dea0000-0000-4000-8000-000000000008",
  portfolio: "1dea0000-0000-4000-8000-000000000009",
} as const;

const AREAS = [
  {
    id: AREA_IDS.carreira,
    slug: "carreira",
    name_pt: "Carreira",
    name_en: "Career",
    intention_pt: "Trabalho que importa, sem ruído.",
    intention_en: "Work that matters, without noise.",
    pulse: "em_alta",
    sort: 1,
  },
  {
    id: AREA_IDS.estudos,
    slug: "estudos",
    name_pt: "Estudos",
    name_en: "Studies",
    intention_pt: "Aprender algo difícil toda semana.",
    intention_en: "Learn something hard every week.",
    pulse: "atencao",
    sort: 2,
  },
  {
    id: AREA_IDS.saude,
    slug: "saude",
    name_pt: "Saúde",
    name_en: "Health",
    intention_pt: "Corpo forte, mente calma.",
    intention_en: "Strong body, calm mind.",
    pulse: "estavel",
    sort: 3,
  },
  {
    id: AREA_IDS.financas,
    slug: "financas",
    name_pt: "Finanças",
    name_en: "Finance",
    intention_pt: "Liberdade comprada em silêncio.",
    intention_en: "Freedom bought in silence.",
    pulse: "estavel",
    sort: 4,
  },
  {
    id: AREA_IDS.relacoes,
    slug: "relacoes",
    name_pt: "Relações",
    name_en: "Relationships",
    intention_pt: "Presença em vez de pressa.",
    intention_en: "Presence over hurry.",
    pulse: "atencao",
    sort: 5,
  },
  {
    id: AREA_IDS.casa,
    slug: "casa",
    name_pt: "Casa",
    name_en: "Home",
    intention_pt: "Base pronta para o foco.",
    intention_en: "A base that is ready for focus.",
    pulse: "estavel",
    sort: 6,
  },
] as const;

const IDEAS = [
  {
    id: IDEA_IDS.benchmark,
    title: "Benchmark de latência em Go vs Rust",
    body: "Comparar p99 e alocação em um serviço de parsing de logs.",
    area_id: AREA_IDS.carreira,
    kind: "conteudo",
    status: "incubating",
    created_at: "2026-12-14T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.cli,
    title: "CLI de conciliação de faturas CSV",
    body: "Um comando só: lê o CSV do banco, cruza com o ledger e cospe o diff.",
    area_id: AREA_IDS.financas,
    kind: "produto",
    status: "incubating",
    created_at: "2026-12-11T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.readingGroup,
    title: "Grupo de leitura de System Design",
    body: "Encontros quinzenais, um capítulo por vez, nota pública no fim.",
    area_id: AREA_IDS.estudos,
    kind: "estudo",
    status: "incubating",
    created_at: "2026-12-09T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.co2Sensor,
    title: "Sensor de CO2 no escritório",
    body: "Medir a qualidade do ar e acender um alerta quando passar de 1000 ppm.",
    area_id: AREA_IDS.casa,
    kind: "produto",
    status: "incubating",
    created_at: "2026-12-06T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.zone2,
    title: "Protocolo de corrida Zona 2",
    body: "Duas sessões por semana, 40 min, ritmo conversável.",
    area_id: AREA_IDS.saude,
    kind: "estudo",
    status: "incubating",
    created_at: "2026-12-03T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.offline,
    title: "Fim de semana offline na Serra",
    body: "Sair da cidade na sexta e voltar domingo sem notebook.",
    area_id: AREA_IDS.relacoes,
    kind: "outro",
    status: "incubating",
    created_at: "2026-12-01T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.newsletter,
    title: "Newsletter mensal de arquitetura de sistemas",
    body: "Um ensaio curto por mês sobre decisões reais de arquitetura.",
    area_id: AREA_IDS.carreira,
    kind: "conteudo",
    status: "incubating",
    created_at: "2026-12-10T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.article,
    title: "Publicar artigo: Outbox Pattern em Escala",
    body: "Virou projeto de escrita: o que aprendi operando o outbox em 100M msg/dia.",
    area_id: AREA_IDS.estudos,
    kind: "conteudo",
    status: "promoted",
    created_at: "2026-11-28T12:00:00.000Z",
  },
  {
    id: IDEA_IDS.portfolio,
    title: "Migrar portfólio para Astro + MDX",
    body: "Virou tarefa: portfólio estático, rápido e versionado no GitHub.",
    area_id: AREA_IDS.carreira,
    kind: "produto",
    status: "tasked",
    created_at: "2026-12-07T12:00:00.000Z",
  },
] as const;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Ideas E2E seed needs ${name} in the environment`);
  return value;
}

function dbClient() {
  const schema = process.env.SUPABASE_DB_SCHEMA ?? "milife";
  return createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { schema },
    },
  );
}

type IdeasDbClient = ReturnType<typeof dbClient>;

async function findIdeasUser(client: IdeasDbClient): Promise<string | null> {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`ideas-seed: listUsers failed: ${error.message}`);
    const match = data.users.find(
      (user) => user.email?.toLowerCase() === IDEAS_E2E_EMAIL.toLowerCase(),
    );
    if (match) return match.id;
    if (data.users.length < 200) break;
  }
  return null;
}

async function ensureIdeasUser(client: IdeasDbClient): Promise<string> {
  const existing = await findIdeasUser(client);
  if (existing) return existing;

  const { data, error } = await client.auth.admin.createUser({
    email: IDEAS_E2E_EMAIL,
    email_confirm: true,
  });
  if (data.user) return data.user.id;

  // Another worker/worktree may have created the same identity concurrently.
  const raced = await findIdeasUser(client);
  if (raced) return raced;
  throw new Error(`ideas-seed: createUser failed: ${error?.message ?? "unknown error"}`);
}

async function deleteOwnedRows(client: IdeasDbClient, ownerId: string): Promise<void> {
  for (const table of ["tasks", "xp_events", "achievements", "ideas", "areas"] as const) {
    const { error } = await client.from(table).delete().eq("owner_id", ownerId);
    if (error) throw new Error(`ideas-seed: cleanup ${table} failed: ${error.message}`);
  }
}

/**
 * Removes rows left under fixed fixture ids by previous runs whose auth user
 * was deleted by global teardown: their stale owner_id would otherwise make
 * the area upsert violate `ideas_area_fkey` / `tasks_area_fkey`.
 */
async function deleteFixedFixtureRows(client: IdeasDbClient): Promise<void> {
  const areaIds = Object.values(AREA_IDS);
  const tasks = await client.from("tasks").delete().in("area_id", areaIds);
  if (tasks.error)
    throw new Error(`ideas-seed: orphan tasks cleanup failed: ${tasks.error.message}`);
  const ideas = await client.from("ideas").delete().in("id", Object.values(IDEA_IDS));
  if (ideas.error)
    throw new Error(`ideas-seed: orphan ideas cleanup failed: ${ideas.error.message}`);
  const areas = await client.from("areas").delete().in("id", areaIds);
  if (areas.error)
    throw new Error(`ideas-seed: orphan areas cleanup failed: ${areas.error.message}`);
}

/** Deterministic seed: exactly 9 ideas (7 incubating / 1 promoted / 1 tasked). */
export async function seedIdeasForE2e(): Promise<void> {
  const client = dbClient();
  const ownerId = await ensureIdeasUser(client);
  await deleteFixedFixtureRows(client);
  await deleteOwnedRows(client, ownerId);

  const { error: areasError } = await client.from("areas").upsert(
    AREAS.map((area) => ({ ...area, owner_id: ownerId })),
    { onConflict: "id" },
  );
  if (areasError)
    throw new Error(`ideas-seed: areas upsert failed: ${areasError.message}`);

  const { error: ideasError } = await client
    .from("ideas")
    .insert(IDEAS.map((idea) => ({ ...idea, owner_id: ownerId })));
  if (ideasError)
    throw new Error(`ideas-seed: ideas insert failed: ${ideasError.message}`);
}

/** Removes everything the suite created for the ideas identity (keeps the auth user). */
export async function cleanupIdeasForE2e(): Promise<void> {
  const client = dbClient();
  const ownerId = await findIdeasUser(client);
  if (!ownerId) return;
  await deleteOwnedRows(client, ownerId);
}

/** Cross-process lock so chromium + firefox (and parallel worktrees) run one at a time. */
export async function acquireIdeasSuiteLock(): Promise<() => Promise<void>> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(IDEAS_LOCK);
      return async () => {
        await rm(IDEAS_LOCK, { recursive: true, force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(IDEAS_LOCK);
        if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) {
          await rm(IDEAS_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the ideas E2E suite lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 100));
    }
  }
}
