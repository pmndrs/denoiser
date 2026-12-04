#!/bin/bash
# Track S phase 3 replays (scratch C:\dev\sprint-work\s3, deleted at the end). Run under tools/gpu-lock.sh.
#   replay.sh <frozen src dir> <capture> <frames> <output>:<query> ...
# Scratch folder: $P3_WORK (default C:/dev/sprint-work/s3; the review fixes used C:/dev/sprint-work/fixs).
# rt-capture dev server on :5304 with RT_CAPTURE_DIR = the scratch folder (captures/ are junctions to the read-only
# captures, outputs/ is local) and RT_REALTIME_SRC = a frozen copy of the package src (mk-src.sh).
set -u
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
SRC=$1; CAP=$2; FR=$3; shift 3
runs=()
for r in "$@"; do out=${r%%:*}; q=${r#*:}; runs+=("capture=$CAP&frames=$FR&output=$out&warm=0&$q"); done
cd "$REPO"
export RT_CAPTURE_DIR=$(cygpath -w "${P3_WORK:-C:/dev/sprint-work/s3}")
export RT_REALTIME_SRC="$SRC"
export RT_NO_HMR=1
export BASE=http://127.0.0.1:5304/
if curl -s -o /dev/null "$BASE"; then echo "port 5304 busy: stop that server first"; exit 1; fi
node node_modules/vite/bin/vite.js tools/rt-capture --port 5304 --strictPort --host 127.0.0.1 > "$(cygpath -u "$RT_CAPTURE_DIR")/vite.log" 2>&1 &
VPID=$!
trap 'kill $VPID 2>/dev/null' EXIT
for i in $(seq 1 120); do curl -s -o /dev/null "$BASE" && break; sleep 0.5; done
node docs/research/rt-denoiser/results/data/s/p2/adapter.mjs
node tools/rt-capture/run-headless.mjs "${runs[@]}" 2>&1 | grep -v '^\s*$' | cut -c1-400
