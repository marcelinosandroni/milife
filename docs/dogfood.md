# Dogfood — Exploratory QA & Bug Report (TASK-14.2)

Run date: 2026-12-20 (America/Sao_Paulo). Scope: exploratory QA of the signed-in
app — login, capture, triage, complete task, filters, weekly review, AI chat,
insights, gamification, insights, MCP and unauthenticated API guards — followed
by fixes for the P1 bugs found.

## Target

- **Preview (PR #38):** `https://milife-dnt7rga6t-marcelinosandronis-projects.vercel.app`
  (deployment `dpl_2YsnsKTDZbiDK9qW4iEdDkPX7vc9`). The deployment is behind Vercel
  Deployment Protection (unauthenticated requests get `302` to the Vercel auth
  wall); requests were made with `vercel curl`, which bypasses protection for an
  authenticated CLI.
- **Reproduction target:** the same branch built locally (`pnpm build` +
  `next start -p 3222`) against the same Supabase project (`plataforma`,
  schema `milife`) used by the preview. This lets the run mint magic links for
  the allowlisted test owners and exercise the full flows end to end.
- **Seed:** the golden dataset from `tests/e2e/helpers/visual-qa-fixture.ts`
  (39 tasks — 14 open, 7 inbox items, 9 ideas, 4 habits, review, 109 XP events,
  insights snapshot) re-anchored on 2026-12-20 for the dedicated owner
  `dogfood@milife.test` (`MILIFE_ALLOWED_EMAILS`). A second allowlisted owner
  `empty-dogfood@milife.test` with no data exercised the empty states.

## Method

- Browser: headless Chromium via Playwright (1440×1024 and 390×844, `pt-BR`,
  `America/Sao_Paulo`), scripted walk through the flows below with
  `console.error` + `pageerror` + HTTP `>= 400` listeners on every page.
- A second pass tests unauthenticated surfaces: `GET /api/health`,
  `POST /api/ai/chat` without session, and `POST /api/mcp` without token /
  with a bad token / with the real token.
- Evidence: screenshots + raw MCP JSON-RPC responses in
  `docs/evidence/dogfood/`, plus the before/after verification log
  `docs/evidence/dogfood/verify-after-fix.txt`.
- Every fixed bug has a regression test (unit and/or E2E assertion).

## Coverage & results

| Flow | Exercised | Result |
| --- | --- | --- |
| Login redirect | `GET /` signed-out → `302 /login?next=%2F`; `GET /` → 307 on preview | OK |
| Allowlist rejection | `stranger@example.com` → `Este e-mail não está na allowlist.` | OK (after DF-02) |
| Magic-link landing | callback **without `next`** and signed-in `GET /login` | **DF-01 found** |
| Login SSR markup | 2× `id="email"`, 2 `<form>` in HTML | **DF-02 found** |
| Hoje | counters, mission card, habit check-off (`3/4` → `4/4`, toast) | OK; DF-04 noted |
| Capture | `Ctrl+K` overlay → submit → inbox counter `07` → `08` | OK |
| Inbox | new item visible, `8 ITENS SEM TRIAGEM`, triage as Tarefa → `Item virou tarefa.`, count `8` → `7` | OK |
| Tarefas | 13 rows, area filter `Carreira (4)`, complete → `Tarefa concluída · +15 XP` | OK |
| Revisão semanal | 4 steps, draft `saved`, AI audit text, conclude → status `RASCUNHO` → `CONCLUÍDA` | OK |
| IA | context strip, send message, streamed reply persisted | OK; **DF-03 found** |
| Insights | 4 insight cards + diagnosis | OK |
| Gamification (real) | `MISSÃO DO DIA · +20 XP` never completable | **DF-04 found** |
| Template demo routes | `/app`, `/app/gamification` reachable in signed-in shell | **DF-05 found** |
| Navigation smoke | `/areas`, `/habilidades`, `/ideias`, `/planos`, `/app`, `/app/gamification`, `/revisao`, `/insights` — h1 renders, no overflow | OK |
| Empty owner | zero counters, `today-empty` state renders | OK |
| Mobile 390 | no horizontal overflow on `/`, `/inbox`, `/tarefas`, `/ia`, `/insights` | OK |
| API auth | `/api/health` 200; `/api/ai/chat` no session 401 `{"error":"unauthorized"}` | OK |
| MCP | no token 401, bad token 401, `GET` 405; `tools/list` = 8 tools; `today`, `list_tasks`, `capture` + idempotent replay | OK (with `Accept` header, DF-08) |
| Console / HTTP errors | full signed-in walk (`/`, `/inbox`, `/tarefas`, `/revisao`, `/ia`, `/insights`, smoke routes) | 0 console errors, 0 HTTP ≥ 400 |

## Bugs

| ID | Sev | Area | Bug | Status |
| --- | --- | --- | --- | --- |
| DF-01 | **P1** | Auth / routing | Magic link without `next` (and signed-in `GET /login`) lands on `/app` — the template example page — instead of Hoje `/`. Public CTAs (`/landing` `Abrir o app`, `site-header` `Open app`, `site-footer` `App`) also point to `/app`, so a real visitor clicking the primary action never reaches the product. | **Fixed** |
| DF-02 | **P1** | Auth / SSR | `/login` renders the form twice in the streamed HTML: `<Suspense fallback={<LoginForm />}>` renders a full second `LoginForm` next to the resolved one → two `<input id="email">`, two forms, duplicate ids, and a Playwright strict-mode violation on `#email` before hydration. Reproduced on the preview deployment (`2× id="email"` in the HTML). | **Fixed** |
| DF-03 | P2 | IA (deterministic) | Chat reply repeats the lead sentence: `headline` + `diagnosis` both start with `11 dias de atraso em "…"` (`"…". "…". Isso não vai se resolver sozinho.`). | **Fixed** |
| DF-04 | P2 | Gamification | Daily mission can never be completed: `MISSÃO DO DIA · +20 XP` is shown in Hoje (and `/app/gamification` has a `Concluir missão` button), but no production path calls `markDailyMissionDone` / records the `mission_done` XP event — only the demo reducer and the MCP repository method reference it. After habit check-off, task completion, inbox triage and review, the mission stayed pending. | Open |
| DF-05 | P2 | Product surface | Template demo routes ship inside the signed-in shell: `/app` ("This page is the live reference for src/features/example", "Create example") and `/app/gamification` ("Gamification" demo with 30/100 XP, streak 3 and sample tasks) instead of live data. Kept for the template's example E2E; should be hidden/removed or repointed in a follow-up. | Open |
| DF-06 | P2 | Marketing content | Public `/landing` hero still has template placeholders `[HERO HEADLINE AQUI]` / `[Subtítulo de uma linha explicando o que o produto faz.]` and template KPIs (12,4 mil usuários, 100M/dia, 42ms p99, 99,98%). Needs product copy. | Open |
| DF-07 | P3 | MCP | `POST /api/mcp` without `Accept: application/json, text/event-stream` returns `406` JSON-RPC error `Not Acceptable: Client must accept both application/json and text/event-stream`. This follows the MCP Streamable HTTP spec; documented so curl probes include the header. | Note (not a bug) |

### DF-01 — post-login default destination is `/app` (fixed)

- **Repro:** mint a magic link for the allowlisted owner and open
  `/auth/callback?token_hash=…&type=magiclink` without `next` → lands on
  `/app`, h1 `App` (`03-post-login-default-landing.png`). Signed-in `GET /login`
  → `302 /app`. `/landing` primary CTA `href="/app"`.
- **Root cause:** leftover template default `DEFAULT_AFTER_LOGIN = "/app"` in
  `src/shared/server/route-guard.ts`, default `nextPath = "/app"` in
  `src/features/auth/ui/login-form.tsx` and `src/shared/server/auth.ts`, plus
  the marketing CTAs hard-coded to `/app`.
- **Fix:** `DEFAULT_AFTER_LOGIN = "/"`; both `nextPath` defaults now use the
  constant; landing CTA, `site-header` and `site-footer` point to `/`.
- **Regression:** `tests/unit/route-guard.test.ts` (fallback is `/`) and
  `tests/e2e/auth.spec.ts` ("next cannot be abused" now lands on `/` with the
  Hoje heading).

### DF-02 — duplicate login form / `id="email"` on `/login` (fixed)

- **Repro:** `curl /login | grep -o 'id="email"' | wc -l` → `2` (local build and
  preview `0-preview-login-before-fix.html.txt`). Playwright `#email` fill
  fails with `strict mode violation: locator('#email') resolved to 2 elements`.
- **Root cause:** `src/app/login/page.tsx` used `<Suspense fallback={<LoginForm />}>`,
  so the streaming fallback contains the real form (inputs, ids, labels)
  alongside the resolved form.
- **Fix:** fallback is now a non-interactive skeleton
  (`data-testid="login-form-skeleton"`, no form, no ids).
- **Regression:** `tests/e2e/auth.spec.ts` asserts `#email` count `1` and
  `form` count `1` on `/login`.
- **After fix:** `login html: id=email count=1; form tags=1; skeleton=true`.

### DF-03 — deterministic IA chat repeats the lead sentence (fixed)

- **Repro:** `/ia` message `Dogfood QA: o que eu estou adiando hoje?` →
  `11 dias de atraso em "Atualizar currículo técnico e portfólio". 11 dias de atraso em "Atualizar currículo técnico e portfólio". Isso não vai…`
  (`11-ia.png`).
- **Root cause:** `chatText()` in `src/lib/ai/deterministic.ts` always prefixed
  `headline` before `diagnosis`, even when the diagnosis already contains it.
- **Fix:** prefix only when `diagnosis` does not already include `headline`
  (`includes`, covering both the leading sentence and mid-diagnosis repeats).
- **Regression:** `tests/unit/ai-provider.test.ts` asserts the lead sentence
  appears once; post-fix live reply in `verify-after-fix.txt`.

## Open items (not P0/P1)

- **DF-04 (P2):** wire a real trigger that records `mission_done` (+20 XP) when
  the day's mission criteria are met (or hide the mission card in Hoje until
  then). Needs a product rule for "mission complete" (task energy / inbox item).
- **DF-05 (P2):** remove/redirect `/app` and `/app/gamification` from the
  signed-in product shell, or replace their demo data with live data; keep the
  template `example` slice only if still needed by reference tests.
- **DF-06 (P2):** replace the `/landing` hero placeholders and KPI numbers with
  real product copy.

No P0 bug was found. Zero P0 open.

## Verification after fix

Full log: `docs/evidence/dogfood/verify-after-fix.txt`.

```text
login html: id=email count=1; form tags=1; skeleton=true
landing html: href="/" CTA count=1; href="/app" count=0
callback without next -> url=http://localhost:3222/ h1=Painel de Comando: Hoje
signed-in visit /login -> url=http://localhost:3222/
not-allowed message: Este e-mail não está na allowlist.
ia reply after fix: Nada concluído hoje ainda — o dia está esperando. Streak de 19 dias — não quebre por preguiça de 10 minutos. Ação: Faça a próxima tarefa da lista por 25 minutos.
```

Preview before fix (via `vercel curl`): `GET /login` → 2× `id="email"`,
`GET /api/health` → `{"ok":true,"db":"ok"}`, `GET /` → 307 (auth redirect).

## Gates

Final run after the fixes (`docs/evidence/dogfood/gates.txt`): exit 0 for the
whole chain.

```text
pnpm lint       → Checked 377 files. No fixes applied. (exit 0)
pnpm typecheck  → tsc --noEmit (exit 0)
pnpm test       → Test Files 56 passed | 8 skipped (64); Tests 607 passed | 26 skipped (633) (exit 0)
pnpm build      → ✓ Compiled successfully (exit 0)
```

## Evidence index (`docs/evidence/dogfood/`)

- `0-preview-login-before-fix.html.txt`, `0-preview-health.txt` — preview
  deployment probes (Deployment Protection bypassed via `vercel curl`).
- `01-login.png`, `03-post-login-default-landing.png` — DF-01 repro.
- `04-today.png`, `05-today-after-capture.png`, `06-inbox.png`, `07-tarefas.png`,
  `08-tarefas-after-complete.png`, `09-revisao.png`, `10-revisao-concluida.png`,
  `11-ia.png`, `12-insights.png`, `13-areas.png`, `14-planos.png`,
  `15-today-mobile.png` — flow walk screenshots (desktop 1440 unless noted).
- `16-app-template-demo.png`, `17-app-template-demo-submit.png` — template
  demo routes (DF-05).
- `18-login-not-allowed.png` — allowlist rejection message.
- `mcp-tools-list.json`, `mcp-today.json`, `mcp-list-tasks.json`,
  `mcp-capture.json`, `mcp-capture-replay.json` — MCP JSON-RPC evidence
  (including idempotent replay returning the same `inboxItemId` with
  `replayed: true`).
- `verify-after-fix.txt`, `gates.txt`.

## Environment notes

- The preview deployment is behind **Vercel Deployment Protection**; plain
  `curl`/browser gets the Vercel auth wall. `vercel curl --deployment <url>`
  reaches the app with the authenticated CLI.
- The Supabase project is shared with parallel E2E runs from other worktrees.
  Mid-run, another worktree's E2E cleanup deleted the `dogfood@milife.test`
  seed rows (`areas`, `tasks`, `habits` → 0; UI-created `inbox_items`, review
  and `profile` survived). Flow evidence above was captured before the wipe;
  the post-fix verification does not depend on seed data. Do not run seeded
  exploratory QA concurrently with other E2E suites on the same project.
- `MILIFE_ALLOWED_EMAILS` is fail-closed and must include the QA owners
  (`dogfood@milife.test`, `empty-dogfood@milife.test`); the preview has its own
  environment allowlist.
