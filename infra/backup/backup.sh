#!/bin/sh
# Daily PostgreSQL dump (docker-compose.prod.yml, service "backup").
# Keeps BACKUP_KEEP_DAYS days in /backups; copy that folder off the server (see the runbook).
set -eu

KEEP="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR:-02}"

dump() {
  file="/backups/pointqr-$(date +%Y-%m-%d_%H%M).dump"
  # Custom format: compressed, restorable table by table with pg_restore.
  if ! pg_dump --format=custom --no-owner --file="$file.part" \
    "postgres://$PGUSER:$PGPASSWORD@postgres:5432/$PGDATABASE"; then
    rm -f "$file.part"  # never leave a half-written dump behind
    return 1
  fi
  mv "$file.part" "$file"
  find /backups -name 'pointqr-*.dump' -mtime +"$KEEP" -delete
  echo "backup: $file ($(du -h "$file" | cut -f1))"
}

dump  # one at start-up, so a new server is never without a backup
while true; do
  # Next run at $HOUR:00 (server time).
  now=$(date +%s)
  next=$(date -d "$(date +%Y-%m-%d) $HOUR:00" +%s 2>/dev/null || echo $((now + 86400)))
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  dump
done
