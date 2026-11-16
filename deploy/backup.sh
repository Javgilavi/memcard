#!/bin/sh
# Nightly database backup at 03:30 UTC into the backups volume, keeping the last 14.
# A copy of the server itself (Hetzner Backups) covers losing the whole machine.
# busybox crond doesn't pass the container's environment on, so the job gets its own copy.
set -eu
umask 077
cat > /usr/local/bin/memcard-backup <<SCRIPT
#!/bin/sh
set -eu
umask 077
export PGPASSWORD='$POSTGRES_PASSWORD'
file="/backups/memcard-\$(date -u +%Y-%m-%d).dump"
pg_dump -h db -U memcard -d memcard -Fc -f "\$file.part"
mv "\$file.part" "\$file"
ls -1t /backups/memcard-*.dump | tail -n +15 | xargs -r rm -f
echo "backup written: \$file"
SCRIPT
chmod 700 /usr/local/bin/memcard-backup
echo "30 3 * * * /usr/local/bin/memcard-backup" > /etc/crontabs/root
exec crond -f -l 8
