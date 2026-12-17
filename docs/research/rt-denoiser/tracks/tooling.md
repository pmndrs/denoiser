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

## After the blind A/B (2026-12-06, #41)

Dennis answered all 40 pairs (#43). What changed in the tooling:

| number | A/B result | change |
|---|---|---|
| calm | boil at stride 8 agreed on 6 of 10, stride 1 on 4, error boil and legacy boil on 8 | the calm gates and the headline column use **error boil** (`calm.<region>.errBoil`) |
| lag | lag to the row's own settled level agreed on 4 of 10 | **lag to a common bar** (the best settled level in the table), "never" when a row settles above it, plus an **excess** number; `lib/lag.mjs`, tests in `lib/lag.test.mjs`. Agrees on 7 of 10 (5 of 7 decided) |
| detail | FLIP 10 of 10, PSNR 9 of 10 | none |

- In all 7 lag pairs where he picked a side he picked the lower error level. The clips were cold starts with lags 1 to 6 frames
  apart, so they mostly tested level, not timing. "Settled error level, tie within 10 %" fits all 10 answers, but it was found
  after the fact and it is the detail number again, so it is listed in `analyze.mjs` and not used.
- With the common bar most rows read "never" (they settle more than 10 % above the best row). So the lag gates use the excess,
  which always has a value. The excess has not been checked against Dennis: the answer key holds no error series. The next
  pair set should store them.
- `run.mjs --report-only` now rebuilds lag and gates from `latest.json` (it holds every row's error series), so these
  changes needed no replay. `latest.*` was rebuilt that way from the 2026-11-29 run.
- Gates before and after on the fast scorecard: G2 moving calm FAIL to PASS, G2 smooth calm PASS to FAIL (0.0011 against FFX
  0.0008), G3 lag PASS to FAIL (excess 4.6 against RELAX 0.7; the package default `svgf-auto` has 0.7), G4 lag after light-on
  PASS (11.1 against 14.1). The gates still score the pinned `ours` row, not the package defaults row.
- Rebuilt answers for `analyze.mjs` come from the report on #43 (his pick is listed where the headline metric disagreed, and
  is the headline winner elsewhere); they reproduce every row of that report. The trade-off answers cannot be rebuilt.

### 128-frame captures (T3, the capture half)

`golden.html` takes `pathFrames=N` and the driver `--pathFrames`: the path runs past its registered 64 frames. Poses and events
are functions of the frame number, so frames 0 to 63 are unchanged (checked: G2 frame 63 guides equal the golden capture's).
The G2 occluder was clamped at frame 63 inside `scenePose`; the golden kit now keeps it turning. Checked on G2 occluder and G5
turntable across frames 62 to 65: the reference changes by the same amount per frame before and after 63.

```sh
RT_CAPTURE_DIR=<dir> tools/gpu-lock.sh "<id> long capture" timeout 600 \
  node tools/scorecard/calibration/capture-long.mjs --scene=G2 --path=occluder --frames=128 --referenceSpp=2048
```

On the RTX 3060 laptop a G2 frame takes about 4.7 s at 4096 spp and 1.2 s at 512 spp, so 128 frames need 2048 spp to fit the
10-minute cap. A 128-frame capture is about 8 GB. Two are kept on the Windows machine, outside the repo
(`E:/dev/denoiser-cal/captures`): `golden-G2-occluder-128` and `golden-G5-turntable-128`, both at 2048 spp.

### The second pair set (T3, the clip half; 2026-12-07)

`make-pairs.mjs --sources calibration/sources-golden.json` builds the set from golden captures: the two 128-frame ones
for calm (5 s loops), G3 orbit, and the G4 light-on paths for lag. It runs on Windows now (capture path, junctions,
ImageMagick when there is no `cwebp`), and one capture's replays per call keep each GPU job under 10 minutes.

- 40 pairs: 10 calm, 10 detail, 10 lag, 10 trade-off. `pairs.json` and `key.json` are in the repo; the sheets (75 MB)
  are not, they are in the Windows checkout.
- Lag pairs are scored against the bar the two options share, on the window after the light change. 8 of the 10 are
  **timing** pairs: settled error levels within 10 % of each other and lags 3 or more frames apart, so the answer is
  about timing and not about level. The other 2 are **excess** pairs. The key holds each option's error series, so
  `analyze.mjs` can score the excess against the answers.
- A clip longer than 63 frames does not fit a WebP's width, so a sheet wraps into bands (`cols` in `pairs.json`).
- Checked in the review bench: the sheets load and both bands play. Not answered yet.

## Unfinished

- **Golden references are noisier than their label.** See "Reference passes" below: fixed in the page, captures not redone.
- T2: lag metric on G1 without a resolver (reflection bench). `rb-run.mjs` is Mac only (Chrome path, Metal) and its scorer is
  Python; the model loads from GitHub when there is no three.js checkout, so a Windows port is possible.
- The second pair set is answered (2026-12-07, 40 of 40). Detail: FLIP and PSNR 8 of 10, 8 of 8 decided: pass. Lag: he
  could not tell 5 of 10 apart; on the 5 he decided, the common-bar lag and the excess both agree on 4, the old
  own-level lag on 2, the settled level on 1. Counted over all 10 that is 4 of 10: fail. His "can't tell" pairs have
  lags 3, 3, 6 and 13 frames apart and one never-settles pair, so the 2-frame tie band is too narrow, and two pairs
  (lag-01, lag-09) are real misses. Calm: no definition passes; error boil 6 of 10 (6 of 8 decided), boil stride 8
  5 of 10, still sigma 5 of 5 decided on the static cameras. Trade-off: calmer 4, sharper 4, can't tell 2.
  Not done: a wider tie band for lag and a calm definition that passes, both to be checked on pairs he has not seen.
- A cost protocol that works on the throttling laptop (locked clocks need an admin shell; or min-of-N rounds with cooling).
- `tools/scorecard/regenerate.sh` and the calibration scripts still assume the Mac layout; not touched.

## Third pair set: display-space candidates (2026-12-15)

What the second set's answers showed, from the kept replays:

- Four of his "can't tell" answers (calm-01, calm-04, detail-01, detail-06) were crops with nothing in them: reference luma
  sigma 1.5 to 1.7 code values and no edges. `make-pairs.mjs` now skips such crops (`lib/display.mjs` `isBlank`).
- **Lag candidate, "visible lag":** frames until an option's mean |output - reference|, as shown, stays within 2 code values
  of the better settled level of the pair; a tie within 8 frames. 8 of 10 on the second set (the common-bar lag: 4). Misses:
  lag-02 (he picked the slower option) and lag-09 (a fast pan).
- **Calm candidate, "display error step":** mean frame-to-frame change of output - reference, as shown; a tie within 10 % or
  0.05 code values. 9 of 10 on the second set (error boil: 6). Miss: calm-06.
- Both were found on answers already given (16 and 18 variants tried), so they count for nothing until they hold on new pairs.
  No gate or headline column uses them.

The third set (`pairs.json`, `key.json`; 38 pairs, sheets 87 MB, not in the repo) is built to test them: pairs of the second
set are left out (`--exclude-key`), calm and lag are 7 'clear' pairs and 3 'near' pairs the candidate calls a tie, and lag
pairs need an error drop of 5 code values in one option. `analyze.mjs` scores both candidates and reports clear and near
pairs apart. The second set's key and answers are kept as `calibration/key-2026-12-06.json` and `answers-2026-12-06.json`.

    node tools/scorecard/calibration/make-pairs.mjs --sources tools/scorecard/calibration/sources-golden.json \
      --work <work dir with the replays> --skip-replay --seed 11 --exclude-key tools/scorecard/calibration/key-2026-12-06.json

### Answers (2026-12-16, 38 of 38)

| number | definition | agree / answered | agree / decided | verdict |
|---|---|---|---|---|
| calm | **display error step** | 8 / 10 | 6 / 7 | pass |
| calm | error boil (today's gate) | 7 / 10 | 7 / 7 | fail |
| lag | **visible lag** | 10 / 10 | 7 / 7 | pass |
| lag | common-bar lag | 8 / 10 | 7 / 7 | pass |
| lag | excess (today's gate) | 7 / 10 | 7 / 7 | fail |
| detail | FLIP, PSNR | 3 / 10 | 3 / 7 | fail (8 / 10 on the second set) |

- **Calm and lag:** both candidates hold on pairs they were not found on. Calm passes with nothing to spare. Error boil and
  excess pick the right side every time he picks one; they fail because they cannot call a tie. Not used by a gate yet.
- **Detail:** 3 of the 7 misses are "can't tell" pairs, and FLIP has no tie band. The other 4: detail-03 and -08 (G2 shadow; he
  took the grainier option, the other is smoother than the reference), detail-09 (G2 specular; he took the less noisy one,
  with a glow), detail-04 (G4 diffuse; he took recurrent over the sharper SVGF). One frame per pair.
- **Trade-off:** 5 of the 8 pairs are real trade-offs by the display error step: calmer 2, sharper 1, can't tell 2. Too few
  to set a weight.
- **His notes:** the G2 shadow reference "is full of noise" (tradeoff-06; true, next section); a glow around the torus in
  ffx-reflections (tradeoff-02); flickering bright points in ffx-shadows (tradeoff-06); shadows-noisecap breaks up at the wall
  (calm-04).

## Reference passes (2026-12-16)

The golden references had 1 in 16 of the samples they claim. The accumulators update once per three frame, and three starts a
new frame in its animation loop, not per `render()`; the page renders 16 passes between two waits, so they counted as one.
Specular waits every 32 passes, so it had about 1 in 32: two seeds at 4096 differ by 2.73 (rms x 1000, tonemapped), and the
fixed code gives 2.25 at 128 and 1.00 at 512, with no bias between sample counts.

G2 frame 20, shadow, two seeds, effective rays from the noise between them (pixels with visibility 0.2 to 0.8):

| asked for | before | after |
|---|---|---|
| 512, one ray per pass | 32 | 502 |
| 2048, 2x2 stratified (the default) | 285 | 4403 |

- `golden/engine.ts` now gives every pass its own frame. The noisy diffuse and shadow inputs are bit-identical to before; the
  noisy specular is another 1 spp sample, and its colour depends on how many reference passes ran before it (repeatable for
  the same settings; cause not looked for).
- **The existing golden captures still have the old references**, and all G2 to G5 numbers and all three pair sets were
  measured against them.

How far it moves the scores, G2, 64 frames, FLIP. Shadow: the old capture's inputs, old reference against a fixed 512 spp one.
Specular: two captures from today's code, 128 spp (about what the old specular had) against 512.

| row | shadow, old | shadow, fixed | specular, 128 | specular, 512 |
|---|---|---|---|---|
| ours (package defaults) | 0.0195 | 0.0185 | 0.0208 | 0.0166 |
| accumulate-32 | 0.0244 | 0.0240 | 0.0350 | 0.0342 |
| FFX | 0.0476 | 0.0471 | 0.0342 | 0.0325 |

- The noise costs the best rows most. The order of shadow rows and all five shadow gates stay the same; FFX and
  accumulate-32 stay close together on specular, in the same order. Calm hardly moves (shadow, moving: 0.0137 to 0.0127).
- So it does not explain FLIP's misses on the G2 shadow pairs, where the options are 0.013 to 0.05 apart.
- **The old G2 capture's specular does not match today's page**, with or without the fix: it differs by 5.6, with a mean shift
  of 0.14 (same units). The capture is from 2026-11-07 and three moved to r187 on 2026-11-20, which is the likely cause (not
  checked). Do not mix old specular inputs with new references.
- G3 to G5, and diffuse on any scene, were not redone. Data: `results/data/c41/`. The new capture is
  `golden-G2-occluder-fix512` in the Windows calibration folder.
- A real reference costs more: G2 at 512 spp takes 3 to 7 s per frame on the RTX 3060 laptop (about 0.5 s before).

## Gates on the calibrated numbers (2026-12-16)

The calm gates use the display error step and the lag gates the visible lag. Both allow a tie (10 %; 8 frames) and a tie
passes. The old gates stay in the report as **watch** rows and decide nothing; that includes FLIP (11 of 20 over two sets).

`--fast`, 48 frames, RTX 3060 laptop (`plain` = the pinned SVGF row the gates read, `defaults` = package defaults):

| scene | number | plain | defaults | bar | gate | old gate |
|---|---|---|---|---|---|---|
| G2 shadow | calm | 0.118 | 0.118 | FFX 0.170 | pass | 1 of 2 error boil |
| G3 diffuse | calm | 4.855 | 3.993 | RELAX 4.437 | tie | fail |
| G4 diffuse | calm | 9.912 | 8.426 | RELAX 9.705 | tie | fail |
| G5 diffuse | calm | 0.468 | 0.410 | RELAX 0.432 | tie | fail |
| G3 diffuse | lag after the start | 6 | 7 | RELAX 0 | tie | fail |
| G4 diffuse | lag after light-on | 8 | 4 | RELAX 11 to 12 | tie | pass |

- **Do not read the ties as "as good as native" yet.** No set had a native option, G3 and G5 sit 8 to 9 % behind on a 10 %
  band, and on the third set's one near pair on G3 (calm-09) he did see a difference. The absolute 0.05 of the crops' tie band is
  not used on whole frames, where sky and flat walls pull the step down.
- **FLIP:** no tie band helps (best 13 of 20, and that band is fitted). It picks his side on 11 of the 15 pairs he decided.
  Seven other measures (display error, the same after a blur, gradient error, SSIM) do no better: `calibration/detail-candidates.mjs`.
  Seven more (2026-12-16: GMSD, gradient correlation, extra and missing gradient, error on and off the reference's edges, worst
  tile) don't either: the best two, extra gradient and error off the edges, get 12 of 20. One G2 shadow pair of the third set
  (detail-08) beats all 15 and another (detail-03) beats 12; both are in the fourth set again.

### Fourth set (answered 2026-12-17)

`sources-native.json`, 16 pairs, seed 12: package defaults against native RELAX (5 calm, 2 lag, 3 detail), today's spike clamp
against `fireflyClampWide: 8` on the Sponza cold start (2 lag, #57), and the four detail pairs FLIP missed, shown again, to see
whether the answers repeat. `key.json` is its key; the third set's is `key-2026-12-16.json`.

All 16 answered (`answers-2026-12-17.json`).

| metric | definition | agree / answered | third and fourth set |
|---|---|---|---|
| calm | display error step (the gate) | 3 / 5 | 11 / 15 |
| lag | visible lag (the gate) | 3 / 4 | 13 / 14 |
| detail | FLIP | 2 / 7 | 5 / 17 |

- **Calm:** both misses (calm-01 on G3, calm-05 on G5) are pairs the metric calls a tie, 3 to 4 % apart. He saw a difference and
  took RELAX both times; a narrower band would have picked ours. So a calm tie against native does not mean "as good as
  native", and on these two it means slightly worse. Where the metric does pick a side, he agrees (3 of 3).
- **Ours against native RELAX:** calm 3 to 2 for ours (G4 twice, G3 once), detail 2 to 1 (G3 and G4 ours, G5 RELAX), lag level
  twice. G5, the turntable, goes to RELAX on both calm and detail. His note on lag-02: ours looks better, both settle in the same time.
- **`fireflyClampWide: 8` against today, G3 from a cold start:** "can't tell" on both pairs.
- **FLIP** stays a watch row. Three of the four repeated pairs got the same answer again, so those misses are the metric's, not
  chance. The fourth (G4, recurrent against SVGF) flipped to SVGF, FLIP's pick.
- **The old references are not the reason.** He noted that some references are noisy and dark. The G3, G4 and G5 pairs were scored again
  on the corrected references (next to the old ones): no verdict changes, calm or detail. G2 was not rescored, it has no corrected
  reference.
- His note on detail-04 (the repeated G2 shadow pair): the one he did not take is closer to the reference, the one he took is more
  useful, though it probably flickers in motion. One still frame cannot show that.

## Full scorecard and steady-load cost (2026-12-16)

The first run of every scene since the gates moved: 8 scenes, all frames. The Sponza and Bistro captures (5 scenes) are not on
the Windows machine and were not run. Before this, `latest.*` held 4 scenes at 48 of 64 frames.

| scene | gate | plain | defaults | bar | result |
|---|---|---|---|---|---|
| G2 occluder, shadow | calm | 0.116 | 0.116 | FFX 0.163 | pass |
| G2 knot still, shadow | calm | 0.226 | 0.226 | FFX 0.275 | pass |
| G2 knot orbit, shadow | calm | 0.962 | 0.962 | FFX 2.175 | pass |
| G3 orbit, diffuse | calm | 5.253 | 4.404 | RELAX 5.183 | tie |
| G4 pan and light-on, diffuse | calm | 8.461 | 7.427 | RELAX 8.633 | tie |
| G5 turntable, diffuse | calm | 0.464 | 0.402 | RELAX 0.423 | tie |
| G3 | lag after the start | 6 | 7 | RELAX 0 | tie |
| G4 | lag after light-on | 9 | 4 | RELAX 13 | tie |

What the ties do not show is in the section above. The golden references of that run still have the old
sample count; the next section scores against better ones.

**Cost was 3 to 5 times too high.** The old method timed one frame at a time, with a file read and a 50 ms warm-up in between,
and the GPU clocked down in the gaps. The shadow pass read 2.2 and 6.9 ms within one page; a 2 s warm-up gave 15.8. The test
bed's bench (200 frames in a row) gives 1.53 +- 0.01 over three rounds, so `--cost` uses that now:

| row, 1080p, GPU ms | one at a time | steady load |
|---|---|---|
| diffuse + specular, joint | 28.1 | 7.70 |
| diffuse | 19.6 | 4.35 |
| specular | 19.0 | 6.16 |
| shadows | 6.8 | 1.53 |
| AO | 15.8 | 3.42 |
| FFX shadows | 6.2 | 1.43 |
| FFX reflections | 14.1 | 4.90 |

- The card held 780 MHz under load in this run (its maximum is 2100). Phase 3 read 0.94 ms for shadows on the same laptop, clock
  not recorded. The clock is printed with the table now; compare runs only at the same clock.
- `mode=bench&signal=diffuse,specular&joint=1` times the joint dispatch. The bench could only time one signal at a time before.
- The 0.6 ms shadow gate is a target for the M5 Pro. Gates can name a GPU (`"gpu"`); on any other one they are watch rows.

## G3 to G5 against corrected references (2026-12-16)

The references of these three captures had about 256 real samples a pixel instead of 4096. New ones with 1024 (diffuse, shadow and AO),
rendered with the fixed code, change nothing about the result: every gate that decides still passes as a tie.

| gate, diffuse | ours, old to new | native RELAX, old to new | now |
|---|---|---|---|
| G3 calm (display error step) | 5.25 to 4.78 | 5.18 to 4.71 | tie, 1 % behind |
| G4 calm | 8.46 to 8.16 | 8.63 to 8.36 | tie, 2 % ahead |
| G5 calm | 0.464 to 0.456 | 0.423 to 0.413 | tie, 9.3 % behind (the limit is 10 %) |
| G3 lag after the start, frames | 6 to 7 | 0 to 0 | tie (the limit is 8) |
| G4 lag after light-on, frames | 9 to 9 | 13 to 14 | tie |

- The old references' noise added 2 to 9 % to everyone's calm number, ours and native alike, so the order stayed.
- G5 calm and G3 lag sit close to the edge of their tie bands. The fourth pair set has native clips in it and will say more.
- The package defaults are ahead of RELAX on calm in all three (3.87, 7.10, 0.392).
- What the denoisers read is the old captures', so the native outputs still fit. The new renders repeat those inputs but for 17 pixels
  in 12 of the 1728 files. Specular was left alone: its tracer changed since, and native would need new runs.
- The committed scorecard is unchanged. The captures with the new references are on the Windows machine only
  (`E:/dev/golden-refs/merged`, made by `calibration/merge-references.mjs`); score them with
  `run.mjs --scenes G3-golden-orbit,G4-golden-pan-light-on,G5-golden-turntable --captures <that dir> --out <dir>`.
