#!/bin/sh
set -eu
umask 077
dir=${BACKUP_DIR:-/backups}
interval=${BACKUP_INTERVAL_SECONDS:-3600}
case "$interval" in ''|*[!0-9]*) exit 2;; esac
test "$interval" -ge 60 || exit 2
if [ "${1:-}" = health ]; then
    test -s /tmp/siq-backup-ok
    test "$(($(date +%s) - $(cat /tmp/siq-backup-ok)))" -lt "$((interval + 300))"
    exit
fi
PGPASSFILE=$(mktemp)
export PGPASSFILE
trap 'rm -f "$PGPASSFILE"' EXIT
cat "$PGPASS_SOURCE" > "$PGPASSFILE"
backup() {
    file="$dir/sentineliq-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
    test ! -e "$file" || return 1
    pg_dump --no-password --format=custom --file="$file.partial" "$PGDATABASE" || return 1
    pg_restore --list "$file.partial" >/dev/null || return 1
    mv "$file.partial" "$file" || return 1
    date +%s > /tmp/siq-backup-ok
}
case "${1:-}" in
    once) backup ;;
    schedule)
        while :; do
            if backup; then echo 'PostgreSQL backup complete'; else echo 'ALERT PostgreSQL backup failed' >&2; fi
            sleep "$interval"
        done ;;
    restore-check)
        echo "$PGDATABASE" | grep -Eq '^sentineliq_restore_[a-z0-9]+$' || exit 2
        test -f "$2" || exit 2
        count=$(psql -XAtw -v ON_ERROR_STOP=1 -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname <> 'information_schema'")
        test "$count" = 0 || exit 2
        pg_restore --no-password --exit-on-error --single-transaction --no-owner --no-privileges -d "$PGDATABASE" "$2"
        ;;
    *) exit 2 ;;
esac
