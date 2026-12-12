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
  git fetch --quiet origin main
  if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && [ "${1:-}" != "--force" ]; then
    exit 0
  fi
  echo "Deploying $(git rev-parse --short origin/main): $(git log -1 --format=%s origin/main)"
  git reset --hard --quiet origin/main
  "${compose[@]}" build web
  "${compose[@]}" up -d --remove-orphans
  docker image prune -f >/dev/null
  echo "Deployed."
}

# On one line, so bash never reads past it into the copy `git reset` wrote.
main "$@"; exit
