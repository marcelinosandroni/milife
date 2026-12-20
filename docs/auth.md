# Auth — single-user magic link

> TASK-6.2. Scope: `src/shared/server/auth.ts`, `allowlist.ts`, `magic-link.ts`,
> `origin.ts`, `route-guard.ts`, `src/proxy.ts`, `src/app/login/page.tsx`,
> `src/app/auth/callback/route.ts`, `src/features/auth/`.

milife has one user: the owner. Sign-in is a Supabase Auth **magic link** plus an
**email allowlist**. No passwords, no multi-tenant signup.

## Flow

1. `/login` → `requestMagicLinkAction` (`src/features/auth/actions.ts`).
2. Zod validates the email, then the allowlist is checked **before** Supabase is
   called: an email outside the list never triggers an email send.
3. `supabase.auth.signInWithOtp` sends the link with
   `emailRedirectTo = <origin>/auth/callback?next=<safe path>`.
4. The link lands on `/auth/callback` (`route.ts`), which accepts either
   `?code=` (PKCE) or `?token_hash=&type=` and calls `verifyOtp` /
   `exchangeCodeForSession`.
5. `completeMagicLinkSignIn` re-checks the allowlist on the authenticated user.
   Not allowed → `signOut()` and redirect to `/login?error=not_allowed`.
   Allowed → session cookies via `@supabase/ssr`, redirect to `next`.
6. `proxy.ts` redirects any session-less request to a protected route
   (`/app`, `/inbox`, `/tarefas`, `/ideias`, `/areas`, `/habilidades`, `/planos`,
   `/revisao`, `/ia`, `/insights`) to `/login?next=<path>` and refreshes the
   Supabase session cookie on guarded requests. `/login` while signed in goes to
   `/app`. `src/app/(app)/layout.tsx` repeats the check server-side as defense in
   depth (`getSession` validates the JWT with `auth.getUser()` and re-checks the
   allowlist on every call).
7. `next` is sanitized by `safeNextPath`: only same-origin absolute paths survive;
   `//evil.example`, `https://…`, backslashes fall back to `/app`.

## Allowlist source of truth

Order of precedence (`resolveAllowedEmails`):

1. `MILIFE_ALLOWED_EMAILS` — comma/whitespace separated, trimmed, lowercased,
   invalid tokens dropped.
2. `milife.allowed_emails` table (`email text primary key`) read with the
   service-role client. The table deliberately has **no RLS policy** — service_role
   only; `anon`/`authenticated` get 401/0 rows.

Both empty, or a table failure → empty list → **nobody** can sign in (fail closed).
Emails are compared case-insensitively and must match exactly.

Set the owner email in Vercel project env (`MILIFE_ALLOWED_EMAILS=owner@example.com`)
or insert it:

```sql
insert into milife.allowed_emails (email) values ('owner@example.com');
```

## Supabase Auth config for local dev

Remote project `plataforma` (`sxepnbsjhcpapbjkfgao`, sa-east-1) is shared across
apps; milife uses the same Auth users with the single-user allowlist.

- Dashboard → **Authentication → URL Configuration**:
  - Site URL: `https://mimoney.marcelinosandroni.com` (existing shared setting;
    milife passes an explicit `emailRedirectTo`, so it wins over Site URL).
  - Redirect URLs must include `http://localhost:3000/**` (already present,
    verified 2026-12-20) plus `http://localhost:3000/auth/callback` if a stricter
    list is ever set. For Vercel previews add the preview origin pattern, e.g.
    `https://milife-*.vercel.app/**`; for development/prod add the deployed
    domain `https://<milife-domain>/**`.
- **Authentication → Providers → Email**: enabled, magic link enabled. The Magic
  Link template must use `{{ .ConfirmationURL }}`.
- **Authentication → Rate Limits**: default hosted email limit is 2/hour for the
  built-in SMTP; use a custom SMTP provider for real use (only owner signs in, so
  this is rarely hit).
- Local stack (`supabase start`): `supabase/config.jsonc` sets
  `site_url = http://localhost:3000` and `additional_redirect_urls` including
  `http://localhost:3000/**`. `local_smtp`/studio are disabled in this repo's
  config; enable the Inbucket block if you want to inspect emails locally.
- Local app `.env.local` needs `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (table fallback) and
  `MILIFE_ALLOWED_EMAILS=owner@example.com`.
- Magic link local smoke test: start `pnpm dev`, open `http://localhost:3000/login`,
  enter the allowlisted email, open the received link from the inbox: it redirects to
  `http://localhost:3000/auth/callback?code=…` and lands signed in on `/app`.

## E2E

`tests/e2e/helpers/session.ts` signs in without sending mail: the admin API mints
a magic-link `hashed_token` for `e2e@milife.test` and the browser opens
`/auth/callback?token_hash=…&type=magiclink&next=/app` — the app's real callback
verifies it. Playwright's webServer forces `MILIFE_ALLOWED_EMAILS=e2e@milife.test`
so allowlist denial and success are deterministic. `global-teardown.ts` deletes the
test user afterwards. The E2E job needs the existing Supabase secrets in the job env.
