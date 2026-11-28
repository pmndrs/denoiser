#!/bin/bash
# P3-DR byte checks of the prune commits: the same short replays for each arm (a frozen copy of packages/denoiser-realtime/src),
# outputs under $BC/outputs/<capture>/<tag>-<arm>; compare with bytecmp.mjs. Run the whole thing under the GPU lock:
#   tools/gpu-lock.sh "P3-DR bytecheck" timeout 600 docs/research/rt-denoiser/results/data/d/p3/bytecheck.sh base:<src-root> p1:<src-root> ...
# <src-root> holds packages/denoiser-realtime/src (git archive <commit> packages/denoiser-realtime/src | tar -x -C <src-root>).
# $BC/captures must hold links to the captures below. Queries: the package defaults (svgf-auto joint, occlusion-svgf-auto
# AO + SO), the new diffuse default made explicit (stabilize) with antiLagRobust on (its gradient path), and the SH payload.
set -u
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
BC=${BC:-C:/dev/sprint-work/p3-dr/bc}
EXTRA=${EXTRA:-}   # appended to every query (e.g. the new defaults made explicit, for an old src); QONLY="g3 g4" limits the tags
Q=(
 "g3|capture=golden-G3-orbit&denoiser=svgf-auto&frames=10&timestamps=0"
 "g3s|capture=golden-G3-orbit&denoiser=svgf-auto&frames=10&timestamps=0&d.stabilize=1&d.stabilizeAlpha=0.15&d.stabilizeClip=0.75&antiLagRobust=1"
 "g3o|capture=golden-G3-orbit&denoiser=occlusion-svgf-auto&signals=ao,so&frames=10&timestamps=0"
 "g4|capture=golden-G4-pan-light-on&denoiser=svgf-auto&frames=8&timestamps=0"
 "g5|capture=golden-G5-turntable&denoiser=svgf-auto&frames=8&timestamps=0"
 "bsh|capture=v1-bumpy&denoiser=svgf-sh-auto&frames=6&timestamps=0"
)
for arm in "$@"; do
  name=${arm%%:*}; src=${arm#*:}
  args=()
  for x in "${Q[@]}"; do tag=${x%%|*}; q=${x#*|}; [ -n "${QONLY:-}" ] && [[ " $QONLY " != *" $tag "* ]] && continue; args+=("mode=replay&$q$EXTRA&output=$tag-$name"); done
  echo "== $name ($src)"
  cd $REPO && RT_REALTIME_SRC="$src/packages/denoiser-realtime/src" RT_CAPTURE_DIR="$BC" BASE=http://127.0.0.1:5305/ \
    node examples/realtime-denoiser/run-headless.mjs --serve "${args[@]}" | grep -E '"ready":(true|false)' | cut -c1-160
done
