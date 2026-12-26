#!/bin/sh
# Daily archive of the stored files (docker-compose.prod.yml, service "backup-files"), beside the
# database dumps of backup.sh. A failure stops the container, which Docker starts again.
set -eu

HOUR="${BACKUP_HOUR:-02}"

while true; do
  python manage.py backup_files --to /backups --keep-days "${BACKUP_KEEP_DAYS:-14}"
  now=$(date +%s)
  next=$(date -d "$(date +%Y-%m-%d) $HOUR:00" +%s)
  [ "$next" -gt "$now" ] || next=$((next + 86400))
  sleep $((next - now))
done
