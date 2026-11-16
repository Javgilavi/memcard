#!/bin/sh
# Starts the site in the container (Dockerfile): brings the database up to date first, the
# same steps a production deploy ran on Vercel (scripts/vercel-build.sh).
set -eu
cd /app
pnpm db:migrate
# The curated seed catalogue; safe to re-run, it only writes what changed.
pnpm db:seed
cd apps/web
exec node_modules/.bin/next start -p 3000 -H 0.0.0.0
