#!/usr/bin/env bash
# Deploys memcard when main moves on GitHub. A systemd timer runs it every 2 minutes
# (deploy/server-setup.sh). The running site keeps serving while the new one builds; a
# failed build leaves it untouched. `deploy/update.sh --force` rebuilds without a new commit,
# for example after editing deploy/.env.
set -euo pipefail

# Everything runs from main(), which bash reads whole before starting: `git reset` below
# rewrites this very file.
main() {
  local repo=/opt/memcard
  local compose=(docker compose -f "$repo/deploy/docker-compose.yml" --env-file "$repo/deploy/.env")
  exec 9>/run/memcard-update.lock
  flock -n 9 || exit 0
  cd "$repo"
  # What's running, not what's checked out: after a failed build the two differ.
  local deployed=/var/lib/memcard-deployed failed=/var/lib/memcard-failed
  git fetch --quiet origin main
  local old new
  old=$(cat "$deployed" 2>/dev/null || git rev-parse HEAD)
  new=$(git rev-parse origin/main)
  if [ "${1:-}" != "--force" ]; then
    if [ "$old" = "$new" ]; then exit 0; fi
    # A commit that failed gets another try every half hour, not every 2 minutes.
    if [ "$(cat "$failed" 2>/dev/null)" = "$new" ] && [ -z "$(find "$failed" -mmin +30)" ]; then exit 0; fi
  fi
  echo "Deploying $(git rev-parse --short origin/main): $(git log -1 --format=%s origin/main)"
  git reset --hard --quiet origin/main
  echo "$new" > "$failed"
  echo "$old" > "$deployed"
  "${compose[@]}" build web
  "${compose[@]}" up -d --remove-orphans
  # These read one mounted file each, and keep the old one until they restart.
  local pair
  for pair in caddy:Caddyfile cron:cron.sh backup:backup.sh; do
    git diff --quiet "$old" "$new" -- "deploy/${pair#*:}" || "${compose[@]}" restart "${pair%%:*}"
  done
  echo "$new" > "$deployed"
  rm -f "$failed"
  docker image prune -f >/dev/null
  echo "Deployed."
}

# On one line, so bash never reads past it into the copy `git reset` wrote.
main "$@"; exit
