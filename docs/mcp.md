# MCP — server, stdio bridge, smoke and Hermes registration

milife exposes one MCP server with 8 tools. Both transports call the same
handler and tool registry (`src/lib/mcp/server.ts` + `src/lib/mcp/tools.ts` +
`src/lib/mcp/write-tools.ts`), so auth, scopes, rate limit and `audit_log` are
identical everywhere.

| Transport | Entry point | Use |
| --- | --- | --- |
| Streamable HTTP | `POST /api/mcp` (`src/app/api/mcp/route.ts`) | Hermes chat, remote clients |
| stdio | `pnpm mcp` (`scripts/mcp-stdio.ts` → `src/lib/mcp/stdio.ts`) | clients that only speak stdio |

The stdio bridge forwards every JSON-RPC request to the HTTP endpoint with the
same Bearer token — it is a pipe, not a second policy layer. `stdout` carries
only MCP frames; diagnostics go to `stderr`.

## Tools

| Tool | Scope | Arguments |
| --- | --- | --- |
| `today` | read | `{ locale? }` |
| `list_tasks` | read | `{ status?, area?, energy?, priority?, limit? }` |
| `get_insights` | read | `{ window_days? }` |
| `weekly_review` | read | `{ week_start? }` |
| `ask_assistant` | read | `{ question, locale? }` |
| `capture` | write | `{ text, idempotency_key, dry_run? }` |
| `complete_task` | write | `{ task_id, idempotency_key, dry_run? }` |
| `create_idea` | write | `{ title, body?, area_slug?, kind?, idempotency_key, dry_run? }` |

Auth is an opaque token `mlf_...`; only its peppered SHA-256 hash is stored in
`mcp_tokens` (`MCP_TOKEN_SECRET` is the pepper). Missing/revoked token → 401,
wrong scope → 403. Every call writes an `audit_log` row; write tools store the
response under the `idempotency_key` so a retry replays instead of duplicating.

## Local setup

1. `.env.local` (gitignored) needs:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   SUPABASE_DB_SCHEMA=milife
   MCP_TOKEN_SECRET=...            # same value the server uses
   MILIFE_MCP_URL=http://localhost:3000/api/mcp
   MILIFE_MCP_TOKEN=mlf_...        # created below
   ```

2. Create a token (the raw value is printed once):

   ```bash
   pnpm mcp:token create --name dev --scopes read,write --email you@example.com
   ```

   Revoke with `pnpm mcp:token revoke --id <uuid>` or `--name dev`.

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

To smoke an already running endpoint instead:

```bash
MILIFE_MCP_URL=https://<dev-host>/api/mcp MILIFE_MCP_TOKEN=mlf_... pnpm mcp:smoke
```

Vercel preview deployments sit behind Vercel Authentication. Create a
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

Exit code 0 means every step printed `ok`; any failure exits 1 with a one-line
reason.

## Running the stdio bridge

```bash
MILIFE_MCP_URL=http://localhost:3000/api/mcp MILIFE_MCP_TOKEN=mlf_... pnpm mcp
```

Add `MILIFE_MCP_HEADERS` (same JSON format) when the endpoint needs extra
headers, e.g. a protected Vercel preview.

The server must be reachable at `MILIFE_MCP_URL` (local `pnpm dev` or the dev
deployment). Hermes can use it as a stdio server too:

```yaml
mcp_servers:
  milife_stdio:
    command: "pnpm"
    args: ["mcp"]
    cwd: "/home/ec2-user/milife"
    env:
      MILIFE_MCP_URL: "https://<dev-host>/api/mcp"
      MILIFE_MCP_TOKEN: "${env:MCP_MILIFE_API_KEY}"
      MILIFE_MCP_HEADERS: '{"x-vercel-protection-bypass":"${env:VERCEL_MCP_BYPASS}"}'
```

## Registering in Hermes (chat)

The Hermes MCP client uses the HTTP endpoint directly. The token lives in the
profile `.env` as `MCP_MILIFE_API_KEY`; `config.yaml` only stores the
`${MCP_MILIFE_API_KEY}` placeholder — never paste the token into config, docs
or commits.

```bash
hermes mcp add milife \
  --url 'https://<dev-host>/api/mcp?x-vercel-protection-bypass=${env:VERCEL_MCP_BYPASS}' \
  --auth header
hermes mcp test milife
hermes mcp list
```

`hermes mcp add` probes the server, asks which tools to enable (accept all 8)
and saves `mcp_servers.milife` in `~/.hermes/profiles/dev/config.yaml`. The
bypass rides in the URL query string (documented Vercel bypass method 2) because
`hermes mcp add` only exposes the Authorization header; `${env:...}` is
interpolated from the profile `.env` at load time, so no secret lands in
`config.yaml`:

```yaml
mcp_servers:
  milife:
    url: https://<dev-host>/api/mcp?x-vercel-protection-bypass=${env:VERCEL_MCP_BYPASS}
    headers:
      Authorization: Bearer ${MCP_MILIFE_API_KEY}
    enabled: true
```

Profile `.env` needs both keys:

```dotenv
MCP_MILIFE_API_KEY=mlf_...
VERCEL_MCP_BYPASS=<32-char Vercel automation bypass secret>
```

`hermes mcp test milife` prints the resolved URL (bypass visible) — don't paste
its output into shared logs.

Open sessions reconcile MCP server changes automatically; if the gateway was
started before the server existed, restart it (`hermes gateway restart`).
Tools appear in chat as `mcp_milife_today`, `mcp_milife_capture`, etc.

`<dev-host>` is the Vercel development alias for the `develop` branch:
`milife-git-develop-marcelinosandronis-projects.vercel.app`. While a branch PR
is still open, its preview alias (`milife-git-wt-<task>-…vercel.app`) works the
same way.

The `dev` profile currently has `mcp_servers.milife` registered against the
PR preview alias of this branch (`milife-git-wt-tdfceee06-…vercel.app`). Once
the PR merges to `develop`, re-point it to the development alias:

```bash
hermes mcp remove milife
hermes mcp add milife \
  --url 'https://milife-git-develop-marcelinosandronis-projects.vercel.app/api/mcp?x-vercel-protection-bypass=${env:VERCEL_MCP_BYPASS}' \
  --auth header
hermes mcp test milife
```

No token is ever written to `config.yaml`, docs or commits: the profile `.env`
holds `MCP_MILIFE_API_KEY` and `VERCEL_MCP_BYPASS`, and `config.yaml` only keeps
the `${...}` placeholders.
