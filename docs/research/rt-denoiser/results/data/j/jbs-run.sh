#!/bin/bash
# Jitter bench, stages for the viewer (issue #51): where in the chain does a flicker come from? For one capture, writes next to the up-<arm>
# folders of jbu-run.sh:
#   in-noisy        the noisy frame x albedo (what the denoiser gets), render pixels
#   den-<arm>       the arm's output x albedo: exactly what the upscaler receives, render pixels, no filtering
#   sig-<arm>       the arm's output alone (demodulated: the signal the denoiser filters)
#   up-ours-noshade / -nolock / -nosharp / -plain   ours through the upscaler with detectShadingChanges, lockThinFeatures, sharpening, or all off
#   dbg-<arm>-shading / -locks / -disocc / -age     the upscaler's debug pictures for that arm
#   jbs-run.sh <capture>      (needs jbu-run.sh run first: it makes the junctions and up-ref, whose exposure is reused)
set -u
CAP=$1
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
WORK=C:/dev/sprint-work/jb
UPSCALER=${RT_UPSCALER_DIR:-C:/Users/denni/Documents/GitHub/pmndrs/denoiser/pt-sprint/bench/node_modules/@pmndrs/upscaler}
cd "$REPO"
CG=${CAP}-cguides
EXP=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$WORK/outputs/$CAP/up-ref/up.json','utf8')).exposure)")
B="mode=upscale&capture=$CAP"
OURS="input=output:$CAP/asvgf-final--svgf-auto"
Q=("$B&input=capture:$CAP:diffuse&output=in-noisy&stage=render&exposure=$EXP")
for a in ours=asvgf-final--svgf-auto def=def jg=jg ff=ff jgff=jgff jgfn=jgfn jh=jh notest=notest recurrent=recurrent-diffuse RELAX=nrd-relax REBLUR=nrd-reblur; do
  Q+=("$B&input=output:$CAP/${a#*=}&output=den-${a%%=*}&stage=render&exposure=$EXP")
  Q+=("$B&input=output:$CAP/${a#*=}&output=sig-${a%%=*}&stage=render&remodulate=0&exposure=$EXP")
done
[ -d "$WORK/outputs/$CG/asvgf-final--svgf-auto" ] && Q+=("$B&guides=$CG&input=output:$CG/asvgf-final--svgf-auto&output=den-cguides&stage=render&exposure=$EXP")
Q+=("$B&$OURS&output=up-ours-noshade&detectShadingChanges=false&exposure=$EXP")
Q+=("$B&$OURS&output=up-ours-nolock&lockThinFeatures=false&exposure=$EXP")
Q+=("$B&$OURS&output=up-ours-nosharp&sharpness=0&exposure=$EXP")
Q+=("$B&$OURS&output=up-ours-plain&detectShadingChanges=false&lockThinFeatures=false&sharpness=0&exposure=$EXP")
for a in ours=asvgf-final--svgf-auto RELAX=nrd-relax REBLUR=nrd-reblur; do
  for d in shading=7 locks=5 disocc=2 age=4; do Q+=("$B&input=output:$CAP/${a#*=}&output=dbg-${a%%=*}-${d%%=*}&debugView=${d#*=}&exposure=1"); done
done
RT_CAPTURE_DIR=$WORK RT_UPSCALER_DIR=$UPSCALER RT_NO_HMR=1 BASE=http://127.0.0.1:5231/ tools/gpu-lock.sh "JBS stages $CAP" timeout 600 \
  node tools/rt-capture/run-headless.mjs --serve "${Q[@]}" 2>&1 | grep -E "^\{|ERROR|FAILED|GPU error" | cut -c1-150
