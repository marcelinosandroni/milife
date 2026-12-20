import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { AREAS_E2E_EMAIL, ensureE2eUserId } from "./session";

/**
 * Seed for screen 05 E2E: the 6 Stitch pillars (same names, intentions and
 * pulses as `src/lib/seed/dataset.ts`), their active task/plan counts and the
 * week-51 review, written for the E2E identity through the admin client.
 *
 * IDs are derived from the owner id, so the fixture is idempotent: parallel
 * workers and repeated runs upsert the same rows instead of duplicating the
 * pillars or racing on cleanup.
 */

export interface AreasFixtureArea {
  slug: string;
  namePt: string;
  nameEn: string;
  intentionPt: string;
  intentionEn: string;
  pulse: "em_alta" | "atencao" | "estavel";
  activeTasks: number;
  activePlans: number;
}

export const AREAS_FIXTURE: readonly AreasFixtureArea[] = [
  {
    slug: "carreira",
    namePt: "Carreira",
    nameEn: "Career",
    intentionPt: "Trabalho que importa, sem ruído.",
    intentionEn: "Work that matters, without noise.",
    pulse: "em_alta",
    activeTasks: 4,
    activePlans: 1,
  },
  {
    slug: "estudos",
    namePt: "Estudos",
    nameEn: "Studies",
    intentionPt: "Aprender algo difícil toda semana.",
    intentionEn: "Learn something hard every week.",
    pulse: "atencao",
    activeTasks: 3,
    activePlans: 1,
  },
  {
    slug: "saude",
    namePt: "Saúde",
    nameEn: "Health",
    intentionPt: "Corpo forte, mente calma.",
    intentionEn: "Strong body, calm mind.",
    pulse: "estavel",
    activeTasks: 2,
    activePlans: 1,
  },
  {
    slug: "financas",
    namePt: "Finanças",
    nameEn: "Finance",
    intentionPt: "Liberdade comprada em silêncio.",
    intentionEn: "Freedom bought in silence.",
    pulse: "estavel",
    activeTasks: 2,
    activePlans: 1,
  },
  {
    slug: "relacoes",
    namePt: "Relações",
    nameEn: "Relationships",
    intentionPt: "Presença em vez de pressa.",
    intentionEn: "Presence over hurry.",
    pulse: "atencao",
    activeTasks: 1,
    activePlans: 0,
  },
  {
    slug: "casa",
    namePt: "Casa",
    nameEn: "Home",
    intentionPt: "Base pronta para o foco.",
    intentionEn: "The base that is ready for focus.",
    pulse: "estavel",
    activeTasks: 2,
    activePlans: 0,
  },
];

export const AREAS_FIXTURE_WEEK_START = "2026-12-14";
export const AREAS_FIXTURE_WEEK_NUMBER = 51;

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

/** Deterministic UUID for one fixture row (stable per owner and key). */
export function fixtureId(ownerId: string, kind: string, key: string): string {
  const hex = createHash("sha256")
    .update(`milife-e2e-areas:${ownerId}:${kind}:${key}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const CREATED_AT = "2026-12-01T12:00:00.000Z";

/** Upserts the pillars, counters and review for the E2E owner. */
export async function seedAreasFixture(): Promise<{ ownerId: string }> {
  const admin = adminClient();
  const ownerId = await ensureE2eUserId(AREAS_E2E_EMAIL);

  const areaRows = AREAS_FIXTURE.map((area, index) => {
    const id = fixtureId(ownerId, "area", area.slug);
    return {
      id,
      owner_id: ownerId,
      slug: area.slug,
      name_pt: area.namePt,
      name_en: area.nameEn,
      intention_pt: area.intentionPt,
      intention_en: area.intentionEn,
      pulse: area.pulse,
      sort: index + 1,
      created_at: CREATED_AT,
    };
  });

  const taskRows = AREAS_FIXTURE.flatMap((area, areaIndex) => {
    const areaId = fixtureId(ownerId, "area", area.slug);
    return Array.from({ length: area.activeTasks }, (_, taskIndex) => ({
      id: fixtureId(ownerId, "task", `${area.slug}:${taskIndex}`),
      owner_id: ownerId,
      title: `${area.namePt} · tarefa ${taskIndex + 1}`,
      notes: null,
      area_id: areaId,
      energy: taskIndex % 2 === 0 ? "alta" : "media",
      status: taskIndex % 2 === 0 ? "foco" : "pendente",
      priority: null,
      due_on: null,
      postponed_count:
        area.pulse === "atencao" && areaIndex === 1 && taskIndex === 0 ? 3 : 0,
      completed_at: null,
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    }));
  });

  const planRows = AREAS_FIXTURE.flatMap((area) => {
    const areaId = fixtureId(ownerId, "area", area.slug);
    return Array.from({ length: area.activePlans }, (_, planIndex) => ({
      id: fixtureId(ownerId, "plan", `${area.slug}:${planIndex}`),
      owner_id: ownerId,
      title: `${area.namePt} · plano ${planIndex + 1}`,
      area_id: areaId,
      horizon: "Q4 2026",
      due_on: "2026-12-31",
      status: "active",
    }));
  });

  const reviewRow = {
    id: fixtureId(ownerId, "review", AREAS_FIXTURE_WEEK_START),
    owner_id: ownerId,
    week_start: AREAS_FIXTURE_WEEK_START,
    advances: [],
    blockers: "",
    drops: "",
    next_week: "",
    ai_audit: null,
    status: "done",
    completed_at: "2026-12-20T15:05:00.000Z",
  };

  const upsert = async (table: string, rows: Record<string, unknown>[]) => {
    if (rows.length === 0) return;
    const { error } = await admin.from(table).upsert(rows, { onConflict: "id" });
    if (error) throw new Error(`areas fixture ${table} failed: ${error.message}`);
  };

  await upsert("areas", areaRows);
  await upsert("tasks", taskRows);
  await upsert("plans", planRows);
  await upsert("reviews", [reviewRow]);
  return { ownerId };
}
