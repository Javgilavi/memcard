#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server for memcard. The Hetzner "Cloud config"
# (deploy/cloud-config.yaml) clones the repository to /opt/memcard and runs this as root.
# Safe to run again: it keeps the settings, database and certificates it already made.
# Guide: docs/deploy-server.md.
set -euo pipefail

REPO=/opt/memcard
SETTINGS=/root/memcard-setup.env
ENV_FILE=$REPO/deploy/.env
COMPOSE=(docker compose -f "$REPO/deploy/docker-compose.yml" --env-file "$ENV_FILE")

step() { printf '\n==> %s\n' "$*"; }
fail() { printf '\n!! %s\n' "$*" >&2; exit 1; }

# Sets KEY=value in deploy/.env, replacing an existing line.
set_env() {
  local key=$1 value=$2
  touch "$ENV_FILE"
  grep -v "^$key=" "$ENV_FILE" > "$ENV_FILE.tmp" || true
  printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE.tmp"
  mv "$ENV_FILE.tmp" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
}

env_value() { grep "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2- || true; }

install_system() {
  step "System packages, firewall and swap"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -y -q docker.io docker-compose-v2 git ufw unattended-upgrades openssl
  systemctl enable --now docker
  # Security updates install themselves (Ubuntu's default, made sure of here).
  dpkg-reconfigure -f noninteractive unattended-upgrades
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
  ufw --force enable
  # Building the site needs more memory than a small server has free; swap covers the peak.
  if ! swapon --show | grep -q .; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
}

configure_git() {
  step "GitHub access for updates"
  if [ -n "${GITHUB_TOKEN:-}" ]; then
    git config --global credential.helper store
    printf 'https://x-access-token:%s@github.com\n' "$GITHUB_TOKEN" > /root/.git-credentials
    chmod 600 /root/.git-credentials
  fi
  # The clone may have the token in its address; keep it in the credential file only.
  git -C "$REPO" remote set-url origin "https://github.com/Javgilavi/memcard.git"
  git -C "$REPO" fetch --quiet origin main || fail "Can't reach the repository: check GITHUB_TOKEN."
}

write_settings() {
  step "Site settings (deploy/.env)"
  local domain=${DOMAIN:-thememcard.com}
  if [ ! -f "$ENV_FILE" ]; then
    # New random secrets, made here and never shown. KEEP_AUTH_SECRET keeps the old sign-in
    # secret instead, so nobody is signed out and saved Steam keys still open.
    set_env POSTGRES_PASSWORD "$(openssl rand -hex 24)"
    set_env BETTER_AUTH_SECRET "${KEEP_AUTH_SECRET:-$(openssl rand -hex 32)}"
    set_env CRON_SECRET "$(openssl rand -hex 32)"
  fi
  set_env DOMAIN "$domain"
  set_env BETTER_AUTH_URL "https://$domain"
  set_env EMAIL_FROM "memcard <hello@$domain>"
  set_env CONTACT_EMAIL "hello@$domain"
  # Avatars stay in the database, where they were on Vercel.
  set_env MEDIA_STORE database
  local key
  for key in BREVO_API_KEY STEAM_API_KEY RIOT_API_KEY; do
    if [ -n "${!key:-}" ]; then set_env "$key" "${!key}"; fi
  done
}

# Copies the database from Neon once, before the site first starts, so migrations find it
# up to date. Refuses to start an empty site when a copy was asked for and failed.
import_from_neon() {
  local url=${NEON_DATABASE_URL:-}
  if [ -z "$url" ]; then
    step "Starting the database (no NEON_DATABASE_URL, so nothing is copied)"
    "${COMPOSE[@]}" up -d --wait db
    return
  fi
  # The direct address, not the pooler: pg_dump needs a real session.
  url=${url/-pooler./.}

  step "Copying the database from Neon"
  local probe=postgres:17-alpine version major image
  version=$(docker run --rm "$probe" psql "$url" -tAc 'show server_version_num') ||
    fail "Can't connect to Neon with NEON_DATABASE_URL. Check the address and try again."
  major=$(( ${version//[[:space:]]/} / 10000 ))
  # The local database is at least as new as Neon's, and pg_dump comes from the same image.
  image="postgres:$(( major > 17 ? major : 17 ))-alpine"
  set_env POSTGRES_IMAGE "$image"
  "${COMPOSE[@]}" up -d --wait db

  if [ "$("${COMPOSE[@]}" exec -T db psql -U memcard -d memcard -tAc "select to_regclass('public.games') is not null")" = "t" ]; then
    echo "The local database already has the site's tables; not copying again."
    return
  fi

  # neon_auth belongs to a Neon feature memcard doesn't use.
  docker run --rm "$image" pg_dump --no-owner --no-privileges --exclude-schema=neon_auth -Fc "$url" \
    > /root/neon.dump || fail "pg_dump from Neon failed; nothing was started."
  "${COMPOSE[@]}" exec -T db pg_restore --no-owner --no-privileges -U memcard -d memcard \
    < /root/neon.dump || echo "(pg_restore reported the errors above; checking what arrived)"

  local users games
  users=$("${COMPOSE[@]}" exec -T db psql -U memcard -d memcard -tAc "select count(*) from users")
  games=$("${COMPOSE[@]}" exec -T db psql -U memcard -d memcard -tAc "select count(*) from games")
  if [ "${games:-0}" -eq 0 ]; then
    # Half a copy would make the next run think it's done.
    "${COMPOSE[@]}" exec -T db psql -q -U memcard -d memcard \
      -c "drop schema public cascade" -c "create schema public"
    fail "The copy has no games, so the site was not started. See the errors above, then run this again."
  fi
  # The keys that sign assistants' tokens are sealed with the old site's secret: without it, new
  # ones are made on first use.
  if [ -z "${KEEP_AUTH_SECRET:-}" ]; then
    "${COMPOSE[@]}" exec -T db psql -q -U memcard -d memcard -c "delete from auth_jwks" || true
  fi
  echo "Copied: $users players, $games games."
  rm -f /root/neon.dump
}

install_updater() {
  step "Automatic updates from GitHub"
  cat > /etc/systemd/system/memcard-update.service <<EOF
[Unit]
Description=Deploy memcard when main changes on GitHub
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=$REPO/deploy/update.sh
EOF
  cat > /etc/systemd/system/memcard-update.timer <<'EOF'
[Unit]
Description=Check GitHub for memcard updates every 2 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now memcard-update.timer
}

start_site() {
  step "Building and starting the site (a few minutes the first time)"
  "${COMPOSE[@]}" build web
  "${COMPOSE[@]}" up -d --remove-orphans --wait
  # The setup file held the keys; they now live in deploy/.env and the git credentials.
  rm -f "$SETTINGS" /var/lib/cloud/instance/user-data.txt /var/lib/cloud/instance/user-data.txt.i
  local ip
  ip=$(curl -fsS -4 https://ifconfig.me 2>/dev/null || hostname -I | cut -d' ' -f1)
  step "Done. memcard is running."
  echo "Check it at http://$ip (plain HTTP until the domain points here)."
  echo "Then point $(env_value DOMAIN) and www.$(env_value DOMAIN) at $ip; HTTPS starts by itself."
}

main() {
  [ "$(id -u)" = 0 ] || fail "Run this as root."
  umask 077 # The settings and the database copy are for root alone.
  if [ -f "$SETTINGS" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$SETTINGS"
    set +a
  fi
  install_system
  configure_git
  write_settings
  import_from_neon
  install_updater
  start_site
}

# Run directly (not when sourced by a test).
if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
