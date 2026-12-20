# ✅ TASK-2-1 — Design reference docs (stitch.md, ui-sdk.md) and UI SDK agent skill

> 🛑 **FIXED RULE (AI agent, READ THIS):**
> 1. The dev has ADHD, time blindness, and zero patience for junk.
> 2. If the whole task takes more than 1 hour, **SPLIT IT INTO TWO TASKS NOW.**
> 3. Deliver one step of code, wait for it to be tested, and **only then** move to the
>    next one.
> 4. The task filename is always `TASK-PHASE-TASK` (e.g. `TASK-1.1.md`).
> 5. Always keep it in `tasks/` and in the phase subfolder (`tasks/phase-1/`).
> 6. **EDITING ABOVE THE LINE IS FORBIDDEN.** You are only allowed to fill in the data
>    BELOW the `---` line.

---

## 🎯 Task objective

Record the design source of truth (Stitch project, 20 screens, routes, tokens) and the UI SDK
contract in docs, and install the UI SDK agent skill in the repo.

## 📂 Where to touch

- [x] `docs/design/stitch.md` — Stitch link, screen table, route map, token summary
- [x] `docs/design/design_tokens.json` — copy of the Stitch token export
- [x] `docs/design/ui-sdk.md` — install, beta warning, behavior map, rules
- [x] `.agents/skills/ui-sdk/` + `skills-lock.json` — agent skill from `vercel-labs/ui`
- [ ] `src/` and `tests/` — not touched (docs-only task)

## 🛠️ Micro-steps (dopamine checklist)

- [x] Step 1: write `docs/design/stitch.md` and copy `design_tokens.json`
- [x] Step 2: write `docs/design/ui-sdk.md`
- [x] Step 3: install the `ui-sdk` agent skill
- [x] Step 4: run the gates (lint, typecheck, test, build) and `check-docs`

## 🧪 Acceptance criteria (BEHAVIOUR, not commands)

- [x] `docs/design/stitch.md` contains the Stitch link
      `https://stitch.withgoogle.com/projects/17897090430792303797`, the design system name
      "Executive Engineering Architecture", a table with all 20 screens (title + screenId)
      and the route for each of the 10 routes, desktop 1440 and mobile 390
- [x] `docs/design/stitch.md` names `~/.hermes/shared/plans/milife/stitch/` as where the
      reference HTMLs and PNGs live
- [x] `docs/design/design_tokens.json` parses to the same JSON as the Stitch export
      (only difference: the formatter's trailing newline)
- [x] `docs/design/ui-sdk.md` contains `pnpm add @ui-sdk/react @ui-sdk/core`, the beta
      warning (isolated in `src/shared/ui/behaviors/`), and `createPopup`, `createListbox`,
      `createSelection`, `createRovingFocus`, `createTypeahead`, `createVirtualizer`,
      `createReorder`, `createResize`, `definePrimitive`, `createParts`
- [x] The `ui-sdk` skill exists in the repo (`.agents/skills/ui-sdk/SKILL.md`), pinned in
      `skills-lock.json`
- [x] Every relative link in the new markdown resolves (`check-docs`)

## 🏁 Definition of Done (success criteria)

- [x] `pnpm lint` → exit 0
- [x] `pnpm typecheck` → exit 0
- [x] `pnpm test` → all green
- [x] `pnpm build` → ✓ Compiled successfully
- [x] `node SDD/SKILLS/check-docs/check-docs.mjs` → every relative link resolves
- [x] Green evidence pasted into the reply
- [x] `specs/PLAN.md` updated to `[x]`
