import { createHash } from "node:crypto";
import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { E2E_AI_EMAIL, ensureE2eUser } from "./session";

const LOCK_PATH = join(tmpdir(), "milife-e2e-assistant.lock");
const LOCK_TIMEOUT_MS = 120_000;

/**
 * Title of the deliberately overdue fixture task. The deterministic provider
 * headlines the oldest overdue task, so a 2020 due date wins over any row a
 * sibling spec may leave for the shared Supabase project.
 */
export const OVERDUE_TASK_TITLE = "E2E bloquear relatório";
/** Postponement-heavy task: the provider roasts it by count ("7 vezes"). */
export const POSTPONED_TASK_TITLE = "E2E revisar orçamento";
export const POSTPONED_COUNT = 7;

export interface PersistedChatRow {
  role: string;
  content: string;
  context: Record<string, unknown> | null;
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error(
      "E2E assistant fixture needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  }
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: process.env.SUPABASE_DB_SCHEMA ?? "milife" },
  });
}

/** Deterministic uuid so a rerun replaces its own rows instead of colliding. */
function fixtureId(ownerId: string, key: string): string {
  const hex = createHash("sha1").update(`${ownerId}:${key}`).digest("hex");
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function acquireAssistantLock(): Promise<() => Promise<void>> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(LOCK_PATH);
      return async () => {
        await rm(LOCK_PATH, { recursive: true, force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(LOCK_PATH);
        if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) {
          await rm(LOCK_PATH, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the E2E assistant fixture lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 120));
    }
  }
}

/** Wipes the AI identity's chat rows and fixture tasks. Never touches other owners. */
export async function resetAssistantData(ownerId: string): Promise<void> {
  const admin = adminClient();
  const { error: messagesError } = await admin
    .from("ai_messages")
    .delete()
    .eq("owner_id", ownerId);
  if (messagesError)
    throw new Error(`ai_messages cleanup failed: ${messagesError.message}`);
  const { error: tasksError } = await admin
    .from("tasks")
    .delete()
    .eq("owner_id", ownerId)
    .in("id", [fixtureId(ownerId, "task:overdue"), fixtureId(ownerId, "task:postponed")]);
  if (tasksError)
    throw new Error(`assistant tasks cleanup failed: ${tasksError.message}`);
}

/**
 * Two tasks that give the persona real domain numbers: one very overdue task
 * and one postponed seven times. Ids are derived from the owner so reruns are
 * idempotent.
 */
export async function seedAssistantTasks(ownerId: string): Promise<void> {
  const admin = adminClient();
  const now = new Date().toISOString();
  const rows = [
    {
      id: fixtureId(ownerId, "task:overdue"),
      owner_id: ownerId,
      title: OVERDUE_TASK_TITLE,
      notes: null,
      area_id: null,
      energy: "alta",
      status: "foco",
      priority: "p1",
      due_on: "2020-01-01",
      postponed_count: 0,
      completed_at: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: fixtureId(ownerId, "task:postponed"),
      owner_id: ownerId,
      title: POSTPONED_TASK_TITLE,
      notes: null,
      area_id: null,
      energy: "media",
      status: "adiada",
      priority: "p2",
      due_on: null,
      postponed_count: POSTPONED_COUNT,
      completed_at: null,
      created_at: now,
      updated_at: now,
    },
  ];
  const { error } = await admin.from("tasks").insert(rows);
  if (error) throw new Error(`assistant tasks insert failed: ${error.message}`);
}

/** Chat rows oldest first, straight from `ai_messages`. */
export async function listAssistantMessages(
  ownerId: string,
): Promise<PersistedChatRow[]> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("ai_messages")
    .select("role, content, context")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`ai_messages lookup failed: ${error.message}`);
  return (data ?? []) as PersistedChatRow[];
}

/**
 * Serializes assistant specs (two browser projects share the AI identity),
 * resets its chat + fixture tasks, then guarantees cleanup even on failure.
 */
export async function withAssistantFixture(
  run: (ownerId: string) => Promise<void>,
): Promise<void> {
  const release = await acquireAssistantLock();
  const ownerId = await ensureE2eUser(E2E_AI_EMAIL);
  try {
    await resetAssistantData(ownerId);
    await seedAssistantTasks(ownerId);
    await run(ownerId);
  } finally {
    try {
      await resetAssistantData(ownerId);
    } finally {
      await release();
    }
  }
}
