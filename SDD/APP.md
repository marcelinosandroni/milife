# 🚀 milife

> **Personal life OS with an AI assistant.** milife is one place to empty your head,
> decide what matters today, execute, review the week, and see your own progress —
> with an opinionated AI assistant that judges, critiques, and always ends with one
> concrete action.

**End user:** Marcelino — a single owner (engineer, ADHD, many projects in
parallel). Single-user app: there is no multi-tenant story in the PoC.

**Product cycle:** capture (one field) → inbox → triage (task / idea / archive) →
today's priorities (P1..P3) → execution (high / medium / low energy) → XP + streak +
micro-wins → weekly review (4 steps + AI audit) → insights (procrastination, focus,
balance).

## 🏗️ Stack and Architecture

This project follows **Spec-Driven Development** with **Next.js 16** and **vertical
slices**.

**Read this before touching a line of code:**

| Document | Scope |
| --- | --- |
| [🤖 AGENTS.md](./AGENTS.md) | **Agent laws + delivery flow (READ THIS FIRST)** |
| [🎯 specs/PLAN.md](./specs/PLAN.md) | The task being worked on RIGHT NOW |
| [🧠 APP-STACK.md](./APP-STACK.md) | Which stack this app uses (pointer) |
| [⚛️ stacks/next.md](./stacks/next.md) | Next.js 16 rules — **the default stack** |
| [🗣 stacks/language.md](./stacks/language.md) | Output language — **English by default** |
| [🎨 DESIGN.md](./DESIGN.md) | Design system (tokens, typography, components) |
| [🏗️ ARCHITECTURE.md](./ARCHITECTURE.md) | Global architecture (vertical slices) |
| [🧱 stacks/](./stacks/README.md) | TypeScript, Tailwind, tests, DB, AI, Git, CI |

## 🛠️ Main Stack

- **App (fullstack):** Next.js 16 (App Router, Server Actions, Route Handlers)
- **Runtime:** Node 22 · **package manager:** pnpm
- **UI:** React 19 (Server Components by default) + Tailwind v4 + UI SDK
  (`@ui-sdk/core` + `@ui-sdk/react`, vercel-labs/ui) — see `APP-STACK.md`
- **Data:** Supabase Postgres with Row Level Security (single user)
- **Validation:** Zod
- **Tests:** Vitest (unit/integration) + Playwright (E2E)
- **AI:** pluggable provider port — OpenAI-compatible adapter + deterministic offline fallback
- **Automation surface:** MCP server (Streamable HTTP at `/api/mcp` + stdio via `pnpm mcp`)
- **Deploy:** Vercel

---

## 📝 App-Specific Details

- **Third-party integrations:** Supabase (Postgres + Auth magic link, `sa-east-1`);
  OpenAI-compatible LLM endpoint (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`);
  MCP tokens (sha256-hashed, never stored in clear text).
- **Main features:**
  - one-field capture + inbox triage (task / idea / archive)
  - today's command panel: 3 non-negotiable priorities, delays, habits, consistency
  - tasks list with area + energy filters and statuses (`foco`, `adiada`, `pendente`, `backlog`, `concluida`)
  - idea incubator (promote to project/task, archive)
  - areas of life with pulse, skills & experiences timeline, plans with milestones
  - weekly review wizard (4 steps) with AI audit
  - AI assistant "Sincere & unfiltered" (chat + diagnosis + critique)
  - insights dashboard over 30-day telemetry
  - gamification: XP, level curve `50·n·(n−1)`, streak, achievements, daily mission
  - MCP tools so the Hermes chat can capture, list, complete, review, and ask the assistant
- **Critical business rules:**
  - every displayed number comes from the domain/database — the AI only writes text from a
    `FACTS` block; missing data renders "no data"; nothing hardcoded in the UI
  - privileged writes through MCP require `idempotency_key`; every call is audited
  - streak breaks with a reset and "Recomeça. Sem drama." — never a punishment
  - one daily mission per day, deterministic by `hash(owner_id, on_date)`
  - domain layer (`src/lib/domain/*`) is pure: no I/O, no `next/*`, no `supabase`, no `react`
  - bilingual pt-BR / en-US for UI, labels, AI messages and prompts (cookie `milife.locale`);
    repo code, commits and docs are English
- **Domain entities:** `profiles`, `allowed_emails`, `areas`, `tasks`, `inbox_items`,
  `ideas`, `plans`, `milestones`, `skills`, `experiences`, `habits`, `habit_logs`,
  `reviews`, `xp_events`, `achievements`, `daily_missions`, `ai_messages`,
  `insights_snapshots`, `mcp_tokens`, `audit_log`. Derived reads (total XP, level,
  eligible achievements, nav counters, weekly consistency, insight metrics) are computed
  in the domain, never persisted.
- **Authorisation rules:** single user. Supabase RLS enabled on every table with one
  `owner_all` policy (`using (owner_id = auth.uid())`, `with check (owner_id = auth.uid())`);
  login restricted by the `allowed_emails` allowlist (service_role only, no RLS policy).
  MCP tokens carry `read` / `write` scopes; missing token → 401, wrong scope → 403.
