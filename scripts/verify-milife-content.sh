#!/usr/bin/env bash
# Run the SQL verification for migration 0002 against the local Supabase DB.
# Usage: scripts/verify-milife-content.sh
# Requires the local stack up (`supabase start`) and a clean reset
# (`supabase db reset`). Uses the container name derived from config project_id.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTAINER="${MILIFE_DB_CONTAINER:-supabase_db_milife}"

if ! docker ps --format '{{.Names}}' | grep -qx "${CONTAINER}"; then
  echo "error: container ${CONTAINER} is not running (run: supabase start)" >&2
  exit 1
fi

docker exec -i "${CONTAINER}" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  < "${ROOT_DIR}/supabase/tests/0002_content_rls.sql"
echo "OK: 0002_content RLS, constraints, cascades and grants verified"
