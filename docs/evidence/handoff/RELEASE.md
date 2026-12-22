# Release record — milife v1.0.0

| Item | Value |
| --- | --- |
| Version | `1.0.0` |
| Release date | 2026-12-22 (America/Sao_Paulo) |
| Tag | `v1.0.0` (annotated, pushed to `origin`) |
| Production | https://milife.dev.marcelinosandroni.com |
| Vercel alias | https://milife-three.vercel.app |
| Vercel project | `milife` (`prj_GGNE5BwNPmacBxq3jwRo8nMfvURr`), team `marcelinosandronis-projects` |
| Vercel production deployment | `dpl_FdyanpVEcvJaZr16KBBAy3jsgjpi` (READY, 37s) |
| Supabase | project `plataforma` (`sxepnbsjhcpapbjkfgao`), region `sa-east-1`, schema `milife` |
| Migrations | `0001_core.sql`, `0002_content.sql` — applied, 20/20 tables, 20/20 RLS |
| Repo | `github.com/marcelinosandroni/milife` (private), production branch `main` |

## Contents of this release

- 15 waves / 41 tasks (`SDD/specs/PLAN.md`, archive
  `SDD/specs/history/phases/v1.0.0.md`)
- 10 signed-in routes + `/login`, `/api/health`, `/api/ai/*`, `/api/mcp`
- MCP server with 8 tools (HTTP + stdio), token auth + audit + idempotency
- Git history: production `main` sealed at the v1.0.0 release commit; deploy
  and product evidence in `docs/evidence/`, dogfood in `docs/dogfood.md`,
  visual QA in `docs/visual-qa.md`

## Final gates (TASK-15.1)

Local gates at docs commit `857afc7` (before the test-only stabilization):

- `pnpm lint` → exit 0 (384 files checked, no fixes)
- `pnpm typecheck` → exit 0
- `pnpm test` → exit 0 (56 test files passed / 8 skipped; 607 tests passed / 26 skipped)
- `pnpm build` → exit 0 (compiled successfully, 25 static pages generated)

Full output: [`docs/evidence/handoff/gates.txt`](./gates.txt).

The tagged release commit `2003d27` (tests-only follow-up) is verified in CI
run 51056489833 — Verify (tsc + 64 test files), Build and E2E (128 passed)
all green — and deployed as `milife-7wv1ohho2`: see
[`ci-final.txt`](./ci-final.txt).

## Production verification (TASK-14.1, same release tree)

- Smoke 13/13: signed-out `/` → 307 `/login?next=%2F`, `/api/health` 200
  `{"ok":true,"db":"ok"}`, magic-link login → `/`, 8 app routes 200, AI chat
  `PONG141`, MCP `/api/mcp` 8 tools + `today` + `capture` dryRun (token
  revoked). Evidence: [`docs/evidence/deploy/REPORT.md`](../deploy/REPORT.md),
  [`prod-smoke.txt`](../deploy/prod-smoke.txt),
  [`prod-mcp-smoke.txt`](../deploy/prod-mcp-smoke.txt).
- Database: 20/20 tables, 20/20 RLS policies, owner allowlisted; no pending
  migrations. Evidence: [`prod-db-check.json`](../deploy/prod-db-check.json).
- No secrets in git or logs; `.env.local` gitignored; smoke tokens redacted and
  revoked.
