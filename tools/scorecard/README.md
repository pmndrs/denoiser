# tools/scorecard

One command regenerates the real-time denoiser scorecard: the five numbers of
[TRACKS.md](../../docs/research/rt-denoiser/TRACKS.md) for every scene in `scenes.json`, as
`docs/research/rt-denoiser/scorecard/{latest.json, latest.md, index.html}` (open `index.html` directly: one table
per scene and signal, gates pass/fail, crop strips embedded). Raw outputs stay outside git and are deleted after scoring.

```sh
yarn install && yarn build:lib                 # once
node tools/scorecard/run.mjs                   # all scenes (cost reused from the last --cost run)
node tools/scorecard/run.mjs --scenes G2-knot-static,corner-orbit
node tools/scorecard/run.mjs --cost            # also time every row at 1080p (rule 11: GPU lock + idle GPU)
node tools/scorecard/run.mjs --cost-only       # only the 1080p cost; keeps the scene tables
node tools/scorecard/run.mjs --report-only     # rebuild lag, gates, latest.md / index.html from latest.json (no GPU)
```

## Fast run (what to use while working)

One capture per golden scene (G2 occluder, G3 orbit, G4 pan + light on, G5 turntable; G1 is a live bench scene with no
capture, so it is not in here), rows raw / ours / FFX plus native NRD, all five numbers. On the Windows laptop the
whole thing takes about 7 minutes (first 48 of 64 frames; `--frames 0` for all). Run it under the lock and the 10-minute cap:

```sh
tools/gpu-lock.sh "<your id> scorecard" timeout 600 node tools/scorecard/run.mjs --fast
```

That rewrites `docs/research/rt-denoiser/scorecard/latest.{json,md}` and `index.html`. The GPU is held only while the
replays run; scoring runs in worker threads, starting for each scene as soon as its replays are done.
The log starts with the adapter line (`GPU adapter: NVIDIA GeForce RTX 3060 Laptop GPU ...`); the run stops if headless
Chrome gets a software or Intel adapter (override with `SCORECARD_ALLOW_ANY_GPU=1`, or pin it with `SCORECARD_GPU_MATCH=<regexp>`).

### Scoring a variant ("ours with option X on")

```sh
tools/gpu-lock.sh "<your id> variant" timeout 600 node tools/scorecard/run.mjs --fast --variant "<name>:<key>=<value>&<key>=<value>"
```

This scores `ours` and `ours + <name>` side by side: the variant is the same registry denoisers as `ours` with those URL
settings added (the same `key=value` pairs the replay page takes: `temporalAlpha=0.05`, `antiLag=auto`, `sh.<option>`
for shadows, `o.<option>` for AO, ...; settings a denoiser does not know are ignored, so one list can cover all signals).
Repeat `--variant` for several. A run with variants never touches the committed scorecard: it writes to
`../scorecard-work-denoiser/variant-<pid>/scorecard/` (open its `latest.md`), or wherever `--out <dir>` says. Its cost
column shows the cost of `ours` (from the committed baseline), since cost is not measured for variants.

For anything else (another registry id, different settings per signal) give your own rows:

```sh
node tools/scorecard/run.mjs --fast --rows-file my-rows.json --rows raw,ours,mine
# my-rows.json
{ "mine": { "kind": "ours", "label": "ours, svgf only on diffuse", "base": "ours",
            "denoiser": { "diffuse": "svgf?temporalAlpha=0.05", "visibility": "shadows?sh.maxHistory=16" } } }
```

A signal maps to `<registry id>` or `<registry id>?<settings>`. `--rows a,b` picks rows (`raw` is always in); `--fast`
without `--rows` runs raw, ours, ffx and every row you added. `--frames N` scores only the first N frames of each
capture (stated in the scene's status line); `--scenes a,b` narrows `--fast` to some of its scenes; `--jobs N` sets the
scoring threads (default: cores - 2, at most 8). Raw outputs go to a per-run work dir that is deleted at the end (`--keep`).

### Cost (once per code change that matters, not per fast run)

```sh
tools/gpu-lock.sh "<your id> cost" timeout 600 node tools/scorecard/run.mjs --cost-only
```

Needs the GPU otherwise idle (no other headless Chrome). `--cost-rounds N` (default 3) shortens it. `--fast` reuses the cost stored in `latest.json`.

### Windows notes

- Captures: `--captures <dir>`, else `$SCORECARD_CAPTURES`, else `$RT_CAPTURE_DIR/captures`, else
  `C:dev
rd-referencecaptures` (Windows) or `~/Developer/rt-captures/captures` (Mac). Read only; the run links them
  into its work dir (a junction on Windows, no admin needed).
- Native rows: `RT_NATIVE_OUTPUTS` defaults to `C:dev
rd-reference` when its `outputs` folder exists, so native
  NRD is scored from its real output images, like ours.
- The GPU lock: Git Bash's `/tmp` is `%TEMP%`, and `tools/scorecard/lib/gpu-lock.mjs` uses `%TEMP%t-gpu.lock`, so both
  see the same lock. `gpu-lock.sh` sets `SCORECARD_LOCK_HELD=1` for its command, so the scorecard does not queue behind its own lock.
  Headless Chrome is told apart from your own Chrome by `--headless` in its command line (PowerShell / CIM).
- Chrome: `$CHROME`, else the Program Files / LocalAppData install; `$CHROME_FLAGS` adds flags. The defaults already get the
  NVIDIA GPU on D3D12 here.

Options: `--captures <dir>`, `--work <dir>`, `--port 5302`, `--skip-replay`, `--keep`, `--settle 8`, `--flip-every 4`. `RT_GPU_LOCK`
(default `/tmp/rt-gpu.lock`) is held for every replay batch and every timing run, never while scoring. The runner starts the
test bed's Vite server on the port and stops it at the end.

## What is measured

| number | definition (all in `lib/metrics.mjs`) |
|---|---|
| calm | **Headline and gate: display error step** (`calm.dispStep`, `lib/display.mjs`) = mean change of out − reference from one frame to the next, per screen pixel, on the luma as shown (Reinhard, sRGB, 8-bit code values), settled frames. 8 of 10 on unseen blind pairs (#41). On a moving camera it also counts error that slides across the screen. **error boil** (`errBoil`) = the boil below, taken on out − reference, per region (7 of 10). **boil** = RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO), per region and relative to the clean reference's own boil in the same pixels. Regions, per pixel and frame, only ≥ 8 frames after a reset: **moving** = the reference changed by > 0.05 along its history within 4 frames, **disoccluded** = history age 2–6 frames, **static** = the rest. Plus **still σ**: per-pixel temporal σ of luma over the settled frames, where the camera is static, on pixels whose reference σ < 0.01. `legacyBoil` is score-captures.mjs's smooth-mask boil, kept so imported native rows compare. |
| detail | FLIP (`examples/realtime-denoiser/src/flip.ts`, image spans 46.4°, every 4th frame) against the capture's `<signal>_ref`; PSNR pooled as secondary. |
| visible lag | **Gate** (`lag.<event>.vis`): frames until the mean shown error stays within 2 code values of the best settled level. Gates compare row by row; lags within 8 frames are a tie. 10 of 10 on unseen blind pairs (#41). Needs output images, so imported native rows have none. |
| lag | per event (start, `reset` frames, light intensity / colour changes found in the manifest), from the per-frame RMSE (tonemapped), all in `lib/lag.mjs`. **lag** = frames until a row is within 10 % of the **common bar**: the best settled level among the denoised rows of the table (settled = mean of the last quarter of the window to the next event). "never" = the row settles above the bar. **excess** (in brackets) = sum over the window of max(0, error / bar − 1): frames' worth of extra error; the lag gates use it because it always has a value. `own` in the JSON is the first definition (within 10 % of the row's own settled level); it agreed with Dennis on 4 of 10 A/B pairs, the common bar on 7 of 10, so it no longer gates. Lags within 2 frames are a tie. |
| bias | mean over scored pixels of display luma(out) − display luma(ref), 8-bit levels, display = tonemap then sRGB OETF ×255 (Reinhard unless the scene says `tonemap: "aces"`, as the golden scenes do). |
| cost | per-pass GPU ms (timestamp queries) and wall ms (dispatch → queue idle) at 1920×1080 in the test bed under steady load (orbit path, 200 frames after 20 warm-up frames), median of 3 rounds, GPU lock held and no other headless Chrome running. `accumulate-32` has no timestamps, so no GPU cost. The GPU clock under load is printed with the table (NVIDIA only). Until 2026-12-16 each frame was timed alone after a 50 ms warm-up; the GPU clocked down in between and the numbers were 3 to 5 times too high. |

Rows: raw input; `accumulate-32`; plain SVGF (row `ours`: the pinned
`svgf` / `occlusion-svgf` ids, and `shadows`; the gates and the cost rows use it); the package defaults (row `pkg`:
`svgf-auto` / `occlusion-svgf-auto`, and `shadows`);
FFX (`ffx-shadows`, `ffx-reflections`); native NRD. Native rows are **imported** from
`docs/research/rt-denoiser/native/results/*/score-captures.json` (FLIP, PSNR and lag, from per-frame PSNR, are
comparable). For region boil, σ and bias the native *outputs* are needed: put them in
`$RT_NATIVE_OUTPUTS/outputs/<capture>/nrd-*/frame_XXXX/<signal>.f32` and the runner scores them like ours.

## Adding a scene (golden scenes from T0-scenes)

Add an entry to `scenes.json` (`capture`, optional `tonemap: "aces"` for the golden scenes' display transform, optional `capturesDir`, `native` result folder name, `signals`, `gates`).
Gate metrics are paths into a row (`calm.moving.errBoil`, `detail.flip`, `lag.0.excess`, `bias.levels`, `cost.gpuMs` with
`"cost": "<cost row id>"`); `vs` is `ffx`, `native` (best native) or a number. `"op": "not worse"` works for `calm.dispStep` and
`lag.<event>.vis`: a tie passes. `"watch": true` shows a gate without letting it decide anything; `"gpu": "<regexp>"` does the same on any other GPU.

## Calibration (T1)

`calibration/capture-long.mjs` writes a golden capture longer than the path's 64 frames (`--frames=128`) for calm clips of
4 s or more; see its header. About 8 GB per 128 frames, and 2048 spp to stay under 10 minutes on the RTX 3060 laptop.

`calibration/merge-references.mjs` copies a kept capture and swaps in better references rendered later, after checking that the
new render had the same inputs, so native outputs of the old capture can still be compared.

The refresh set (#41) is built from the golden captures with `sources-golden.json`:

```sh
export SCORECARD_LONG_CAPTURES=<dir>/captures W=<work dir> SRC=tools/scorecard/calibration/sources-golden.json
# one capture's replays per GPU job (10-minute cap), then scoring, pair picking and sheets with no GPU
for c in golden-G2-occluder-128 golden-G5-turntable-128 golden-G3-orbit golden-G4-pan-light-on golden-G4-hold-light-on; do
  tools/gpu-lock.sh "<id> cal replay" timeout 600 node tools/scorecard/calibration/make-pairs.mjs --sources $SRC --work $W --replay-only --only-capture $c
done
node tools/scorecard/calibration/make-pairs.mjs --sources $SRC --work $W --skip-replay
```

Lag pairs are taken after a capture's last event (the G4 light switch; the cold start where there is none) and scored against
the bar the two options share. "Timing" pairs have settled levels within 10 % and lags 3 or more frames apart; the key says
which pairs are which (`lagKind`) and holds each option's error series. Sheets need `cwebp` or ImageMagick.

`calibration/make-pairs.mjs` builds the blind A/B set for the review bench, `calibration/analyze.mjs` scores Dennis's
answers. See the header of each file. In the bench (`yarn workspace three-temporal review`, then
`http://127.0.0.1:5262/review.html`) the **Blind A/B calibration** button in the header opens it: a pair per screen,
labels hidden, left / right randomised, keys ← → ↓ Space, answers kept in localStorage, **Copy results**.
Then `node tools/scorecard/calibration/analyze.mjs results.json`.

A fixed list instead of random picks: give the sources file a `pairs` array (`sources-native.json`). A variant with
`"native": true` is read from `$RT_NATIVE_OUTPUTS/outputs/<capture>/<id>`. `calibration/detail-candidates.mjs` scores other detail
measures against the answered detail pairs.
