#!/bin/bash
# Byte compare two output folders of one capture: cmp.sh <capture> <a> <b>
O=$(cygpath -u "${P3_WORK:-C:/dev/sprint-work/s3}")/outputs/$1
n=0; same=0
for f in "$O/$2"/frame_*/visibility.f32; do
  g="$O/$3/${f#$O/$2/}"; n=$((n+1)); cmp -s "$f" "$g" && same=$((same+1))
done
echo "$1: $2 vs $3: $same of $n frames byte-identical"
