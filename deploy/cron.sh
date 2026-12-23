#!/bin/sh
# The scheduled jobs, in UTC: the weekly digest check
# daily at 08:00, and the Steam/League account sync every hour (GitHub calls it on Vercel,
# .github/workflows/accounts-sync.yml). Runs on the Caddy image (alpine,
# with busybox crond and wget). crond doesn't pass the container's environment to its jobs,
# so the secret is written into the crontab here.
set -eu
umask 077
call() {
  printf '%s wget -q -T 300 -O /dev/null --header "Authorization: Bearer %s" http://web:3000%s\n' "$1" "$CRON_SECRET" "$2"
}
{
  call "0 8 * * *" /api/cron/digest
  call "17 * * * *" /api/cron/accounts
} > /etc/crontabs/root
exec crond -f -l 8
