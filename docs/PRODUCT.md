# milife — Product

> **Personal life OS with an AI assistant.** One place to empty your head, decide what
> matters today, execute, review the week, and see your own progress.
>
> Design source of truth: Google Stitch project "Milife Executive Life OS" —
> <https://stitch.withgoogle.com/projects/17897090430792303797>.

## Problem

Marcelino is an engineer with ADHD and many projects in parallel. Task lists become a
guilt list: too many open loops, no perceived progress, no clear "what matters today".
milife replaces the pile with one loop that is short enough to close every day and
rewarding enough to come back to.

## Product cycle

```
capture (one field) → inbox → triage (task / idea / archive) → today's priorities (P1..P3)
      → execute (high / medium / low energy) → XP + streak + micro-wins
      → weekly review (4 steps + AI audit) → insights (procrastination, focus, balance)
```

## Who it is for

A single owner (Marcelino). Single-user by design: no teams, no sharing, no multi-tenant
story in the PoC. UI and AI copy are bilingual **pt-BR / en-US**.

## Differentiators

1. **AI assistant with an opinion** — persona "Sincere & unfiltered" (pt-BR: "Sincero &
   sem filtro"): judges with a number, critiques without beating around the bush, laughs
   at the situation (never at the person), and always ends with one concrete action.
   Numbers come from the domain; the AI only writes the text from a `FACTS` block.
2. **Total visibility of progress** — XP, level, streak, achievements, daily mission,
   weekly consistency, habits, plan completion. Built for ADHD: immediate reward and
   perceived progress.
3. **Controllable from chat** — an MCP server (Streamable HTTP + stdio) with 12 tools so
   the Hermes chat can capture, list, triage the inbox, complete, review, and ask the
   assistant without opening the app.

## Principles

| # | Principle | Implementation |
| --- | --- | --- |
| P1 | **One-field capture** | Inbox-first: one input, Enter saves. Global `⌘K`/`N` shortcut on any route. |
| P2 | **Progress always visible** | XP bar, level, streak, consistency %, habits `3/4`, nav counters. |
| P3 | **Micro-wins** | Completing a task → immediate XP toast + short animation (≤ 200 ms). |
| P4 | **3 priorities, not 14** | Today shows P1/P2/P3. Everything else is a queue. |
| P5 | **Energy filter** | `High / Medium / Low` chips on the task list — choose by current state, not by guilt. |
| P6 | **Critique with care** | The assistant names the delay with a number ("11 days"), light sarcasm, never generic. |
| P7 | **Review with evidence** | Weekly review arrives pre-filled with what was delivered; the user comments, not types from scratch. |
| P8 | **Zero invented data** | Every number comes from the domain/database. No data → "no data". Demo seed is labelled demo. |
| P9 | **Truly bilingual** | pt-BR and en-US in UI, AI copy and prompts; toggle in the shell; cookie `milife.locale`. |
| P10 | **Feedback < 200 ms** | Optimistic UI on capture and complete; persistence in the background with reconciliation. |

**Forbidden anti-patterns:** punishing a broken streak (reset + "Recomeça. Sem drama."),
out-of-app notifications, infinite-scroll dark patterns, criticism without a suggested
action, generic AI filler ("you can do it!").

## Scope of the PoC

Ten routes faithful to the 20 Stitch screens (10 desktop 1440×1024 + 10 mobile 390),
bilingual, single-user, AI + MCP:

| Route | Screen |
| --- | --- |
| `/` | Today — command panel (P1..P3, AI diagnosis, consistency, habits, areas) |
| `/inbox` | Capture inbox — one input + triage (Task / Idea / Archive) |
| `/tarefas` | Tasks — area + energy filters, statuses |
| `/ideias` | Ideas — incubator cards, promote/archive |
| `/areas` | Areas of life — 6 pillars, pulse, intention |
| `/habilidades` | Skills & experiences — 12 skills L2–L5 + timeline |
| `/planos` | Plans — milestones and % progress |
| `/revisao` | Weekly review — 4-step wizard + AI audit |
| `/ia` | AI assistant — chat "Sincere & unfiltered" |
| `/insights` | Insights — 30-day telemetry (procrastination, focus, conversion, balance) |

## Out of scope (deliberately)

Multi-user, native app, push notifications, calendar sync, external integrations,
turnkey marketing site, payment, CRM.

## Stack (summary)

Next.js 16 App Router · React 19 · TypeScript strict · Tailwind v4 · UI SDK
(`@ui-sdk/core` + `@ui-sdk/react`, vercel-labs/ui) · Supabase Postgres + RLS (single
user) · Zod · Vitest + Playwright · OpenAI-compatible LLM with deterministic fallback ·
MCP server (HTTP + stdio) · pnpm · Node 22 · deploy on Vercel (`sa-east-1` database).

Details: [`SDD/APP.md`](../SDD/APP.md), [`SDD/APP-STACK.md`](../SDD/APP-STACK.md),
[`SDD/DESIGN.md`](../SDD/DESIGN.md).

## What we deliberately do NOT promise

- AI that invents numbers or tasks — without a `FACTS` block, without data, without an API
  key, the app still works with deterministic template text.
- Punishment mechanics. Streak breaks are a reset, not a loss.
- A second design system: tokens live in `src/app/theme.css`, nowhere else.

## Business rules that matter

- XP: `capture` +1 · `triage` +2 · `task_completed` P1 +15 / P2 +10 / P3 +8 / none +5 ·
  `habit_done` +5 · `idea_promoted` +15 · `mission_done` +20 · `review_done` +50.
- Level: cumulative `XP(n) = 50 · n · (n−1)`; `level` = largest `n` with `XP(n) ≤ total`.
- Streak: an active day has at least one `task_completed | habit_done | mission_done |
  review_done`; capture alone does not count.
- Daily mission: one per day, deterministic by `hash(owner_id, on_date)`.
- Achievements unlock once (`unique(owner_id, code)`).
- Auth: single owner by magic link, restricted to the `allowed_emails` allowlist.
- MCP: bearer tokens stored as sha256 only, scopes `read`/`write`, audit log on every
  call, `idempotency_key` required on writes.
