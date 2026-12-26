# MCP — server, stdio bridge, smoke and Hermes registration

milife exposes one MCP server with **17 tools**. Both transports call the same
handler and tool registry (`src/lib/mcp/server.ts` + `src/lib/mcp/tools.ts` +
`src/lib/mcp/write-tools.ts`), so auth, scopes, rate limit and `audit_log` are
identical everywhere.

| Transport | Entry point | Use |
| --- | --- | --- |
| Streamable HTTP | `POST /api/mcp` (`src/app/api/mcp/route.ts`) | Hermes chat, remote clients |
| stdio | `pnpm mcp` (`scripts/mcp-stdio.ts` → `src/lib/mcp/stdio.ts`) | clients that only speak stdio |

- **Production endpoint:** `https://milife.dev.marcelinosandroni.com/api/mcp`
  (custom domain, public — no Vercel Deployment Protection).
- `https://milife-three.vercel.app` and preview URLs sit behind Vercel
  Deployment Protection (see bypass note below).

The stdio bridge forwards every JSON-RPC request to the HTTP endpoint with the
same Bearer token — it is a pipe, not a second policy layer. `stdout` carries
only MCP frames; diagnostics go to `stderr`.

## Tools

| Tool | Scope | Arguments (JSON schema) |
| --- | --- | --- |
| `today` | read | `{ locale? }` — locale `pt-BR` (default) or `en-US` |
| `list_tasks` | read | `{ status?, area?, energy?, priority?, due_from?, due_to?, limit? }` — status `foco\|adiada\|pendente\|backlog\|concluida`; area slug, full path (`trabalho/bees`) or uuid in the owner's tree (ambiguous bare slug errors listing the matching paths); energy `alta\|media\|baixa`; priority `p1\|p2\|p3`; `due_from`/`due_to` inclusive `YYYY-MM-DD` bounds on `due_on` (tasks without a due date never match a bound; `due_from > due_to` → `invalid_input`); limit 1–`MAX_TASK_LIMIT` |
| `list_inbox` | read | `{ status?, limit?, offset? }` — status `pending\|triaged\|archived` (default all); newest first; limit default 50 / max 100; each item carries resolved area (`areaId`, `areaSlug`, `areaNamePt`, `areaNameEn`), `status`, `triagedKind`, `triagedId`, `createdAt`, `triagedAt` |
| `list_areas` | read | `{}` — the owner's area tree (`id`, `slug`, full `path`, `parent_id`, task/idea `counts`, nested `children`); read-only |
| `list_habits` | read | `{ active? }` — the owner's habits with this week's progress (Mon–Sun): `id`, `name`, `slug`, area, `cadence` `daily\|weekly`, `targetPerWeek`, `active`, `doneToday`, `weekCount`, `weekTargetMet`, `dueToday`, plus a done/total summary; `active` filters active (`true`) or inactive (`false`) |
| `get_insights` | read | `{ windowDays? }` — 1–365, default 30 |
| `weekly_review` | read | `{ weekStart? }` — Monday `YYYY-MM-DD`; defaults to current week |
| `ask_assistant` | read | `{ question, locale? }` — answered from real domain facts |
| `capture` | write | `{ text, idempotency_key, dry_run? }` — grammar `#area` (slug like `#estudos` or full path like `#trabalho/bees`), `!alta\|!media\|!baixa`, `/hoje\|/amanha\|/semana` |
| `complete_task` | write | `{ task_id, idempotency_key, dry_run? }` — `task_id` uuid |
| `create_idea` | write | `{ title, body?, area_slug?, kind?, idempotency_key, dry_run? }` — kind `produto\|conteudo\|carreira\|estudo\|outro` |
| `create_task` | write | `{ title, area_id? \| area_path?, energy?, priority?, due_on?, note?, idempotency_key, dry_run? }` — target at most one of `area_id` (uuid) or `area_path` (slug/path like `trabalho/bees`); `due_on` `YYYY-MM-DD`; any priority creates the task in `foco` |
| `update_task` | write | `{ task_id, title?, note?, area_id? \| area_path?, energy?, priority?, due_on?, idempotency_key, dry_run? }` — edits an open task in place; omitted keys keep their value and `null` clears `note`/`area_id`/`area_path`/`priority`/`due_on`; at most one of `area_id`/`area_path`; a priority on a `pendente` task moves it to `foco`, clearing it on a `foco` task moves it back to `pendente`; completed task → `domain_error: task_already_completed`; call that changes nothing → `domain_error: no_changes`; response carries `changed` (field names) |
| `postpone_task` | write | `{ task_id, due_on?, idempotency_key, dry_run? }` — reuses the `/tarefas` `postponeTask` rule: status → `adiada`, `postponedCount` + 1; omit `due_on` to keep the date, `null` clears it; no XP; completed task → `domain_error: task_already_completed`; response returns `previousStatus`, `previousDueOn`, `postponedCount`, `dueOn` |
| `triage_inbox` | write | `{ inbox_item_id, target: "task"\|"idea"\|"archive", area_id? \| area_path?, priority?, energy?, due_on?, idempotency_key, dry_run? }` — reuses the `/inbox` Server Action rule (`triageInboxItem`): turns a pending item into a task, an incubating idea or archives it; optional area override (at most one of `area_id`/`area_path`, must belong to the owner; omitted inherits the item's area), `priority`/`energy`/`due_on` apply to `target=task`; marks the item `triaged`/`archived` and awards `+2` XP; an already-triaged item returns a domain error (`domain_error`, `inbox_item_not_pending`) with no side effects |
| `log_habit` | write | `{ habit_id? \| habit_slug?, on_date?, idempotency_key, dry_run? }` — checks off a habit for a calendar day (default today in America/Sao_Paulo), awards its `habit_done` XP and keeps weekly cadence; repeating the same day is a no-op (`created: false`, no extra log or XP) |
| `create_habit` | write | `{ title, area_slug?, cadence?, target_per_week?, idempotency_key, dry_run? }` — creates a habit (`daily` targets 7 days/week; `weekly` keeps 1–7, default 1) optionally linked to one of the owner's areas |

### Habits

- `list_habits` returns the owner's habits with the current Mon–Sun week
  progress. Habits have no slug column, so each item carries `slug` derived
  from the name (`"Ler 30 min"` → `ler-30-min`); use it as `habit_slug` in
  `log_habit`, or pass the uuid as `habit_id`. A slug shared by two of the
  owner's habits → `invalid_input` (`ambiguous_habit_slug`); a foreign or
  unknown habit reads as `not_found` (`habit_not_found`).
- `log_habit` reuses the same pure rule as the `logHabit` Server Action
  (`src/lib/domain/habits`): one completion per habit per day, so repeating the
  same `on_date` is a no-op (`ok: true, created: false, alreadyDone: true, xp: 0`)
  without a duplicate `habit_logs` row or extra XP; a weekly habit stops at
  `targetPerWeek` days per week (`domain_error: cadence_target_reached`). The
  first completion writes one `habit_logs` row and one `habit_done` XP event
  (+5 XP). Retrying with the same `idempotency_key` replays the first response
  (`replayed: true`) with no second row.
- `create_habit` persists through the same `createHabit` domain function;
  `area_slug` must be one of the owner's areas (a foreign/unknown slug →
  `not_found: area_not_found`), omit it to create an unlinked habit. New habits
  are appended (`sort = max + 1`) and show up in `list_habits` and `today`.
- `dry_run: true` validates and returns the plan (`habitId: null`,
  `xp: 0` / `wouldAwardXp`) without persisting and without claiming the key.

### Auth, scopes and audit

- Auth is an opaque token `mlf_...` (`Authorization: Bearer mlf_...`). Only its
  peppered SHA-256 hash (`MCP_TOKEN_SECRET` is the pepper) is stored in
  `mcp_tokens`; the raw token is printed once on creation.
- Missing / revoked / malformed token → **401** JSON-RPC error. Tool call with
  the wrong scope (e.g. `capture` with a read-only token) → **403**.
- Simple per-token rate limit: **120 requests / 60 s** → **429** (`-32002`
  “Rate limit exceeded”).
- Every call writes one `audit_log` row (token, tool, status, duration, outcome)
  plus `dry_run` (true when the call carried `dry_run: true`) and
  `result_summary` (sanitized/truncated summary of the tool result; tokens,
  bearer credentials and secret-looking keys are redacted).
- Write tools are idempotent under the envelope
  `{ idempotency_key (1–200 chars), dry_run? }`. The first successful call
  stores its response keyed by `(token_id, idempotency_key)` along with
  `request_hash = sha256(canonicalJson(domain args))` (envelope excluded, keys
  sorted recursively):
  - same key + same payload → replay of the first response (`replayed: true`)
    with no duplicate domain row;
  - same key + different payload → **409 Conflict**, JSON-RPC error `-32009`
    (`"409 Conflict: idempotency_key '...' já foi usada em <tool> com payload
    diferente"`), with no side effects;
  - the key is only claimed after the tool succeeds: a failure releases it so
    the retry can run;
  - `dry_run: true` validates and returns the preview (`dryRun: true`,
    `inboxItemId: null`) without persisting and without claiming the key; its
    audit row has `dry_run = true` and `idempotency_key = null`.
- `POST /api/mcp` follows the MCP Streamable HTTP spec: clients must send
  `Accept: application/json, text/event-stream`; otherwise the endpoint returns
  **406** (see DF-07 in `docs/dogfood.md`). SDK clients send it automatically.
  `GET /api/mcp` → **405**.

## Task editing, postponing and date windows

- `update_task` and `postpone_task` are thin MCP wrappers over pure domain
  functions (`updateTask` / `postponeTask` in `src/lib/domain/tasks.ts`), the
  same rules the `/tarefas` Server Actions use. Both enforce ownership with
  `findById` + `ownerId` check (a foreign or unknown id reads as
  `not_found: task_not_found`) because the service-role client bypasses RLS.
- `update_task` is partial: send only the fields you want to change. `null`
  clears `note`, `area_id` / `area_path`, `priority` or `due_on`. Giving a
  `pendente` task a priority moves it to `foco`; clearing the priority of a
  `foco` task moves it back to `pendente` (same invariant `create_task` uses).
  Other statuses (`adiada`, `backlog`) are untouched by an edit.
- A call that would change nothing returns `domain_error: no_changes` (no
  write, no audit replay entry). `dry_run: true` returns the projected task
  and `changed` list without persisting.
- `postpone_task` mirrors the `postponeTask` Server Action: `status = adiada`,
  `postponedCount + 1`, optional new `due_on` (`null` clears it). It awards no
  XP, exactly like the action.
- `list_tasks` accepts `due_from` / `due_to` (inclusive `YYYY-MM-DD`). Tasks
  with no due date never match a bound, in the Supabase adapter
  (`gte`/`lte` on `due_on`) and in the in-memory fakes alike. `due_from` after
  `due_to` → `invalid_input`. The response `filters` echoes `dueFrom`/`dueTo`.
- `triage_inbox` and `list_inbox` share their rule with `/inbox` through
  `src/lib/server/inbox-triage.ts` (`triageInboxItem`), keeping the `+2` XP
  event and the idempotency envelope identical to the Server Action.

## Local setup

1. `.env.local` (gitignored) needs:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   SUPABASE_DB_SCHEMA=milife
   MCP_TOKEN_SECRET=...            # same value the server uses (pepper)
   MILIFE_MCP_URL=http://localhost:3000/api/mcp
   MILIFE_MCP_TOKEN=mlf_...        # created below
   ```

2. Create a token against the same project/schema the server uses:

   ```bash
   pnpm mcp:token create --name dev --scopes read,write --email you@example.com
   ```

   The CLI (service-role key) resolves the owner by email/uuid, stores only the
   hash and prints the raw token **once**. Revoke with
   `pnpm mcp:token revoke --id <uuid>` or `--name dev`.

   Production tokens follow the same flow with the production project values in
   the environment (no deploy needed); revoke after a smoke run.

## Smoke test

```bash
pnpm mcp:smoke
```

With no endpoint configured it boots the real `/api/mcp` handler in-process on
an ephemeral `127.0.0.1` port, mints a short-lived read+write token for the
local owner (oldest non-test auth user, or `--owner <uuid|email>`), drives the
protocol with the official MCP SDK client — `initialize` → `tools/list` →
`tools/call today` → `tools/call capture` — then revokes the token. Capture
runs with `dry_run: true` by default so the inbox stays clean; add `--write`
to persist a real inbox item.

To smoke a running endpoint instead:

```bash
MILIFE_MCP_URL=https://milife.dev.marcelinosandroni.com/api/mcp \
MILIFE_MCP_TOKEN=mlf_... \
pnpm mcp:smoke
```

Output on success:

```text
mcp:smoke -> https://milife.dev.marcelinosandroni.com/api/mcp
  ok  tools/list: 17 tools (today, list_tasks, list_inbox, list_areas, list_habits, get_insights, weekly_review, ask_assistant, capture, complete_task, create_idea, create_task, update_task, postpone_task, triage_inbox, log_habit, create_habit)
  ok  today: ...
  ok  capture: ok dryRun=true inboxItemId=null
  ok  remote endpoint smoke passed
mcp:smoke OK
```

Exit code 0 means every step printed `ok`; any failure exits 1 with a one-line
reason.

### Preview deployments (Vercel Deployment Protection)

Preview URLs (`*.vercel.app`) require a Vercel Authentication bypass. Create a
Protection Bypass for Automation secret once (Project Settings → Deployment
Protection, or `PATCH /v1/projects/milife/protection-bypass`), store it as
`VERCEL_MCP_BYPASS` in the Hermes profile `.env` (never in the repo) and pass
extra headers as a JSON object:

```bash
MILIFE_MCP_URL=https://<preview-host>/api/mcp \
MILIFE_MCP_TOKEN="$MCP_MILIFE_API_KEY" \
MILIFE_MCP_HEADERS="{\"x-vercel-protection-bypass\":\"$VERCEL_MCP_BYPASS\"}" \
pnpm mcp:smoke
```

The production custom domain does **not** need a bypass.

## Running the stdio bridge

```bash
MILIFE_MCP_URL=http://localhost:3000/api/mcp MILIFE_MCP_TOKEN=mlf_... pnpm mcp
```

Add `MILIFE_MCP_HEADERS` (same JSON format) when the endpoint needs extra
headers, e.g. a protected Vercel preview. The server must be reachable at
`MILIFE_MCP_URL` (local `pnpm dev` or a deployment). Hermes can use the bridge
as a stdio server too:

```yaml
mcp_servers:
  milife_stdio:
    command: "pnpm"
    args: ["mcp"]
    cwd: "/home/ec2-user/milife"
    env:
      MILIFE_MCP_URL: "https://milife.dev.marcelinosandroni.com/api/mcp"
      MILIFE_MCP_TOKEN: "${env:MCP_MILIFE_API_KEY}"
```

## Registering in Hermes (chat)

The Hermes MCP client uses the HTTP endpoint directly. The token lives in the
profile `.env` as `MCP_MILIFE_API_KEY`; `config.yaml` only stores the
`${env:...}` placeholder — never paste the token into config, docs or commits.

```bash
hermes mcp add milife \
  --url 'https://milife.dev.marcelinosandroni.com/api/mcp' \
  --auth header
hermes mcp test milife
hermes mcp list
```

`hermes mcp add` probes the server, asks which tools to enable (accept all 17)
and saves `mcp_servers.milife` in `~/.hermes/profiles/<profile>/config.yaml`:

```yaml
mcp_servers:
  milife:
    url: https://milife.dev.marcelinosandroni.com/api/mcp
    headers:
      Authorization: Bearer ${MCP_MILIFE_API_KEY}
    enabled: true
```

Profile `.env` needs the key:

```dotenv
MCP_MILIFE_API_KEY=mlf_...
```

For a protected preview URL, append the bypass as a query parameter
(`${env:VERCEL_MCP_BYPASS}`, also stored only in the profile `.env`). Do not
paste `hermes mcp test` output into shared logs when a bypass URL is involved.

Open sessions reconcile MCP server changes automatically; if the gateway was
started before the server existed, restart it (`hermes gateway restart`).
Tools appear in chat as `mcp_milife_today`, `mcp_milife_capture`, etc.

## Production verification (v1.0.0, 2026-12-22)

Production endpoint smoked against deployment `dpl_FdyanpVEcvJaZr16KBBAy3jsgjpi`
(https://milife.dev.marcelinosandroni.com/api/mcp). Historical snapshot before
the area hierarchy and habits tools: the current surface is **17 tools**
(`list_areas` and `create_task` added in `feat/mcp-areas-tasks`; `list_inbox`
and `triage_inbox` added in `feat/mcp-inbox-triage`; `list_habits`, `log_habit`
and `create_habit` added in `feat/mcp-habits`; `update_task`, `postpone_task`
and the `list_tasks` date window added in `feat/mcp-p0`; re-smoke after
deploy).

- `tools/list`: 8 tools (`today`, `list_tasks`, `get_insights`, `weekly_review`,
  `ask_assistant`, `capture`, `complete_task`, `create_idea`)
- `today`: `date=2026-12-22 priorities=0 ... streakDays=19`
- `capture`: `dryRun=true`, `inboxItemId=null`
- token `da879375-2404-4a09-a323-37a14fe0789f` (`prod-smoke-20261222`) was
  revoked after the run (`revoked: rc=0`)

Evidence: [`docs/evidence/deploy/prod-mcp-smoke.txt`](./evidence/deploy/prod-mcp-smoke.txt),
[`docs/evidence/deploy/REPORT.md`](./evidence/deploy/REPORT.md).
