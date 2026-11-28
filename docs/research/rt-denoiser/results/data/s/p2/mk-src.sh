#!/bin/bash
# Frozen src for replays: base (HEAD's package src) + the working tree's two Track S files.
#   mk-src.sh <name>
set -eu
D=/c/dev/sprint-work/s/src-$1
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
rm -rf "$D"; mkdir -p "$D"
cp -r /c/dev/sprint-work/s/src-base/packages "$D/"
cp "$REPO/packages/denoiser-realtime/src/shadow.ts" "$D/packages/denoiser-realtime/src/shadow.ts"
cp "$REPO/packages/denoiser-realtime/src/shaders/shadow.ts" "$D/packages/denoiser-realtime/src/shaders/shadow.ts"
echo "C:\\dev\\sprint-work\\s\\src-$1\\packages\\denoiser-realtime\\src"
