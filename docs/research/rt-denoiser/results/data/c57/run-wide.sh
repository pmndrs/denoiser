#!/bin/bash
# run57.sh <capture>: replay the clamp arms, upscale them (auto-exposure off), all on the GPU under the lock
set -u
CAP=$1; W=C:/dev/sprint-work/jb; CAPS=C:/dev/pt-shootout/captures
cd /c/Users/denni/Documents/GitHub/pmndrs/denoiser/den-fixes
Q="signals=diffuse"; D="denoiser=svgf-auto"
A=(); for a in "cw-now:" "cw-off:&fireflyClamp=0" "cw-w4:&fireflyClampWide=4" "cw-w8:&fireflyClampWide=8" "cw-w8all:&fireflyClampWide=8&fireflyClampWideAge=0"; do A+=(--query "$D${a#*:}&output=${a%%:*}&$Q"); done
bash tools/gpu-lock.sh "den-fixes #57 replay $CAP" timeout 600 node tools/scorecard/shootout-replay.mjs --captures $CAPS --capture $CAP --work $W --signals diffuse --rows none "${A[@]}" 2>&1 | grep -v "^\s*$" | cut -c1-220 | tail -9
EXP=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$W/outputs/$CAP/up-ref/up.json')).exposure)")
U=(); for a in cw-now cw-off cw-w4 cw-w8 cw-w8all; do U+=("mode=upscale&capture=$CAP&input=output:$CAP/$a&output=up-ae0-$a&exposure=$EXP&autoExposure=false"); done
RT_CAPTURE_DIR=$W RT_UPSCALER_DIR=C:/Users/denni/Documents/GitHub/pmndrs/denoiser/pt-sprint/bench/node_modules/@pmndrs/upscaler RT_NO_HMR=1 BASE=http://127.0.0.1:5231/ bash tools/gpu-lock.sh "den-fixes #57 upscale $CAP" timeout 600 node tools/rt-capture/run-headless.mjs --serve "${U[@]}" 2>&1 | grep -E "^\{|ERROR|FAILED|GPU error|rror" | cut -c1-220
