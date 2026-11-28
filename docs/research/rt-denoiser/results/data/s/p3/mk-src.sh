#!/bin/bash
# Frozen package src for replays: HEAD's packages/denoiser-realtime/src (+ the working tree's two Track S files with --wt).
#   mk-src.sh <name> [--wt]
set -eu
W=$(cygpath -u "${P3_WORK:-C:/dev/sprint-work/s3}")
D=$W/src-$1
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
rm -rf "$D"; mkdir -p "$D"
git -C "$REPO" archive HEAD packages/denoiser-realtime/src | tar -x -C "$D"
if [ "${2:-}" = --wt ]; then
  cp "$REPO/packages/denoiser-realtime/src/shadow.ts" "$D/packages/denoiser-realtime/src/shadow.ts"
  cp "$REPO/packages/denoiser-realtime/src/shaders/shadow.ts" "$D/packages/denoiser-realtime/src/shaders/shadow.ts"
fi
cygpath -w "$D/packages/denoiser-realtime/src"
