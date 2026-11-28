#!/bin/bash
D=/c/dev/sprint-work/d/scripts
exec $D/replay.sh "$1" "$2" \
 "s-auto|capture=std540-orbit&denoiser=svgf-auto&frames=12&timestamps=0" \
 "g3-auto|capture=golden-G3-orbit&denoiser=svgf-auto&frames=10&timestamps=0" \
 "g3-occ|capture=golden-G3-orbit&denoiser=occlusion-svgf-auto&signals=ao,so&frames=10&timestamps=0" \
 "s-stab|capture=std540-orbit&denoiser=svgf-auto&stabilize=1&frames=8&timestamps=0" \
 "o-rob|capture=std540-orbit&denoiser=svgf-auto&antiLagRobust=1&frames=12" \
 "o-rob-s|capture=std540-orbit&denoiser=svgf-auto&antiLagRobust=1&s.antiLagTemporalNoise=1&s.antiLagPersistence=0.5&frames=8" \
 "o-stabg|capture=std540-orbit&denoiser=svgf-auto&stabilize=1&stabilizeAntiLagGain=3&frames=8" \
 "o-occ|capture=golden-G3-orbit&denoiser=occlusion-svgf-auto&signals=ao,so&stabilize=1&antiLagRobust=1&frames=8"
