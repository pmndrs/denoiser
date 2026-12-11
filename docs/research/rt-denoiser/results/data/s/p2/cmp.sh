#!/bin/bash
# Byte compare two output folders of the same capture: cmp.sh <a> <b>
O=/c/dev/sprint-work/s/outputs/golden-G2-occluder
n=0; same=0
for f in "$O/$1"/frame_*/visibility.f32; do
  g="$O/$2/${f#$O/$1/}"; n=$((n+1)); cmp -s "$f" "$g" && same=$((same+1))
done
echo "$1 vs $2: $same of $n frames byte-identical"
