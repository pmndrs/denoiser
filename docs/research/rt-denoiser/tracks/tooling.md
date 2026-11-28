# Tooling track (agent T): scorecard on Windows, `--fast`, variant rows

_Overnight sprint, branch `sprint/realtime`, 2026-11-28/29. Tooling only: no filter code, no `packages/**`._

## What is done

| item | state |
|---|---|
| W2 Windows port of `tools/scorecard` | done. Captures default, GPU lock shared with `tools/gpu-lock.sh`, headless-Chrome detection, Chrome discovery, junction links, adapter check. |
| T1 `--fast` | done. 4 golden scenes (G2 occluder, G3 orbit, G4 pan + light on, G5 turntable), first 48 of 64 frames, rows raw / ours / ffx + native NRD from its output images, five numbers. **6.7 min** wall (lock wait not counted). G1 is a live bench scene with no capture, so it is not in it. |
| Variant rows | done. `--variant "name:key=val&key=val"`, `--rows-file`, `--rows`. |
| Baseline | `docs/research/rt-denoiser/scorecard/baseline-2026-11-28.{json,md}` (copy of `latest.*` from the first real `--fast` run). |
| T2 (lag on G1 without a resolver), T3 (calm clips from 128-frame captures) | **not started.** Both live in the review bench / G1 bench files (`examples/three-temporal/src/review/calibration*`, `.../golden/**`) and needed the baseline first. |

## Commands

```sh
# the baseline / any fast run (writes docs/research/rt-denoiser/scorecard/latest.*)
tools/gpu-lock.sh "<id> scorecard" timeout 600 node tools/scorecard/run.mjs --fast

# score a variant beside ours (writes only under ../scorecard-work-denoiser/variant-<pid>/scorecard/)
tools/gpu-lock.sh "<id> variant" timeout 600 node tools/scorecard/run.mjs --fast --variant "<name>:<key>=<val>&<key>=<val>"

# 1080p cost (own lock hold, GPU otherwise idle)
tools/gpu-lock.sh "<id> cost" timeout 600 node tools/scorecard/run.mjs --cost-only --no-nts
```

Details are in `tools/scorecard/README.md`.

## Run that made the baseline

`tools/gpu-lock.sh "T scorecard fast baseline" timeout 600 node tools/scorecard/run.mjs --fast`
GPU adapter line in the log: `GPU adapter: NVIDIA GeForce RTX 3060 Laptop GPU (nvidia ampere), timestamp-query yes`; the replay
pages' own `run.json` reported the same adapter. Script wall time **6.7 min** (replays 4.7 min under the lock, the last scoring jobs
finish about 2 min after; scoring runs in 8 worker threads, started per scene while the next scene replays). Queue wait before it
was 19 min; that is not in the 6.7.

Time per step on this machine: a replay is 15-30 s of fixed cost (Chrome start, capture read, shader compile) plus the frames, so the
number of registry runs matters more than the frame count; each scored (scene, signal) takes 100-190 s on one thread.
Adding a variant row adds one replay per (scene, denoiser) and one more source per scoring job: about +1.5 min.

## Windows findings

- Git Bash's `/tmp` is `%TEMP%` (`os.tmpdir()`), so `gpu-lock.mjs` uses `%TEMP%\rt-gpu.lock`. Checked both ways: a lock held by
  `gpu-lock.sh` makes `acquireGpu()` wait, and the reverse. `gpu-lock.sh` now exports `SCORECARD_LOCK_HELD=1` to its command, so
  the scorecard does not queue behind its own wrapper (without it the first wrapped run deadlocks).
- Headless Chrome is found with PowerShell CIM (`--headless` in the command line). The user's own Chrome windows do not count.
- GPU choice: the default flags already give the RTX 3060 (`requestAdapter` returns it for `high-performance`, `low-power` and no
  preference; Intel UHD is not offered). The runner still asks for the adapter before the replays, prints it, and stops on a
  software or Intel adapter (`SCORECARD_ALLOW_ANY_GPU=1` overrides, `SCORECARD_GPU_MATCH=<regexp>` pins).
- Symlinks need Developer Mode on Windows; the runner links captures as junctions instead. Cleanup unlinks the junctions, never
  follows them (checked on a scratch dir first).
- `native.mjs` built `NATIVE_DIR` from `new URL(...).pathname` (`/C:/...`): fixed with `fileURLToPath`.
- `examples/three-temporal/run-realtime.mjs` was already ported (it uses `chromePath()` / `chromeArgs()`); `run-headless.mjs`
  there still had the Mac Chrome path and `--use-angle=metal`: fixed the same way. I did not apply or pop the stash.
- Native NRD is scored from its output images (`C:\dev\nrd-reference\outputs\<capture>\nrd-*`, `RT_NATIVE_OUTPUTS` defaults to
  `C:\dev\nrd-reference`), so the native rows have the same calm / bias columns as ours. Cost for native rows is the harness's own
  1080p number on the same laptop (marked with the dagger).

## Things the next agent must know

- **Cost on this laptop is not reliable.** Unlocked clocks and thermal limits: the three rounds of a row differ by 2-3x
  (`ours diffuse+specular` GPU 23 / 36 / 62 ms; the Mac had 3.6). The baseline's cost table and the two cost gates are noise
  for judging speed. Locked-clock numbers (needs an admin `nvidia-smi -lgc`, which I did not touch) are in
  `native/results/golden/cost`. Use the scorecard cost only inside one run, as order of magnitude.
- `--fast` replaces `latest.*` with its 4 scenes (the earlier Mac full scorecard stays in git history). A full run
  (`node tools/scorecard/run.mjs`, no `--fast`) still takes far longer than the 10-minute cap; it was not run.
- First 48 frames only (stated in each scene's status line). It covers G4's light switch (frame 32) with a 16-frame settle
  window. `--frames 0` scores all 64 (about 1.3x longer; not tried under the cap).
- A variant run uses `--out` in its own work dir, so agents do not overwrite each other's `latest.*`. Its cost column shows the
  base row's cost from the committed `latest.json`.
- Unknown settings are ignored by the registry, so `--variant` with `temporalAlpha=...&sh.<x>=...` can be safe for every signal,
  but a misspelt key also does nothing silently: check the variant row differs from `ours` (an identical row means the key
  was ignored; my first test with `sh.temporalAlpha` was).
- The gate rows in `scenes.json` for the golden scenes are the old provisional gates; several say FAIL on calm vs best native.
  That is the baseline, not a tool fault.

## Tune list

- `--fast` frame count (48) and scoring thread count (8): more frames or more rows need more than 10 minutes unless scoring is
  moved off the critical path further (e.g. score only every second frame for FLIP, already every 4th).
- Cost rounds / warm-up (50 ms) for NVIDIA: the Mac warm-up may be too short for the GPU clocks to ramp.

## Unfinished

- T2: lag metric on G1 without a resolver (reflection bench).
- T3: calm clips (>= 4 s loops) from 128-frame captures.
- A cost protocol that works on the throttling laptop (locked clocks need an admin shell; or min-of-N rounds with cooling).
- `tools/scorecard/regenerate.sh` and the calibration scripts still assume the Mac layout; not touched.
