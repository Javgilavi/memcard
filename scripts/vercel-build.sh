#!/usr/bin/env bash
# Vercel build (apps/web/vercel.json). Production deploys first bring the
# database up to date: migrations, then the seed catalogue (safe to re-run).
# Migrations use the direct connection; Neon's integration names it DATABASE_URL_UNPOOLED.
set -euo pipefail
cd "$(dirname "$0")/.."

# The build itself needs the database address (sign-in is set up when pages load),
# so stop early with a clear message instead of a Next.js stack trace.
if [ -z "${DATABASE_URL:-}" ]; then
  echo "::error::No database connected. In Vercel: Storage → Create Database → Neon (Free),"
  echo "connect it to this project for all environments, then Redeploy. See docs/deploy.md."
  exit 1
fi

if [ "${VERCEL_ENV:-}" = "production" ]; then
  direct_url="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}"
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

pnpm --filter @memcard/web build
