#!/bin/bash
# Cost bench (phase 3 copy of p2/bench.sh) under the GPU lock: starts the test bed's Vite server on :5304 with a frozen denoiser-realtime src, runs
# bench-win.mjs, stops the server.   bench.sh <frozen src dir> <rounds> <n> <out.jsonl>
set -u
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
export RT_REALTIME_SRC="$1" RT_NO_HMR=1 BASE=http://127.0.0.1:5304/
if curl -s -o /dev/null "$BASE"; then echo "port 5304 busy"; exit 1; fi
echo "headless chrome processes: check by hand (tasklist)"
cd "$REPO"
node node_modules/vite/bin/vite.js examples/realtime-denoiser --port 5304 --strictPort --host 127.0.0.1 > /c/dev/sprint-work/s3/vite-tb.log 2>&1 &
VPID=$!
trap 'kill $VPID 2>/dev/null' EXIT
for i in $(seq 1 120); do curl -s -o /dev/null "$BASE" && break; sleep 0.5; done
node docs/research/rt-denoiser/results/data/s/p3/bench-win.mjs "$2" "$3" "$4"
