#!/usr/bin/env bash

# Production deployment for the HorseRoster Docker Compose application host.
# Git authentication must already be configured on the server.

set -Eeuo pipefail
IFS=$'\n\t'
umask 077

log() { printf '[deploy] %s\n' "$*"; }
fail() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }
command_exists() { command -v "$1" >/dev/null 2>&1; }

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
cd "$script_dir"

env_file="${ENV_FILE:-.env.production}"
deploy_branch="${DEPLOY_BRANCH:-main}"
backup_dir="${BACKUP_DIR:-/home/ubuntu/horseroster-backups}"
healthcheck_url="${HEALTHCHECK_URL:-https://horseroster.com/}"
lock_file="${DEPLOY_LOCK_FILE:-/tmp/horseroster-deploy.lock}"
postgres_image="${POSTGRES_CLIENT_IMAGE:-postgres:15-alpine}"

[[ -f "$env_file" ]] || fail "Missing environment file: $env_file"
[[ -f docker-compose.yml ]] || fail "docker-compose.yml is missing"
[[ -f Dockerfile ]] || fail "Dockerfile is missing"

for required_command in git docker flock curl; do
  command_exists "$required_command" || fail "Required command is not installed: $required_command"
done
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is required"

exec 9>"$lock_file"
flock -n 9 || fail "Another HorseRoster deployment is already running"

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  fail "Tracked files have local changes; refusing to overwrite server state"
fi

current_branch="$(git symbolic-ref --quiet --short HEAD)" \
  || fail "The checkout is detached; check out the production branch first"
[[ "$current_branch" == "$deploy_branch" ]] \
  || fail "Current branch is '$current_branch', expected '$deploy_branch'"

log "Fetching origin/$deploy_branch"
git fetch --prune origin "$deploy_branch"

previous_commit="$(git rev-parse HEAD)"
target_commit="$(git rev-parse "origin/$deploy_branch")"
git merge-base --is-ancestor "$previous_commit" "$target_commit" \
  || fail "origin/$deploy_branch is not a fast-forward from the deployed commit"

if [[ "$previous_commit" != "$target_commit" ]]; then
  log "Updating $previous_commit -> $target_commit"
  git merge --ff-only "$target_commit"
else
  log "Source is already at $target_commit"
fi

release_tag="$target_commit"
rollback_tag="rollback-${previous_commit}"
migration_image="horseroster-migrate:${release_tag}"
export APP_IMAGE_TAG="$release_tag"

current_image_id="$(docker inspect --format '{{.Image}}' buymyhorse-app-1 2>/dev/null || true)"
if [[ -n "$current_image_id" ]]; then
  docker image tag "$current_image_id" "horseroster:$rollback_tag"
  log "Retained current application image as horseroster:$rollback_tag"
fi

log "Building release image $release_tag"
docker compose --env-file "$env_file" build app

public_asset_url="$(sed -n 's/^NEXT_PUBLIC_PUBLIC_ASSET_BASE_URL=//p' "$env_file" | tail -1)"
log "Building migration runner"
docker build \
  --target builder \
  --build-arg "NEXT_PUBLIC_PUBLIC_ASSET_BASE_URL=$public_asset_url" \
  --tag "$migration_image" \
  .

mkdir -p "$backup_dir"
backup_name="horseroster-$(date -u +%Y%m%dT%H%M%SZ)-${previous_commit:0:12}.dump"
backup_file="$backup_dir/$backup_name"

log "Creating PostgreSQL backup: $backup_file"
docker run --rm \
  --network host \
  --env-file "$env_file" \
  --volume "$backup_dir:/backups" \
  "$postgres_image" \
  sh -ceu '
    test -n "${DATABASE_URL:-}" || {
      echo "DATABASE_URL is required" >&2
      exit 1
    }
    backup_url="$(printf "%s" "$DATABASE_URL" | sed -E '\''
      s/([?&])schema=[^&]*&?/\1/;
      s/([?&])connection_limit=[^&]*&?/\1/;
      s/([?&])pool_timeout=[^&]*&?/\1/;
      s/([?&])pgbouncer=[^&]*&?/\1/;
      s/[?&]$//
    '\'')"
    pg_dump \
      --format=custom \
      --no-owner \
      --no-privileges \
      --file="/backups/$1" \
      "$backup_url"
  ' -- "$backup_name"

[[ -s "$backup_file" ]] || fail "Database backup is empty: $backup_file"
docker run --rm \
  --volume "$backup_dir:/backups:ro" \
  "$postgres_image" \
  pg_restore --list "/backups/$backup_name" >/dev/null
log "Database backup verified"

if [[ -f scripts/stage1-description-preflight.ts ]]; then
  log "Running production description preflight"
  docker run --rm \
    --network host \
    --env-file "$env_file" \
    "$migration_image" \
    npx tsx scripts/stage1-description-preflight.ts
fi

log "Applying reviewed Prisma migrations"
docker run --rm \
  --network host \
  --env-file "$env_file" \
  "$migration_image" \
  npx prisma migrate deploy

log "Starting the verified release image"
docker compose --env-file "$env_file" up -d --no-build app caddy

log "Waiting for $healthcheck_url"
healthy=false
for attempt in {1..12}; do
  if curl --fail --silent --show-error --location --max-time 10 "$healthcheck_url" >/dev/null; then
    healthy=true
    break
  fi
  log "Health check attempt $attempt/12 failed"
  sleep 5
done

if [[ "$healthy" != true ]]; then
  log "Health check failed; restoring the previous application image"
  export APP_IMAGE_TAG="$rollback_tag"
  docker compose --env-file "$env_file" up -d --no-build app caddy || true
  fail "Release failed its health check and the previous image was requested"
fi

docker image rm "$migration_image" >/dev/null 2>&1 || true

log "Deployment complete"
log "Commit: $target_commit"
log "Database backup: $backup_file"
log "Rollback image: horseroster:$rollback_tag"
