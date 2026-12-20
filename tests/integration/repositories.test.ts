import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { missionForDay, xpEventFor } from "@/lib/domain/gamification";
import type { Habit } from "@/lib/domain/habits";
import type { Milestone, Plan } from "@/lib/domain/plans";
import type { StoredHabitLog } from "@/lib/domain/ports";
import type { Task } from "@/lib/domain/tasks";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live integration through the ports: seeds fixture rows (mirroring the seed
 * shape) through the admin client, signs in as a real owner, and reads/writes
 * everything through `createSupabaseRepos` under RLS.
 *
 * Skips when Supabase env (URL + anon + service role) is absent. Locally run it
 * against the local stack by exporting `supabase status -o env` values as
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY /
 * SUPABASE_SERVICE_ROLE_KEY.
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

async function setup() {
  const config = parseSupabaseEnv();
  const url = config.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = config.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = config.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const schema = config.SUPABASE_DB_SCHEMA;
  const clientOptions = {
    db: { schema },
    auth: { persistSession: false, autoRefreshToken: false },
  };

  const admin = createClient(url, serviceKey, clientOptions);
  const email = `repos-${randomUUID()}@milife.test`;
  const password = randomUUID();
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(`createUser failed: ${created.error?.message ?? "no user"}`);
  }
  const ownerId = created.data.user.id;

  const insert = async (
    table: string,
    rows: Record<string, unknown> | Record<string, unknown>[],
  ) => {
    const result = await admin.from(table).insert(rows);
    if (result.error) {
      throw new Error(`seed ${table} failed: ${result.error.message}`);
    }
  };

  const ids = {
    area: randomUUID(),
    task: randomUUID(),
    inbox: randomUUID(),
    idea: randomUUID(),
    plan: randomUUID(),
    milestoneOpen: randomUUID(),
    milestoneDone: randomUUID(),
    skill: randomUUID(),
    experience: randomUUID(),
    habit: randomUUID(),
    review: randomUUID(),
    token: randomUUID(),
    otherArea: randomUUID(),
    otherTask: randomUUID(),
    otherInbox: randomUUID(),
  };
  const otherOwner = randomUUID();
  const tokenHash = randomBytes(32).toString("hex");
  const now = new Date("2026-12-20T12:00:00.000Z").toISOString();
  const mission = missionForDay(ownerId, "2026-12-20");

  await insert("profiles", {
    id: ownerId,
    display_name: "Repos Test",
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
    streak_current: 4,
    streak_longest: 7,
    last_active_on: "2026-12-19",
  });
  await insert("areas", [
    {
      id: ids.area,
      owner_id: ownerId,
      slug: "estudos",
      name_pt: "Estudos",
      name_en: "Studies",
      intention_pt: "Aprender sempre",
      intention_en: "Always learning",
      pulse: "em_alta",
      sort: 1,
    },
    {
      id: ids.otherArea,
      owner_id: otherOwner,
      slug: "estudos",
      name_pt: "Outro",
      name_en: "Other",
      intention_pt: "Outro",
      intention_en: "Other",
      pulse: "estavel",
      sort: 0,
    },
  ]);
  await insert("tasks", [
    {
      id: ids.task,
      owner_id: ownerId,
      title: "Estudar SQL",
      notes: "capítulo 3",
      area_id: ids.area,
      energy: "alta",
      status: "foco",
      priority: "p1",
      due_on: "2026-12-20",
      postponed_count: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: ids.otherTask,
      owner_id: otherOwner,
      title: "Tarefa de outro dono",
      area_id: null,
      energy: "baixa",
      status: "foco",
      priority: "p1",
      due_on: "2026-12-20",
      postponed_count: 0,
      created_at: now,
      updated_at: now,
    },
  ]);
  await insert("inbox_items", [
    {
      id: ids.inbox,
      owner_id: ownerId,
      raw_text: "Ideia nova #estudos",
      area_id: ids.area,
      status: "pending",
      created_at: now,
    },
    {
      id: ids.otherInbox,
      owner_id: otherOwner,
      raw_text: "Inbox de outro dono",
      area_id: null,
      status: "pending",
      created_at: now,
    },
  ]);
  await insert("ideas", {
    id: ids.idea,
    owner_id: ownerId,
    title: "App de hábitos",
    body: "texto da ideia",
    area_id: ids.area,
    kind: "produto",
    status: "incubating",
    created_at: now,
  });
  await insert("plans", {
    id: ids.plan,
    owner_id: ownerId,
    title: "Aprender SQL",
    area_id: ids.area,
    horizon: "3 meses",
    due_on: "2027-03-31",
    status: "active",
  });
  await insert("milestones", [
    {
      id: ids.milestoneOpen,
      plan_id: ids.plan,
      owner_id: ownerId,
      title: "Fundamentos",
      done: false,
      done_at: null,
      sort: 1,
    },
    {
      id: ids.milestoneDone,
      plan_id: ids.plan,
      owner_id: ownerId,
      title: "Joins",
      done: true,
      done_at: now,
      sort: 2,
    },
  ]);
  await insert("skills", {
    id: ids.skill,
    owner_id: ownerId,
    name: "SQL",
    level: 3,
    description: "consultas",
    evidence: "projeto interno",
    sort: 1,
  });
  await insert("experiences", {
    id: ids.experience,
    owner_id: ownerId,
    role: "Engineer",
    company: "Acme",
    start_year: 2022,
    end_year: null,
    impact: "entregou o módulo",
    sort: 1,
  });
  await insert("habits", {
    id: ids.habit,
    owner_id: ownerId,
    name: "Ler 10 páginas",
    area_id: ids.area,
    cadence: "daily",
    target_per_week: 7,
    active: true,
    sort: 1,
  });
  await insert("habit_logs", {
    owner_id: ownerId,
    habit_id: ids.habit,
    on_date: "2026-12-20",
    done: true,
  });
  await insert("reviews", {
    id: ids.review,
    owner_id: ownerId,
    week_start: "2026-12-14",
    advances: ["Avancei X", "Avancei Y"],
    blockers: "Sem tempo",
    drops: "Reels",
    next_week: "Terminar SQL",
    ai_audit: null,
    status: "done",
    completed_at: now,
  });
  await insert("xp_events", [
    { owner_id: ownerId, kind: "habit_done", points: 5, on_date: "2026-12-20" },
    {
      owner_id: ownerId,
      kind: "task_completed",
      points: 15,
      ref_id: ids.task,
      on_date: "2026-12-20",
    },
    { owner_id: otherOwner, kind: "capture", points: 1, on_date: "2026-12-20" },
  ]);
  await insert("achievements", {
    owner_id: ownerId,
    code: "first_win",
    unlocked_at: now,
  });
  await insert("daily_missions", {
    owner_id: ownerId,
    on_date: "2026-12-20",
    code: mission.code,
    title: mission.titlePt,
    xp: mission.xp,
    done: false,
  });
  await insert("insights_snapshots", {
    owner_id: ownerId,
    computed_on: "2026-12-20",
    window_days: 30,
    metrics: { procrastination: 4.2 },
  });
  await insert("ai_messages", [
    {
      owner_id: ownerId,
      role: "user",
      content: "Tô travado",
      context: null,
      created_at: now,
    },
    {
      owner_id: ownerId,
      role: "assistant",
      content: "Começa pela menor tarefa",
      context: { intent: "coach" },
      created_at: new Date(new Date(now).getTime() + 1000).toISOString(),
    },
  ]);
  await insert("mcp_tokens", {
    id: ids.token,
    owner_id: ownerId,
    name: "cli-test",
    token_hash: tokenHash,
    scopes: ["read", "write"],
  });
  await insert("audit_log", {
    owner_id: ownerId,
    tool: "tasks.list",
    params: { status: "foco" },
    result: { count: 1 },
    token_id: ids.token,
    idempotency_key: "idem-1",
  });

  const userClient = createClient(url, anonKey, clientOptions);
  const signedIn = await userClient.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    throw new Error(`signInWithPassword failed: ${signedIn.error.message}`);
  }
  const repos = createSupabaseRepos(userClient);

  return { admin, repos, ownerId, otherOwner, ids, tokenHash, now };
}

async function cleanup(ctx: Awaited<ReturnType<typeof setup>>) {
  const tables = [
    "audit_log",
    "mcp_tokens",
    "ai_messages",
    "insights_snapshots",
    "daily_missions",
    "achievements",
    "xp_events",
    "habit_logs",
    "habits",
    "reviews",
    "milestones",
    "plans",
    "experiences",
    "skills",
    "ideas",
    "inbox_items",
    "tasks",
    "areas",
  ];
  for (const table of tables) {
    await ctx.admin.from(table).delete().in("owner_id", [ctx.ownerId, ctx.otherOwner]);
  }
  await ctx.admin.from("profiles").delete().eq("id", ctx.ownerId);
  await ctx.admin.auth.admin.deleteUser(ctx.ownerId);
}

describe.skipIf(!hasEnv)("supabase repositories (ports) live", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;

  beforeAll(async () => {
    ctx = await setup();
  }, 30_000);

  afterAll(async () => {
    if (ctx) {
      await cleanup(ctx);
    }
  }, 30_000);

  it("reads the seeded fixtures through every port", async () => {
    const { repos, ids, ownerId } = ctx;

    const areas = await repos.areas.list();
    expect(areas).toHaveLength(1);
    expect(areas[0]?.id).toBe(ids.area);
    expect(areas[0]?.intentionPt).toBe("Aprender sempre");
    expect((await repos.areas.findBySlug("estudos"))?.id).toBe(ids.area);

    const tasks = await repos.tasks.list({
      status: "foco",
      areaId: ids.area,
      priority: "p1",
    });
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      id: ids.task,
      title: "Estudar SQL",
      status: "foco",
      energy: "alta",
      priority: "p1",
      dueOn: "2026-12-20",
      postponedCount: 1,
    });
    expect((await repos.tasks.findById(ids.task))?.title).toBe("Estudar SQL");

    const inbox = await repos.inbox.list({ status: "pending" });
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.rawText).toBe("Ideia nova #estudos");
    expect((await repos.inbox.findById(ids.inbox))?.areaId).toBe(ids.area);

    const ideas = await repos.ideas.list({ status: "incubating", areaId: ids.area });
    expect(ideas).toHaveLength(1);
    expect(ideas[0]?.title).toBe("App de hábitos");

    const plans = await repos.plans.list({ status: "active" });
    expect(plans).toHaveLength(1);
    expect(plans[0]?.horizon).toBe("3 meses");
    const milestones = await repos.plans.listMilestones(ids.plan);
    expect(milestones.map((m) => m.done)).toEqual([false, true]);
    expect(milestones[1]?.doneAt?.toISOString()).toBe(ctx.now);

    const skills = await repos.content.listSkills();
    expect(skills[0]).toMatchObject({
      id: ids.skill,
      level: 3,
      evidence: "projeto interno",
    });
    const experiences = await repos.content.listExperiences();
    expect(experiences[0]).toMatchObject({ id: ids.experience, endYear: null });
    const habits = await repos.content.listHabits({ active: true });
    expect(habits[0]?.id).toBe(ids.habit);
    const logs = await repos.content.listHabitLogs({
      habitId: ids.habit,
      from: "2026-12-20",
      to: "2026-12-20",
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      habitId: ids.habit,
      onDate: "2026-12-20",
      done: true,
    });

    const review = await repos.reviews.findByWeek("2026-12-14");
    expect(review).toMatchObject({
      id: ids.review,
      status: "done",
      advances: ["Avancei X", "Avancei Y"],
    });
    expect((await repos.reviews.list()).length).toBeGreaterThanOrEqual(1);

    const xpEvents = await repos.gamification.listXpEvents();
    expect(xpEvents.map((e) => e.kind).sort()).toEqual(["habit_done", "task_completed"]);
    expect(xpEvents.every((e) => e.ownerId === ownerId)).toBe(true);
    const achievements = await repos.gamification.listAchievements();
    expect(achievements.map((a) => a.code)).toEqual(["first_win"]);
    const mission = await repos.gamification.findDailyMission(ownerId, "2026-12-20");
    expect(mission?.code).toBe(missionForDay(ownerId, "2026-12-20").code);
    const streak = await repos.gamification.getStreak(ownerId);
    expect(streak).toEqual({ current: 4, longest: 7, lastActiveOn: "2026-12-19" });

    const snapshot = await repos.insights.findSnapshot(ownerId, "2026-12-20", 30);
    expect(snapshot?.metrics).toEqual({ procrastination: 4.2 });

    const messages = await repos.ai.listMessages();
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);

    const token = await ctx.repos.mcp.findTokenByHash(ctx.tokenHash);
    expect(token).toMatchObject({ id: ids.token, scopes: ["read", "write"] });
    const audit = await repos.mcp.findAuditByIdempotencyKey(ids.token, "idem-1");
    expect(audit?.tool).toBe("tasks.list");
  }, 30_000);

  it("writes through every port under RLS", async () => {
    const { repos, ownerId, ids, now } = ctx;
    const newTaskId = randomUUID();
    const task: Task = {
      id: newTaskId,
      ownerId,
      title: "Tarefa via port",
      notes: null,
      areaId: ids.area,
      energy: "media",
      status: "pendente",
      priority: "p2",
      dueOn: "2026-12-21",
      postponedCount: 0,
      completedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };
    const createdTask = await repos.tasks.create(task);
    expect(createdTask.id).toBe(newTaskId);
    const savedTask = await repos.tasks.save({
      ...createdTask,
      title: "Tarefa atualizada",
      status: "concluida",
      completedAt: new Date(now),
    });
    expect(savedTask.title).toBe("Tarefa atualizada");
    expect((await repos.tasks.findById(newTaskId))?.status).toBe("concluida");

    const inboxId = randomUUID();
    await repos.inbox.create({
      id: inboxId,
      ownerId,
      rawText: "Item novo",
      areaId: null,
      status: "pending",
      triagedKind: null,
      triagedId: null,
      createdAt: new Date(now),
      triagedAt: null,
    });
    const triaged = await repos.inbox.save({
      id: inboxId,
      ownerId,
      rawText: "Item novo",
      areaId: null,
      status: "triaged",
      triagedKind: "task",
      triagedId: newTaskId,
      createdAt: new Date(now),
      triagedAt: new Date(now),
    });
    expect(triaged.status).toBe("triaged");

    const ideaId = randomUUID();
    await repos.ideas.create({
      id: ideaId,
      ownerId,
      title: "Ideia via port",
      body: "",
      areaId: null,
      kind: "outro",
      status: "incubating",
      createdAt: new Date(now),
    });
    const promoted = await repos.ideas.save({
      id: ideaId,
      ownerId,
      title: "Ideia via port",
      body: "",
      areaId: null,
      kind: "outro",
      status: "promoted",
      createdAt: new Date(now),
    });
    expect(promoted.status).toBe("promoted");

    const planId = randomUUID();
    const plan: Plan = {
      id: planId,
      ownerId,
      title: "Plano via port",
      areaId: ids.area,
      horizon: "1 mês",
      dueOn: null,
      status: "active",
    };
    await repos.plans.create(plan);
    const milestoneId = randomUUID();
    const milestone: Milestone = {
      id: milestoneId,
      planId,
      ownerId,
      title: "Marco via port",
      done: false,
      doneAt: null,
      sort: 1,
    };
    await repos.plans.createMilestone(milestone);
    const doneMilestone = await repos.plans.saveMilestone({
      ...milestone,
      done: true,
      doneAt: new Date(now),
    });
    expect(doneMilestone.done).toBe(true);

    const habit: Habit = {
      id: randomUUID(),
      ownerId,
      name: "Hábito via port",
      areaId: ids.area,
      cadence: "daily",
      targetPerWeek: 7,
      active: true,
      sort: 2,
    };
    await repos.content.createHabit(habit);
    const log: StoredHabitLog = {
      ownerId,
      habitId: habit.id,
      onDate: "2026-12-21",
      done: true,
    };
    await repos.content.saveHabitLog(log);
    const toggled = await repos.content.saveHabitLog({ ...log, done: false });
    expect(toggled.done).toBe(false);

    const reviewId = randomUUID();
    await repos.reviews.create({
      id: reviewId,
      ownerId,
      weekStart: "2026-12-21",
      advances: ["Comecei"],
      blockers: "",
      drops: "",
      nextWeek: "",
      aiAudit: null,
      status: "draft",
      completedAt: null,
    });
    const doneReview = await repos.reviews.save({
      id: reviewId,
      ownerId,
      weekStart: "2026-12-21",
      advances: ["Comecei", "Terminei"],
      blockers: "",
      drops: "",
      nextWeek: "Próxima",
      aiAudit: null,
      status: "done",
      completedAt: new Date(now),
    });
    expect(doneReview.status).toBe("done");

    await repos.gamification.record([
      xpEventFor({ kind: "capture" }, "2026-12-21", inboxId),
    ]);
    const events = await repos.gamification.listXpEvents();
    expect(events[0]).toMatchObject({ kind: "capture", points: 1, refId: inboxId });

    await repos.gamification.unlockAchievement(ownerId, "first_win", new Date(now));
    await repos.gamification.unlockAchievement(ownerId, "streak_3", new Date(now));
    const unlocked = await repos.gamification.listAchievements();
    expect(unlocked.map((a) => a.code).sort()).toEqual(["first_win", "streak_3"]);

    await repos.gamification.saveDailyMission({
      ownerId,
      onDate: "2026-12-21",
      code: "complete_p1",
      title: "Conclua 1 P1",
      xp: 20,
      done: false,
    });
    await repos.gamification.markDailyMissionDone(ownerId, "2026-12-21");
    expect((await repos.gamification.findDailyMission(ownerId, "2026-12-21"))?.done).toBe(
      true,
    );

    await repos.gamification.saveStreak(ownerId, {
      current: 5,
      longest: 7,
      lastActiveOn: "2026-12-20",
    });
    expect(await repos.gamification.getStreak(ownerId)).toEqual({
      current: 5,
      longest: 7,
      lastActiveOn: "2026-12-20",
    });

    const savedSnapshot = await repos.insights.saveSnapshot({
      ownerId,
      computedOn: "2026-12-21",
      windowDays: 30,
      metrics: { focusMinutes: 860 },
    });
    expect(savedSnapshot.metrics).toEqual({ focusMinutes: 860 });

    const savedMessage = await repos.ai.saveMessage({
      ownerId,
      role: "assistant",
      content: "Foco no P1",
      context: { intent: "coach" },
    });
    expect(savedMessage.ownerId).toBe(ownerId);
    const messages = await repos.ai.listMessages();
    expect(messages.at(-1)?.content).toBe("Foco no P1");
    expect(await repos.ai.countMessagesSince(new Date(Date.now() - 60 * 60 * 1000))).toBe(
      1,
    );

    const tokenHash = randomBytes(32).toString("hex");
    const token = await repos.mcp.createToken({
      ownerId,
      name: "token-via-port",
      tokenHash,
      scopes: ["read"],
    });
    expect(token.ownerId).toBe(ownerId);
    await repos.mcp.touchToken(token.id, new Date(now));
    expect((await repos.mcp.findTokenByHash(tokenHash))?.lastUsedAt?.toISOString()).toBe(
      now,
    );
    const audit = await repos.mcp.recordAudit({
      ownerId,
      tool: "tasks.create",
      tokenId: token.id,
      idempotencyKey: "idem-write-1",
    });
    expect(audit.ownerId).toBe(ownerId);
    await repos.mcp.revokeToken(token.id, new Date(now));
    expect(await repos.mcp.findTokenByHash(tokenHash)).toBeNull();
  }, 30_000);

  it("hides rows owned by another owner (RLS through ports)", async () => {
    const { repos } = ctx;
    const tasks = await repos.tasks.list();
    expect(tasks.some((t) => t.title === "Tarefa de outro dono")).toBe(false);
    const inbox = await repos.inbox.list();
    expect(inbox.some((i) => i.rawText === "Inbox de outro dono")).toBe(false);
    const areas = await repos.areas.list();
    expect(areas.some((a) => a.namePt === "Outro")).toBe(false);
    const events = await repos.gamification.listXpEvents();
    expect(events.some((e) => e.kind === "capture" && e.refId === null)).toBe(false);
  }, 30_000);
});
