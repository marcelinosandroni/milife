import type { Area, Pulse } from "@/lib/domain/areas";
import type { Experience } from "@/lib/domain/experiences";
import type { Habit, HabitCadence } from "@/lib/domain/habits";
import type { Idea, IdeaKind, IdeaStatus } from "@/lib/domain/ideas";
import type { CalendarDate, Id, XpEventKind } from "@/lib/domain/kernel";
import type { Milestone, Plan, PlanStatus } from "@/lib/domain/plans";
import type {
  AchievementRecord,
  AiMessage,
  AiRole,
  AuditEntry,
  DailyMissionRecord,
  InboxItem,
  InboxStatus,
  InboxTriagedKind,
  McpScope,
  McpToken,
  XpEventRecord,
} from "@/lib/domain/ports";
import type { Review, ReviewStatus } from "@/lib/domain/reviews";
import type { Skill, SkillLevel } from "@/lib/domain/skills";
import type { Energy, Priority, Task, TaskStatus } from "@/lib/domain/tasks";

/**
 * Row shapes of the `milife` schema, plus pure row <-> domain mappers.
 * PostgREST returns `date` as `YYYY-MM-DD` and `timestamptz` as ISO strings.
 */

const iso = (value: Date): string => value.toISOString();
const isoOrNull = (value: Date | null): string | null =>
  value === null ? null : value.toISOString();
const dateOrNull = (value: string | null): Date | null =>
  value === null ? null : new Date(value);

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export interface TaskRow {
  id: string;
  owner_id: string;
  title: string;
  notes: string | null;
  area_id: string | null;
  energy: Energy;
  status: TaskStatus;
  priority: Priority | null;
  due_on: CalendarDate | null;
  postponed_count: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export function taskFromRow(row: TaskRow): Task {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    notes: row.notes,
    areaId: row.area_id,
    energy: row.energy,
    status: row.status,
    priority: row.priority,
    dueOn: row.due_on,
    postponedCount: row.postponed_count,
    completedAt: dateOrNull(row.completed_at),
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export function taskToRow(task: Task) {
  return {
    id: task.id,
    owner_id: task.ownerId,
    title: task.title,
    notes: task.notes,
    area_id: task.areaId,
    energy: task.energy,
    status: task.status,
    priority: task.priority,
    due_on: task.dueOn,
    postponed_count: task.postponedCount,
    completed_at: isoOrNull(task.completedAt),
    created_at: iso(task.createdAt),
    updated_at: iso(task.updatedAt),
  };
}

export interface AreaRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  slug: string;
  name_pt: string;
  name_en: string;
  intention_pt: string | null;
  intention_en: string | null;
  pulse: Pulse;
  sort: number;
}

export function areaFromRow(row: AreaRow): Area {
  return {
    id: row.id,
    ownerId: row.owner_id,
    // `?? null` keeps the mapper safe against a project without 0003 applied.
    parentId: row.parent_id ?? null,
    slug: row.slug,
    namePt: row.name_pt,
    nameEn: row.name_en,
    intentionPt: row.intention_pt ?? "",
    intentionEn: row.intention_en ?? "",
    pulse: row.pulse,
    sort: row.sort,
  };
}

export function areaToRow(area: Area) {
  return {
    id: area.id,
    owner_id: area.ownerId,
    parent_id: area.parentId,
    slug: area.slug,
    name_pt: area.namePt,
    name_en: area.nameEn,
    intention_pt: area.intentionPt,
    intention_en: area.intentionEn,
    pulse: area.pulse,
    sort: area.sort,
  };
}

export interface IdeaRow {
  id: string;
  owner_id: string;
  title: string;
  body: string | null;
  area_id: string | null;
  kind: IdeaKind;
  status: IdeaStatus;
  created_at: string;
}

export function ideaFromRow(row: IdeaRow): Idea {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    body: row.body ?? "",
    areaId: row.area_id,
    kind: row.kind,
    status: row.status,
    createdAt: new Date(row.created_at),
  };
}

export function ideaToRow(idea: Idea) {
  return {
    id: idea.id,
    owner_id: idea.ownerId,
    title: idea.title,
    body: idea.body,
    area_id: idea.areaId,
    kind: idea.kind,
    status: idea.status,
    created_at: iso(idea.createdAt),
  };
}

export interface InboxItemRow {
  id: string;
  owner_id: string;
  raw_text: string;
  area_id: string | null;
  status: InboxStatus;
  triaged_kind: InboxTriagedKind | null;
  triaged_id: string | null;
  created_at: string;
  triaged_at: string | null;
}

export function inboxFromRow(row: InboxItemRow): InboxItem {
  return {
    id: row.id,
    ownerId: row.owner_id,
    rawText: row.raw_text,
    areaId: row.area_id,
    status: row.status,
    triagedKind: row.triaged_kind,
    triagedId: row.triaged_id,
    createdAt: new Date(row.created_at),
    triagedAt: dateOrNull(row.triaged_at),
  };
}

export function inboxToRow(item: InboxItem) {
  return {
    id: item.id,
    owner_id: item.ownerId,
    raw_text: item.rawText,
    area_id: item.areaId,
    status: item.status,
    triaged_kind: item.triagedKind,
    triaged_id: item.triagedId,
    created_at: iso(item.createdAt),
    triaged_at: isoOrNull(item.triagedAt),
  };
}

export interface PlanRow {
  id: string;
  owner_id: string;
  title: string;
  area_id: string | null;
  horizon: string | null;
  due_on: CalendarDate | null;
  status: PlanStatus;
}

export function planFromRow(row: PlanRow): Plan {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    areaId: row.area_id ?? "",
    horizon: row.horizon ?? "",
    dueOn: row.due_on,
    status: row.status,
  };
}

export function planToRow(plan: Plan) {
  return {
    id: plan.id,
    owner_id: plan.ownerId,
    title: plan.title,
    area_id: plan.areaId === "" ? null : plan.areaId,
    horizon: plan.horizon,
    due_on: plan.dueOn,
    status: plan.status,
  };
}

export interface MilestoneRow {
  id: string;
  plan_id: string;
  owner_id: string;
  title: string;
  done: boolean;
  done_at: string | null;
  sort: number;
}

export function milestoneFromRow(row: MilestoneRow): Milestone {
  return {
    id: row.id,
    planId: row.plan_id,
    ownerId: row.owner_id,
    title: row.title,
    done: row.done,
    doneAt: dateOrNull(row.done_at),
    sort: row.sort,
  };
}

export function milestoneToRow(milestone: Milestone) {
  return {
    id: milestone.id,
    plan_id: milestone.planId,
    owner_id: milestone.ownerId,
    title: milestone.title,
    done: milestone.done,
    done_at: isoOrNull(milestone.doneAt),
    sort: milestone.sort,
  };
}

export interface SkillRow {
  id: string;
  owner_id: string;
  name: string;
  level: SkillLevel;
  description: string | null;
  evidence: string | null;
  sort: number;
}

export function skillFromRow(row: SkillRow): Skill {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    level: row.level,
    description: row.description,
    evidence: row.evidence ?? "",
    sort: row.sort,
  };
}

export function skillToRow(skill: Skill) {
  return {
    id: skill.id,
    owner_id: skill.ownerId,
    name: skill.name,
    level: skill.level,
    description: skill.description,
    evidence: skill.evidence,
    sort: skill.sort,
  };
}

export interface ExperienceRow {
  id: string;
  owner_id: string;
  role: string;
  company: string;
  start_year: number;
  end_year: number | null;
  impact: string | null;
  sort: number;
}

export function experienceFromRow(row: ExperienceRow): Experience {
  return {
    id: row.id,
    ownerId: row.owner_id,
    role: row.role,
    company: row.company,
    startYear: row.start_year,
    endYear: row.end_year,
    impact: row.impact ?? "",
    sort: row.sort,
  };
}

export function experienceToRow(experience: Experience) {
  return {
    id: experience.id,
    owner_id: experience.ownerId,
    role: experience.role,
    company: experience.company,
    start_year: experience.startYear,
    end_year: experience.endYear,
    impact: experience.impact,
    sort: experience.sort,
  };
}

export interface HabitRow {
  id: string;
  owner_id: string;
  name: string;
  area_id: string | null;
  cadence: HabitCadence;
  target_per_week: number;
  active: boolean;
  sort: number;
}

export function habitFromRow(row: HabitRow): Habit {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    areaId: row.area_id ?? "",
    cadence: row.cadence,
    targetPerWeek: row.target_per_week,
    active: row.active,
    sort: row.sort,
  };
}

export function habitToRow(habit: Habit) {
  return {
    id: habit.id,
    owner_id: habit.ownerId,
    name: habit.name,
    area_id: habit.areaId === "" ? null : habit.areaId,
    cadence: habit.cadence,
    target_per_week: habit.targetPerWeek,
    active: habit.active,
    sort: habit.sort,
  };
}

export interface HabitLogRow {
  id: string;
  owner_id: string;
  habit_id: string;
  on_date: CalendarDate;
  done: boolean;
}

export interface ReviewRow {
  id: string;
  owner_id: string;
  week_start: CalendarDate;
  advances: unknown;
  blockers: string | null;
  drops: string | null;
  next_week: string | null;
  ai_audit: string | null;
  status: ReviewStatus;
  completed_at: string | null;
}

export function reviewFromRow(row: ReviewRow): Review {
  return {
    id: row.id,
    ownerId: row.owner_id,
    weekStart: row.week_start,
    advances: stringList(row.advances),
    blockers: row.blockers ?? "",
    drops: row.drops ?? "",
    nextWeek: row.next_week ?? "",
    aiAudit: row.ai_audit,
    status: row.status,
    completedAt: dateOrNull(row.completed_at),
  };
}

export function reviewToRow(review: Review) {
  return {
    id: review.id,
    owner_id: review.ownerId,
    week_start: review.weekStart,
    advances: review.advances,
    blockers: review.blockers,
    drops: review.drops,
    next_week: review.nextWeek,
    ai_audit: review.aiAudit,
    status: review.status,
    completed_at: isoOrNull(review.completedAt),
  };
}

export interface XpEventRow {
  id: string;
  owner_id: string;
  kind: XpEventKind;
  points: number;
  ref_id: string | null;
  on_date: CalendarDate;
  created_at: string;
}

export function xpEventFromRow(row: XpEventRow): XpEventRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    kind: row.kind,
    points: row.points,
    refId: row.ref_id,
    onDate: row.on_date,
    createdAt: new Date(row.created_at),
  };
}

export interface AchievementRow {
  code: AchievementRecord["code"];
  unlocked_at: string;
}

export function achievementFromRow(row: AchievementRow): AchievementRecord {
  return { code: row.code, unlockedAt: new Date(row.unlocked_at) };
}

export interface DailyMissionRow {
  owner_id: string;
  on_date: CalendarDate;
  code: string;
  title: string;
  xp: number;
  done: boolean;
}

export function dailyMissionFromRow(row: DailyMissionRow): DailyMissionRecord {
  return {
    ownerId: row.owner_id,
    onDate: row.on_date,
    code: row.code,
    title: row.title,
    xp: row.xp,
    done: row.done,
  };
}

export interface ProfileStreakRow {
  id: Id;
  streak_current: number;
  streak_longest: number;
  last_active_on: CalendarDate | null;
}

export interface AiMessageRow {
  id: string;
  owner_id: string;
  role: AiRole;
  content: string;
  context: unknown;
  created_at: string;
}

export function aiMessageFromRow(row: AiMessageRow): AiMessage {
  return {
    id: row.id,
    ownerId: row.owner_id,
    role: row.role,
    content: row.content,
    context: row.context,
    createdAt: new Date(row.created_at),
  };
}

export interface McpTokenRow {
  id: string;
  owner_id: string;
  name: string;
  token_hash: string;
  scopes: McpScope[];
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export function mcpTokenFromRow(row: McpTokenRow): McpToken {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    tokenHash: row.token_hash,
    scopes: row.scopes,
    revokedAt: dateOrNull(row.revoked_at),
    lastUsedAt: dateOrNull(row.last_used_at),
    createdAt: new Date(row.created_at),
  };
}

export interface AuditLogRow {
  id: string;
  owner_id: string;
  tool: string;
  params: unknown;
  result: unknown;
  result_summary: unknown;
  token_id: string | null;
  idempotency_key: string | null;
  request_hash: string | null;
  dry_run: boolean;
  created_at: string;
}

export function auditEntryFromRow(row: AuditLogRow): AuditEntry {
  return {
    id: row.id,
    ownerId: row.owner_id,
    tool: row.tool,
    params: row.params,
    result: row.result,
    resultSummary: row.result_summary ?? {},
    tokenId: row.token_id,
    idempotencyKey: row.idempotency_key,
    requestHash: row.request_hash ?? null,
    dryRun: row.dry_run === true,
    createdAt: new Date(row.created_at),
  };
}

export interface InsightsSnapshotRow {
  owner_id: string;
  computed_on: CalendarDate;
  window_days: number;
  metrics: Record<string, unknown>;
}
