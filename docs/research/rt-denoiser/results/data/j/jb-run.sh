#!/bin/bash
# Jitter bench (issue #51), one capture: our replays, native REBLUR / RELAX (black box, images only), then the scorer.
#   jb-run.sh <capture name>          JB_NO_NATIVE=1 reuses the native outputs, JB_SCORE_ONLY=1 only scores
#   jb-run.sh <capture name>          captures in C:/dev/pt-shootout/captures, scratch in C:/dev/sprint-work/jb
# Two GPU jobs, each under the lock and the 10-minute cap. Native outputs go to C:/dev/pt-shootout/native-outputs
# (nothing is written under C:/dev/nrd-reference).
# Arm `def` = the defaults since 2026-12-01 (fireflyClamp 16, antiLagNoiseFloor 8), replayed on its own:
#   shootout-replay.mjs ... --rows none --query "denoiser=svgf-auto&output=def&signals=diffuse"
# The outputs of every other arm (and `ours` = asvgf-final--svgf-auto) were replayed before that change: `ours` is the old default
# (fireflyClamp 0, antiLagNoiseFloor 2). Replaying them again with this script would move them all to the new defaults.
set -u
CAP=$1
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
CAPS=C:/dev/pt-shootout/captures
WORK=C:/dev/sprint-work/jb
NAT=C:/dev/pt-shootout/native-outputs
cd "$REPO"
Q="signals=diffuse"
if [ "${JB_SCORE_ONLY:-}" != 1 ]; then
tools/gpu-lock.sh "JB replay $CAP" timeout 600 node tools/scorecard/shootout-replay.mjs --captures $CAPS --capture $CAP --work $WORK \
  --signals diffuse --rows svgf,asvgf-final,recurrent \
  --query "denoiser=svgf-auto&antiLag=off&output=nolag&$Q" \
  --query "denoiser=svgf-auto&antiLagRadius=0&antiLagHistoryScale=true&output=pair&$Q" \
  --query "denoiser=svgf-auto&stabilize=false&output=nostab&$Q"   --query "denoiser=svgf-auto&jitterGuides=true&output=jg&$Q"   --query "denoiser=svgf-auto&fireflyClamp=16&output=ff&$Q"   --query "denoiser=svgf-auto&fireflyClamp=16&jitterGuides=true&output=jgff&$Q"   --query "denoiser=svgf-auto&fireflyClamp=16&jitterGuides=true&antiLagNoiseFloor=8&output=jgfn&$Q"   --query "denoiser=svgf-auto&jitterHistory=true&output=jh&$Q"   --query "denoiser=svgf-auto&jitterHistory=true&antiLag=off&output=jh-nolag&$Q"   --query "denoiser=svgf-auto&youngHistoryFeedback=100000&output=feedall&$Q"   --query "denoiser=svgf-auto&planeDistance=1000&normalThreshold=-1&normalTest=center&output=notest&$Q" 2>&1 | grep -v "^\s*$" | cut -c1-200 | tail -12
if [ "${JB_NO_NATIVE:-}" != 1 ]; then
mkdir -p "$(cygpath -u $NAT)"
tools/gpu-lock.sh "JB native $CAP" timeout 600 /c/dev/nrd-reference/harness/_build/Release/nrd-harness.exe \
  --capture "$(cygpath -w $CAPS/$CAP)" --out "$(cygpath -w $NAT)" --denoisers reblur,relax 2>&1 | tail -4 | cut -c1-200
fi
fi
O=$WORK/outputs/$CAP
node tools/rt-capture/jitter-edges.mjs $CAPS/$CAP \
  "raw,ours=$O/asvgf-final--svgf-auto,def=$O/def,nostab=$O/nostab,jg=$O/jg,ff=$O/ff,jgff=$O/jgff,jgfn=$O/jgfn,jh=$O/jh,jh-nolag=$O/jh-nolag,feedall=$O/feedall,notest=$O/notest,nolag=$O/nolag,pair=$O/pair,svgf-paper=$O/svgf,recurrent=$O/recurrent-diffuse,REBLUR=$NAT/$CAP/nrd-reblur,RELAX=$NAT/$CAP/nrd-relax,oracle,ref" \
  --json docs/research/rt-denoiser/results/data/j/jb-$CAP.json | tee docs/research/rt-denoiser/results/data/j/jb-$CAP.md
