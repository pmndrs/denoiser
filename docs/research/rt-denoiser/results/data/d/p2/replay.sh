#!/bin/bash
# usage: replay.sh <arm> <src-root or "work"> <query>...   (queries without output=; output becomes <tag>-<arm>)
# each query: "<tag>|<query string>"
set -u
ARM=$1; SRC=$2; shift 2
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
export RT_CAPTURE_DIR='C:\dev\sprint-work\d'
export RT_NO_HMR=1
export BASE=http://127.0.0.1:5305/
if [ "$SRC" != "work" ]; then export RT_REALTIME_SRC="$SRC/packages/denoiser-realtime/src"; else unset RT_REALTIME_SRC; fi
Q=()
for x in "$@"; do tag=${x%%|*}; q=${x#*|}; Q+=("$q&output=$tag-$ARM"); done
cd $REPO && node tools/rt-capture/run-headless.mjs --serve --json="/c/dev/sprint-work/d/run-$ARM.json" "${Q[@]}"
