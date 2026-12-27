#!/bin/sh
# First-run Docker setup. Choose --image for the public release or --source to build this checkout.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$root"
mode=${1:---source}
case "$mode" in
  --source|--image) ;;
  *) echo "Usage: $0 [--source|--image]" >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo "Expected at most one argument" >&2; exit 2; }
docker compose version >/dev/null
env_file=deploy/standalone/.env
if [ ! -e "$env_file" ]; then
  umask 077
  access=$(openssl rand -hex 16)
  secret=$(openssl rand -hex 32)
  sed -e "s/^STORAGE_ACCESS_KEY=.*/STORAGE_ACCESS_KEY=$access/" \
      -e "s/^STORAGE_SECRET_KEY=.*/STORAGE_SECRET_KEY=$secret/" \
      deploy/standalone/.env.example > "$env_file"
fi
if [ "$mode" = --source ]; then
  docker compose --env-file "$env_file" -f deploy/standalone/compose.yaml \
    -f deploy/standalone/compose.build.yaml up -d --build
else
  docker compose --env-file "$env_file" -f deploy/standalone/compose.yaml up -d --pull always
fi
docker compose --env-file "$env_file" -f deploy/standalone/compose.yaml ps
echo "Open the BETTER_AUTH_URL in $env_file (default http://localhost:3001)."
