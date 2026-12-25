#!/bin/bash
# Denoiser shoot-out, OIDN 3 rows: the final colour of one pt capture through our real-time filters, OIDN 2 and the
# OIDN 3 alpha port (spatial and temporal), scored like docs/research/rt-denoiser/results/SHOOTOUT-2026-11-29.md.
#
#   tools/scorecard/shootout-oidn3.sh <capture> [work dir] [captures dir]
#   e.g. tools/scorecard/shootout-oidn3.sh pt-cornell-orbit C:/dev/sprint-work/oidn3 C:/dev/pt-shootout/captures
#
# 1. replays the capture's diffuse and specular through accumulate-32, SVGF, ours (A-SVGF, package defaults) and recurrent
# 2. builds the beauty capture (diffuse * albedo + specular * f0 + emission) and each row's beauty output
# 3. replays OIDN 2 (fast and balanced, albedo + normal) and OIDN 3 (spatial, temporal) on the beauty capture
# 4. scores everything: <work>/out/<capture>-beauty/latest.{json,md}
# (step 1 and 3 need the GPU)
# Each GPU step takes the GPU lock on its own and is capped at 10 minutes. GPU ms: <work>/work/gpu-ms-<capture>[-beauty].json.
set -eu
CAP=${1:?usage: shootout-oidn3.sh <capture> [work dir] [captures dir]}
ROOT=${2:-C:/dev/sprint-work/oidn3}
CAPS=${3:-C:/dev/pt-shootout/captures}
HERE=$(cd "$(dirname "$0")" && pwd)
W=$ROOT/work
mkdir -p "$W"

if [ ! -f "$W/gpu-ms-$CAP.json" ]; then   # delete that file to replay again
  "$HERE/../gpu-lock.sh" "oidn3 shootout replay $CAP" timeout 600 node "$HERE/shootout-replay.mjs" \
    --captures "$CAPS" --capture "$CAP" --work "$W" --rows accumulate,svgf,asvgf-final,recurrent
fi

node "$HERE/shootout-beauty.mjs" --capture "$CAPS/$CAP" --work "$W" \
  --pairs "accumulate=accumulate-32/accumulate-32,svgf=svgf/svgf,asvgf-final=asvgf-final--svgf-auto/asvgf-final--svgf-auto,recurrent=recurrent-diffuse/recurrent-specular" \
  --extra oidn2,oidn2-base,oidn3-spatial,oidn3-temporal

# OIDN runs on the replay page of tools/rt-capture (the only page that registers the offline OIDN entries)
Q="capture=$CAP-beauty&signals=diffuse"
RT_CAPTURE_DIR="$W" "$HERE/../gpu-lock.sh" "oidn3 shootout oidn $CAP" timeout 600 node "$HERE/../rt-capture/run-headless.mjs" --serve \
  "$Q&denoiser=oidn-default&oidn.aux=albedo&output=oidn2" \
  "$Q&denoiser=oidn-balanced&oidn.aux=albedo&output=oidn2-base" \
  "$Q&denoiser=oidn3-spatial&output=oidn3-spatial" \
  "$Q&denoiser=oidn3-temporal&output=oidn3-temporal" \
  "--json=$W/oidn-$CAP.json"
node -e "
const fs = require('fs');
const runs = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
const out = {};
for (const r of [].concat(runs.runs ?? runs)) { const x = r.results ?? r; if (x.outputDir) out[x.outputDir.split('/').pop()] = { gpuMs: x.medianGpuTotalMs ?? null, wallMs: x.medianWallMs ?? null, frames: x.frames }; }
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(out);
" "$W/oidn-$CAP.json" "$W/gpu-ms-$CAP-beauty.json"

node "$HERE/run.mjs" --scenes-file "$W/beauty-scenes.json" --rows-file "$W/beauty-rows.json" --skip-replay \
  --work "$W" --out "$ROOT/out/$CAP-beauty" --keep
