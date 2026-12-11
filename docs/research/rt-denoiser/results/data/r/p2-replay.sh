#!/bin/bash
# Track R phase 2: short replays for byte checks (Git Bash, Windows). Run it under the GPU lock:
#   tools/gpu-lock.sh "R <task>" timeout 600 docs/research/rt-denoiser/results/data/r/p2-replay.sh <frames> <capture,...> <arm> [<arm> ...]
#   arm = <output>=<denoiser>[;<signals>][;<extra query>]   e.g.  'base=svgf-auto;specular'  'm8=svgf-auto;specular;specularMirrorHistory=8'
# RT_CAPTURE_DIR (default C:/dev/sprint-work/r) holds captures/ (junctions to the read-only captures) and outputs/.
# Starts the test bed's Vite on port 5303 (track R's port) for the batch. Then compare with p2-cmp.sh.
set -u
REPO=$(cd "$(dirname "$0")/../../../../../.." && pwd)
export RT_CAPTURE_DIR=${RT_CAPTURE_DIR:-C:/dev/sprint-work/r}
export BASE=${BASE:-http://127.0.0.1:5303/}
frames=$1; shift
IFS=, read -ra caps <<< "$1"; shift
runs=()
for c in "${caps[@]}"; do
  for arm in "$@"; do
    name=${arm%%=*}; rest=${arm#*=}
    IFS=';' read -ra parts <<< "$rest"
    den=${parts[0]}; sig=${parts[1]:-}; extra=${parts[2]:-}
    rm -rf "$RT_CAPTURE_DIR/outputs/$c/$name"
    runs+=("mode=replay&capture=$c&denoiser=$den&output=$name&frames=$frames${sig:+&signals=$sig}${extra:+&$extra}")
  done
done
node "$REPO/examples/realtime-denoiser/run-headless.mjs" --serve "${runs[@]}" > "$RT_CAPTURE_DIR/last-replay.json" 2> "$RT_CAPTURE_DIR/last-replay.err"
echo "exit $?"
for c in "${caps[@]}"; do
  for arm in "$@"; do
    name=${arm%%=*}
    d="$RT_CAPTURE_DIR/outputs/$c/$name"
    [ -f "$d/run.json" ] && echo "ok $c $name $(ls "$d" | grep -c frame)" || echo "FAIL $c $name"
  done
done
grep -o '"adapter[^}]*' "$RT_CAPTURE_DIR/last-replay.json" | sort -u | head -3
