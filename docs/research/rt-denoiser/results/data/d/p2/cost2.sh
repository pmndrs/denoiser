#!/bin/bash
# interleaved arms: cost2.sh <rounds> <arm:src>...
R=$1; shift
for k in $(seq 0 $((R-1))); do
  for a in "$@"; do arm=${a%%:*}; src=${a#*:}
    /c/dev/sprint-work/d/scripts/replay.sh "$arm" "$src" "c-svgf-auto-ts-r$k|capture=synthetic-plane-1080p&denoiser=svgf-auto" "c-svgf-auto-nts-r$k|capture=synthetic-plane-1080p&denoiser=svgf-auto&timestamps=0" > /dev/null 2>&1 || echo "fail $arm r$k"
  done
done
