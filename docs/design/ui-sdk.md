# milife — UI SDK

How milife builds interactive UI primitives: behavior from **UI SDK**, visuals from the
kit's Tailwind tokens. UI SDK is headless — it ships keyboard, focus, selection,
dismissal, popup and ARIA behavior, and renders no styles of its own.

| Field | Value |
| --- | --- |
| Docs | <https://ui-sdk.dev> |
| Source | <https://github.com/vercel-labs/ui> (Apache-2.0) |
| Packages | `@ui-sdk/core` (framework-free TypeScript behaviors + primitives) and `@ui-sdk/react` (React adapter) |
| Status | **beta** — see the warning below |
| Agent skill | [`.agents/skills/ui-sdk/`](../../.agents/skills/ui-sdk/SKILL.md) |

## Install

```bash
pnpm add @ui-sdk/react @ui-sdk/core
```

The packages are not installed in the scaffold yet; TASK-8.3 wires them in. Until then
this document is the contract those primitives are built against.

After installing, the version-matched docs ship inside the package — read
`node_modules/@ui-sdk/react/docs/llms.txt` first, then only the page the task needs.
Online docs: <https://ui-sdk.dev/docs>.

## Beta warning

UI SDK's own README says it is in beta. Treat the API as moving:

- **Isolate it.** All UI SDK usage lives in `src/shared/ui/behaviors/`. Visual
  primitives in `src/shared/ui/` consume those wrappers and never import `@ui-sdk/*`
  directly. A breaking change then touches one folder, not every screen.
- **Pin the version** in `package.json` and upgrade deliberately, running the keyboard
  tests after each bump.
- **Report upstream bugs** only after walking around them; never let a beta bug change
  the product behavior.

## Behavior map

These are the `@ui-sdk/core` behaviors milife uses. All are imported from
`@ui-sdk/core` unless noted.

| Behavior | What it does | Where milife uses it |
| --- | --- | --- |
| `createPopup` | Opens/closes/positions a popup, dismisses on Esc and outside click, returns focus | Command palette, dropdown menus, quick-capture dialog, popovers on Insights |
| `createListbox` | Arrow-key highlight over options, type-to-filter | Command palette results, area and energy pickers |
| `createSelection` | Tracks selected items — single, multiple, ranges, select-all | Task/idea multi-select, filter chips, bulk triage in the inbox |
| `createRovingFocus` | One Tab stop for a group, arrows move inside, Tab leaves | Tabs (Habilidades / Experiências), sidebar nav, filter chips |
| `createTypeahead` | Jumps to the item whose name matches what is typed | Selects, chips groups, command palette |
| `createVirtualizer` | Computes which rows to render and where to place them | Long task lists on `/tarefas` |
| `createReorder` | Pointer + keyboard reorder of a list or grid | P1–P3 priority order on `/`, milestone order on `/planos` |
| `createResize` | Resizes boxes from edges and corners | Resizable panels and split views |
| `definePrimitive` | Defines a primitive in `@ui-sdk/core` — state, api, slots | Any custom behavior in `src/shared/ui/behaviors/` |
| `createParts` | React adapter that turns a primitive into components (`@ui-sdk/react/primitive`) | Every React wrapper in `src/shared/ui/behaviors/` |

Additional core helpers worth reaching for before hand-rolling anything:
`createInlineEdit` (rename in place), `createSwipeActions` (mobile row actions),
`createStickToBottom` (AI chat on `/ia`), `createInputHistory` (capture/chat input),
`registerShortcut` (global `⌘K` / `N`), `createGridFocus`, `createFocusRecovery`.

## Rules

- **Import from entries.** Components come from per-component entries such as
  `@ui-sdk/react/select`; primitives come from `@ui-sdk/core`. `createParts` comes from
  `@ui-sdk/react/primitive`. Never import `@ui-sdk/core/internal/*`.
- **Don't hand-roll ARIA.** Before writing `role="listbox"`, `"menu"`, `"dialog"`,
  `"tablist"`, `"toolbar"`, `"tree"` or `"switch"` next to an installed `@ui-sdk` package,
  check whether UI SDK already ships the component.
- **One shape everywhere.** A root and its parts, nested as the component docs show.
  Change a part's element with `render`, never with an `as` prop.
- **Default or controlled.** `defaultValue` to start, or `value` + `onValueChange(value, details)`.
- **Name every control.** Use the label part (`FieldLabel`, `SelectLabel`, `DialogTitle`)
  or `aria-label` when there is no visible text.
- **Style from state.** Target `data-slot` and state attributes (`data-open`,
  `data-pressed`) with theme tokens from `src/app/theme.css`. No inline state styles, no
  raw hex, no generated ids.
- **CSS layer.** Global stylesheet imports `@import "@ui-sdk/core/layer.css";` above
  `@import "tailwindcss";`.
- **Key lists by value or id**, never by index.

## Interaction contract (what the tests prove)

Every behavior primitive in `src/shared/ui/behaviors/` must pass keyboard tests:

- Arrow keys move the active item; Home/End jump to the ends.
- `Escape` closes the popup and returns focus to the trigger.
- Typeahead moves to the matching item; typing does not steal focus.
- Tab enters a group once and leaves it (roving focus).
- Touch targets are ≥ 44px and the focus ring is visible in lime.
- ARIA roles, `aria-expanded`, `aria-selected`, `aria-controls` and `aria-activedescendant`
  are set by the primitive, not by the app.

## Agent skill

The UI SDK agent skill is installed in the repo:

```bash
npx skills@latest add vercel-labs/ui --skill ui-sdk
```

- Skill: `.agents/skills/ui-sdk/SKILL.md` (+ `references/`)
- Lock file: `skills-lock.json` (source `vercel-labs/ui`, commit pinned)
- Claude Code mirror: `.claude/skills/ui-sdk` → `.agents/skills/ui-sdk`

Load the skill before building any UI SDK component. It selects one of two paths —
compose shipped components, or build a missing component from `@ui-sdk/core` behaviors —
and ends with the agent-readiness and testing steps.
