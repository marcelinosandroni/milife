-- MILIFE-MCP-01 — safe MCP writes: payload hash on idempotency rows and
-- dry_run + result_summary on the audit trail.
--
-- In Milife the idempotency record lives in `milife.audit_log` (unique
-- `(token_id, idempotency_key)` where the key is not null), so the payload
-- hash belongs there too:
--   * `request_hash` — sha256 hex of the canonical JSON of the parsed domain
--     args (envelope `idempotency_key`/`dry_run` removed). Same key + same hash
--     replays the stored response; same key + different hash is a 409
--     conflict. Nullable for historical rows and non-keyed audit entries.
--   * `dry_run` — true when the call carried `dry_run: true` (validation /
--     preview only, zero domain rows persisted).
--   * `result_summary` — sanitized, truncated summary of the tool result
--     (never tokens/secrets; built by `src/lib/mcp/audit.ts`).
--
-- Idempotent: safe to re-run.

set search_path = milife, public;

alter table milife.audit_log
  add column if not exists request_hash text,
  add column if not exists dry_run boolean not null default false,
  add column if not exists result_summary jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'audit_log_request_hash_check'
      and conrelid = 'milife.audit_log'::regclass
  ) then
    alter table milife.audit_log
      add constraint audit_log_request_hash_check
        check (request_hash is null or request_hash ~ '^[0-9a-f]{64}$');
  end if;
end $$;

comment on column milife.audit_log.request_hash is
  'sha256 hex of canonical JSON domain args for keyed MCP writes; null otherwise.';
comment on column milife.audit_log.dry_run is
  'True when the MCP call was a dry_run (validated/preview only, nothing persisted).';
comment on column milife.audit_log.result_summary is
  'Sanitized/truncated summary of the MCP tool result (no tokens or secrets).';

notify pgrst, 'reload schema';
