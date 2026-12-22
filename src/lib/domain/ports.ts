import type { Area } from "./areas";
import type { Experience } from "./experiences";
import type { AchievementCode } from "./gamification";
import type { Habit, HabitLog } from "./habits";
import type { Idea, IdeaStatus } from "./ideas";
import type { CalendarDate, Id, XpEvent } from "./kernel";
import type { Milestone, Plan, PlanStatus } from "./plans";
import type { Review } from "./reviews";
import type { Skill } from "./skills";
import type { Energy, Priority, Task, TaskStatus } from "./tasks";

/** Outbound ports for persistence. Pure contracts: no I/O, no vendor imports. */

export interface XpEventSink {
  /**
   * `ownerId` is required when writing outside an authenticated user session
   * (service-role MCP/jobs), where the `auth.uid()` column default is null.
   */
  record(events: readonly XpEvent[], ownerId?: Id): Promise<void>;
}

export interface TaskFilter {
  status?: TaskStatus;
  areaId?: Id;
  energy?: Energy;
  priority?: Priority | null;
  limit?: number;
}

export interface TaskRepo {
  list(filter?: TaskFilter): Promise<Task[]>;
  findById(id: Id): Promise<Task | null>;
  create(task: Task): Promise<Task>;
  save(task: Task): Promise<Task>;
}

export interface AreaRepo {
  list(): Promise<Area[]>;
  findById(id: Id): Promise<Area | null>;
  findBySlug(slug: string): Promise<Area | null>;
  create(area: Area): Promise<Area>;
  save(area: Area): Promise<Area>;
}

export interface IdeaFilter {
  status?: IdeaStatus;
  areaId?: Id;
}

export interface IdeaRepo {
  list(filter?: IdeaFilter): Promise<Idea[]>;
  findById(id: Id): Promise<Idea | null>;
  create(idea: Idea): Promise<Idea>;
  save(idea: Idea): Promise<Idea>;
}

export const INBOX_STATUSES = ["pending", "triaged", "archived"] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

export const INBOX_TRIAGED_KINDS = ["task", "idea"] as const;
export type InboxTriagedKind = (typeof INBOX_TRIAGED_KINDS)[number];

export interface InboxItem {
  id: Id;
  ownerId: Id;
  rawText: string;
  areaId: Id | null;
  status: InboxStatus;
  triagedKind: InboxTriagedKind | null;
  triagedId: Id | null;
  createdAt: Date;
  triagedAt: Date | null;
}

export interface InboxFilter {
  status?: InboxStatus;
  limit?: number;
}

export interface InboxRepo {
  list(filter?: InboxFilter): Promise<InboxItem[]>;
  findById(id: Id): Promise<InboxItem | null>;
  create(item: InboxItem): Promise<InboxItem>;
  save(item: InboxItem): Promise<InboxItem>;
}

export interface PlanFilter {
  status?: PlanStatus;
  areaId?: Id;
}

export interface PlanRepo {
  list(filter?: PlanFilter): Promise<Plan[]>;
  findById(id: Id): Promise<Plan | null>;
  create(plan: Plan): Promise<Plan>;
  save(plan: Plan): Promise<Plan>;
  listMilestones(planId?: Id): Promise<Milestone[]>;
  findMilestone(id: Id): Promise<Milestone | null>;
  createMilestone(milestone: Milestone): Promise<Milestone>;
  saveMilestone(milestone: Milestone): Promise<Milestone>;
}

export interface HabitLogFilter {
  habitId?: Id;
  from?: CalendarDate;
  to?: CalendarDate;
}

/** A habit log plus its owner, needed for explicit writes under RLS. */
export interface StoredHabitLog extends HabitLog {
  ownerId: Id;
}

export interface ContentRepo {
  listSkills(): Promise<Skill[]>;
  findSkill(id: Id): Promise<Skill | null>;
  createSkill(skill: Skill): Promise<Skill>;
  saveSkill(skill: Skill): Promise<Skill>;

  listExperiences(): Promise<Experience[]>;
  createExperience(experience: Experience): Promise<Experience>;
  saveExperience(experience: Experience): Promise<Experience>;

  listHabits(filter?: { active?: boolean }): Promise<Habit[]>;
  findHabit(id: Id): Promise<Habit | null>;
  createHabit(habit: Habit): Promise<Habit>;
  saveHabit(habit: Habit): Promise<Habit>;

  listHabitLogs(filter?: HabitLogFilter): Promise<StoredHabitLog[]>;
  saveHabitLog(log: StoredHabitLog): Promise<StoredHabitLog>;
}

export interface ReviewRepo {
  list(): Promise<Review[]>;
  findById(id: Id): Promise<Review | null>;
  findByWeek(weekStart: CalendarDate): Promise<Review | null>;
  create(review: Review): Promise<Review>;
  save(review: Review): Promise<Review>;
}

export interface XpEventRecord extends XpEvent {
  id: Id;
  ownerId: Id;
  createdAt: Date;
}

export interface AchievementRecord {
  code: AchievementCode;
  unlockedAt: Date;
}

export interface DailyMissionRecord {
  ownerId: Id;
  onDate: CalendarDate;
  code: string;
  title: string;
  xp: number;
  done: boolean;
}

export interface StreakRecord {
  current: number;
  longest: number;
  lastActiveOn: CalendarDate | null;
}

export interface GamificationRepo extends XpEventSink {
  listXpEvents(): Promise<XpEventRecord[]>;
  listAchievements(): Promise<AchievementRecord[]>;
  unlockAchievement(ownerId: Id, code: AchievementCode, now?: Date): Promise<void>;
  findDailyMission(ownerId: Id, onDate: CalendarDate): Promise<DailyMissionRecord | null>;
  saveDailyMission(mission: DailyMissionRecord): Promise<DailyMissionRecord>;
  markDailyMissionDone(ownerId: Id, onDate: CalendarDate): Promise<void>;
  getStreak(ownerId: Id): Promise<StreakRecord>;
  saveStreak(ownerId: Id, streak: StreakRecord): Promise<void>;
}

export interface InsightsSnapshotRecord {
  ownerId: Id;
  computedOn: CalendarDate;
  windowDays: number;
  metrics: Record<string, unknown>;
}

export interface InsightsRepo {
  findSnapshot(
    ownerId: Id,
    computedOn: CalendarDate,
    windowDays: number,
  ): Promise<InsightsSnapshotRecord | null>;
  saveSnapshot(snapshot: InsightsSnapshotRecord): Promise<InsightsSnapshotRecord>;
}

export const AI_ROLES = ["user", "assistant"] as const;
export type AiRole = (typeof AI_ROLES)[number];

export interface AiMessage {
  id: Id;
  ownerId: Id;
  role: AiRole;
  content: string;
  context: unknown;
  createdAt: Date;
}

export interface NewAiMessage {
  ownerId: Id;
  role: AiRole;
  content: string;
  context?: unknown;
}

export interface AiRepo {
  listMessages(limit?: number): Promise<AiMessage[]>;
  saveMessage(message: NewAiMessage): Promise<AiMessage>;
  countMessagesSince(since: Date): Promise<number>;
}

export const MCP_SCOPES = ["read", "write"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

export interface McpToken {
  id: Id;
  ownerId: Id;
  name: string;
  tokenHash: string;
  scopes: McpScope[];
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface NewMcpToken {
  id?: Id;
  ownerId: Id;
  name: string;
  tokenHash: string;
  scopes: McpScope[];
}

export interface AuditEntry {
  id: Id;
  ownerId: Id;
  tool: string;
  params: unknown;
  result: unknown;
  tokenId: Id | null;
  idempotencyKey: string | null;
  createdAt: Date;
}

export interface NewAuditEntry {
  ownerId: Id;
  tool: string;
  params?: unknown;
  result?: unknown;
  tokenId?: Id | null;
  idempotencyKey?: string | null;
}

export interface McpRepo {
  findTokenByHash(tokenHash: string): Promise<McpToken | null>;
  findTokenById(id: Id): Promise<McpToken | null>;
  createToken(token: NewMcpToken): Promise<McpToken>;
  revokeToken(id: Id, now: Date): Promise<void>;
  touchToken(id: Id, now: Date): Promise<void>;
  recordAudit(entry: NewAuditEntry): Promise<AuditEntry>;
  findAuditByIdempotencyKey(
    tokenId: Id,
    idempotencyKey: string,
  ): Promise<AuditEntry | null>;
}

export interface Repositories {
  tasks: TaskRepo;
  areas: AreaRepo;
  ideas: IdeaRepo;
  inbox: InboxRepo;
  plans: PlanRepo;
  content: ContentRepo;
  reviews: ReviewRepo;
  gamification: GamificationRepo;
  insights: InsightsRepo;
  ai: AiRepo;
  mcp: McpRepo;
}

export interface TaskFilter {
  status?: TaskStatus;
  areaId?: Id;
  energy?: Energy;
  priority?: Priority | null;
  limit?: number;
}

export interface TaskRepo {
  list(filter?: TaskFilter): Promise<Task[]>;
  findById(id: Id): Promise<Task | null>;
  create(task: Task): Promise<Task>;
  save(task: Task): Promise<Task>;
}

export interface AreaRepo {
  list(): Promise<Area[]>;
  findById(id: Id): Promise<Area | null>;
  findBySlug(slug: string): Promise<Area | null>;
  create(area: Area): Promise<Area>;
  save(area: Area): Promise<Area>;
}

export interface IdeaFilter {
  status?: IdeaStatus;
  areaId?: Id;
}

export interface IdeaRepo {
  list(filter?: IdeaFilter): Promise<Idea[]>;
  findById(id: Id): Promise<Idea | null>;
  create(idea: Idea): Promise<Idea>;
  save(idea: Idea): Promise<Idea>;
}

export interface InboxItem {
  id: Id;
  ownerId: Id;
  rawText: string;
  areaId: Id | null;
  status: InboxStatus;
  triagedKind: InboxTriagedKind | null;
  triagedId: Id | null;
  createdAt: Date;
  triagedAt: Date | null;
}

export interface InboxFilter {
  status?: InboxStatus;
  limit?: number;
}

export interface InboxRepo {
  list(filter?: InboxFilter): Promise<InboxItem[]>;
  findById(id: Id): Promise<InboxItem | null>;
  create(item: InboxItem): Promise<InboxItem>;
  save(item: InboxItem): Promise<InboxItem>;
}

export interface PlanFilter {
  status?: PlanStatus;
  areaId?: Id;
}

export interface PlanRepo {
  list(filter?: PlanFilter): Promise<Plan[]>;
  findById(id: Id): Promise<Plan | null>;
  create(plan: Plan): Promise<Plan>;
  save(plan: Plan): Promise<Plan>;
  listMilestones(planId?: Id): Promise<Milestone[]>;
  findMilestone(id: Id): Promise<Milestone | null>;
  createMilestone(milestone: Milestone): Promise<Milestone>;
  saveMilestone(milestone: Milestone): Promise<Milestone>;
}

export interface HabitLogFilter {
  habitId?: Id;
  from?: CalendarDate;
  to?: CalendarDate;
}

/** A habit log plus its owner, needed for explicit writes under RLS. */
export interface StoredHabitLog extends HabitLog {
  ownerId: Id;
}

export interface ContentRepo {
  listSkills(): Promise<Skill[]>;
  findSkill(id: Id): Promise<Skill | null>;
  createSkill(skill: Skill): Promise<Skill>;
  saveSkill(skill: Skill): Promise<Skill>;

  listExperiences(): Promise<Experience[]>;
  createExperience(experience: Experience): Promise<Experience>;
  saveExperience(experience: Experience): Promise<Experience>;

  listHabits(filter?: { active?: boolean }): Promise<Habit[]>;
  findHabit(id: Id): Promise<Habit | null>;
  createHabit(habit: Habit): Promise<Habit>;
  saveHabit(habit: Habit): Promise<Habit>;

  listHabitLogs(filter?: HabitLogFilter): Promise<StoredHabitLog[]>;
  saveHabitLog(log: StoredHabitLog): Promise<StoredHabitLog>;
}

export interface ReviewRepo {
  list(): Promise<Review[]>;
  findById(id: Id): Promise<Review | null>;
  findByWeek(weekStart: CalendarDate): Promise<Review | null>;
  create(review: Review): Promise<Review>;
  save(review: Review): Promise<Review>;
}

export interface XpEventRecord extends XpEvent {
  id: Id;
  ownerId: Id;
  createdAt: Date;
}

export interface AchievementRecord {
  code: AchievementCode;
  unlockedAt: Date;
}

export interface DailyMissionRecord {
  ownerId: Id;
  onDate: CalendarDate;
  code: string;
  title: string;
  xp: number;
  done: boolean;
}

export interface StreakRecord {
  current: number;
  longest: number;
  lastActiveOn: CalendarDate | null;
}

export interface GamificationRepo extends XpEventSink {
  listXpEvents(): Promise<XpEventRecord[]>;
  listAchievements(): Promise<AchievementRecord[]>;
  unlockAchievement(ownerId: Id, code: AchievementCode, now?: Date): Promise<void>;
  findDailyMission(ownerId: Id, onDate: CalendarDate): Promise<DailyMissionRecord | null>;
  saveDailyMission(mission: DailyMissionRecord): Promise<DailyMissionRecord>;
  markDailyMissionDone(ownerId: Id, onDate: CalendarDate): Promise<void>;
  getStreak(ownerId: Id): Promise<StreakRecord>;
  saveStreak(ownerId: Id, streak: StreakRecord): Promise<void>;
}

export interface InsightsSnapshotRecord {
  ownerId: Id;
  computedOn: CalendarDate;
  windowDays: number;
  metrics: Record<string, unknown>;
}

export interface InsightsRepo {
  findSnapshot(
    ownerId: Id,
    computedOn: CalendarDate,
    windowDays: number,
  ): Promise<InsightsSnapshotRecord | null>;
  saveSnapshot(snapshot: InsightsSnapshotRecord): Promise<InsightsSnapshotRecord>;
}

export interface AiMessage {
  id: Id;
  ownerId: Id;
  role: AiRole;
  content: string;
  context: unknown;
  createdAt: Date;
}

export interface NewAiMessage {
  ownerId: Id;
  role: AiRole;
  content: string;
  context?: unknown;
}

export interface AiRepo {
  listMessages(limit?: number): Promise<AiMessage[]>;
  saveMessage(message: NewAiMessage): Promise<AiMessage>;
  countMessagesSince(since: Date): Promise<number>;
}

export interface McpToken {
  id: Id;
  ownerId: Id;
  name: string;
  tokenHash: string;
  scopes: McpScope[];
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface NewMcpToken {
  id?: Id;
  ownerId: Id;
  name: string;
  tokenHash: string;
  scopes: McpScope[];
}

export interface AuditEntry {
  id: Id;
  ownerId: Id;
  tool: string;
  params: unknown;
  result: unknown;
  tokenId: Id | null;
  idempotencyKey: string | null;
  createdAt: Date;
}

export interface NewAuditEntry {
  ownerId: Id;
  tool: string;
  params?: unknown;
  result?: unknown;
  tokenId?: Id | null;
  idempotencyKey?: string | null;
}

export interface McpRepo {
  findTokenByHash(tokenHash: string): Promise<McpToken | null>;
  findTokenById(id: Id): Promise<McpToken | null>;
  createToken(token: NewMcpToken): Promise<McpToken>;
  revokeToken(id: Id, now: Date): Promise<void>;
  touchToken(id: Id, now: Date): Promise<void>;
  recordAudit(entry: NewAuditEntry): Promise<AuditEntry>;
  findAuditByIdempotencyKey(
    tokenId: Id,
    idempotencyKey: string,
  ): Promise<AuditEntry | null>;
}

export interface Repositories {
  tasks: TaskRepo;
  areas: AreaRepo;
  ideas: IdeaRepo;
  inbox: InboxRepo;
  plans: PlanRepo;
  content: ContentRepo;
  reviews: ReviewRepo;
  gamification: GamificationRepo;
  insights: InsightsRepo;
  ai: AiRepo;
  mcp: McpRepo;
}

export interface TaskFilter {
  status?: TaskStatus;
  areaId?: Id;
  energy?: Energy;
  priority?: Priority | null;
  limit?: number;
}

export interface TaskRepo {
  list(filter?: TaskFilter): Promise<Task[]>;
  findById(id: Id): Promise<Task | null>;
  create(task: Task): Promise<Task>;
  save(task: Task): Promise<Task>;
}

export interface AreaRepo {
  list(): Promise<Area[]>;
  findById(id: Id): Promise<Area | null>;
  findBySlug(slug: string): Promise<Area | null>;
  create(area: Area): Promise<Area>;
  save(area: Area): Promise<Area>;
}

export interface IdeaFilter {
  status?: IdeaStatus;
  areaId?: Id;
}

export interface IdeaRepo {
  list(filter?: IdeaFilter): Promise<Idea[]>;
  findById(id: Id): Promise<Idea | null>;
  create(idea: Idea): Promise<Idea>;
  save(idea: Idea): Promise<Idea>;
}

export const INBOX_STATUSES = ["pending", "triaged", "archived"] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

export const INBOX_TRIAGED_KINDS = ["task", "idea"] as const;
export type InboxTriagedKind = (typeof INBOX_TRIAGED_KINDS)[number];

export interface InboxItem {
  id: Id;
  ownerId: Id;
  rawText: string;
  areaId: Id | null;
  status: InboxStatus;
  triagedKind: InboxTriagedKind | null;
  triagedId: Id | null;
  createdAt: Date;
  triagedAt: Date | null;
}

export interface InboxFilter {
  status?: InboxStatus;
  limit?: number;
}

export interface InboxRepo {
  list(filter?: InboxFilter): Promise<InboxItem[]>;
  findById(id: Id): Promise<InboxItem | null>;
  create(item: InboxItem): Promise<InboxItem>;
  save(item: InboxItem): Promise<InboxItem>;
}

export interface PlanFilter {
  status?: PlanStatus;
  areaId?: Id;
}

export interface PlanRepo {
  list(filter?: PlanFilter): Promise<Plan[]>;
  findById(id: Id): Promise<Plan | null>;
  create(plan: Plan): Promise<Plan>;
  save(plan: Plan): Promise<Plan>;
  listMilestones(planId?: Id): Promise<Milestone[]>;
  findMilestone(id: Id): Promise<Milestone | null>;
  createMilestone(milestone: Milestone): Promise<Milestone>;
  saveMilestone(milestone: Milestone): Promise<Milestone>;
}

export interface HabitLogFilter {
  habitId?: Id;
  from?: CalendarDate;
  to?: CalendarDate;
}

/** A habit log plus its owner, needed for explicit writes under RLS. */
export interface StoredHabitLog extends HabitLog {
  ownerId: Id;
}

export interface ContentRepo {
  listSkills(): Promise<Skill[]>;
  findSkill(id: Id): Promise<Skill | null>;
  createSkill(skill: Skill): Promise<Skill>;
  saveSkill(skill: Skill): Promise<Skill>;

  listExperiences(): Promise<Experience[]>;
  createExperience(experience: Experience): Promise<Experience>;
  saveExperience(experience: Experience): Promise<Experience>;

  listHabits(filter?: { active?: boolean }): Promise<Habit[]>;
  findHabit(id: Id): Promise<Habit | null>;
  createHabit(habit: Habit): Promise<Habit>;
  saveHabit(habit: Habit): Promise<Habit>;

  listHabitLogs(filter?: HabitLogFilter): Promise<StoredHabitLog[]>;
  saveHabitLog(log: StoredHabitLog): Promise<StoredHabitLog>;
}

export interface ReviewRepo {
  list(): Promise<Review[]>;
  findById(id: Id): Promise<Review | null>;
  findByWeek(weekStart: CalendarDate): Promise<Review | null>;
  create(review: Review): Promise<Review>;
  save(review: Review): Promise<Review>;
}

export interface XpEventRecord extends XpEvent {
  id: Id;
  ownerId: Id;
  createdAt: Date;
}

export interface AchievementRecord {
  code: AchievementCode;
  unlockedAt: Date;
}

export interface DailyMissionRecord {
  ownerId: Id;
  onDate: CalendarDate;
  code: string;
  title: string;
  xp: number;
  done: boolean;
}

export interface StreakRecord {
  current: number;
  longest: number;
  lastActiveOn: CalendarDate | null;
}

export interface GamificationRepo extends XpEventSink {
  listXpEvents(): Promise<XpEventRecord[]>;
  listAchievements(): Promise<AchievementRecord[]>;
  unlockAchievement(ownerId: Id, code: AchievementCode, now?: Date): Promise<void>;
  findDailyMission(ownerId: Id, onDate: CalendarDate): Promise<DailyMissionRecord | null>;
  saveDailyMission(mission: DailyMissionRecord): Promise<DailyMissionRecord>;
  markDailyMissionDone(ownerId: Id, onDate: CalendarDate): Promise<void>;
  getStreak(ownerId: Id): Promise<StreakRecord>;
  saveStreak(ownerId: Id, streak: StreakRecord): Promise<void>;
}

export interface InsightsSnapshotRecord {
  ownerId: Id;
  computedOn: CalendarDate;
  windowDays: number;
  metrics: Record<string, unknown>;
}

export interface InsightsRepo {
  findSnapshot(
    ownerId: Id,
    computedOn: CalendarDate,
    windowDays: number,
  ): Promise<InsightsSnapshotRecord | null>;
  saveSnapshot(snapshot: InsightsSnapshotRecord): Promise<InsightsSnapshotRecord>;
}

export const AI_ROLES = ["user", "assistant"] as const;
export type AiRole = (typeof AI_ROLES)[number];

export interface AiMessage {
  id: Id;
  ownerId: Id;
  role: AiRole;
  content: string;
  context: unknown;
  createdAt: Date;
}

export interface NewAiMessage {
  ownerId: Id;
  role: AiRole;
  content: string;
  context?: unknown;
}

export interface AiRepo {
  listMessages(limit?: number): Promise<AiMessage[]>;
  saveMessage(message: NewAiMessage): Promise<AiMessage>;
  countMessagesSince(since: Date): Promise<number>;
}

export const MCP_SCOPES = ["read", "write"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

export interface McpToken {
  id: Id;
  ownerId: Id;
  name: string;
  tokenHash: string;
  scopes: McpScope[];
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface NewMcpToken {
  id?: Id;
  ownerId: Id;
  name: string;
  tokenHash: string;
  scopes: McpScope[];
}

export interface AuditEntry {
  id: Id;
  ownerId: Id;
  tool: string;
  params: unknown;
  result: unknown;
  tokenId: Id | null;
  idempotencyKey: string | null;
  createdAt: Date;
}

export interface NewAuditEntry {
  ownerId: Id;
  tool: string;
  params?: unknown;
  result?: unknown;
  tokenId?: Id | null;
  idempotencyKey?: string | null;
}

export interface McpRepo {
  findTokenByHash(tokenHash: string): Promise<McpToken | null>;
  findTokenById(id: Id): Promise<McpToken | null>;
  createToken(token: NewMcpToken): Promise<McpToken>;
  revokeToken(id: Id, now: Date): Promise<void>;
  touchToken(id: Id, now: Date): Promise<void>;
  recordAudit(entry: NewAuditEntry): Promise<AuditEntry>;
  findAuditByIdempotencyKey(
    tokenId: Id,
    idempotencyKey: string,
  ): Promise<AuditEntry | null>;
}

export interface Repositories {
  tasks: TaskRepo;
  areas: AreaRepo;
  ideas: IdeaRepo;
  inbox: InboxRepo;
  plans: PlanRepo;
  content: ContentRepo;
  reviews: ReviewRepo;
  gamification: GamificationRepo;
  insights: InsightsRepo;
  ai: AiRepo;
  mcp: McpRepo;
}
