#!/bin/bash
# Predates the 2026-11-29 SVGF option prune (tracks/d.md "Removed in phase 3"), removed settings: antiLagVersion, feedback; replays now stop with an error on them.
# byte-identity query set; usage: byteset.sh <arm> <src-root>
D=/c/dev/sprint-work/d/scripts
exec $D/replay.sh "$1" "$2" \
 "s-auto|capture=std540-orbit&denoiser=svgf-auto&frames=12&timestamps=0" \
 "s-plain|capture=std540-orbit&denoiser=svgf&frames=12&timestamps=0" \
 "s-ts|capture=std540-orbit&denoiser=svgf-auto&frames=8" \
 "s-diff|capture=std540-orbit&denoiser=svgf-auto&signals=diffuse&frames=8&timestamps=0" \
 "s-v1fb|capture=std540-orbit&denoiser=svgf-auto&antiLagVersion=1&feedback=1&frames=8&timestamps=0" \
 "s-stab|capture=std540-orbit&denoiser=svgf-auto&stabilize=1&frames=8&timestamps=0" \
 "s-grad|capture=std540-orbit&denoiser=svgf-auto&antiLagChroma=0&antiLagGain=2&frames=8&timestamps=0" \
 "gl-refl|capture=std540-glossy&denoiser=svgf-auto&reflectionReprojection=dual&reflectionHitTest=1&frames=8&timestamps=0" \
 "g3-auto|capture=golden-G3-orbit&denoiser=svgf-auto&frames=10&timestamps=0" \
 "g3-occ|capture=golden-G3-orbit&denoiser=occlusion-svgf-auto&signals=ao,so&frames=10&timestamps=0" \
 "g3-occ1|capture=golden-G3-orbit&denoiser=occlusion-svgf-auto&signals=ao&frames=6&timestamps=0" \
 "b-sh|capture=v1-bumpy&denoiser=svgf-sh-auto&frames=6&timestamps=0" \
 "b-hn|capture=v1-bumpy&denoiser=svgf-auto&historyNormal=geometric&frames=6&timestamps=0"
