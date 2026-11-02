#!/usr/bin/env bash
# Vercel build (apps/web/vercel.json). Production deploys first bring the
# database up to date: migrations, then the seed catalogue (safe to re-run).
# Migrations use the direct connection; Neon's integration names it DATABASE_URL_UNPOOLED.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${VERCEL_ENV:-}" = "production" ]; then
  direct_url="${DATABASE_URL_UNPOOLED:-${DATABASE_URL:-}}"
  if [ -z "$direct_url" ]; then
    echo "No DATABASE_URL yet: skipping migrations. Connect a Neon database, then redeploy."
  else
    # One-off, when MEMCARD_COMPACT=1 is set: give back the space dead rows hold
    # (packages/db/src/maintenance.ts). Never fails the deploy.
    if [ "${MEMCARD_COMPACT:-}" = "1" ]; then
      DATABASE_URL="$direct_url" pnpm db:compact || echo "Compaction failed; deploying anyway."
    fi
    DATABASE_URL="$direct_url" pnpm db:migrate
    DATABASE_URL="$direct_url" pnpm db:seed
    # Into the build log: how close the database is to its plan's limit.
    DATABASE_URL="$direct_url" pnpm db:size || true
  fi
fi

pnpm --filter @memcard/web build
