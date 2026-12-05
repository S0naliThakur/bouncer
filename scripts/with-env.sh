#!/usr/bin/env bash
# Runs a command with the repository's .env loaded (local development only; .env is git-ignored).
# Usage: scripts/with-env.sh forge script ... --rpc-url "$SEPOLIA_RPC_URL"
#   Variables can be referenced inside the command as $NAME when it is passed through `bash -c`:
#   scripts/with-env.sh bash -c 'cast balance $OWNER_ADDRESS --rpc-url $SEPOLIA_RPC_URL'
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ ! -f "$root/.env" ]]; then
  echo "with-env: $root/.env not found" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
. "$root/.env"
set +a
exec "$@"
