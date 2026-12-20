# 🧠 APP-STACK (which stack this app uses)

> **Stack pointer.** The agent reads this file and opens the matching rules document.
> Editing this file is **automatic** (it's project configuration). Editing the rules
> themselves is **not**.

---

## 🎯 Active stack

| Role | Stack | Rules document |
| --- | --- | --- |
| **App (frontend + backend)** | **Next.js 16** — App Router | [stacks/next.md](./stacks/next.md) ⭐ **DEFAULT STACK** |
| **Runtime / package manager** | Node 22 (`.nvmrc`) + pnpm | [stacks/ci.md](./stacks/ci.md) |
| **UI library** | Tailwind CSS v4 + UI SDK (`@ui-sdk/core` + `@ui-sdk/react`, vercel-labs/ui) — behaviors isolated in `src/shared/ui/behaviors/` | [stacks/tailwind.md](./stacks/tailwind.md) |
| **Language** | TypeScript (strict) | [stacks/typescript.md](./stacks/typescript.md) |
| **Output language** | English (repo: code, commits, docs) · product UI + AI copy bilingual pt-BR / en-US | [stacks/language.md](./stacks/language.md) |
| **Database** | Supabase Postgres + Row Level Security (single user, migrations in `supabase/migrations/`) | [stacks/database.md](./stacks/database.md) |
| **Validation** | Zod | [stacks/typescript.md](./stacks/typescript.md) |
| **Tests** | Vitest + Playwright | [stacks/testing.md](./stacks/testing.md) |
| **AI / LLM** | Provider port: OpenAI-compatible adapter + deterministic offline fallback | [stacks/ai.md](./stacks/ai.md) |
| **Automation surface** | MCP server: Streamable HTTP (`/api/mcp`) + stdio (`pnpm mcp`), `@modelcontextprotocol/sdk` | [stacks/ai.md](./stacks/ai.md) |
| **Deploy** | Vercel | [stacks/ci.md](./stacks/ci.md) |
| **Versioning** | Git + Conventional Commits; `develop` is the base branch | [stacks/git.md](./stacks/git.md) |

**Not used (do not introduce without a decision from the owner):** Prisma (the DB layer
is Supabase Postgres + RLS with SQL migrations), shadcn/ui (the UI base is the kit's
`shared/ui` + the UI SDK primitives), any chart library (bars and rings are plain
SVG/CSS), a second UI library.

---

## 🔀 How to switch this app's stack

1. Edit the table above with the real stack for this project.
2. If you use a stack that has no document here, create `SDD/stacks/<stack>.md`
   following the pattern of the others.
3. **Do not** edit `AGENTS.md` §1 (which points at the default doc) without asking the
   human first.

> While `APP-STACK.md` points at `stacks/next.md`, the template's default stack is
> Next.js.
