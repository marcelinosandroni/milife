# 🎯 PLAN (the brain of the project)

> **Status: ✅ CLOSED — release `v1.0.0` (2026-12-22).**
> 15 waves · 41 tasks · every task `[x]` with evidence below.
> Production: https://milife.dev.marcelinosandroni.com · Tag: `v1.0.0`.
> Archive: [`SDD/specs/history/phases/v1.0.0.md`](./history/phases/v1.0.0.md).

> 🛑 **FIXED RULE (AI agent, READ THIS BEFORE YOU CODE):**
> The developer has ADHD, time blindness, and zero patience for junk.
> The tasks HERE must be **microscopic**.
> If a task takes more than 1 hour, **SPLIT IT IN TWO**.
> Never skip a step. Never start step 2 without testing and committing step 1.
> Update statuses rigorously at the end of every prompt: `[ ]` (To Do), `[-]` (In
> Progress), `[x]` (Done).

---

## Project state at close

| Item | Value |
| --- | --- |
| Release | `v1.0.0` (SemVer tag on the final commit) |
| Production | https://milife.dev.marcelinosandroni.com (also https://milife-three.vercel.app) |
| Stack | Next.js 16 · React 19.2 · TypeScript strict · Tailwind v4 · Supabase (`plataforma` / schema `milife`) · Vercel Hobby |
| Product surface | 10 signed-in routes + `/login` + `/api/health`, `/api/ai/*`, `/api/mcp` |
| AI + MCP | OpenAI-compatible provider with deterministic fallback · MCP server with 8 tools (HTTP + stdio) |
| Evidence | [`docs/evidence/handoff/`](../../docs/evidence/handoff) · [`docs/evidence/deploy/REPORT.md`](../../docs/evidence/deploy/REPORT.md) · [`docs/dogfood.md`](../../docs/dogfood.md) · [`docs/visual-qa.md`](../../docs/visual-qa.md) |

## Closed waves — all 41 tasks `[x]`

### Wave 1 — Scaffold (1)
- [x] **TASK-1.1** — Scaffold milife with `create-sdd-ai-stack` — evidence: repo scaffold + `pnpm lint/typecheck/test/build` green.

### Wave 2 — Docs, theme and infra (3)
- [x] **TASK-2.1** — Identity and design docs (`docs/design/stitch.md`, `ui-sdk.md`) + UI SDK skill — evidence: docs committed, skill recorded.
- [x] **TASK-2.2** — `theme.css` with Stitch tokens + fonts + Tailwind `@theme` — evidence: `docs/design/design_tokens.json`, tokens in `src/app/globals.css`, `pnpm audit:colors` clean.
- [x] **TASK-2.3** — Provision GitHub, Supabase (`sa-east-1`) and Vercel + CI — evidence: `.github/workflows/ci.yml`, `docs/deploy-target.md`.

### Wave 3 — Core schema + domain + i18n (3)
- [x] **TASK-3.1** — Migration `0001_core`: core schema + profiles + RLS — evidence: `supabase/migrations/0001_core.sql`, `supabase/tests/0001_core_rls.sql` via `pnpm test:sql`.
- [x] **TASK-3.2** — Domain: kernel + tasks + capture parser — evidence: unit tests (`tests/unit/`), `pnpm test` green.
- [x] **TASK-3.3** — i18n pt-BR/en-US: dictionaries, cookie, formatters — evidence: `src/lib/i18n/`, unit + E2E i18n coverage.

### Wave 4 — Content schema + domain + gamification (3)
- [x] **TASK-4.1** — Migration `0002_content`: content, telemetry, AI, gamification, MCP — evidence: `supabase/migrations/0002_content.sql`, `supabase/tests/0002_content_rls.sql` via `pnpm test:sql`.
- [x] **TASK-4.2** — Domain: areas, ideas, plans, milestones — evidence: unit tests, adapter boundary test.
- [x] **TASK-4.3** — Domain: gamification (XP, level, streak, achievements, mission) — evidence: unit tests, `xp_events` constraints.

### Wave 5 — Review, insights, skills, AI port (3)
- [x] **TASK-5.1** — Domain: review + insights (30-day metrics) — evidence: unit tests, `insights_snapshots`.
- [x] **TASK-5.2** — Domain: skills, experiences, habits — evidence: unit tests.
- [x] **TASK-5.3** — AI: provider port + OpenAI-compatible adapter + persona prompts — evidence: `tests/unit/ai-provider.test.ts`, deterministic fallback tests.

### Wave 6 — Adapters, auth, assistant services (3)
- [x] **TASK-6.1** — Supabase repositories + ports — evidence: `src/lib/adapters/supabase/`, `tests/unit/boundaries.test.ts`.
- [x] **TASK-6.2** — Single-user auth: magic link + allowlist + proxy + `/login` — evidence: `docs/auth.md`, `tests/integration/auth-proxy.test.ts`, `tests/e2e/auth.spec.ts`.
- [x] **TASK-6.3** — Assistant services: facts → diagnosis/critique/audit — evidence: unit tests, `/api/ai/*` integration.

### Wave 7 — Seed, actions, AI routes, MCP core (4)
- [x] **TASK-7.1** — Stitch-faithful seed + golden test — evidence: `scripts/seed.ts`, `supabase/seed.sql`, golden unit test.
- [x] **TASK-7.2** — Server actions + `/api/health` — evidence: `tests/integration`, prod smoke `health` 200 `{"ok":true,"db":"ok"}`.
- [x] **TASK-7.3** — AI routes: chat (stream), diagnose, review audit — evidence: `tests/integration`, `docs/evidence/deploy/prod-smoke.txt` (`PONG141`).
- [x] **TASK-7.4** — MCP core: tokens, auth, `/api/mcp`, audit — evidence: `src/lib/mcp/`, `docs/mcp.md`, MCP smoke logs.

### Wave 8 — MCP tools + UI primitives (3)
- [x] **TASK-8.1** — MCP read tools: `today`, `list_tasks`, `get_insights`, `weekly_review`, `ask_assistant` — evidence: `src/lib/mcp/tools.ts`, unit tests.
- [x] **TASK-8.2** — MCP write tools: `capture`, `complete_task`, `create_idea` — evidence: `src/lib/mcp/write-tools.ts`, idempotency/dry-run tests.
- [x] **TASK-8.3** — UI primitives kit + UI SDK behaviors — evidence: `tests/unit/` component tests, `docs/design/ui-sdk.md`.

### Wave 9 — Shell, capture, gamification widgets, stdio (3)
- [x] **TASK-9.1** — MCP stdio (`pnpm mcp`) + smoke + Hermes registration — evidence: `scripts/mcp-stdio.ts`, `scripts/mcp-smoke.ts`, `docs/evidence/deploy/mcp-local-smoke.txt`.
- [x] **TASK-9.2** — App shell: sidebar, bottom tabs, locale, `+Capturar` — evidence: `tests/unit/shell.test.ts`, E2E shell checks.
- [x] **TASK-9.3** — Gamification widgets: XP, level, streak, daily mission, micro-victory — evidence: component tests, E2E Hoje checks.

### Wave 10 — Screens: Hoje, Inbox, Tarefas, Ideias (4)
- [x] **TASK-10.1** — `/` Hoje (desktop + mobile) — evidence: `tests/e2e/today.spec.ts`, `tests/unit/today-view.test.ts`, screenshots.
- [x] **TASK-10.2** — `/inbox` Inbox de Captura — evidence: `tests/e2e/`, commit `17b309b`, prod screenshot.
- [x] **TASK-10.3** — `/tarefas` Tarefas — evidence: `tests/e2e/tasks.spec.ts`, `tests/unit/tasks-view.test.ts`, prod screenshot.
- [x] **TASK-10.4** — `/ideias` Ideias — evidence: tests + commit `235fa8f`.

### Wave 11 — Screens: Áreas, Habilidades, Planos, Revisão (4)
- [x] **TASK-11.1** — `/areas` Áreas da Vida — evidence: `tests/e2e/`, commit `bc9ccdd`, prod screenshot.
- [x] **TASK-11.2** — `/habilidades` Habilidades & Experiências — evidence: `tests/e2e/skills.spec.ts`, prod route 200.
- [x] **TASK-11.3** — `/planos` Planos — evidence: `tests/e2e/plans.spec.ts`, commit `7cd25d5`.
- [x] **TASK-11.4** — `/revisao` Revisão Semanal — evidence: `tests/e2e/review.spec.ts`, prod route 200.

### Wave 12 — Screens: IA, Insights (2)
- [x] **TASK-12.1** — `/ia` Assistente IA — evidence: commit `373a8af`, `tests/e2e`, prod AI chat `PONG141`.
- [x] **TASK-12.2** — `/insights` Insights — evidence: `tests/e2e/insights.spec.ts`, prod screenshot.

### Wave 13 — QA (2)
- [x] **TASK-13.1** — Playwright E2E: golden flow, filters, i18n, login — evidence: `tests/e2e/`, `docs/evidence/visual-qa/` E2E pass.
- [x] **TASK-13.2** — Visual QA 1440 + 390 vs Stitch — evidence: `docs/visual-qa.md`, 20 comparison PNGs in `docs/evidence/visual-qa/comparisons/`.

### Wave 14 — Deploy + dogfood (2)
- [x] **TASK-14.1** — Production deploy: Vercel + migrations + smoke — evidence: `docs/evidence/deploy/REPORT.md` (dpl `dpl_FdyanpVEcvJaZr16KBBAy3jsgjpi`, smoke 13/13, 20/20 tables + RLS, MCP prod 8 tools).
- [x] **TASK-14.2** — Dogfood: exploratory QA + bug fixes — evidence: `docs/dogfood.md` (9 findings, 0 P0, 3 fixed), `docs/evidence/dogfood/`, regression tests.

### Wave 15 — Handoff (1)
- [x] **TASK-15.1** — Handoff: README, CHANGELOG, closed PLAN, final `docs/mcp.md`, tag `v1.0.0` — evidence: this file, `README.md`, `CHANGELOG.md`, `docs/mcp.md`, `docs/evidence/handoff/`.

## Phase exit criteria — all met

- [x] Every task `[x]` with test evidence — 41/41 above; details in `docs/evidence/` and task PRs.
- [x] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` green — final run in [`docs/evidence/handoff/gates.txt`](../../docs/evidence/handoff/gates.txt) (lint/typecheck/test/build all exit 0).
- [x] `pnpm test:e2e` green against the production build — visual QA run `exit 0` (`docs/visual-qa.md` §Evidence: 1 passed, 20 screenshots) and full chromium E2E `exit 0` — 65 passed; gate log `docs/evidence/dogfood/gates.txt`; after-fix live checks `docs/evidence/dogfood/verify-after-fix.txt`.
- [x] `CHANGELOG.md` updated — [`CHANGELOG.md`](../../CHANGELOG.md) `[1.0.0] — 2026-12-22`.
- [x] `specs/history/phases/phase-2-<name>.md` written — [`specs/history/phases/v1.0.0.md`](./history/phases/v1.0.0.md) (project-wide close covering waves 1–15).
- [x] SemVer tag created — annotated tag `v1.0.0` pushed to `origin`; release record in `docs/evidence/handoff/RELEASE.md`.

---

## How to use this file

1. Create the phase block when the phase changes: `## Current phase: N — NAME`.
2. Tasks live under `### Tasks`, one per line, `[ ]` / `[-]` / `[x]`.
3. Mark `[-]` **before** starting. Mark `[x]` **after** you paste the green output.
4. When the phase closes, archive it in `history/phases/`, delete the finished task
   files, and tag the release.

---

## 📋 Delivery checklist (paste at the end of every task)

```markdown
**Evidence:**
- `npm run typecheck` → exit 0
- `npm run lint` → 0 errors
- `npm run test` → N passed
- `npm run build` → ✓ Compiled successfully
- `npm run test:e2e` → N passed

**Files touched:** (list them — max 5 per step)
**Commit:** `type(scope): description. (Agent: <Tool> - <Model>)`
```

Full gate and what each command proves: [`PREFLIGHT.md`](../PREFLIGHT.md).
