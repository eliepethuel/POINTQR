#!/bin/bash
# Automatic deployment of new releases on the production server.
#
# Every run (systemd timer, infra/systemd/pointqr-auto-update.timer): fetch the tags, and when a
# newer vX.Y.Z tag sits on origin/main and GitHub's checks (ci.yml) passed for that commit, back up
# the database, check it out, download the images that GitHub built and tested for this commit
# (built here when they cannot be downloaded), restart the stack, then wait for /api/v1/health/ to
# report the new version. If the new version never becomes healthy, the previous tag is put back (migrations are not undone: the backup is there).
#
# Installed as /usr/local/sbin/pointqr-auto-update (a copy, so a checkout never rewrites the
# script while it runs): sudo infra/scripts/auto-update.sh --install
set -euo pipefail

APP_DIR="${APP_DIR:-/home/admin/pointqr}"
OWNER="${OWNER:-admin}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-300}"
#: Where ci.yml publishes the images, tagged with the commit.
REGISTRY="${REGISTRY:-ghcr.io/eliepethuel}"
LOCK=/run/pointqr-auto-update.lock
#: A release that failed once is not retried; delete this file to try it again.
FAILED=/var/lib/pointqr-auto-update/failed

#: Emergency only: SKIP_CI=1 deploys without waiting for GitHub's checks.
SKIP_CI="${SKIP_CI:-}"

log() { echo "[auto-update] $*"; }

# GitHub's checks for a commit: success, failure (or cancelled…), pending, or unknown when GitHub
# does not answer. The latest run counts, so checks run again and passed release the deployment.
ci_state() {
  local repo url
  repo="$(sed -E 's#^.*github\.com[:/]##; s#\.git$##' <<<"$1")"
  url="https://api.github.com/repos/$repo/actions/workflows/ci.yml/runs?head_sha=$2&event=push&per_page=1"
  curl -fsS --max-time 20 -H 'Accept: application/vnd.github+json' "$url" 2>/dev/null |
    jq -er '.workflow_runs[0] | if . == null or .status != "completed" then "pending"
            else .conclusion end' 2>/dev/null || echo unknown
}

# For a check by hand: auto-update.sh --ci-state <repository url> <commit>
if [ "${1:-}" = "--ci-state" ]; then
  ci_state "$2" "$3"
  exit 0
fi

if [ "${1:-}" = "--install" ]; then
  here="$(cd "$(dirname "$0")/../.." && pwd)"
  install -m 755 "$here/infra/scripts/auto-update.sh" /usr/local/sbin/pointqr-auto-update
  install -m 644 "$here/infra/systemd/pointqr-auto-update.service" /etc/systemd/system/
  install -m 644 "$here/infra/systemd/pointqr-auto-update.timer" /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable --now pointqr-auto-update.timer
  log "installed; next runs: systemctl list-timers pointqr-auto-update.timer"
  exit 0
fi

exec 9>"$LOCK"
flock -n 9 || { log "already running"; exit 0; }

cd "$APP_DIR"
git_() { runuser -u "$OWNER" -- git -C "$APP_DIR" "$@"; }
compose() {
  docker compose --project-directory "$APP_DIR" \
    -f "$APP_DIR/docker-compose.yml" -f "$APP_DIR/docker-compose.prod.yml" "$@"
}
env_value() { sed -n "s/^$1=//p" "$APP_DIR/.env" | tail -1; }

git_ fetch --quiet --tags --prune origin
current="$(git_ describe --tags --exact-match 2>/dev/null || true)"
# Newest release tag that is part of main (a tag on another branch is never deployed).
target=""
for tag in $(git_ tag -l 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname); do
  if git_ merge-base --is-ancestor "$tag" origin/main; then
    target="$tag"
    break
  fi
done
if [ -z "$target" ] || [ "$target" = "$current" ]; then
  exit 0  # nothing new: stay quiet
fi
if [ -n "$current" ] && [ "$(printf '%s\n%s\n' "$current" "$target" | sort -V | tail -1)" = "$current" ]; then
  exit 0  # never go back to an older tag
fi
if [ "$(cat "$FAILED" 2>/dev/null || true)" = "$target" ]; then
  exit 0  # already failed: wait for a newer tag
fi

if [ -z "$SKIP_CI" ]; then
  state="$(ci_state "$(git_ remote get-url origin)" "$(git_ rev-parse "$target^{commit}")")"
  if [ "$state" != "success" ]; then
    log "$target waits: GitHub checks are « $state », success is required"
    exit 0  # looked at again at the next run
  fi
fi

log "new release $target (running ${current:-unknown})"

# 1. Backup: restarting the service makes a dump at once.
before="$(ls -t "$APP_DIR"/backups/pointqr-*.dump 2>/dev/null | head -1 || true)"
compose restart backup >/dev/null
for _ in $(seq 1 60); do
  latest="$(ls -t "$APP_DIR"/backups/pointqr-*.dump 2>/dev/null | head -1 || true)"
  [ -n "$latest" ] && [ "$latest" != "$before" ] && break
  sleep 5
done
if [ -z "${latest:-}" ] || [ "$latest" = "$before" ]; then
  log "backup did not finish: update cancelled"
  exit 1
fi
log "backup: $latest"

# The images of a release under the names of docker-compose.yml: pull_images <commit> <version>
pull_images() {
  local name remote
  for name in pointqr-api pointqr-web; do
    remote="$REGISTRY/$name:$1"
    timeout 300 docker pull --quiet "$remote" >/dev/null || return 1
    docker tag "$remote" "$name:$2" || return 1
    docker rmi "$remote" >/dev/null || true  # only the name: the image stays under its version
  done
}

deploy() {
  local from
  from="$(git_ rev-parse HEAD)"
  git_ checkout --quiet "$1"
  sed -i "s/^APP_VERSION=.*/APP_VERSION=${1#v}/" "$APP_DIR/.env"
  if pull_images "$(git_ rev-parse HEAD)" "${1#v}"; then
    log "$1: images downloaded"
    compose up -d --no-build --remove-orphans
  else
    log "$1: images not available, building them here"
    compose up -d --build --remove-orphans
  fi
  # The Caddyfile is a single-file bind mount: a checkout replaces the file, so Caddy only sees
  # the new one after a restart.
  if ! git_ diff --quiet "$from" "$1" -- infra/caddy; then
    compose restart caddy
  fi
}

healthy() {
  local want="${1#v}" domain url
  domain="$(env_value DOMAIN)"
  url="https://${domain:-localhost}/api/v1/health/"
  for _ in $(seq 1 $((HEALTH_TIMEOUT / 10))); do
    if curl -fsS --max-time 10 "$url" 2>/dev/null | grep -q "\"version\": *\"$want\""; then
      return 0
    fi
    sleep 10
  done
  return 1
}

# 2. Deploy, 3. check, roll back the code if the new version never answers.
if deploy "$target" && healthy "$target"; then
  log "$target is live"
  docker image prune -f >/dev/null || true  # the disk fills up with old builds otherwise
  exit 0
fi
log "$target failed its health check"
mkdir -p "$(dirname "$FAILED")" && echo "$target" >"$FAILED"
if [ -n "$current" ]; then
  log "rolling back to $current"
  deploy "$current" && healthy "$current" && log "$current is live again"
fi
exit 1
