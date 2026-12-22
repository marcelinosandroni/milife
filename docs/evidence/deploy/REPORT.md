# TASK-14.1 — Deploy produção: Vercel + migrations + smoke (status: DONE)

Date: 2026-12-22 (UTC) · Card: t_65d084ac · Source: `main` @ `162433df7f3b85cb3d7346730c45103f1ed01357` (fast-forward from `8516c1e`)

## Verdict

**Production is live and green.** Owner confirmed the production deploy via the board panel
(`lead`: "Aprovado pelo usuário via painel", 2026-12-22 08:40 -03). `main` was fast-forwarded
to the validated commit `162433d` (same tree as the green preview, PR #41 head), Vercel's Git
integration built the production deployment in 37 s, migrations were verified on the remote
Supabase `plataforma` project, and the full smoke (login, 8 routes, `/api/health`, real AI,
remote MCP with token) passed 13/13 against the production URL. No secrets in git or logs;
smoke token revoked.

## Production deployment

- **URL (custom domain):** https://milife.dev.marcelinosandroni.com
- **URL (Vercel default):** https://milife-three.vercel.app
- Deployment: `dpl_FdyanpVEcvJaZr16KBBAy3jsgjpi` — target `production`, `READY` (37 s),
  created 2026-12-22T11:43:21Z, git ref `main` @ `162433d` (Vercel Git integration).
- Aliases: `milife.dev.marcelinosandroni.com`, `milife-three.vercel.app`,
  `milife-marcelinosandronis-projects.vercel.app`,
  `milife-git-main-marcelinosandronis-projects.vercel.app` (last one behind Vercel Auth).
- Unauthenticated `/` → `307 /login?next=%2F`; production domains are public (no bypass header
  needed), the preview protection did not apply to production.
- Git: `git push origin HEAD:refs/heads/main` → `8516c1e..162433d` (fast-forward, main not
  protected). GitHub Actions on `main` (run 51048764682): Verify pass, Build pass, E2E
  in progress at handoff; local gates below are the acceptance gates.
- Metadata: `prod-deployment-meta.json`.

## Environment variables (values never printed)

`vercel env ls` confirms 9 variables present in **Production** (plus Preview/Development):
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`SUPABASE_DB_SCHEMA`, `MCP_TOKEN_SECRET`, `MILIFE_ALLOWED_EMAILS`, `AI_PROVIDER_BASE_URL`,
`AI_MODEL`, `AI_API_KEY`. Table (redacted) in `vercel-env.txt`.

## Migrations (remote Supabase `plataforma` / schema `milife`)

- No pending migration: `supabase/migrations/` has `0001_core.sql` and `0002_content.sql`;
  both `0001 core` and `0002 content` are present in
  `supabase_migrations.schema_migrations` (re-checked 2026-12-22, `prod-db-check.json`).
- 20/20 expected tables in schema `milife`, 20/20 with `rowsecurity = true`; owner
  (`marcelino.sandroni@gmail.com`) present in `milife.allowed_emails` (1 row).
- `db:migrate` local was never used against the remote project.

## Production smoke (https://milife.dev.marcelinosandroni.com)

`node --env-file=.env.local .smoke-prod.mjs https://milife.dev.marcelinosandroni.com` →
exit 0, **13/13 PASS** (`prod-smoke.txt`, `prod-deployment.json`):

| Check | Result |
| --- | --- |
| `anon root gated` | PASS — 307 → `/login?next=%2F` |
| `GET /api/health` | PASS — 200 `{"ok":true,"db":"ok"}` (also 200 on `milife-three.vercel.app`) |
| Magic-link login `/auth/callback?next=/` | PASS — callback 200, final URL `/`, body 2438 chars |
| Routes `/tarefas /ia /insights /inbox /revisao /habilidades /planos /areas` | PASS 8/8 — HTTP 200, no login redirect |
| AI chat POST `/api/ai/chat` with real key (prompt asks PONG141) | PASS — 200, reply exactly `PONG141` in 4.2 s |

MCP production (`prod-mcp-smoke.txt`):

`MILIFE_MCP_URL=https://milife.dev.marcelinosandroni.com/api/mcp MILIFE_MCP_TOKEN=<redacted> pnpm mcp:smoke`
(token read+write `prod-smoke-20261222`, id `da879375-…`) → exit 0:
`tools/list` 8 tools; `today` ok (`date=2026-12-22`, `priorities=0`, `completedToday=0`,
`streakDays=19`, `habits=0/4`); `capture dryRun` ok. Token **revoked** after the smoke
(`pnpm mcp:token revoke --id da879375-…` → rc 0).

Screenshots (1440×900, production): `prod-today-1440.png`, `prod-tarefas-1440.png`,
`prod-ia-1440.png`, `prod-insights-1440.png`, `prod-inbox-1440.png`,
`prod-ia-after-chat-1440.png`.

## Gates on the deployed commit (`162433d`)

`prod-gates.txt`: `pnpm lint` exit 0 (383 files tracked + evidence; final rerun 385 files
after evidence formatting, `prod-gates-lint-final.txt`), `pnpm typecheck` exit 0, `pnpm test`
exit 0 (56 files / 607 passed, 8 files / 26 skipped), `pnpm build` exit 0.
(First lint run flagged only the untracked `prod-db-check.json` formatting — no source
error; formatted and re-ran to exit 0.)

## Security

- No secrets in git history/tracked files or logs: `.env.local` is gitignored; evidence
  holds names/redacted values only; the MCP smoke token is redacted in the log and revoked.
  Scan of tracked files found only the intentional dummy JWT in
  `tests/unit/supabase-cookie.test.ts`.
- Previously validated preview: `dpl_8CEGnMpjhp8TsCjnzu9ANz3d59pS`
  (https://milife-pyaedhl95-marcelinosandronis-projects.vercel.app).

## Evidence index (all in `docs/evidence/deploy/`)

Production: `prod-deployment-meta.json`, `prod-smoke.txt`, `prod-mcp-smoke.txt`,
`prod-deployment.json`, `prod-db-check.json`, `prod-gates.txt`,
`prod-gates-lint-final.txt`, `prod-smoke-script.txt`, 6 `prod-*.png`.
Preview (attempt 1): `deployment.json`, `vercel-deployment.json`, `vercel-env.txt`,
`vercel-deploy-attempt.txt`, `remote-db-check.json`, `health-preview.txt`, `gates.txt`,
`mcp-preview-smoke.txt`, `mcp-local-smoke.txt`, `ai-provider-db-check.json`,
`ai-real-key-check.txt`, `ai-real-check.ts.txt`, `smoke-deployment.mjs.txt`, 6 `preview-*.png`.
