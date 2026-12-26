import { ErrorCode, McpError, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { collectDayFacts, MAX_DAY_PRIORITIES } from "@/lib/ai/assistant/facts";
import { loadDayFactsInput, weekCommitmentsOf } from "@/lib/ai/assistant/load";
import { diagnoseDay } from "@/lib/ai/assistant/service";
import { buildChatMessages } from "@/lib/ai/chat/prompt";
import { createDeterministicProvider } from "@/lib/ai/deterministic";
import {
  AI_LOCALES,
  type AiLocale,
  type AiProvider,
  PersonaOutputSchema,
} from "@/lib/ai/provider";
import {
  type Area,
  type AreaNode,
  areaCounters,
  areaPath,
  areaTree,
  resolveAreaRef,
} from "@/lib/domain/areas";
import {
  compareHabits,
  HABIT_CADENCES,
  habitSlug,
  habitStatus,
  habitsOfDay,
  isoWeekStart,
} from "@/lib/domain/habits";
import { computeInsights, type FocusEntry, habitsToday } from "@/lib/domain/insights";
import {
  addDays,
  type CalendarDate,
  type Id,
  isCalendarDate,
  startOfWeek,
  toCalendarDate,
} from "@/lib/domain/kernel";
import { INBOX_STATUSES, INBOX_TRIAGED_KINDS, type InboxItem } from "@/lib/domain/ports";
import {
  completedReviewSteps,
  isWeekStart,
  missingReviewSteps,
  prefillAdvances,
  REVIEW_STATUSES,
  REVIEW_STEPS,
  type Review,
  reviewProgress,
  weekEvidence,
} from "@/lib/domain/reviews";
import {
  daysOverdue,
  ENERGIES,
  PRIORITIES,
  sortTasks,
  TASK_STATUSES,
  type Task,
} from "@/lib/domain/tasks";
import { type McpReadRepos, scopeReposToOwner } from "./owner-repos";
import type { McpToolDefinition } from "./server";

/** Stable names/order advertised by `tools/list`; the card expects these. */
export const MCP_READ_TOOL_NAMES = [
  "today",
  "list_tasks",
  "list_inbox",
  "list_areas",
  "list_habits",
  "get_insights",
  "weekly_review",
  "ask_assistant",
] as const;

export interface McpReadToolsDeps {
  repos: McpReadRepos;
  /** AI port used by `today` (alert) and `ask_assistant`; defaults to deterministic. */
  provider?: AiProvider;
  now?: () => Date;
  /**
   * Focus entries for `get_insights`. There is no focus table in the schema
   * yet; keeping this as a dependency lets the loader be wired later without
   * changing the tool contract. Defaults to no entries.
   */
  loadFocusEntries?: (context: {
    ownerId: Id;
    today: CalendarDate;
    windowDays: number;
  }) => Promise<readonly FocusEntry[]>;
}

const DEFAULT_WINDOW_DAYS = 30;
const DEFAULT_TASK_LIMIT = 50;
const MAX_TASK_LIMIT = 100;
const DEFAULT_INBOX_LIMIT = 50;
const MAX_INBOX_LIMIT = 100;
const MAX_QUESTION_LENGTH = 2000;
const MAX_AREA_FILTER_LENGTH = 120;

const jsonSchema = <T extends z.ZodType>(schema: T): Tool["inputSchema"] => {
  const { $schema: _schema, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest as unknown as Tool["inputSchema"];
};

const parseInput = <T extends z.ZodType>(
  schema: T,
  args: Record<string, unknown>,
): z.infer<T> => {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new McpError(ErrorCode.InvalidParams, `Invalid arguments: ${detail}`);
  }
  return parsed.data;
};

const CalendarDateSchema = z
  .string()
  .refine(isCalendarDate, { message: "must be a valid date in YYYY-MM-DD" });

const WeekStartSchema = z
  .string()
  .refine((value) => isCalendarDate(value) && isWeekStart(value), {
    message: "weekStart must be a Monday in YYYY-MM-DD",
  });

const LocaleSchema = z.enum(AI_LOCALES);

const AreaSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  namePt: z.string(),
  nameEn: z.string(),
});

const TaskSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  areaId: z.string().nullable(),
  areaSlug: z.string().nullable(),
  areaNamePt: z.string().nullable(),
  areaNameEn: z.string().nullable(),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES).nullable(),
  energy: z.enum(ENERGIES),
  dueOn: CalendarDateSchema.nullable(),
  postponedCount: z.number().int(),
  daysOverdue: z.number().int(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
});

const HabitDaySchema = z.object({
  id: z.string(),
  name: z.string(),
  areaId: z.string(),
  cadence: z.enum(HABIT_CADENCES),
  doneToday: z.boolean(),
  weekCount: z.number().int(),
  targetPerWeek: z.number().int(),
  weekTargetMet: z.boolean(),
  dueToday: z.boolean(),
});

const TodayInputSchema = z.object({
  locale: LocaleSchema.optional().describe(
    "Language for the assistant alert (default pt-BR).",
  ),
});

const TodayOutputSchema = z.object({
  date: CalendarDateSchema,
  weekStart: CalendarDateSchema,
  completedToday: z.number().int(),
  streakDays: z.number().int(),
  priorities: z.array(TaskSummarySchema),
  habits: z.object({
    done: z.number().int(),
    total: z.number().int(),
    percent: z.number().int(),
    allDone: z.boolean(),
    items: z.array(HabitDaySchema),
  }),
  alert: z
    .object({
      provider: z.string(),
      locale: LocaleSchema,
      model: z.string().nullable(),
      output: PersonaOutputSchema,
    })
    .nullable(),
});

const ListTasksInputSchema = z.object({
  status: z
    .enum(TASK_STATUSES)
    .optional()
    .describe("Task status: foco, adiada, pendente, backlog or concluida."),
  area: z
    .string()
    .trim()
    .min(1)
    .max(MAX_AREA_FILTER_LENGTH)
    .optional()
    .describe("Area slug (e.g. 'carreira') or area id (uuid)."),
  energy: z.enum(ENERGIES).optional().describe("Energy required: alta, media or baixa."),
  priority: z.enum(PRIORITIES).optional().describe("Priority: p1, p2 or p3."),
  due_from: CalendarDateSchema.optional().describe(
    "Only tasks due on or after this day (YYYY-MM-DD). Tasks without a due date are excluded.",
  ),
  due_to: CalendarDateSchema.optional().describe(
    "Only tasks due on or before this day (YYYY-MM-DD). Tasks without a due date are excluded.",
  ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_TASK_LIMIT)
    .optional()
    .describe(
      `Maximum tasks returned (default ${DEFAULT_TASK_LIMIT}, max ${MAX_TASK_LIMIT}).`,
    ),
});

const ListTasksOutputSchema = z.object({
  filters: z.object({
    area: AreaSummarySchema.nullable(),
    status: z.enum(TASK_STATUSES).nullable(),
    energy: z.enum(ENERGIES).nullable(),
    priority: z.enum(PRIORITIES).nullable(),
    dueFrom: CalendarDateSchema.nullable(),
    dueTo: CalendarDateSchema.nullable(),
  }),
  total: z.number().int(),
  count: z.number().int(),
  tasks: z.array(TaskSummarySchema),
});

const ListAreasInputSchema = z.object({});

const InboxItemSummarySchema = z.object({
  id: z.string(),
  rawText: z.string(),
  areaId: z.string().nullable(),
  areaSlug: z.string().nullable(),
  areaNamePt: z.string().nullable(),
  areaNameEn: z.string().nullable(),
  status: z.enum(INBOX_STATUSES),
  triagedKind: z.enum(INBOX_TRIAGED_KINDS).nullable(),
  triagedId: z.string().nullable(),
  createdAt: z.string(),
  triagedAt: z.string().nullable(),
});

const ListInboxInputSchema = z.object({
  status: z
    .enum(INBOX_STATUSES)
    .optional()
    .describe("Inbox item status: pending, triaged or archived (default: all)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_INBOX_LIMIT)
    .optional()
    .describe(
      `Maximum items returned (default ${DEFAULT_INBOX_LIMIT}, max ${MAX_INBOX_LIMIT}).`,
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Items to skip, for pagination (default 0)."),
});

const ListInboxOutputSchema = z.object({
  filters: z.object({
    status: z.enum(INBOX_STATUSES).nullable(),
  }),
  total: z.number().int(),
  count: z.number().int(),
  offset: z.number().int(),
  items: z.array(InboxItemSummarySchema),
});

const AreaCountsSchema = z.object({
  activeTasks: z.number().int(),
  completedTasks: z.number().int(),
  incubatingIdeas: z.number().int(),
});

interface AreaTreeNode {
  id: string;
  slug: string;
  path: string;
  parent_id: string | null;
  counts: z.infer<typeof AreaCountsSchema>;
  children: AreaTreeNode[];
}

const AreaTreeNodeSchema: z.ZodType<AreaTreeNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    slug: z.string(),
    path: z.string(),
    parent_id: z.string().nullable(),
    counts: AreaCountsSchema,
    children: z.array(AreaTreeNodeSchema),
  }),
);

const ListAreasOutputSchema = z.object({
  count: z.number().int(),
  areas: z.array(AreaTreeNodeSchema),
});

const ListHabitsInputSchema = z.object({
  active: z
    .boolean()
    .optional()
    .describe(
      "Filter by active flag: true → only active habits, false → only inactive; omit to list every habit.",
    ),
});

const ListedHabitSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  areaId: z.string().nullable(),
  areaSlug: z.string().nullable(),
  areaNamePt: z.string().nullable(),
  areaNameEn: z.string().nullable(),
  cadence: z.enum(HABIT_CADENCES),
  targetPerWeek: z.number().int(),
  active: z.boolean(),
  sort: z.number().int(),
  doneToday: z.boolean(),
  weekCount: z.number().int(),
  weekTargetMet: z.boolean(),
  dueToday: z.boolean(),
});

const ListHabitsOutputSchema = z.object({
  date: CalendarDateSchema,
  weekStart: CalendarDateSchema,
  weekEnd: CalendarDateSchema,
  summary: z.object({
    done: z.number().int(),
    total: z.number().int(),
    percent: z.number().int(),
    allDone: z.boolean(),
  }),
  count: z.number().int(),
  total: z.number().int(),
  habits: z.array(ListedHabitSchema),
});

const GetInsightsInputSchema = z.object({
  windowDays: z
    .number()
    .int()
    .min(1)
    .max(365)
    .optional()
    .describe(
      "Completed-task window in days (default 30). Does not change current-week metrics.",
    ),
});

const AreaShareSchema = z.object({
  areaId: z.string(),
  weight: z.number(),
  percent: z.number().int(),
});

const InsightsOutputSchema = z.object({
  today: CalendarDateSchema,
  windowDays: z.number().int(),
  from: CalendarDateSchema,
  to: CalendarDateSchema,
  procrastination: z.object({
    completed: z.number().int(),
    postponements: z.number().int(),
    ratio: z.number(),
  }),
  focus: z.object({
    minutes: z.number().int(),
    hours: z.number().int(),
    minutesPart: z.number().int(),
    from: CalendarDateSchema,
    to: CalendarDateSchema,
  }),
  ideaConversion: z.object({
    total: z.number().int(),
    incubating: z.number().int(),
    promoted: z.number().int(),
    tasked: z.number().int(),
    archived: z.number().int(),
    converted: z.number().int(),
    rate: z.number().int(),
  }),
  balance: z.object({
    total: z.number(),
    shares: z.array(AreaShareSchema),
    top: z.array(AreaShareSchema),
    topPercent: z.number().int(),
    restPercent: z.number().int(),
    balanced: z.boolean(),
    topN: z.number().int(),
  }),
  consistency: z.object({
    commitments: z.number().int(),
    delivered: z.number().int(),
    percent: z.number().int(),
  }),
  habits: z.object({
    done: z.number().int(),
    total: z.number().int(),
    percent: z.number().int(),
    allDone: z.boolean(),
  }),
  labels: z.object({
    procrastination: z.string(),
    focus: z.string(),
    ideaConversion: z.string(),
    balance: z.string(),
    consistency: z.string(),
    habits: z.string(),
  }),
  areas: z.array(AreaSummarySchema),
});

const WeeklyReviewInputSchema = z.object({
  weekStart: WeekStartSchema.optional().describe(
    "Monday opening the ISO week (YYYY-MM-DD). Defaults to the week containing today.",
  ),
});

const ReviewSchema = z.object({
  id: z.string(),
  weekStart: CalendarDateSchema,
  advances: z.array(z.string()),
  blockers: z.string(),
  drops: z.string(),
  nextWeek: z.string(),
  aiAudit: z.string().nullable(),
  status: z.enum(REVIEW_STATUSES),
  completedAt: z.string().nullable(),
});

const WeeklyReviewOutputSchema = z.object({
  weekStart: CalendarDateSchema,
  weekEnd: CalendarDateSchema,
  status: z.enum(["missing", ...REVIEW_STATUSES]),
  review: ReviewSchema.nullable(),
  progress: z.object({
    step: z.enum(REVIEW_STEPS),
    index: z.number().int(),
    total: z.number().int(),
    completed: z.number().int(),
    percent: z.number().int(),
    completedSteps: z.array(z.enum(REVIEW_STEPS)),
    missingSteps: z.array(z.enum(REVIEW_STEPS)),
  }),
  evidence: z.object({
    count: z.number().int(),
    items: z.array(
      z.object({
        title: z.string(),
        areaId: z.string().nullable(),
        areaSlug: z.string().nullable(),
        areaNamePt: z.string().nullable(),
        areaNameEn: z.string().nullable(),
        completedOn: CalendarDateSchema,
      }),
    ),
  }),
  prefillAdvances: z.array(z.string()),
});

const AskAssistantInputSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1)
    .max(MAX_QUESTION_LENGTH)
    .describe(
      "Free-form question about the user's day; answered from real domain facts.",
    ),
  locale: LocaleSchema.optional().describe("Answer language (default pt-BR)."),
});

const AskAssistantOutputSchema = z.object({
  question: z.string(),
  answer: z.string(),
  locale: LocaleSchema,
  provider: z.string(),
  model: z.string().nullable(),
});

type TaskSummary = z.infer<typeof TaskSummarySchema>;

const areaIndex = (areas: readonly Area[]): Map<Id, Area> =>
  new Map(areas.map((area) => [area.id, area]));

const areaSummary = (area: Area) => ({
  id: area.id,
  slug: area.slug,
  namePt: area.namePt,
  nameEn: area.nameEn,
});

const taskSummary = (
  task: Task,
  areasById: ReadonlyMap<Id, Area>,
  today: CalendarDate,
): TaskSummary => {
  const area = task.areaId === null ? undefined : areasById.get(task.areaId);
  return {
    id: task.id,
    title: task.title,
    areaId: task.areaId,
    areaSlug: area?.slug ?? null,
    areaNamePt: area?.namePt ?? null,
    areaNameEn: area?.nameEn ?? null,
    status: task.status,
    priority: task.priority,
    energy: task.energy,
    dueOn: task.dueOn,
    postponedCount: task.postponedCount,
    daysOverdue: daysOverdue(task, today),
    completedAt: task.completedAt === null ? null : task.completedAt.toISOString(),
    createdAt: task.createdAt.toISOString(),
  };
};

const inboxSummary = (item: InboxItem, areasById: Map<Id, Area>) => {
  const area = item.areaId === null ? undefined : areasById.get(item.areaId);
  return {
    id: item.id,
    rawText: item.rawText,
    areaId: item.areaId,
    areaSlug: area?.slug ?? null,
    areaNamePt: area?.namePt ?? null,
    areaNameEn: area?.nameEn ?? null,
    status: item.status,
    triagedKind: item.triagedKind,
    triagedId: item.triagedId,
    createdAt: item.createdAt.toISOString(),
    triagedAt: item.triagedAt === null ? null : item.triagedAt.toISOString(),
  };
};

const reviewSnapshot = (review: Review) => ({
  id: review.id,
  weekStart: review.weekStart,
  advances: review.advances,
  blockers: review.blockers,
  drops: review.drops,
  nextWeek: review.nextWeek,
  aiAudit: review.aiAudit,
  status: review.status,
  completedAt: review.completedAt === null ? null : review.completedAt.toISOString(),
});

const SnapshotFocusSchema = z.object({
  focus: z.object({ minutes: z.number().nonnegative() }),
});

/**
 * Focus telemetry has no table in migrations 0001/0002; its weekly aggregate
 * lives in `insights_snapshots.metrics.focus` (written by the demo seed and
 * insight snapshots). Falls back to the 30-day snapshot when another window is
 * requested because focus does not depend on the completed-task window.
 */
async function snapshotFocusEntries(
  repos: McpReadRepos,
  ownerId: Id,
  today: CalendarDate,
  windowDays: number,
): Promise<readonly FocusEntry[]> {
  const snapshot =
    (await repos.insights.findSnapshot(ownerId, today, windowDays)) ??
    (windowDays === DEFAULT_WINDOW_DAYS
      ? null
      : await repos.insights.findSnapshot(ownerId, today, DEFAULT_WINDOW_DAYS));
  if (snapshot === null) {
    return [];
  }
  const parsed = SnapshotFocusSchema.safeParse(snapshot.metrics);
  if (!parsed.success || parsed.data.focus.minutes === 0) {
    return [];
  }
  return [{ onDate: today, minutes: parsed.data.focus.minutes }];
}

const emptyReview = (ownerId: Id, weekStart: CalendarDate): Review => ({
  id: "",
  ownerId,
  weekStart,
  advances: [],
  blockers: "",
  drops: "",
  nextWeek: "",
  aiAudit: null,
  status: "draft",
  completedAt: null,
});

/**
 * TASK-8.1 — the five read-only MCP tools served by `/api/mcp`.
 *
 * Every handler scopes repositories to the token owner, delegates rules to the
 * domain/services (no metrics re-implemented here) and validates its output
 * against the zod contract before it leaves the server.
 */
export function createMcpReadTools(deps: McpReadToolsDeps): McpToolDefinition[] {
  const clock = deps.now ?? (() => new Date());

  const scoped = (ownerId: Id) => scopeReposToOwner(deps.repos, ownerId);

  const todayTool: McpToolDefinition = {
    name: "today",
    description:
      "Read today's dashboard in America/Sao_Paulo timezone (read-only): up to 3 open priority tasks, today's habits with weekly progress, completed tasks today, streak days and the AI assistant's day alert. Use this first to orient yourself about the user's day.",
    inputSchema: jsonSchema(TodayInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(TodayInputSchema, args);
      const locale: AiLocale = input.locale ?? "pt-BR";
      const now = clock();
      const today = toCalendarDate(now);
      const weekStart = startOfWeek(today);
      const repos = scoped(context.ownerId);

      const [tasks, habits, weekLogs, streak, areas] = await Promise.all([
        repos.tasks.list(),
        repos.content.listHabits(),
        repos.content.listHabitLogs({ from: weekStart, to: addDays(weekStart, 6) }),
        repos.gamification.getStreak(context.ownerId),
        repos.areas.list(),
      ]);

      const areasById = areaIndex(areas);
      const habitStatuses = habitsOfDay(habits, weekLogs, today);
      const habitsSummary = habitsToday(
        habitStatuses.map((status) => ({ done: status.doneToday })),
      );
      const completedToday = tasks.filter(
        (task) =>
          task.status === "concluida" &&
          task.completedAt !== null &&
          toCalendarDate(task.completedAt) === today,
      ).length;
      const priorities = sortTasks(
        tasks.filter((task) => task.status !== "concluida" && task.priority !== null),
      ).slice(0, MAX_DAY_PRIORITIES);

      const dayInput = {
        today,
        tasks,
        habits: habitStatuses.map((status) => ({ done: status.doneToday })),
        streakDays: streak.current,
        weekCommitments: weekCommitmentsOf(tasks, weekStart),
      };

      let alert: z.infer<typeof TodayOutputSchema>["alert"] = null;
      try {
        const diagnosis = await diagnoseDay(dayInput, {
          ...(deps.provider ? { provider: deps.provider } : {}),
          locale,
        });
        alert = {
          provider: diagnosis.provider,
          locale: diagnosis.locale,
          model: diagnosis.model ?? null,
          output: diagnosis.output,
        };
      } catch {
        // The dashboard data is still useful if the AI provider is down.
        alert = null;
      }

      return TodayOutputSchema.parse({
        date: today,
        weekStart,
        completedToday,
        streakDays: streak.current,
        priorities: priorities.map((task) => taskSummary(task, areasById, today)),
        habits: {
          ...habitsSummary,
          items: habitStatuses.map((status) => ({
            id: status.habit.id,
            name: status.habit.name,
            areaId: status.habit.areaId,
            cadence: status.habit.cadence,
            doneToday: status.doneToday,
            weekCount: status.weekCount,
            targetPerWeek: status.targetPerWeek,
            weekTargetMet: status.weekTargetMet,
            dueToday: status.dueToday,
          })),
        },
        alert,
      });
    },
  };

  const listTasksTool: McpToolDefinition = {
    name: "list_tasks",
    description:
      "List the user's tasks, priority first then energy and due date, optionally filtered by area (slug like 'carreira', full path like 'trabalho/bees' or area id), status, energy, priority or due-date window (due_from/due_to inclusive; tasks without a due date are excluded by a date bound). An ambiguous bare slug errors listing the matching paths. Returns ids, titles, area, status, priority, energy, due date, overdue days, postponement count and timestamps. Read-only.",
    inputSchema: jsonSchema(ListTasksInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(ListTasksInputSchema, args);
      if (
        input.due_from !== undefined &&
        input.due_to !== undefined &&
        input.due_from > input.due_to
      ) {
        throw new McpError(
          ErrorCode.InvalidParams,
          `Invalid arguments: due_from (${input.due_from}) must be on or before due_to (${input.due_to})`,
        );
      }
      const today = toCalendarDate(clock());
      const repos = scoped(context.ownerId);

      const areas = await repos.areas.list();
      const areasById = areaIndex(areas);
      let selectedArea: Area | null = null;
      if (input.area !== undefined) {
        const resolved = resolveAreaRef(areas, input.area);
        if (!resolved.ok) {
          if (resolved.error.code === "ambiguous_area") {
            throw new McpError(
              ErrorCode.InvalidParams,
              `Ambiguous area '${resolved.error.ref}': matches ${resolved.error.paths.join(", ")} — use the full path`,
            );
          }
          throw new McpError(ErrorCode.InvalidParams, `Unknown area: ${input.area}`);
        }
        selectedArea = resolved.value;
      }

      const matched = sortTasks(
        await repos.tasks.list({
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(selectedArea !== null ? { areaId: selectedArea.id } : {}),
          ...(input.energy !== undefined ? { energy: input.energy } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.due_from !== undefined ? { dueFrom: input.due_from } : {}),
          ...(input.due_to !== undefined ? { dueTo: input.due_to } : {}),
        }),
      );
      const limit = input.limit ?? DEFAULT_TASK_LIMIT;
      const page = matched.slice(0, limit);

      return ListTasksOutputSchema.parse({
        filters: {
          area: selectedArea === null ? null : areaSummary(selectedArea),
          status: input.status ?? null,
          energy: input.energy ?? null,
          priority: input.priority ?? null,
          dueFrom: input.due_from ?? null,
          dueTo: input.due_to ?? null,
        },
        total: matched.length,
        count: page.length,
        tasks: page.map((task) => taskSummary(task, areasById, today)),
      });
    },
  };

  const listInboxTool: McpToolDefinition = {
    name: "list_inbox",
    description:
      "List the user's inbox items, newest first, optionally filtered by status (pending, triaged or archived). Returns raw capture text, resolved area (id, slug, name), status, triaged kind/target and timestamps. Paginate with limit (default 50, max 100) and offset. Read-only.",
    inputSchema: jsonSchema(ListInboxInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(ListInboxInputSchema, args);
      const repos = scoped(context.ownerId);

      const [items, areas] = await Promise.all([
        repos.inbox.list(input.status === undefined ? {} : { status: input.status }),
        repos.areas.list(),
      ]);
      const areasById = areaIndex(areas);
      const sorted = [...items].sort(
        (left, right) =>
          right.createdAt.getTime() - left.createdAt.getTime() ||
          left.id.localeCompare(right.id),
      );
      const limit = input.limit ?? DEFAULT_INBOX_LIMIT;
      const offset = input.offset ?? 0;
      const page = sorted.slice(offset, offset + limit);

      return ListInboxOutputSchema.parse({
        filters: { status: input.status ?? null },
        total: sorted.length,
        count: page.length,
        offset,
        items: page.map((item) => inboxSummary(item, areasById)),
      });
    },
  };

  const listAreasTool: McpToolDefinition = {
    name: "list_areas",
    description:
      "List the user's area tree (roots with nested children), each node carrying id, slug, full path, parent_id and task/idea counts. Use path as the area filter of list_tasks or as area_path of create_task. Read-only.",
    inputSchema: jsonSchema(ListAreasInputSchema),
    scope: "read",
    async handler(args, context) {
      parseInput(ListAreasInputSchema, args);
      const repos = scoped(context.ownerId);
      const [areas, tasks, ideas] = await Promise.all([
        repos.areas.list(),
        repos.tasks.list(),
        repos.ideas.list(),
      ]);
      const sources = { tasks, plans: [], ideas };
      const toNode = (node: AreaNode): AreaTreeNode => {
        const { activeTasks, completedTasks, incubatingIdeas } = areaCounters(
          node.area.id,
          sources,
        );
        return {
          id: node.area.id,
          slug: node.area.slug,
          path: areaPath(areas, node.area.id) ?? node.area.slug,
          parent_id: node.area.parentId,
          counts: { activeTasks, completedTasks, incubatingIdeas },
          children: node.children.map(toNode),
        };
      };
      const roots = areaTree(areas, context.ownerId).map(toNode);
      return ListAreasOutputSchema.parse({ count: areas.length, areas: roots });
    },
  };

  const listHabitsTool: McpToolDefinition = {
    name: "list_habits",
    description:
      "List the user's habits with this week's progress (Mon–Sun): id, name, slug (use it as habit_slug in log_habit), area, cadence daily/weekly, weekly target, doneToday, weekCount, weekTargetMet and dueToday, plus a done/total summary. Optional active filter (true only active, false only inactive, omit for all). Read-only.",
    inputSchema: jsonSchema(ListHabitsInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(ListHabitsInputSchema, args);
      const today = toCalendarDate(clock());
      const weekStart = startOfWeek(today);
      const repos = scoped(context.ownerId);

      const [habits, weekLogs, areas] = await Promise.all([
        repos.content.listHabits(
          input.active === undefined ? {} : { active: input.active },
        ),
        repos.content.listHabitLogs({ from: weekStart, to: addDays(weekStart, 6) }),
        repos.areas.list(),
      ]);

      const areasById = areaIndex(areas);
      const statuses = [...habits]
        .sort(compareHabits)
        .map((habit) => habitStatus(habit, weekLogs, today));
      const summary = habitsToday(statuses.map((status) => ({ done: status.doneToday })));

      return ListHabitsOutputSchema.parse({
        date: today,
        weekStart,
        weekEnd: addDays(weekStart, 6),
        summary,
        count: statuses.length,
        total: statuses.length,
        habits: statuses.map((status) => {
          const habit = status.habit;
          const area = habit.areaId === "" ? undefined : areasById.get(habit.areaId);
          return {
            id: habit.id,
            name: habit.name,
            slug: habitSlug(habit.name),
            areaId: habit.areaId === "" ? null : habit.areaId,
            areaSlug: area?.slug ?? null,
            areaNamePt: area?.namePt ?? null,
            areaNameEn: area?.nameEn ?? null,
            cadence: habit.cadence,
            targetPerWeek: status.targetPerWeek,
            active: habit.active,
            sort: habit.sort,
            doneToday: status.doneToday,
            weekCount: status.weekCount,
            weekTargetMet: status.weekTargetMet,
            dueToday: status.dueToday,
          };
        }),
      });
    },
  };

  const getInsightsTool: McpToolDefinition = {
    name: "get_insights",
    description:
      "Compute the user's insight metrics from live domain data (never invented): procrastination ratio (postponements per completed task inside the window), focus time in the current ISO week (weekly aggregate stored in insights_snapshots.metrics.focus), idea conversion rate, area balance, week consistency and today's habits. Optional windowDays (default 30) scopes the completed-task metrics only.",
    inputSchema: jsonSchema(GetInsightsInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(GetInsightsInputSchema, args);
      const windowDays = input.windowDays ?? DEFAULT_WINDOW_DAYS;
      const today = toCalendarDate(clock());
      const weekStart = startOfWeek(today);
      const repos = scoped(context.ownerId);

      const [tasks, ideas, habits, todayLogs, areas, focusEntries] = await Promise.all([
        repos.tasks.list(),
        repos.ideas.list(),
        repos.content.listHabits(),
        repos.content.listHabitLogs({ from: today, to: today }),
        repos.areas.list(),
        deps.loadFocusEntries
          ? deps.loadFocusEntries({ ownerId: context.ownerId, today, windowDays })
          : snapshotFocusEntries(repos, context.ownerId, today, windowDays),
      ]);

      const habitStatuses = habitsOfDay(habits, todayLogs, today);
      const insights = computeInsights({
        today,
        windowDays,
        tasks,
        focusEntries,
        ideas,
        weekCommitments: weekCommitmentsOf(tasks, weekStart),
        habits: habitStatuses.map((status) => ({ done: status.doneToday })),
      });

      return InsightsOutputSchema.parse({
        ...insights,
        today,
        areas: areas.map(areaSummary),
      });
    },
  };

  const weeklyReviewTool: McpToolDefinition = {
    name: "weekly_review",
    description:
      "Read the weekly review state for an ISO week (Monday–Sunday; defaults to the week containing today): status missing/draft/done, draft fields (advances, blockers, drops, nextWeek, aiAudit), progress with completed/missing steps, the week's completed-task evidence and pre-filled advances. Read-only: never creates or edits the review.",
    inputSchema: jsonSchema(WeeklyReviewInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(WeeklyReviewInputSchema, args);
      const today = toCalendarDate(clock());
      const weekStart = input.weekStart ?? isoWeekStart(today);
      const repos = scoped(context.ownerId);

      const [tasks, areas, review] = await Promise.all([
        repos.tasks.list(),
        repos.areas.list(),
        repos.reviews.findByWeek(weekStart),
      ]);
      const areasById = areaIndex(areas);
      const evidence = weekEvidence(tasks, weekStart);
      const draft = review ?? emptyReview(context.ownerId, weekStart);
      const progress = reviewProgress(draft);

      return WeeklyReviewOutputSchema.parse({
        weekStart,
        weekEnd: evidence.weekEnd,
        status: review === null ? "missing" : review.status,
        review: review === null ? null : reviewSnapshot(review),
        progress: {
          ...progress,
          completedSteps: completedReviewSteps(draft),
          missingSteps: missingReviewSteps(draft),
        },
        evidence: {
          count: evidence.count,
          items: evidence.items.map((item) => {
            const area = item.areaId === null ? undefined : areasById.get(item.areaId);
            return {
              title: item.title,
              areaId: item.areaId,
              areaSlug: area?.slug ?? null,
              areaNamePt: area?.namePt ?? null,
              areaNameEn: area?.nameEn ?? null,
              completedOn: item.completedOn,
            };
          }),
        },
        prefillAdvances: prefillAdvances(evidence),
      });
    },
  };

  const askAssistantTool: McpToolDefinition = {
    name: "ask_assistant",
    description:
      "Ask the milife AI assistant (persona 'Sincere & unfiltered') a free-form question about the user's day. It answers in plain text using only real domain facts embedded in the prompt (no invented numbers) and does not persist the exchange. Use today/get_insights/list_tasks for exact structured data.",
    inputSchema: jsonSchema(AskAssistantInputSchema),
    scope: "read",
    async handler(args, context) {
      const input = parseInput(AskAssistantInputSchema, args);
      const locale: AiLocale = input.locale ?? "pt-BR";
      const now = clock();
      const repos = scoped(context.ownerId);
      const factsInput = await loadDayFactsInput(repos, {
        ownerId: context.ownerId,
        now,
      });
      const facts = collectDayFacts(factsInput);
      const provider = deps.provider ?? createDeterministicProvider();

      const result = await provider.complete({
        messages: buildChatMessages({
          locale,
          facts,
          history: [],
          message: input.question,
        }),
        locale,
        facts,
        responseFormat: "text",
      });
      const answer = result.text.trim();
      if (answer.length === 0) {
        throw new Error("Assistant returned an empty answer");
      }

      return AskAssistantOutputSchema.parse({
        question: input.question,
        answer,
        locale,
        provider: provider.name,
        model: result.model ?? null,
      });
    },
  };

  return [
    todayTool,
    listTasksTool,
    listInboxTool,
    listAreasTool,
    listHabitsTool,
    getInsightsTool,
    weeklyReviewTool,
    askAssistantTool,
  ];
}
