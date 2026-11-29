#!/usr/bin/env bash
# Screen recording of the phone app, from the real screens and the real fold engine:
# library, search, then the crane and the paper plane, each prepared, folded move by move and done.
#   bash apps/web/scripts/snap/video.sh <round-label> <outdir>
# Writes <outdir>/origami-ai-<round-label>.mp4 and -poster.png. Work files go to $VIDEO_WORK (default:
# a temporary folder, removed afterwards unless VIDEO_KEEP=1).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
web="$(cd "$here/../.." && pwd)"
root="$(cd "$web/../.." && pwd)"
if [ $# -lt 2 ]; then echo "usage: video.sh <round-label> <outdir>" >&2; exit 2; fi
label="$1"
out="$(mkdir -p "$2" && cd "$2" && pwd)"
work="${VIDEO_WORK:-$(mktemp -d)}"
mkdir -p "$work"
tsx="$(ls -d "$root"/node_modules/.pnpm/tsx@*/node_modules/tsx/dist/cli.mjs | head -n 1)"
start=$(date +%s)
echo "1/4 screens to HTML"
(cd "$web" && node "$tsx" "$here/video.tsx" pages "$work" "$label")
echo "2/4 screens laid out (WeasyPrint)"
python3 "$here/video.py" chrome "$work"
echo "3/4 the folds played (player.ts)"
(cd "$web" && node "$tsx" "$here/video.tsx" frames "$work")
echo "4/4 frames composited and encoded"
python3 "$here/video.py" encode "$work" "$out/origami-ai-$label.mp4" "$out/origami-ai-$label-poster.png"
if [ -z "${VIDEO_WORK:-}" ] && [ "${VIDEO_KEEP:-0}" != 1 ]; then rm -rf "$work"; fi
echo "Recording in $out/origami-ai-$label.mp4 ($(( $(date +%s) - start )) s)"
