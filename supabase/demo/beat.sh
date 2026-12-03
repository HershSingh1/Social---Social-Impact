#!/usr/bin/env bash
# Runs one off-camera step of the demo for Jordan and Sam. See README.md for the order.
#   beat.sh people | catalog | reset
#   beat.sh join ABC234          the code on Maya's screen
#   beat.sh vote [jordan|sam]    both when no name is given
#   beat.sh rsvp [jordan|sam]
#   beat.sh reconfirm
# Add --remote to run against the linked Supabase project instead of the local database.
set -euo pipefail
dir="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$dir/../.." && pwd)"

target=()
args=()
for arg in "$@"; do
  if [[ $arg == --remote ]]; then target=(--remote --yes); else args+=("$arg"); fi
done
step="${args[0]:-}"
value="${args[1]:-}"
code=""
who=""

case "$step" in
  people|catalog|reset|reconfirm) ;;
  join)
    value="$(printf '%s' "$value" | tr '[:lower:]' '[:upper:]')"
    if [[ ! $value =~ ^[A-HJ-NP-Z2-9]{6}$ ]]; then echo "Give the 6-character code on Maya's screen: beat.sh join ABC234" >&2; exit 2; fi
    code="$value" ;;
  vote|rsvp)
    case "$value" in ''|jordan|sam) ;; *) echo "Name jordan or sam, or leave it out for both." >&2; exit 2 ;; esac
    who="$value" ;;
  *) sed -n '2,8p' "$0" >&2; exit 2 ;;
esac

# Set both every time: a pooled connection can keep a value from an earlier beat.
settings="select set_config('demo.code', '$code', false), set_config('demo.who', '$who', false);"
# Passed as a file: the CLI reads SQL that starts with a -- comment as a flag.
file="$(mktemp -t sidequest-beat)"
trap 'rm -f "$file"' EXIT
if [[ $step == catalog ]]; then cat "$dir/catalog.sql" > "$file"
else { cat "$dir/prelude.sql"; echo "$settings"; cat "$dir/$step.sql"; } > "$file"; fi
supabase --workdir "$root" db query ${target[@]+"${target[@]}"} -f "$file"
