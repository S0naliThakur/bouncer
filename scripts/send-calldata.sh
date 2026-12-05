#!/usr/bin/env bash
# Sends a {to,data,value} JSON transaction (as produced by the `ens` CLI) from a key named in .env.
# Usage: scripts/with-env.sh scripts/send-calldata.sh <KEY_VAR_NAME> <file.json | ->
# Prints: status and transaction hash. Exits non-zero if the transaction reverted.
set -euo pipefail
key_var="$1"
src="${2:--}"
json="$(cat "$src")"
to="$(python3 -I -c 'import json,sys;print(json.loads(sys.argv[1])["to"])' "$json")"
data="$(python3 -I -c 'import json,sys;print(json.loads(sys.argv[1])["data"])' "$json")"
value="$(python3 -I -c 'import json,sys;print(json.loads(sys.argv[1]).get("value","0") or "0")' "$json")"
out="$(cast send "$to" "$data" --value "$value" --private-key "${!key_var}" --rpc-url "$SEPOLIA_RPC_URL" --json)"
status="$(python3 -I -c 'import json,sys;print(json.loads(sys.argv[1])["status"])' "$out")"
hash="$(python3 -I -c 'import json,sys;print(json.loads(sys.argv[1])["transactionHash"])' "$out")"
echo "$status $hash"
[[ "$status" == "0x1" ]]
