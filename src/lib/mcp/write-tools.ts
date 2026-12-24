/**
 * MCP write tools (scope `write`): `capture`, `complete_task`, `create_idea`.
 *
 * Every tool requires an `idempotency_key`: the first successful call stores
 * its response in `audit_log` (with the key) and a retry with the same key
 * replays that response instead of repeating the effect. `dry_run: true`
 * validates input + domain rules and writes nothing at all (no inbox item,
 * no idea, no task change, no XP, no idempotency claim). Domain effects reuse
 * the same pure domain functions and achievement helper as the Server Actions.
 *
 * Transports stay thin: the MCP core already enforces scope and writes one
 * request audit row per call; these handlers add the idempotent business row.
 */

import { randomUUID } from "node:crypto";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { parseCapture } from "@/lib/domain/capture";
import {
  COMEBACK_POSTPONE_THRESHOLD,
  FIXED_ACTION_XP,
  xpEventFor,
} from "@/lib/domain/gamification";
import { createIdea } from "@/lib/domain/ideas";
import { toCalendarDate } from "@/lib/domain/kernel";
import type { AuditEntry, McpToken, Repositories } from "@/lib/domain/ports";
import { AreaSlugSchema } from "@/lib/domain/schemas";
import { completeTask as completeTaskDomain } from "@/lib/domain/tasks";
import { awardAchievementIfNew } from "@/lib/server/achievements";
import { summarizeResult } from "./audit";
import { hashPayload, IdempotencyConflictError } from "./idempotency";
import type { McpToolDefinition } from "./server";

export type WriteToolRepos = Pick<
  Repositories,
  "inbox" | "areas" | "tasks" | "ideas" | "gamification" | "mcp"
>;

export interface WriteToolDeps {
  repos: WriteToolRepos;
  now?: () => Date;
}

export interface WriteToolError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

type WriteSuccess = { ok: true; dryRun: boolean; replayed: boolean } & Record<
  string,
  unknown
>;
type WriteOutcome = WriteSuccess | { ok: false; error: WriteToolError };

const TOOL_NAMES = {
  capture: "capture",
  completeTask: "complete_task",
  createIdea: "create_idea",
} as const;

const IdempotencyKeySchema = z.string().trim().min(1).max(200);
const DryRunSchema = z.boolean().optional().default(false);

const CaptureToolSchema = z.object({
  text: z.string().trim().min(1),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const CompleteTaskToolSchema = z.object({
  task_id: z.uuid(),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const CreateIdeaToolSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(4000).optional(),
  area_slug: AreaSlugSchema.optional(),
  kind: z.enum(["produto", "conteudo", "carreira", "estudo", "outro"]).optional(),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const idempotencyProperty = {
  type: "string",
  description:
    "Caller-chosen unique key for this write. A retry with the same key returns the first result without repeating it.",
} as const;

const dryRunProperty = {
  type: "boolean",
  description: "Validate the call and return the plan without persisting anything.",
} as const;

const captureInputSchema = {
  type: "object",
  properties: {
    text: {
      type: "string",
      description:
        "One-line capture. Grammar: #area, !alta|!media|!baixa, /hoje|/amanha|/semana.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["text", "idempotency_key"],
} satisfies Tool["inputSchema"];

const completeTaskInputSchema = {
  type: "object",
  properties: {
    task_id: { type: "string", description: "UUID of the task to complete." },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["task_id", "idempotency_key"],
} satisfies Tool["inputSchema"];

const createIdeaInputSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Idea title." },
    body: { type: "string", description: "Optional longer description." },
    area_slug: { type: "string", description: "Optional area slug to link the idea to." },
    kind: {
      type: "string",
      enum: ["produto", "conteudo", "carreira", "estudo", "outro"],
      description: "Idea kind; defaults to 'outro'.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["title", "idempotency_key"],
} satisfies Tool["inputSchema"];

function failure(code: string, message: string): WriteOutcome {
  return { ok: false, error: { code, message } };
}

function invalidInput(error: z.ZodError): WriteOutcome {
  const fieldErrors = z.flattenError(error).fieldErrors;
  return {
    ok: false,
    error: { code: "invalid_input", message: "Invalid tool arguments", fieldErrors },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function auditToolName(toolName: string): string {
  return `tools/call:${toolName}`;
}

/** Reads the stored tool response out of an `audit_log` row, if present. */
function storedResponse(entry: AuditEntry): Record<string, unknown> | null {
  if (!isRecord(entry.result)) return null;
  const response = entry.result.response;
  return isRecord(response) ? response : null;
}

function replay(entry: AuditEntry, toolName: string): WriteOutcome {
  if (entry.tool !== auditToolName(toolName)) {
    return failure(
      "idempotency_conflict",
      `idempotency_key was already used by ${entry.tool}`,
    );
  }
  const stored = storedResponse(entry);
  if (!stored) {
    return failure("idempotency_conflict", "idempotency_key has no stored response");
  }
  return { ...stored, ok: true, replayed: true } as WriteSuccess;
}

interface ToolCaller {
  token: McpToken;
  ownerId: string;
}

type IdempotentArgs = Record<string, unknown> & {
  idempotency_key: string;
  dry_run: boolean;
};

/** Parsed tool args without the write envelope, for canonical hashing. */
function domainArgs(args: IdempotentArgs): Record<string, unknown> {
  const { idempotency_key: _key, dry_run: _dryRun, ...domain } = args;
  return domain;
}

export function createWriteTools(deps: WriteToolDeps): McpToolDefinition[] {
  const { repos } = deps;
  const now = deps.now ?? (() => new Date());

  /**
   * The MCP endpoint runs on the service-role client where RLS does not apply,
   * so `areas.findBySlug` could match another owner's area. Resolve the area
   * from the owner's own list instead.
   */
  async function findOwnerArea(slug: string, ownerId: string) {
    const areas = await repos.areas.list();
    return areas.find((area) => area.ownerId === ownerId && area.slug === slug) ?? null;
  }

  /**
   * Runs `execute` at most once per (token, idempotency_key) for successful
   * calls. The stored response (with real ids) is replayed on retry; failed
   * validations never claim the key so the caller can fix input and retry.
   */
  async function idempotent(
    toolName: string,
    args: IdempotentArgs,
    ctx: ToolCaller,
    execute: () => Promise<WriteOutcome>,
  ): Promise<WriteOutcome> {
    if (args.dry_run) {
      return execute();
    }

    const key = args.idempotency_key;
    const requestHash = hashPayload(domainArgs(args));

    const conflict = () =>
      new IdempotencyConflictError(
        `409 Conflict: idempotency_key '${key}' já foi usada em ${toolName} com payload diferente`,
      );

    const existing = await repos.mcp.findAuditByIdempotencyKey(ctx.token.id, key);
    if (existing) {
      if (
        existing.tool === auditToolName(toolName) &&
        existing.requestHash !== null &&
        existing.requestHash !== requestHash
      ) {
        throw conflict();
      }
      return replay(existing, toolName);
    }

    const outcome = await execute();
    if (!outcome.ok) {
      return outcome;
    }

    const entry = {
      ownerId: ctx.ownerId,
      tokenId: ctx.token.id,
      tool: auditToolName(toolName),
      params: { method: "tools/call", name: toolName, dryRun: false },
      idempotencyKey: key,
      requestHash,
      dryRun: false,
      resultSummary: summarizeResult(outcome),
      result: { outcome: "ok", response: outcome },
    };
    try {
      await repos.mcp.recordAudit(entry);
    } catch (cause) {
      // A concurrent identical call may have claimed the key first.
      const winner = await repos.mcp.findAuditByIdempotencyKey(ctx.token.id, key);
      if (winner) {
        if (
          winner.tool === auditToolName(toolName) &&
          winner.requestHash !== null &&
          winner.requestHash !== requestHash
        ) {
          throw conflict();
        }
        return replay(winner, toolName);
      }
      throw cause;
    }
    return outcome;
  }

  async function capture(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CaptureToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { text, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.capture, parsed.data, ctx, async () => {
      const at = now();
      const draftResult = parseCapture(text, at);
      if (!draftResult.ok) {
        return failure("invalid_input", draftResult.error.code);
      }
      const draft = draftResult.value;
      const area = draft.areaSlug
        ? await findOwnerArea(draft.areaSlug, ctx.ownerId)
        : null;
      const areaId = area?.id ?? null;

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          inboxItemId: null,
          areaId,
          xp: 0,
          draft,
        };
      }

      const item = await repos.inbox.create({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        rawText: draft.rawText,
        areaId,
        status: "pending",
        triagedKind: null,
        triagedId: null,
        createdAt: at,
        triagedAt: null,
      });
      await repos.gamification.record(
        [xpEventFor({ kind: "capture" }, toCalendarDate(at), item.id)],
        ctx.ownerId,
      );

      return {
        ok: true,
        dryRun: false,
        replayed: false,
        inboxItemId: item.id,
        areaId,
        xp: FIXED_ACTION_XP.capture,
        draft,
      };
    });
  }

  async function completeTask(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CompleteTaskToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { task_id, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.completeTask, parsed.data, ctx, async () => {
      const at = now();
      const task = await repos.tasks.findById(task_id);
      // The MCP endpoint runs on the service-role client, so ownership is
      // checked here instead of relying on RLS.
      if (!task || task.ownerId !== ctx.ownerId) {
        return failure("not_found", "task_not_found");
      }

      const result = completeTaskDomain(task, at);
      if (!result.ok) {
        return failure("domain_error", result.error.code);
      }

      const baseXp = result.value.events.reduce((sum, event) => sum + event.points, 0);
      const comeback = task.postponedCount >= COMEBACK_POSTPONE_THRESHOLD;

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          taskId: task.id,
          status: result.value.task.status,
          xp: 0,
          wouldAwardXp: baseXp,
          wouldUnlockComeback: comeback,
        };
      }

      const saved = await repos.tasks.save(result.value.task);
      await repos.gamification.record(result.value.events, ctx.ownerId);

      let xp = baseXp;
      if (comeback) {
        xp += await awardAchievementIfNew(repos, ctx.ownerId, "comeback", at, saved.id);
      }

      return {
        ok: true,
        dryRun: false,
        replayed: false,
        taskId: saved.id,
        status: saved.status,
        xp,
      };
    });
  }

  async function createIdeaTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CreateIdeaToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { title, body, area_slug, kind, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.createIdea, parsed.data, ctx, async () => {
      const at = now();
      const area = area_slug ? await findOwnerArea(area_slug, ctx.ownerId) : null;
      if (area_slug && !area) {
        return failure("not_found", "area_not_found");
      }
      const areaId = area?.id ?? null;

      const ideaResult = createIdea({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        title,
        body: body ?? null,
        areaId,
        kind,
        createdAt: at,
      });
      if (!ideaResult.ok) {
        return failure("domain_error", ideaResult.error.code);
      }

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          ideaId: null,
          title: ideaResult.value.title,
          areaId,
          kind: ideaResult.value.kind,
          status: ideaResult.value.status,
        };
      }

      const saved = await repos.ideas.create(ideaResult.value);
      return {
        ok: true,
        dryRun: false,
        replayed: false,
        ideaId: saved.id,
        title: saved.title,
        areaId: saved.areaId,
        kind: saved.kind,
        status: saved.status,
      };
    });
  }

  return [
    {
      name: TOOL_NAMES.capture,
      description:
        "Capture one line into the inbox. Parses #area, !energia and /hoje|/amanha|/semana. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: captureInputSchema,
      scope: "write",
      handler: (args, ctx) => capture(args, ctx),
    },
    {
      name: TOOL_NAMES.completeTask,
      description:
        "Mark a task as done, award task XP and unlock comeback when eligible. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: completeTaskInputSchema,
      scope: "write",
      handler: (args, ctx) => completeTask(args, ctx),
    },
    {
      name: TOOL_NAMES.createIdea,
      description:
        "Create an incubating idea, optionally linked to an area. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: createIdeaInputSchema,
      scope: "write",
      handler: (args, ctx) => createIdeaTool(args, ctx),
    },
  ];
}
