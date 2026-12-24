# 🚀 milife

> **Personal life OS with an AI assistant.** One place to empty your head, decide
> what matters today, execute, review the week, and see your own progress.

**Release:** `v1.0.0` (2026-12-22) · **Production:** https://milife.dev.marcelinosandroni.com
(also https://milife-three.vercel.app) · **Changelog:** [`CHANGELOG.md`](./CHANGELOG.md)

- Product brief: [`docs/PRODUCT.md`](./docs/PRODUCT.md)
- Architecture: [`SDD/ARCHITECTURE.md`](./SDD/ARCHITECTURE.md) · stack: [`SDD/APP-STACK.md`](./SDD/APP-STACK.md)
- MCP server (11 tools): [`docs/mcp.md`](./docs/mcp.md)
- Deploy target: [`docs/deploy-target.md`](./docs/deploy-target.md)
- Development rules: [`SDD/AGENTS.md`](./SDD/AGENTS.md) — read before coding

## Stack

- **Next.js 16** (App Router, React 19.2, Turbopack, Cache Components)
- **TypeScript** strict + `@/*` path alias
- **Tailwind CSS v4** (design tokens in `src/app/globals.css`, exported in `src/shared/lib/design-tokens.ts`)
- **Biome** (lint + format) · **Vitest** (unit/integration) · **Playwright** (E2E)
- **Supabase** (Postgres + Auth magic links + RLS) — schema `milife`
- **MCP** over streamable HTTP (`/api/mcp`) with a stdio bridge (`pnpm mcp`)

## Requirements

- **Node.js 22** (`.nvmrc`; CI and Vercel use Node 22)
- **pnpm 12.15.0** — pinned via `packageManager`; `corepack enable` is enough
- **Docker** + **Supabase CLI** only if you run the local database stack
- Optional: an OpenAI-compatible AI endpoint (`AI_*`); without a key the
  deterministic local provider answers and all AI routes still work

## Quick start (local)

```bash
git clone https://github.com/marcelinosandroni/milife.git
cd milife
pnpm install --frozen-lockfile
```

### 1. Database — local Supabase stack

`supabase/config.jsonc` runs project `milife` on ports **54421–54429** (API
`54421`, DB `54422`) so it can live next to other local stacks; Studio,
Inbucket and Realtime are disabled there (headless local DB).

```bash
supabase start                      # Docker stack (container supabase_db_milife)
supabase db reset                   # applies 0001_core.sql + 0002_content.sql
supabase status                     # prints API URL + anon / service_role keys
pnpm seed                           # demo dataset for demo@milife.local (verifies counts)
```

`pnpm seed` writes the deterministic demo dataset (`supabase/seed.sql`) into
the running local container: 6 areas, 14 tasks, 7 inbox items, 9 ideas,
12 skills, 6 experiences, 4 plans/milestones, 4 habits + logs, 1 review,
XP events, 1 insights snapshot, profile — owner `demo@milife.local`.
`pnpm seed:write` regenerates `supabase/seed.sql` from the same builder.

Remote database instead of local: the shared Supabase project `plataforma`
(`sxepnbsjhcpapbjkfgao`), region `sa-east-1`, schema `milife`. Point
`.env.local` there and apply migrations with `supabase link --project-ref
sxepnbsjhcpapbjkfgao && supabase db push` (details in
[`docs/deploy-target.md`](./docs/deploy-target.md)). Never commit keys.

### 2. Environment — `.env.local` (gitignored)

Copy [`.env.example`](./.env.example) to `.env.local` and fill:

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Local `http://127.0.0.1:54421` or remote project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only; admin link minting, seed/MCP token flows |
| `SUPABASE_DB_SCHEMA` | yes | `milife` |
| `MILIFE_ALLOWED_EMAILS` | yes | Comma-separated owner emails allowed to sign in |
| `MCP_TOKEN_SECRET` | yes for MCP | Pepper for hashed MCP tokens (`openssl rand -base64 32`) |
| `AI_PROVIDER_BASE_URL` / `AI_BASE_URL` | no | OpenAI-compatible base URL; absent → deterministic |
| `AI_API_KEY` / `AI_MODEL` | no | Provider key and model; no key → deterministic |
| `NEXT_PUBLIC_SITE_URL` | no | Deployed origin for `metadataBase` |
| `MILIFE_MCP_URL` / `MILIFE_MCP_TOKEN` | MCP smoke/bridge | Endpoint and `mlf_...` bearer token |
| `MILIFE_MCP_HEADERS` | no | JSON object for extra headers (e.g. preview bypass) |

Local example: `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421`,
`SUPABASE_DB_SCHEMA=milife`, `MILIFE_ALLOWED_EMAILS=demo@milife.local`.
The app validates server env at boot (`src/shared/server/env.ts`) — a bad URL
fails `pnpm build`, not the first request.

### 3. Run

```bash
pnpm dev                            # http://localhost:3000
```

`signed-out GET /` → `/login?next=%2F`. Sign-in is **magic link only**
(single-owner allowlist, `docs/auth.md`). Local SMTP/Inbucket is disabled in
`supabase/config.jsonc`, so mint the link through the Admin API and open
`action_link`:

```bash
curl -s -X POST "http://127.0.0.1:54421/auth/v1/admin/generate_link" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type":"magiclink","email":"demo@milife.local"}'
```

With a real SMTP provider (remote project), request the link from `/login` and
open the email; the link lands on `/auth/callback` and then `/` (Hoje).

### 4. MCP (optional)

```bash
pnpm mcp:token create --name dev --scopes read,write --email demo@milife.local
# put the printed mlf_... token in MILIFE_MCP_TOKEN and the URL in MILIFE_MCP_URL
pnpm mcp:smoke                      # in-process endpoint smoke (mints + revokes a token)
```

Full contracts, HTTP/stdio transports, smoke against a deployment and Hermes
registration are in [`docs/mcp.md`](./docs/mcp.md).

## Routes

| Route | Screen |
| --- | --- |
| `/` | Hoje — today's priorities, habits, mission, streak |
| `/inbox` | Inbox — capture triage |
| `/tarefas` | Tarefas — task board with filters and complete/postpone |
| `/ideias` | Ideias — idea vault |
| `/areas` | Áreas da Vida |
| `/habilidades` | Habilidades — skills and experiences |
| `/planos` | Planos — plans and milestones |
| `/revisao` | Revisão semanal — 4-step review + AI audit |
| `/ia` | IA — streaming assistant with persisted history |
| `/insights` | Insights — pattern cards and diagnosis |
| `/login` | Magic-link sign-in (allowlist) |
| `/api/health` | Liveness + DB check (`{"ok":true,"db":"ok"}`) |
| `/api/ai/chat`, `/api/ai/diagnose`, `/api/ai/review-audit` | Session-guarded AI endpoints |
| `/api/mcp` | MCP streamable HTTP (token auth) |

UI copy is bilingual **pt-BR + en-US** (`src/lib/i18n/`). Code, docs, comments
and commit messages are **English**.

## Scripts

```bash
pnpm dev                 # Next dev server
pnpm build               # production build (validates env + server/client boundaries)
pnpm start               # serve the production build
pnpm lint                # biome check .
pnpm lint:fix            # biome check --write .
pnpm format              # biome format --write .
pnpm typecheck           # tsc --noEmit
pnpm test                # vitest run (unit + integration)
pnpm test:unit           # vitest (watch)
pnpm test:coverage       # vitest + v8 coverage
pnpm test:e2e            # Playwright against the production build
pnpm test:e2e:ui         # Playwright UI mode
pnpm test:sql            # SQL RLS suites against local Supabase (Docker)
pnpm audit:colors        # zero-tolerance Stitch colour audit
pnpm seed                # apply the demo dataset to local Supabase
pnpm seed:write          # regenerate supabase/seed.sql
pnpm mcp                 # stdio bridge -> MILIFE_MCP_URL
pnpm mcp:smoke           # end-to-end MCP smoke
pnpm mcp:token           # create / revoke MCP tokens (create|revoke)
```

### Tests

- `pnpm test` — unit + integration. Integration tests use `.env.local` against
  the configured Supabase project; unit tests are pure/mocked.
- `pnpm test:sql` — RLS and grant checks for both migrations; needs the local
  stack (`scripts/verify-milife-core.sh`, `scripts/verify-milife-content.sh`).
- `pnpm test:e2e` — boots the production build on `http://127.0.0.1:3000`
  (override with `E2E_PORT`), uses dedicated allowlisted `e2e-*@milife.test`
  identities minted with the service role, and writes screenshots. Install
  browsers once with `pnpm exec playwright install chromium firefox`.
  Requires env + applied migrations; `E2E_TARGET=dev` reuses a running dev
  server. `pnpm test:e2e --grep @visual` is the visual-QA suite
  (`docs/visual-qa.md`).

### Gates

Every push/PR is gated by the same commands; run them before opening a PR:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

CI lives in `.github/workflows/ci.yml` (Verify, Build, E2E on pushes and PRs)
and `.github/workflows/develop.yml` (records the deploy target and requires a
green CI run on `develop` before Vercel deploys it). Vercel's Git integration
deploys `develop` and PR previews; `main` is production and deploys only after
the owner's explicit confirmation (see [`docs/deploy-target.md`](./docs/deploy-target.md)).

## Release v1.0.0

- Tag `v1.0.0` on the final commit; production https://milife.dev.marcelinosandroni.com
- Deploy + production smoke evidence: [`docs/evidence/deploy/REPORT.md`](./docs/evidence/deploy/REPORT.md)
  (13/13 checks, 8 routes, real AI chat, MCP prod 8 tools, DB 20/20 tables + RLS)
- Dogfood QA (11 flows, bug log): [`docs/dogfood.md`](./docs/dogfood.md)
- Visual QA vs Stitch (10 routes, 1440 + 390): [`docs/visual-qa.md`](./docs/visual-qa.md)
- Final gate evidence: [`docs/evidence/handoff/gates.txt`](./docs/evidence/handoff/gates.txt)
- Closed plan (15 waves, 41 tasks): [`SDD/specs/PLAN.md`](./SDD/specs/PLAN.md)

## Project docs

| Document | Scope |
| --- | --- |
| [`docs/PRODUCT.md`](./docs/PRODUCT.md) | What the app is, business rules |
| [`docs/auth.md`](./docs/auth.md) | Magic-link single-owner auth, allowlist, proxy |
| [`docs/mcp.md`](./docs/mcp.md) | MCP server, tools, tokens, smoke, Hermes |
| [`docs/deploy-target.md`](./docs/deploy-target.md) | Vercel/Supabase targets, env, rules |
| [`docs/design/`](./docs/design) | Stitch references, tokens, UI SDK |
| [`SDD/AGENTS.md`](./SDD/AGENTS.md) | SDD laws, delivery flow, doc permissions |
| [`SDD/specs/PLAN.md`](./SDD/specs/PLAN.md) | Closed plan for v1.0.0 (all waves/tasks) |
| [`SDD/specs/ROADMAP.md`](./SDD/specs/ROADMAP.md) | Macro roadmap |
| [`SDD/specs/history/phases/v1.0.0.md`](./SDD/specs/history/phases/v1.0.0.md) | v1.0.0 phase archive |
| [`SDD/stacks/`](./SDD/stacks) | Per-stack rules the SDD template follows |
