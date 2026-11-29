#!/usr/bin/env bash
# Picture checks: renders the real screens and saves phone and desktop PNGs, plus contact sheets.
#   bash apps/web/scripts/snap/run.sh <outdir> [filter]   (filter: a regex on "phone-library", "desktop-fold-crane-05", ...)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
web="$(cd "$here/../.." && pwd)"
root="$(cd "$web/../.." && pwd)"
if [ $# -lt 1 ]; then echo "usage: run.sh <outdir> [name filter, a regex on viewport-name]" >&2; exit 2; fi
out="$(mkdir -p "$1" && cd "$1" && pwd)"
tsx="$(ls -d "$root"/node_modules/.pnpm/tsx@*/node_modules/tsx/dist/cli.mjs | head -n 1)"
(cd "$web" && node "$tsx" "$here/render.tsx" "$out")
python3 "$here/snap.py" "$out" "${2:-}"
echo "Pictures in $out (phone/, desktop/, sheets/)"
