#!/usr/bin/env bash
# `cli-dev audit` needs the other CLIs' command trees: this audits the built CLI beside the latest published ones of
# cli-base's "all" parity group, and fails only on a new finding that names this CLI.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
command=$(node --input-type=module -e "import('$root/dist/identity.js').then((m) => console.log(m.IDENTITY.command))")
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
# Read before HOME moves, so the install reuses the owner's npm cache instead of downloading every CLI again.
npm_cache=$(npm config get cache)
# A CLI that starts may move the store under HOME; every CLI run here gets a throwaway one.
# Moved folders do not hide the keyring: it is reached over D-Bus.
export HOME="$scratch/home" MESSAGING_STORE="$scratch/store" WIRECAT_STATE_DIR="$scratch/state"
export DBUS_SESSION_BUS_ADDRESS=disabled:
mkdir -p "$HOME"
npm install -g --prefix "$scratch/prefix" --cache "$npm_cache" --fetch-retries 6 --fetch-retry-mintimeout 20000 \
  --fetch-retry-maxtimeout 120000 --maxsockets 4 --ignore-scripts --no-audit --no-fund --loglevel error \
  @wirecat/tg-cli @wirecat/max-cli @wirecat/whatsapp-cli @wirecat/wirecat @wirecat/drive-cli @wirecat/zoom-cli \
  @wirecat/gcal-cli
bin="$scratch/prefix/bin"
others=()
# A groups file replaces cli-base's PARITY_GROUPS. The template keeps one because it is in no group of cli-base's.
[ -f "$root/config/parity-groups.json" ] && others+=(--groups "$root/config/parity-groups.json")
for cli in tg max wa wcat-wirecat drive zm gcal; do
  [ "$cli" = "$command" ] || others+=(--cli "$bin/$cli")
done
# This CLI's entity schemas and error reasons, from its own `commands info`, so same-entity-schema and
# same-error-reason measure it. shared-command-contract needs `--complete`, which wants cli-core's doctor contract.
node "$root/dist/bin/$command.js" commands info --json >"$scratch/info.json"
node -e 'const info = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
require("fs").writeFileSync(process.argv[2], JSON.stringify(info.schemas))
require("fs").writeFileSync(process.argv[3], JSON.stringify(info.reasons))' \
  "$scratch/info.json" "$scratch/schemas.json" "$scratch/reasons.json"
"$root/node_modules/.bin/cli-dev" audit --cli "$root/dist/bin/$command.js" "${others[@]}" --for "$command" \
  --lint "$command=$root/lint" --differences "$root/config/audit-differences.json" \
  --schemas "$command=$scratch/schemas.json" --reasons "$command=$scratch/reasons.json" \
  >"$scratch/scorecard.txt" || { cat "$scratch/scorecard.txt"; exit 1; }
awk -v cli="$command" 'NR == 1 || $1 == cli' "$scratch/scorecard.txt"
grep -q "^$command  *total " "$scratch/scorecard.txt" || { echo "audit: no scorecard row for $command" >&2; exit 1; }
