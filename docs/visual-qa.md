# Visual QA — 1440 + 390 against the Stitch reference

Run date: 2026-12-20 (America/Sao_Paulo). Scope: the 10 signed-in routes, desktop
1440×1024 and mobile 390×844, rendered from the production build (`next build` +
`next start`) against the golden seed, compared side by side with the 20 Stitch
screens (`~/.hermes/shared/plans/milife/stitch/screenshots/`).

## Method

- **Seed.** `tests/e2e/helpers/visual-qa-fixture.ts` builds `buildSeedDataset()`
  for the isolated owner `visual-qa@milife.test`, re-anchors every date on
  today's São Paulo date, moves every id into the `ffffffff-…` namespace and
  seeds the whole dataset (profile, 6 areas, 39 tasks — 14 open, 7 inbox items,
  9 ideas, 12 skills, 6 experiences, 4 plans + milestones, 4 habits, 81 habit
  logs, review, 109 XP events, insights snapshot). Real data, no UI fixtures.
- **Capture.** `tests/e2e/visual-qa.spec.ts` signs in once, walks the 10 routes
  in both viewports, asserts zero horizontal overflow (`scrollWidth -
  clientWidth <= 1`), waits for `document.fonts.ready` + network idle, and
  writes a full-page PNG per route × viewport to `docs/evidence/visual-qa/`.
- **Side by side.** Each capture is composited next to the matching Stitch PNG
  (cropped to the same viewport) in
  `docs/evidence/visual-qa/comparisons/<route>-<viewport>.png` and compared
  programmatically: dominant palette, structural grayscale difference
  (48×32 downsample, mean absolute error), and visible-text/number parity.
- **Colour tokens.** Two checks, both zero-tolerance:
  - static — `pnpm audit:colors` (`scripts/audit-colors.mjs`) scans `src/` for
    colour literals and only accepts `src/app/theme.css` (source of truth) and
    `src/shared/lib/design-tokens.ts` (parity-tested TS mirror for Satori);
  - runtime — every computed `color` / `backgroundColor` / border colour of
    every element in the 20 renders is matched against the hex values declared
    in `theme.css`.

## Colour audit

| Check | Command | Result |
| --- | --- | --- |
| Static literals outside tokens | `pnpm audit:colors` | `audit:colors ok — 0 colour literals outside tokens (243 files scanned)` |
| Runtime computed colours | audit over the 20 DOM dumps | 839 declarations, **0** colours outside the `theme.css` palette |
| Hardcoded literals found and removed | `matrix-terminal.css` (4× `rgba(186,243,54,…)` + black overlay), `matrix-rain.css` (`rgb(0 0 0 / 55%)`), `opengraph-image.tsx` (`rgba(186,243,54,.10)`) | replaced with `color-mix(in srgb, var(--color-…))` / `${PRIMARY}1A` |

## Divergences found and treated

| Route(s) | Divergence vs Stitch | Fix | Status |
| --- | --- | --- | --- |
| all 10 | Template matrix opener ("NOVA MENSAGEM · Acorda, Neo…" notice + launcher) floated over the signed-in shell in every capture; Stitch has no such chrome | `src/app/globals.css`: `.matrix-notice` / `.matrix-launcher` / `.matrix-terminal` hidden inside `body:has([data-app-shell])` (they stay on marketing/auth pages) | fixed |
| all 10 | Sidebar footer showed the sign-in email (`visual-qa@milife.test`) where Stitch shows the owner name ("Rafael Mendes") | new `src/features/shell/load-profile-name.ts` (`loadProfileName`, cached) + `userLabel` prop; falls back to the email when `profiles.display_name` is empty | fixed |
| all 10 | Sidebar "Tarefas" counter was **39** (counted 25 completed tasks) vs **14** in Stitch | `loadShellCounters` counts open (`status !== "concluida"`) tasks; unit test `tests/unit/shell.test.ts` updated (7 → 6 in the fake state) | fixed |
| all 10 | Hardcoded colour literals in terminal/rain CSS and OG image (token audit would fail) | tokenised with `color-mix` / `DESIGN_TOKENS`, added `audit:colors` gate | fixed |
| `/ia` | Stitch 09 shows a populated thread with static timestamps (10:42, 10:44, "90%", "23h"); golden seed has no `ai_messages`, so the route renders the empty thread state (persona + day-context strip from live data) | kept — numbers and thread come from real data; the empty state is the honest state of the seed, no invented messages | accepted (data fidelity) |
| `/insights` | Stitch mock numbers (78%, 94%, 3/5, 11h) differ from the domain result | kept — the four cards render domain-computed `4,2x`, `14h20m`, `22%`, `68/32`, as required by TASK-12.2 and the "numbers come from the domain, never hardcoded" rule | accepted (data fidelity) |
| `/areas`, `/tarefas`, `/revisao`, `/` | Stitch mock per-card stats (e.g. `7h30`, `92%`, timestamps `07:45`/`17:00`, "Todas 14") differ in value from the seed-derived figures (`4 tarefas ativas · 1 plano`, `16 entregas`, `84%`, "TODAS (15)" which includes the 1 concluded task from the seed) | kept — every figure is derived from `buildSeedDataset()`; layout, hierarchy, typography and spacing match Stitch | accepted (data fidelity) |
| `/inbox`, `/ideias`, `/habilidades`, `/planos` | none — counters and content match Stitch (7 inbox items, 9 ideas + 22% conversion, 12 skills L1–L5 + timeline, 4 plans 75/92/40/60%) | — | ok |

## Route matrix (palette + structure vs Stitch)

Structural difference = mean absolute error of the 48×32 grayscale downsample
of the first viewport, Stitch vs ours. Palette = most frequent colour, Stitch
vs ours (both from the same token set: `#101419` canvas, `#ace033` lime, `#4f5053` muted).

| Route | Viewport | Ours full height (px) | Structural diff | Dominant colour (Stitch / ours) |
| --- | --- | --- | --- | --- |
| today | 1440 | 1720 | 6.4% | #11151b / #11151a |
| today | 390 | 3166 | 6.3% | #101419 / #13171d |
| inbox | 1440 | 1025 | 4.3% | #101419 / #101319 |
| inbox | 390 | 1713 | 6.9% | #10141a / #101419 |
| tarefas | 1440 | 1749 | 4.4% | #0e1217 / #101319 |
| tarefas | 390 | 1968 | 4.8% | #0e1217 / #101419 |
| ideias | 1440 | 1160 | 6.0% | #0f1319 / #11141a |
| ideias | 390 | 2820 | 6.4% | #0f1318 / #10141a |
| areas | 1440 | 1024 | 3.1% | #101419 / #0e1217 |
| areas | 390 | 1045 | 4.1% | #10151a / #11151a |
| habilidades | 1440 | 2117 | 4.3% | #0f1318 / #0f1319 |
| habilidades | 390 | 3304 | 4.7% | #0f1319 / #10151a |
| planos | 1440 | 1107 | 4.8% | #0f1319 / #10141b |
| planos | 390 | 2293 | 4.7% | #0d1117 / #11151b |
| revisao | 1440 | 1024 | 4.8% | #0f1318 / #0e1217 |
| revisao | 390 | 1696 | 8.2% | #0e1117 / #0f1218 |
| ia | 1440 | 1024 | 3.3% | #11151b / #0e1117 |
| ia | 390 | 864 | 4.9% | #0e1217 / #0e1218 |
| insights | 1440 | 1233 | 6.3% | #101419 / #10141a |
| insights | 390 | 2459 | 7.2% | #10141a / #10141a |

Full-page captures are taller than the Stitch viewport crops on content-heavy
routes (`/`, `/tarefas`, `/ideias`, `/habilidades`, `/planos`, `/revisao`,
`/insights`, mobile `/inbox`): the same content is stacked below the fold, no
section is missing — text/number parity was verified against the Stitch HTML.

## Evidence files

`docs/evidence/visual-qa/` — 20 captures:

| Route | 1440 | 390 |
| --- | --- | --- |
| today | `today-desktop-1440.png` | `today-mobile-390.png` |
| inbox | `inbox-desktop-1440.png` | `inbox-mobile-390.png` |
| tarefas | `tarefas-desktop-1440.png` | `tarefas-mobile-390.png` |
| ideias | `ideias-desktop-1440.png` | `ideias-mobile-390.png` |
| areas | `areas-desktop-1440.png` | `areas-mobile-390.png` |
| habilidades | `habilidades-desktop-1440.png` | `habilidades-mobile-390.png` |
| planos | `planos-desktop-1440.png` | `planos-mobile-390.png` |
| revisao | `revisao-desktop-1440.png` | `revisao-mobile-390.png` |
| ia | `ia-desktop-1440.png` | `ia-mobile-390.png` |
| insights | `insights-desktop-1440.png` | `insights-mobile-390.png` |

Side-by-side composites (Stitch left, ours right):
`docs/evidence/visual-qa/comparisons/<route>-<viewport>.png` (20 files).

Reproduce:

```bash
VISUAL_QA_TEXT_DIR=/tmp/vqa E2E_PORT=3161 \
  pnpm exec playwright test tests/e2e/visual-qa.spec.ts --project=chromium
pnpm audit:colors
```

## Gates

| Gate | Command | Result |
| --- | --- | --- |
| Lint | `pnpm lint` | exit 0 — `Checked 350 files. No fixes applied.` |
| Typecheck | `pnpm typecheck` | exit 0 |
| Unit/integration | `pnpm test` | exit 0 — 51 passed / 5 skipped files, 563 passed / 14 skipped tests |
| Build | `pnpm build` | exit 0 |
| Visual QA E2E | `pnpm exec playwright test tests/e2e/visual-qa.spec.ts --project=chromium` | exit 0 — 1 passed, 20 screenshots, no horizontal overflow |
| Full E2E (chromium) | `pnpm exec playwright test --project=chromium` | exit 0 — 65 passed (4.8m) |
| Colour tokens | `pnpm audit:colors` | exit 0 — 0 literals outside tokens (243 files) |

Note: merging the ten route branches into one worktree exposed a fixture
collision — areas, insights, plans, review, skills and tasks all seeded the
same 6 area slugs for the shared E2E owner (`areas_owner_slug_key`), and
`ideas-seed` reused fixed area ids across deleted auth users
(`ideas_area_fkey`). Each of those specs now owns a dedicated allowlisted
identity (`E2E_AREAS_EMAIL`, `E2E_INSIGHTS_EMAIL`, `E2E_PLANS_EMAIL`,
`E2E_REVIEW_EMAIL`, `E2E_SKILLS_EMAIL`, `E2E_TASKS_EMAIL`) and `ideas-seed`
clears leftover fixed-id rows before seeding.
