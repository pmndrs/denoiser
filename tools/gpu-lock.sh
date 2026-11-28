#!/bin/bash
# Fair (first-in, first-out) GPU lock for heavy runs (TASKS rule 11). Works in Git Bash on Windows too: /tmp there is %TEMP%,
# the directory tools/scorecard/lib/gpu-lock.mjs uses for its default lock, so both exclude each other.
#
#   tools/gpu-lock.sh "<agent> <task>" <command> [args...]
#
# Takes a ticket in $RT_GPU_QUEUE, waits until it is the oldest live ticket and the lock
# ($RT_GPU_LOCK, a directory) is free, runs the command, then releases. Same lock directory as the
# inline rule-11 loop, so old and new callers exclude each other. Keep each call to one batch
# (≤ 15 min); call it again for the next batch so others get a turn.
set -u
LOCK=${RT_GPU_LOCK:-/tmp/rt-gpu.lock}
QUEUE=${RT_GPU_QUEUE:-/tmp/rt-gpu.queue}
WHO=${1:?usage: gpu-lock.sh "<agent> <task>" <command> [args...]}
shift
mkdir -p "$QUEUE"
TICKET="$QUEUE/$(date +%s%N 2>/dev/null || date +%s)000-$$"
echo "$WHO" > "$TICKET"
cleanup() { rm -f "$TICKET"; if [ "$(cat "$LOCK/owner" 2>/dev/null)" = "$WHO pid $$" ]; then rm -rf "$LOCK"; fi; }
trap cleanup EXIT
trap 'exit 143' INT TERM   # exit (runs cleanup); a bare cleanup trap would keep looping without a ticket
while :; do
  # Drop tickets whose process is gone (the pid is the suffix after the last '-').
  for t in "$QUEUE"/*; do
    [ -e "$t" ] || continue
    pid=${t##*-}
    kill -0 "$pid" 2>/dev/null || rm -f "$t"
  done
  oldest=$(ls "$QUEUE" | sort | head -1)
  if [ "$QUEUE/$oldest" = "$TICKET" ] && mkdir "$LOCK" 2>/dev/null; then
    echo "$WHO pid $$" > "$LOCK/owner"
    break
  fi
  sleep 5
done
# the command holds the lock: tools/scorecard (and anything else that takes the lock itself) must not try again
export SCORECARD_LOCK_HELD=1
"$@" &
child=$!
trap 'kill $child 2>/dev/null; exit 143' INT TERM   # killing the lock holder stops its command too
wait $child
status=$?
exit $status
