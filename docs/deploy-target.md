Vercel Hobby (development/preview/production)

# Deploy target — milife

The deploy target is the user's choice (see `SDD/docs/deploy-targets.md`).
This file records the choice for milife; the `Develop` workflow reads its first
line and never deploys to a host nobody picked.

## Recorded choice

| Environment | Target | Notes |
| --- | --- | --- |
| `develop` (development) | **Vercel Hobby** (free) | Auto-deploy on every merge to `develop` by the Vercel Git integration |
| Pull requests (preview) | **Vercel Hobby** (free) | Preview deployment per PR against `develop` |
| `main` (production) | **Vercel Hobby** (enabled 2026-12-22 after owner approval via panel) | Production branch `main`; Git integration auto-deploys the merge. URLs: https://milife.dev.marcelinosandroni.com (custom domain), https://milife-three.vercel.app |

## Project

- Vercel team: `marcelinosandronis-projects`
- Vercel project: `milife` (`prj_GGNE5BwNPmacBxq3jwRo8nMfvURr`)
- GitHub repository: `marcelinosandroni/milife` (private) — Git integration connected
- Production branch: `main` (protected by flow: releases only with user confirmation)
- Framework: Next.js 16, Node 22 (`.nvmrc`)
- Region: default (`iad1`), documented per project settings

## Database

- Supabase project: **`plataforma`** (`sxepnbsjhcpapbjkfgao`), region **sa-east-1** — shared
  umbrella project for every app except the portfolio (one schema per app).
- milife schema: **`milife`** (tables, RLS policies and grants come from
  `supabase/migrations/`). PostgREST exposes `public,graphql_public,milife`.
- `supabase/migrations/0001_core.sql` (applied): `profiles`, `allowed_emails`,
  `areas`, `tasks`, `inbox_items`, `ideas` with RLS enabled on all six,
  `owner_all` policies (`owner_id = auth.uid()`, `profiles.id = auth.uid()`),
  CHECK constraints for status/energy/priority/pulse/locale/kind, composite
  same-owner area FKs, and grants (authenticated CRUD, anon SELECT → 0 rows,
  service_role bypass; `allowed_emails` service_role only).
- `supabase/migrations/0002_content.sql` (applied): `plans`, `milestones`,
  `skills`, `experiences`, `habits`, `habit_logs`, `reviews`, `xp_events`,
  `achievements`, `daily_missions`, `ai_messages`, `insights_snapshots`,
  `mcp_tokens`, `audit_log` with RLS enabled on all 14, `owner_all`
  policies (`owner_id = auth.uid()`), same-owner composite FKs with cascade
  rules, CHECKs for status/cadence/level/xp kind/points/mcp hash (sha256 hex
  only)/scopes, unique keys (incl. `audit_log` partial unique
  `(token_id, idempotency_key)`), and the same grant model.
- Local verification: `supabase start && supabase db reset && pnpm test:sql`
  (`scripts/verify-milife-core.sh` → `supabase/tests/0001_core_rls.sql`,
  `scripts/verify-milife-content.sh` → `supabase/tests/0002_content_rls.sql`).
  Local stack uses project_id `milife` on ports 54421–54429 so it can run next
  to the MiMoney stack.
- No standalone `milife` Supabase project exists: the free plan caps active projects at 2
  (`plataforma` + `portfolio`). Acceptance therefore checks `supabase projects list`
  showing `plataforma` in `sa-east-1`, not a `milife` project.
- Clients set `db: { schema: 'milife' }` (`src/shared/server/supabase.ts`,
  `SUPABASE_DB_SCHEMA` defaults to `milife`). `SUPABASE_SERVICE_ROLE_KEY` is server-only.
- Keys live only in `.env.local` (gitignored) and project secrets — never in git.
  GitHub Actions secrets: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`. Vercel env: same three plus `SUPABASE_DB_SCHEMA=milife`,
  `MILIFE_ALLOWED_EMAILS`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`,
  `MCP_TOKEN_SECRET` in Production (9 vars; values never in git) and the core
  Supabase vars for Preview + Development.

## URL → branch mapping (verified 2026-12-22)

| URL | Serves | Evidence |
| --- | --- | --- |
| `https://milife.dev.marcelinosandroni.com` | **production (`main`)** | `vercel alias ls`: alias → `milife-43tm1cygc` (production deployment built from `main`); `/api/health` 200 |
| `https://milife-three.vercel.app` | **production (`main`)** | same project; `/api/health` 200, `/login` 200 |
| `https://milife-git-develop-<team>.vercel.app` | `develop` deployment | 302 → Vercel deployment protection; **not publicly reachable** |

There is no public "dev" URL: the custom domain under `…dev.marcelinosandroni.com`
is a production alias. Merges to `develop` can therefore only be verified via the
Vercel dashboard/CLI, the PR preview (with the automation bypass secret), or by
reading the `Deploy develop target` job log. Treat `develop` as the integration
line, not as a staging URL — and never assume a smoke test against the custom
domain exercised the development build.

## Rules

- Vercel Hobby covers development, preview and production (production enabled
  2026-12-22 after owner approval; project `milife`, Git integration).
- Production (`main`) deploys only after the user's explicit confirmation
  (per `SDD/docs/DEVELOPMENT-FLOW.md`). Release v1.0.0 (2026-12-22) is the
  first approved production release; deploys are recorded in `docs/evidence/deploy/`.
- Env vars are set in Vercel project settings (Production + Preview + Development),
  and GitHub Actions secrets for CI; `.env.example` holds names/placeholders only.
