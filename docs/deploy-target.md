Vercel Hobby (development/preview)

# Deploy target — milife

The deploy target is the user's choice (see `SDD/docs/deploy-targets.md`).
This file records the choice for milife; the `Develop` workflow reads its first
line and never deploys to a host nobody picked.

## Recorded choice

| Environment | Target | Notes |
| --- | --- | --- |
| `develop` (development) | **Vercel Hobby** (free) | Auto-deploy on every merge to `develop` by the Vercel Git integration |
| Pull requests (preview) | **Vercel Hobby** (free) | Preview deployment per PR against `develop` |
| `main` (production) | **not enabled yet** | Production deploy only after explicit user confirmation |

## Project

- Vercel team: `marcelinosandronis-projects`
- Vercel project: `milife` (`prj_GGNE5BwNPmacBxq3jwRo8nMfvURr`)
- GitHub repository: `marcelinosandroni/milife` (private) — Git integration connected
- Production branch: `main` (protected by flow: releases only with user confirmation)
- Framework: Next.js 16, Node 22 (`.nvmrc`)
- Region: default (`iad1`), documented per project settings

## Database

- Supabase project: `milife`, region **sa-east-1** — provisioning pending (see task TASK-2.3 blocker)
- Keys live only in `.env.local` (gitignored) and project secrets — never in git

## Rules

- Vercel Hobby covers development and preview only.
- Production (`main`) deploys only after the user's explicit confirmation
  (per `SDD/docs/DEVELOPMENT-FLOW.md`).
- Env vars are set in Vercel project settings (Preview + Development) and
  GitHub Actions secrets; `.env.example` holds names/placeholders only.
