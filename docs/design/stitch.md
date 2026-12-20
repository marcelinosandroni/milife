# milife — Stitch design reference

Source of truth for the visual design. Every screen is built from these 20 designs
first; product tuning comes after the PoC matches the reference.

| Field | Value |
| --- | --- |
| Stitch project | **Milife Executive Life OS** |
| Link | <https://stitch.withgoogle.com/projects/17897090430792303797> |
| projectId | `17897090430792303797` |
| Design system | **Executive Engineering Architecture** (`assets/canvas_node_node_15464150488361795681`) |
| Screens | 20 — 10 desktop 1440×1024 + 10 mobile 390×884 (01 Mobile is 390×1163) |
| Tokens | [`design_tokens.json`](./design_tokens.json) (copy of the Stitch export) |
| Local reference files | `~/.hermes/shared/plans/milife/stitch/` |

## Local reference files

The HTML and PNG for each screen live outside the repo, in
`~/.hermes/shared/plans/milife/stitch/`:

| Path | Content |
| --- | --- |
| `<screenId>.html` | Original HTML exported from Stitch |
| `screenshots/<screenId>.png` | Local render at the exact viewport (1440×1024 desktop, 390 wide mobile) |
| `design_tokens.json` | Design tokens extracted from the design system |
| `summary.md` | Human summary of project, screens and design system |
| `raw/` | Raw MCP JSON: `project.json`, `screens.json`, `design_systems.json`, `design_system.md`, `download_log.json` |

`get_screen` returns an empty `screenshot` object, so the PNGs are local renders of the
exported HTML, not Stitch screenshots.

## Screens (20)

Routes are shared: the desktop and mobile screen of the same number render the same
route. Route names are Portuguese because the URLs are part of the product.

### Desktop — 1440×1024

| # | Title | screenId | Route | What appears |
| --- | --- | --- | --- | --- |
| 01 | 01. Hoje (Desktop) | `node_10648892470150488741` | `/` | App shell: sidebar (milife OS v2.4, +Capturar ⌘K, nav with counters Hoje 03 / Inbox 07 / Tarefas 14 / Ideias 09, Áreas, Habilidades, Planos, Revisão, IA, Insights; PT-BR/EN; profile), header "Painel de Comando: Hoje", IA alert badge, quick capture, assistant diagnosis card, 3 non-negotiable priorities (P1–P3), weekly consistency 84%, habits 3/4, panorama of the 6 life areas |
| 02 | 02. Inbox de Captura (Desktop) | `node_10177702023130169885` | `/inbox` | Single capture terminal (input + Enter saves, Tab adds `#area`), "Pedir triagem à IA", list "Aguardando triagem (7)" with dated items and Tarefa / Ideia / Arquivar actions |
| 03 | 03. Tarefas (Desktop) | `node_8642810280359900358` | `/tarefas` | "Tarefas por Área e Energia": area filters (Todas 14, Carreira, Estudos, Finanças, Saúde, Casa), energy chips (Alta/Média/Baixa), columns Tarefa, Área, Prazo, Energia, Status (FOCO, ADIADA 4X, PENDENTE, BACKLOG, CONCLUÍDA) |
| 04 | 04. Ideias (Desktop) | `node_2437870956457264860` | `/ideias` | "Ideias Soltas": incubator of 9 idea cards (area, kind, title, date, description) with Virar projeto / Virar tarefa / Arquivar |
| 05 | 05. Áreas da Vida (Desktop) | `node_14776531360214796575` | `/areas` | Grid of 6 pillars (Carreira, Estudos, Saúde, Finanças, Relações, Casa) with pulse (EM ALTA / ATENÇÃO / ESTÁVEL), intention line, task/plan counters, last review |
| 06 | 06. Habilidades & Experiências (Desktop) | `node_9153083108762993303` | `/habilidades` | Skills matrix (12 mapped) with level L2–L5, description and evidence (project/article/repo); experience timeline 2019–2026 with role, company, impact |
| 07 | 07. Planos (Desktop) | `node_5155105357459580647` | `/planos` | Plans in flight (Q4 2026 / Q1 2027): cards with area, due date, progress % and milestone checklist — Carreira 75%, Finanças 92%, Estudos 40%, Saúde 60% |
| 08 | 08. Revisão Semanal (Desktop) | `node_8062386004644534696` | `/revisao` | 4-step stepper (O que avancei / O que travei / O que largar / Próxima semana); step 1 active with weekly evidence (16 deliveries by area), personal synthesis, AI audit card |
| 09 | 09. Assistente IA (Desktop) | `node_954636488556433482` | `/ia` | Chat "Sincero & sem filtro": AI/user history, answers with a numbered plan, quick suggestions (Cortar meu backlog, Por que travo em Estudos?, Auditar ideias), composer |
| 10 | 10. Insights (Desktop) | `node_5784116716121899600` | `/insights` | 30-day telemetry: procrastination pattern 4,2x, weekly focus 14h20m, idea conversion rate 22%, area balance 68/32 — each card with diagnosis + recommendation/CTA |

### Mobile — 390 wide

| # | Title | screenId | Route | What appears |
| --- | --- | --- | --- | --- |
| 01 | 01. Hoje (Mobile) | `node_7084767645729115341` | `/` | Header milife · HOJE + +Capturar; IA alert (11d delay); 3 priorities (P1/P2/P3); habits 3/4; area panorama in a 2×2 grid; bottom tab bar (Hoje, Inbox, Tarefas, IA, Mais) |
| 02 | 02. Inbox de Captura (Mobile) | `node_12870090582204589538` | `/inbox` | Header "TRIAGEM RÁPIDA · 7 PENDENTES", "Salvar no Inbox" field, pending list with Tarefa/Ideia/Arquivar actions, bottom nav |
| 03 | 03. Tarefas (Mobile) | `node_17376949091864178621` | `/tarefas` | Operational queue 14 active, filter chips (Todas, Carreira, Estudos, Energia Alta), task list with area/energy/due date and status (FOCO, ADIADA, PENDENTE, BACKLOG) |
| 04 | 04. Ideias (Mobile) | `node_811235920281405996` | `/ideias` | Incubator 9 active: idea cards with area/kind, date, title, description and Virar projeto / Virar tarefa / Arquivar actions |
| 05 | 05. Áreas da Vida (Mobile) | `node_9797111476724817254` | `/areas` | 6 pillars as compact cards: area, pulse (EM ALTA / ATENÇÃO / ESTÁVEL), intention and summary (tasks/plans/streak) |
| 06 | 06. Habilidades & Experiências (Mobile) | `node_3529999058290807129` | `/habilidades` | Tabs Habilidades / Experiências; skills with level (L5/L4/L2) and evidence; experience timeline (2024—current Staff Engineer FinCore; 2021—2024 Tech Lead PayStream) |
| 07 | 07. Planos (Mobile) | `node_14539834431467975190` | `/planos` | Goals & milestones Q4 2026: plan cards with area, due date, % and milestone checklist (Arquitetura Multi-Região 75%, Reserva Internacional 35% / 92%) |
| 08 | 08. Revisão Semanal (Mobile) | `node_16772539065498703683` | `/revisao` | Step 1 of 4 (week 51): "O que avancei" with 16 deliveries, 3 evidence items, CTA "Avançar para O que travei", AI audit card |
| 09 | 09. Assistente IA (Mobile) | `node_11282024828689343310` | `/ia` | Full-screen AI chat: AI/user messages, suggestions, Enviar input |
| 10 | 10. Insights (Mobile) | `node_11643457787248573180` | `/insights` | 30-day telemetry in stacked cards: procrastination 4,2x, weekly focus 14h20m, idea conversion 22% |

### Route map

| Route | Screen | Desktop screenId | Mobile screenId |
| --- | --- | --- | --- |
| `/` | Hoje / Today | `node_10648892470150488741` | `node_7084767645729115341` |
| `/inbox` | Inbox de Captura / Capture inbox | `node_10177702023130169885` | `node_12870090582204589538` |
| `/tarefas` | Tarefas / Tasks | `node_8642810280359900358` | `node_17376949091864178621` |
| `/ideias` | Ideias / Ideas | `node_2437870956457264860` | `node_811235920281405996` |
| `/areas` | Áreas da Vida / Areas of life | `node_14776531360214796575` | `node_9797111476724817254` |
| `/habilidades` | Habilidades & Experiências / Skills & experience | `node_9153083108762993303` | `node_3529999058290807129` |
| `/planos` | Planos / Plans | `node_5155105357459580647` | `node_14539834431467975190` |
| `/revisao` | Revisão Semanal / Weekly review | `node_8062386004644534696` | `node_16772539065498703683` |
| `/ia` | Assistente IA / AI assistant | `node_954636488556433482` | `node_11282024828689343310` |
| `/insights` | Insights | `node_5784116716121899600` | `node_11643457787248573180` |

## Design system — Executive Engineering Architecture

Dark obsidian base with a neon lime accent. Full token set in
[`design_tokens.json`](./design_tokens.json) (colors, typography, radius, spacing);
`raw/design_system.md` has the complete DESIGN.md.

### Surfaces

| Token | Hex | Use |
| --- | --- | --- |
| `surface-base` / `background` | `#0A0D12` | Canvas |
| `surface-raised` | `#11151C` | Cards, data panels (tier 1) |
| `surface-overlay` | `#181E27` | Modals, popovers, drawers (tier 2) |
| `border-subtle` | `#1E2633` | Default 1px card/input border |
| `border-prominent` | `#2D384B` | Modal/focus border |

Material surface tiers also ship (`surface` `#111319`, `surface-container-lowest`
`#0b0e13` through `surface-container-highest` `#32353b`, `surface-bright` `#36393f`).

### Text

| Token | Hex |
| --- | --- |
| `text-primary` | `#F4F1EA` |
| `text-secondary` | `#94A3B8` |
| `text-muted` | `#56657A` |
| `on-surface` / `on-background` | `#e1e2ea` |
| `on-surface-variant` | `#c3c9af` |

### Accents

| Token | Hex | Use |
| --- | --- | --- |
| `primary-container` (brand) | `#BAF336` | Precision Neon Lime — primary CTA, metrics, active states |
| `on-primary` | `#253600` | Text on lime |
| `primary-fixed-dim` / `surface-tint` | `#a1d811` | Darker lime |
| `secondary` / `secondary-fixed-dim` | `#45DFA4` | Emerald Mint — healthy / stable / positive |
| `secondary-container` | `#00bd85` | Mint container |
| `tertiary-container` | `#CCE2FF` | Slate blue — infrastructure badges |
| `error` / `error-container` | `#ffb4ab` / `#93000a` | Error |
| `outline` / `outline-variant` | `#8d937b` / `#434935` | Outlines |
| `kpi-accent-glow` | `rgba(186, 243, 54, 0.12)` | Lime glow |
| `mint-accent-glow` | `rgba(52, 211, 153, 0.12)` | Mint glow |

### Typography

Three families: **Manrope** (UI and metrics), **JetBrains Mono** (labels, code) and
**Playfair Display** (editorial quotes). Key scales:

| Token | Family | Size / line | Weight | Tracking |
| --- | --- | --- | --- | --- |
| `display-hero` | Manrope | 64 / 72px | 800 | -0.035em |
| `display-hero-mobile` | Manrope | 38 / 44px | 800 | -0.025em |
| `metric-stat` | Manrope | 48 / 52px | 700 | -0.03em |
| `metric-stat-mobile` | Manrope | 32 / 36px | 700 | -0.02em |
| `editorial-quote` | Playfair Display | 26 / 36px | 500 | -0.01em |
| `headline-lg` | Manrope | 32 / 40px | 700 | -0.02em |
| `headline-md` | Manrope | 24 / 32px | 600 | -0.015em |
| `headline-sm` | Manrope | 18 / 26px | 600 | -0.01em |
| `body-lg` | Manrope | 17 / 28px | 400 | — |
| `body-md` | Manrope | 15 / 24px | 400 | — |
| `body-sm` | Manrope | 13 / 20px | 400 | — |
| `code-inline` | JetBrains Mono | 13 / 18px | 500 | -0.01em |
| `label-mono` | JetBrains Mono | 12 / 16px | 600 | 0.06em |

### Radius and spacing

Radius: `sm` 0.125rem, `DEFAULT` 0.25rem, `md` 0.375rem, `lg` 0.5rem, `xl` 0.75rem,
`full` 9999px.

Spacing: `space-xs` 0.25rem, `space-sm` 0.5rem, `space-md` 1rem, `space-lg` 1.5rem,
`space-xl` 2.5rem, `space-2xl` 4rem, `space-3xl` 6rem; gutters 1.5rem (2rem desktop);
margins 1rem / 2rem tablet / 3rem desktop.

## How this maps to the app

- Tokens are applied in `src/app/theme.css` and nowhere else (TASK-2.2). Components read
  theme tokens; a raw hex in a component is a bug.
- UI copy is bilingual pt-BR / en-US; the screen titles above keep the Stitch pt-BR
  strings as written.
- UI primitives and keyboard behavior come from the UI SDK — see [`ui-sdk.md`](./ui-sdk.md).
