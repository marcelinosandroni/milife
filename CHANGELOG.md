# Changelog

All notable changes to **milife** are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
[Semantic Versioning](https://semver.org/). Entries are in English; UI copy
ships in pt-BR + en-US.

## [1.0.0] — 2026-12-22

First release: a bilingual personal life OS with 10 Stitch-faithful screens, a
diagnostic AI assistant (streaming + deterministic fallback), gamification, and
an 8-tool MCP server — deployed to production at
https://milife.dev.marcelinosandroni.com.

15 waves / 41 tasks closed with evidence; plan archived in
[`SDD/specs/PLAN.md`](./SDD/specs/PLAN.md) and
[`SDD/specs/history/phases/v1.0.0.md`](./SDD/specs/history/phases/v1.0.0.md).

### Added

- **Wave 1 — scaffold (TASK-1.1):** Next.js 16 App Router + React 19.2 +
  TypeScript strict + Tailwind v4 + Biome + Vitest/Playwright, repo `milife`.
- **Wave 2 — design + infra (TASK-2.1..2.3):** Stitch reference docs
  (`docs/design/stitch.md`, `ui-sdk.md`) and UI SDK skill; theme tokens and
  fonts for the "Executive Engineering Architecture" design; GitHub repo,
  shared Supabase project `plataforma` (`sa-east-1`), Vercel project and CI
  workflows (`.github/workflows/ci.yml`, `develop.yml`).
- **Wave 3 — core domain + auth base (TASK-3.1..3.3):**
  `supabase/migrations/0001_core.sql` (profiles, allowed_emails, areas, tasks,
  inbox_items, ideas + RLS); task/capture kernel with PT-BR natural-language
  capture parser; pt-BR/en-US i18n dictionaries, cookie and formatters.
- **Wave 4 — content schema + domain (TASK-4.1..4.3):**
  `supabase/migrations/0002_content.sql` (14 tables: plans, milestones, skills,
  experiences, habits, habit_logs, reviews, xp_events, achievements,
  daily_missions, ai_messages, insights_snapshots, mcp_tokens, audit_log);
  areas/ideas/plans/milestones domain; gamification (XP, levels, streak,
  achievements, daily mission).
- **Wave 5 — review, insights, habits, AI port (TASK-5.1..5.3):** weekly
  review + 30-day insights metrics; skills/experiences/habits domain; AI
  provider port, OpenAI-compatible adapter, persona prompts and deterministic
  offline provider.
- **Wave 6 — adapters + auth + assistant services (TASK-6.1..6.3):** Supabase
  repositories behind domain ports (boundary test enforced); single-owner
  magic-link auth with allowlist and route guard (`proxy`-era Next.js 16
  conventions, `/login`, `/auth/callback`); assistant fact → diagnosis /
  critique / review-audit services.
- **Wave 7 — seed, actions, AI routes, MCP core (TASK-7.1..7.4):** Stitch-
  faithful demo seed with golden unit test (`scripts/seed.ts`,
  `supabase/seed.sql`); zod-validated server actions and `/api/health`; AI
  routes `/api/ai/chat` (stream), `/api/ai/diagnose`, `/api/ai/review-audit`;
  MCP core — peppered SHA-256 tokens, `/api/mcp` streamable HTTP, scopes,
  `audit_log` and idempotency.
- **Wave 8 — MCP tools + UI primitives (TASK-8.1..8.3):** 5 read tools
  (`today`, `list_tasks`, `get_insights`, `weekly_review`, `ask_assistant`) and
  3 write tools (`capture`, `complete_task`, `create_idea`) with `dry_run` and
  `idempotency_key`; `@ui-sdk` primitives and UI SDK behaviors.
- **Wave 9 — shell, capture, gamification widgets, stdio (TASK-9.1..9.3):**
  desktop sidebar / mobile bottom tabs shell with locale switch, `+Capturar`
  and ⌘K capture overlay; XP bar, level badge, streak flame, daily mission and
  achievement toast; `pnpm mcp` stdio bridge, `pnpm mcp:smoke`, `pnpm mcp:token`
  and Hermes registration.
- **Waves 10–12 — product screens (TASK-10.1..12.2):** `/` Hoje, `/inbox`,
  `/tarefas`, `/ideias`, `/areas`, `/habilidades`, `/planos`, `/revisao`,
  `/ia`, `/insights` — all 10 routes with desktop and mobile layouts,
  bilingual copy and their unit/integration/E2E coverage.
- **Wave 13 — QA (TASK-13.1..13.2):** Playwright E2E suites for the golden
  flow, filters, i18n and auth; visual QA of 10 routes at 1440×1024 and
  390×844 against Stitch with zero-tolerance colour audit
  (`docs/visual-qa.md`, screenshots in `docs/evidence/visual-qa/`).
- **Wave 14 — deploy + dogfood (TASK-14.1..14.2):** production on Vercel plus
  migrations applied to Supabase `plataforma`/`milife` (20/20 tables, 20/20 RLS
  enabled, owner allowlisted); production smoke 13/13 (`/api/health`, 8 routes,
  magic-link login, AI chat, MCP 8 tools + `today` + `capture` dryRun with
  token revoked); exploratory dogfood across 11 flow groups
  (`docs/dogfood.md`, `docs/evidence/deploy/REPORT.md`).
- **Wave 15 — handoff (TASK-15.1):** reproducible README, this changelog,
  closed `SDD/specs/PLAN.md`, final `docs/mcp.md`, release evidence and tag
  `v1.0.0`.

### Fixed

- **DF-01 (P1):** post-login and default redirects landed on the template demo
  `/app`; now every default lands on Hoje `/` and marketing CTAs point to `/`.
- **DF-02 (P1):** `/login` streamed two `LoginForm`s (duplicate `id="email"`,
  duplicate `<form>`); the Suspense fallback is now a non-interactive skeleton.
- **DF-03 (P2):** deterministic AI chat repeated the lead sentence; the
  headline is only prefixed when the diagnosis does not already contain it.

### Security

- Single-owner auth: magic links only, enforced allowlist (`MILIFE_ALLOWED_EMAILS`),
  all app routes behind `proxy` guard; API routes require a session.
- Row Level Security enabled on all 20 tables with `owner_all` policies;
  SQL RLS suites in `supabase/tests/` + `pnpm test:sql`.
- MCP tokens are opaque `mlf_...` values stored only as peppered SHA-256
  hashes; scopes enforced; every call audited; idempotent writes.
- No credentials in git: `.env.local` is gitignored, `.env.example` holds
  placeholders, smoke tokens are redacted and revoked. Production `main`
  deploys only after explicit owner approval.

### Known limitations

Documented as open P2 items in [`docs/dogfood.md`](./docs/dogfood.md): the Hoje
daily mission (`+20 XP`) has no production completion trigger yet (DF-04);
template demo routes `/app` and `/app/gamification` remain reachable inside the
signed-in shell (DF-05); `/landing` still carries template placeholder copy
(DF-06). MCP HTTP requires `Accept: application/json, text/event-stream`
(spec-compliant, DF-07).

[1.0.0]: https://github.com/marcelinosandroni/milife/releases/tag/v1.0.0
