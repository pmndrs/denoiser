# Track S (shadows), phase 1: diagnosis

_Agent S, 2026-11-07, implementer role (RULES.md rule 8). No NRD / NRD-Sample code, README, fork or port was opened; the
FFX port in `packages/denoiser-ffx` (MIT) was read for comparison. Branch `track/s-shadows`, worktree
`../Denoiser-track-s`. No default changed in `packages/denoiser-realtime`: the three new options (one diagnostic, two experiments)
are off by default and leave the default WGSL text unchanged (byte check in §8)._

## 0. In one paragraph

The knot's wall shadow that boiled on 10-25 is at FFX's level today (static close-up: boil 0.0010 vs 0.0011), and where
shadows really move ours is as calm as FFX while tracking them (FFX lags 1.4 frames on a moving light, ours 0). What is
left is a **tail** problem in static penumbrae: isolated pops, 1.4–2.9× FFX's 99th percentile on every capture, 1.5–2× its
pop count, on the knot scene with the live page's own camera drift (re-captured here: the kept captures never had it) and
worst on `sponza-move` (sun, moving occluder: RMS boil 2× FFX). The ranked cause is the temporal **anti-lag restarting
histories on statistical false alarms** of a clamp that compares two noisy estimates (5–9 % of penumbra pixels at any
frame); then the **stabilizer's box gate** switching it off where the boil is (10–22 % of penumbra pixels); then the
**geometry-tested clamp window** under camera motion; then contacts (q23 / q29); and on fast cameras the input's
blue-noise stratification breaks (variance ×2.3), which a raw-sample history pays and FFX's filtered history doesn't.
Neither the knot's motion nor the camera drift itself is the cause. The best measured combinations (history-aware clamp window or
significance-gated restart, + 2× stabilizer box) put boil and p99 at or below FFX on the knot captures, but cost 1.6–2.2 dB
of tracking on moving shadows (still better than FFX's), so phase 2's first fix is a significance-gated restart (measured as `antiLagNoise`: −10 … −27 % boil at 40 % of that
tracking cost; with the 2× box, at or below FFX's boil and p99 on all three knot captures, still tracking better than FFX). Detail is not at risk
(FLIP 0.016–0.019 vs FFX 0.047–0.055). Cost: 0.62 / 0.72 ms (`orbit` / `thin`); 69 % is the temporal pass doing full
work in tiles with nothing to do, and a uniform-tile fast path (probe ceiling −0.19 ms) is the way to ≤ 0.6. Metrics:
nearest-tap motion compensation and RMS-only boil mis-rank us on moving cameras; T0 needs bilinear compensation and a
tail number.

## 1. What was measured, and how

**Captures** (960×540, 2048-ray per-pose visibility references, blue-noise 1-ray input; read only from the kept set by
symlink, outputs in this worktree):

| capture | camera | knot | frames | why |
|---|---|---|---|---|
| `three-knot-still` | static close-up | frozen | 32 | control (kept) |
| `three-knot-static` | static close-up | rotating | 48 | moving occluder, static camera (kept) |
| `three-knot-orbit` | orbit, ~1.9 px/frame | rotating | 40 | moving occluder + real camera motion (kept) |
| **`three-knot-drift`** (new) | **the live page's own drift**, `pose(camera, 0, f / 60)`, ~0.25 px/frame | rotating | 48 | **what Dennis looked at**: `realtime-shadows.html` with no `?path` |
| **`three-knot-drift-frozen`** (new) | the same drift | frozen | 48 | control: is it the knot or the camera? |
| **`three-knot-wide`** (new) | drift's frame-0 pose, held | rotating | 48 | control: the same view without camera motion |
| `sponza-move`, `bistro-move` | static | moving occluder in the sun / moving lantern | 48 | lag side of every anti-lag change (kept) |

The new captures come from a **local patch to `examples/three-temporal/src/realtime/path.ts`** (three extra path names that
replay the free-running page's camera; reverted, kept as `results/data/s/path-drift.patch`: the file belongs to no track,
and T0-scenes owns G2's paths). The captures (3 × 3.1 GB) stay in this worktree's `tools/rt-capture/captures/` until
the phase ends. The live page's default view moves the camera — `pose(camera, shot, t)` drifts with `t` — so none of the kept
captures showed Dennis's regime: knot-static holds the camera still, knot-orbit moves it 8× faster.

**Scorer** `results/data/s/knot-boil.mjs` (new; `strip.mjs` and `popmap.mjs` for images): per region, the clean reference's
own value next to ours and FFX's:

- regions: **moving** (static receivers whose smoothed reference changes > 0.06 over the last 8 frames along the history:
  the moving shadow, plus resampled hard edges once the camera moves), **penumbra** (static penumbra, 0.02 < ref < 0.98,
  history ≥ 8 frames), **disocc** (history < 8 frames), **object** (the knot itself), **rect** (M4 §12.1's wall-shadow rect);
- **boilG**: RMS second temporal difference along the history / √6, counted where the reference's own is < 0.02 (rule 9's
  motion-compensated boil). **History = bilinear resample over the valid taps**, not the max-weight tap that compare.mjs /
  score-captures / shadow-regions use (§3 item 3 for why);
- **blob5**: the same on the output box-filtered 5×5 first (low-frequency undulation, what reads as "shapes moving");
- **p99 / p999**: tail percentiles of |second difference| / √6 (pops: isolated jumps that RMS averages away);
- PSNR and bias per region; FLIP / edge sharpness from score-captures.mjs / compare.mjs.

Commands are in §9.

## 2. Measurements: ours vs FFX vs the reference

Shipped defaults (q21 + q23 + q24 + q29) vs FFX shadows vs the 2048-ray reference's own noise; frames ≥ 8, 960×540,
bilinear motion-compensated. **Bold** = the calmer of ours / FFX. Raw JSON: `results/data/s/kb-*.json`.

| capture (static-penumbra px/frame) | boilG ref / ours / FFX | blob5 ref / ours / FFX | p99 ref / ours / FFX | p999 ref / ours / FFX | PSNR ours / FFX | moving-region boilG ref / ours / FFX (px/frame) |
|---|---|---|---|---|---|---|
| three-knot-static (69 k) | 0.0035 / 0.0055 / **0.0048** | 0.0010 / 0.0019 / **0.0018** | 0.0130 / 0.0181 / **0.0101** | 0.0173 / 0.0727 / **0.0457** | 29.40 / 20.70 | 0.0018 / **0.0094** / 0.0098 (902) |
| three-knot-wide (77 k) | 0.0034 / **0.0079** / 0.0105 | 0.0010 / **0.0028** / 0.0028 | 0.0130 / 0.0300 / **0.0170** | 0.0179 / **0.1015** / 0.1180 | 29.58 / 21.03 | 0.0026 / **0.0142** / 0.0219 (676) |
| three-knot-drift (57 k) | 0.0033 / 0.0060 / **0.0047** | 0.0024 / 0.0030 / **0.0023** | 0.0116 / 0.0197 / **0.0115** | 0.0244 / 0.0864 / **0.0485** | 31.35 / 22.62 | 0.0028 / **0.0129** / 0.0139 (24149) |
| three-knot-drift-frozen (57 k) | 0.0033 / 0.0060 / **0.0047** | 0.0024 / 0.0030 / **0.0023** | 0.0115 / 0.0199 / **0.0115** | 0.0243 / 0.0878 / **0.0487** | 31.39 / 22.52 | 0.0028 / **0.0128** / 0.0140 (24524) |
| three-knot-orbit (48 k) | 0.0031 / 0.0044 / **0.0034** | 0.0038 / 0.0041 / **0.0030** | 0.0118 / 0.0183 / **0.0133** | 0.0340 / 0.0779 / **0.0547** | 33.17 / 24.66 | 0.0028 / 0.0102 / **0.0101** (46703) |
| sponza-move (67 k) | 0.0037 / 0.0137 / **0.0066** | 0.0023 / 0.0052 / **0.0032** | 0.0307 / 0.0635 / **0.0221** | 0.0423 / 0.1484 / **0.0815** | 22.16 / 16.76 | 0.0017 / 0.0194 / **0.0192** (4260) |
| bistro-move (45 k) | 0.0008 / 0.0142 / **0.0131** | 0.0020 / 0.0052 / **0.0049** | 0.0151 / 0.0776 / **0.0415** | 0.0423 / **0.1947** / 0.2308 | 15.54 / 12.84 | 0.0017 / 0.0263 / **0.0158** (32132) |

- **The knot's wall shadow (what Dennis flagged on 10-25) is at FFX's level** on the static close-up: rect boilG 0.0010 vs
  0.0011, blob5 0.0005 vs 0.0009, p99 0.0037 vs 0.0037 (reference 0.0031 / 0.0008 / 0.013): M4 §12's fix holds.
- **Where the shadow really moves** (moving region, gated), ours is level with FFX on the knot captures and calmer on the
  held wide shot; on `bistro-move` (a lantern moving every frame) ours changes 66 % more per frame, but it tracks: FFX
  lags 1.4 frames there, ours 0, and our changing-region PSNR is 15.3 vs 9.6 dB (§4.1).
- **The gap is the static penumbra's tail.** Our p99 there is 1.4–2.9× FFX's on every capture (1.8× on the static
  close-up, 1.7× under the live drift, 2.9× on `sponza-move`), our pop counts are 1.5–2× FFX's, and our RMS boilG is above
  FFX's on 6 of 7 captures (+12 … +29 % on the knot views, **+108 % on `sponza-move`**, the sun-lit real scene with a moving
  occluder: the biggest gap measured). Ours and FFX are both above the reference's own noise everywhere.
- Accuracy is the other way round: static-penumbra PSNR +5.4 … +9.0 dB over FFX.

## 3. Where the numbers disagree with the split view

1. **The kept captures never showed Dennis's regime.** `realtime-shadows.html` without `?path` drifts the camera
   (`pose(camera, shot, t)`, ~0.25 px/frame median, 0.4 p90 at 540p) while the knot turns. M4 §12 fixed the knot's wall
   shadow on a *static* camera (rect boil 0.0010 ours vs 0.0011 FFX, reproduced today) and that fix holds under the drift
   too (strips below). What is left is the tail of item 4, with or without camera motion.
2. **Neither the knot's motion nor the camera's drift is the cause; both only change *where* it shows.**
   `three-knot-drift` and `three-knot-drift-frozen` (same drift, knot frozen) score the same to the third digit in every
   region (static penumbra boilG 0.0060 / 0.0060, p999 0.086 / 0.088). Holding the drift's camera still
   (`three-knot-wide`) changes the RMS ranking (ours 25 % *below* FFX there, 28 % above under the drift) but not the
   tail: ours / FFX static-penumbra p99 = 1.76 held, 1.71 drifting; pops (> 0.06) 1.93× held, 2.05× drifting. Under the
   drift 21 k edge-adjacent penumbra pixels/frame move from the "static penumbra" region into "moving" (78 k → 57 k), so
   cross-motion RMS comparisons are region-composition effects. Same lesson as M4's frozen control, one level up: run a
   frozen control *and* a held camera.
3. **Nearest-tap motion compensation reads penumbra gradients as boil on a moving camera.** compare.mjs, score-captures.mjs
   and shadow-regions.mjs take the max-weight history tap; on a smooth penumbra the second difference then picks up
   gradient × (tap switch), straight diagonal seams in the frame-difference strips ([img/orbit-wall.jpg](../results/data/s/img/orbit-wall.jpg),
   in every row, the reference's too). With the bilinear history of knot-boil.mjs the reference's own whole-frame boil on
   `three-knot-orbit` drops 0.0169 → 0.0131 and the ranking flips by region: compare.mjs says our static-penumbra boil
   is *below* FFX's on orbit (0.0110 vs 0.0123), the bilinear measure says 29 % *above* (0.0044 vs 0.0034); score-captures
   says ours is calmer than FFX on drift (0.0042 vs 0.0051), the bilinear static penumbra says 28 % noisier. **T0's calm
   number needs the bilinear history** (or it will rank sharp outputs on moving cameras wrongly).
4. **RMS boil hides pops.** On the static close-up our RMS boil is level with or below FFX everywhere (shadow-regions: edge
   0.0114 vs 0.0153, soft 0.0049 vs 0.0065), but the pop count (|second difference| > 0.1) is 1.45× FFX's (350 vs 242 per
   frame, reference 109), and the static-penumbra p99 / p999 are +80 % / +60 %. The pops sit at contacts and hard edges
   (objects on the table, the pedestal's foot), not in the wide wall shadow ([img/static-pops.png](../results/data/s/img/static-pops.png)).
   Under the drift they double (pops > 0.06: ours 75,991 vs FFX 37,025, reference 36,395;
   [img/drift-pops.png](../results/data/s/img/drift-pops.png)). A single isolated jump in a calm area is what the eye
   catches; the calm metric should carry a tail percentile next to the RMS.
5. **Images** (`results/data/s/img/`): `*-wall.jpg` are crops of the knot's wall shadow, rows ours / FFX / reference,
   four consecutive frames; top block the values, bottom block |x_t − x_t−1| × 25 along the history (dark = change).
   `*-pops.png` are per-pixel pop counts over the sequence (white none, black ≥ 6), panels reference / ours / FFX
   (`wide-pops.png`: + ours with `clampHistoryNoise: 1` + `stabilizeBox: 0.1`, where the table / chair pops thin out).
6. **In the wide knot penumbra itself, ours now looks at least as calm as FFX** in the strips (static and drift: FFX's frame
   difference has a cellular texture everywhere, ours is quieter with a few isolated dots;
   [img/static-wall.jpg](../results/data/s/img/static-wall.jpg), [img/drift-wall.jpg](../results/data/s/img/drift-wall.jpg)).
   The excess is in other static penumbrae of the frame (table and chair shadows on the floor, the stool's arc) and at
   contacts. If Dennis still sees the knot's shadow boil on today's build, it is the dots (isolated restarts, §4.1), not
   the 10-25 undulation.

## 4. Ranked causes

Measured one change at a time on the shipped defaults (replays, `ablate.sh` / `round23.sh` / `round4.sh`, tables
`kb-*-ablate.json`, `kb-*-r23.json`, `kb-*-r4.json`). Static-penumbra numbers, change vs shipped; lag side from
shadow-regions.mjs on `sponza-move` (sun, swinging knot) and `bistro-move` (moving lantern): changing-region PSNR, lag in
frames, trail. Ranked by how much of the gap to FFX each explains.

### 4.1 Anti-lag restarts on statistical false alarms (temporal pass) — the main cause

The clamp compares the reprojected raw history (an (A + 1)-sample mean of 1-ray samples, A ≤ 15) against the 5×5 raw
mean ± (0.4 σ √(25/n) + 0.05). Both are noisy, so in a static penumbra the history falls outside the window by chance
every few frames, and the anti-lag (gain 64, restart to A = 0) turns any clamp move ≥ 1/64 into a full restart: that pixel
jumps to a 1–2-sample mean for a frame, and the spatial passes and the stabilizer only partly hide it. At any frame
**4.6–8.9 % of static-penumbra pixels have A < 4** (debug `age`: static 8.9 %, wide 8.3 %, drift 4.6 %, orbit 3.1 %).
These are the isolated pops of the strips and pop maps. Evidence (static-penumbra boilG / p99, change vs shipped):

| variant | static close-up | wide (held) | drift | orbit | sponza-move | lag side: sponza / bistro changing PSNR Δ, bistro lag |
|---|---|---|---|---|---|---|
| no anti-lag (`antiLagGain: 0`) | −32 % / −34 % | −33 % / −45 % | −22 % / −25 % | −9 % / −10 % | −25 % / – | −2.3 / −1.6 dB, 0.7 f |
| restart to A = 3 (`antiLagHistory: 3`) | −27 / −28 | −27 / −36 | −18 / −19 | −9 / −10 | −20 / – | −1.6 / −1.1 dB, 0.65 f |
| gentler gain (`antiLagGain: 8`) | −23 / −29 | – | −12 / −20 | −8 / −9 | −15 / – | −0.4 / −0.4 dB, 0.5 f |
| window counts the history's standard error (`clampHistoryNoise: 1`, new) | −26 / −32 | −25 / −39 | −16 / −23 | −8 / −10 | −17 / – | −2.0 / −1.4 dB, 0.7 f |
| restart only beyond the window + k standard errors (`antiLagNoise`, new) | −27 / −31 (k = 1) | – | −15 / −21 | −10 / −11 | −20 / −25 | −0.9 / −1.0 dB, 0.6 f |

`antiLagNoise` k = 2 / 3 add little over k = 1 (static −30 %, drift −16 %) and cost more tracking (sponza −1.5 / −1.8 dB).
It gets half of the no-anti-lag gain at 40 % of its tracking cost, but it costs −0.9 dB static-penumbra accuracy on the
close-up (the clamp still moves the history, now without the restart, so a clamped, biased history lives on), while
`clampHistoryNoise: 1` *gains* +0.7 … +1.0 dB static-penumbra PSNR (static 29.40 → 30.42, drift 31.35 → 32.08, orbit
33.17 → 34.04): the restarts cost accuracy too. Every variant that removes restarts costs tracking where the shadow really
moves (FFX's own numbers there: sponza 14.11 vs ours 17.62 dB, bistro 9.61 vs 15.32, lag 1.39 frames), so the fix has to
tell a false alarm from a change (§7, item 1). Public precedent for not restarting to zero: LESSONS (public research
2022–2026): shipped anti-lags shorten the history in proportion and never to 0.

### 4.2 The stabilizer is gated off where the boil is (stabilize pass)

The stabilize pass blends 25 % of this frame into a reprojected output history, but only where the 3×3 output range is
below `stabilizeBox` (0.05 at 1080p = 0.1 at 540p), fading out to none at twice that. Debug `weight`: 10–22 % of
static-penumbra pixels are not stabilized at all (drift 10 %, static 20 %, wide 22 %, orbit 5 %), mean weight of the current
frame 0.31–0.47 instead of 0.25. Turning the pass off makes it +23 … +67 % worse, so it carries much of today's calm.
`stabilizeBox: 0.1` (twice the box): drift −14 % boilG / −27 % p99, orbit −22 % / −32 %, wide −13 % / −22 %, static −6 % /
−21 %, sponza −7 %; **lag cost small**: sponza changing −0.18 dB, bistro −0.25 dB, bistro lag 0 → 0.5 frames, trail
0.093 → 0.099; static-penumbra PSNR unchanged. The cheapest calm we found.

### 4.3 The geometry-tested clamp window under camera motion (temporal pass)

`clampGeometry: false` (the plain 5×5 window): drift −15 % boilG / −19 % p999, orbit −19 % / −33 % p999, **but** static
close-up +5 % and its moving shadow +32 %, wide −2 % / moving +20 %; no lag cost (sponza 0 dB, bistro +0.16 dB); and it is
the most expensive option in the pass (0.07 ms). So the tested window helps a held camera and hurts a moving one. Mechanism
not isolated; candidates for phase 2: the per-tile switch between the plain and the tested window (`mixedTile`: only tiles
whose raw samples disagree load the normal tile) flips as content moves across tile borders, and the √(25/n) widening at
creases. Instrument which branch each pixel took before changing it.

### 4.4 Contacts and hard edges on a held camera (q23 / q29 options)

On the static close-up the pops sit at contacts (objects on the table, the pedestal's foot) and hard edges
([img/static-pops.png](../results/data/s/img/static-pops.png)). `stepTest` + `edgeBox` + `floorE` off: static penumbra
boilG −16 %, p999 −17 %, but −3.1 dB static-penumbra PSNR (29.40 → 26.34) and −2.8 dB overall; drift / orbit ±3 %. These
options keep contacts sharp (contacts above the raw input, SHADOWS-FOLLOWUPS) and q29 already failed rule 9's boil clause
narrowly for this reason. A per-frame noise estimate flipping between "clean step" and "noisy" at a contact is the likely
mechanism (the `hardFloor` lesson). Smaller share of the gap; trade detail for pops only with Dennis's eye.

### 4.5 Input stratification is lost under real camera motion (renderer contract, not the filter)

The 1-ray blue-noise samples are temporally stratified per screen pixel. Measured as the variance of a 16-frame mean of
raw samples along the history against the white-noise expectation (`strat.mjs`): **0.42 held (knot-still), 0.40 under the
0.25 px/frame drift, 0.96 on the orbit (1.9 px/frame)**. Once the camera moves more than about half a pixel per frame the
history accumulates effectively white samples, 2.3× the variance at the same A. Our history is raw samples, so it pays
this; FFX's history is its filtered output, so it barely does. This is why the orbit gap shrinks least under any option
(−9 % for the anti-lag family) and closes only with the stabilizer (§4.2). Not a filter bug; it bounds what the raw
history can do on fast cameras (§7 item 4).

### 4.6 Measured, not causes

- the knot's rotation (drift = drift-frozen to the third digit);
- the penumbra-size estimate from occluder distance (`maxScaleHistory: 31` ±1 %; the kernel's size is not what boils);
- history length / resampling: `maxHistory: 31` −2 %, `catmullRom: false` −3 %, `historyShrink: 1` −3 %, `youngMean: 0` ±0,
  `uniformSnap` true / false ±3 %;
- kernel rotation: fixed per pixel (shipped, q23) is right; the old per-frame rotation is +16 % boilG / +31 % p99 held,
  +11 % / +24 % under the drift, +1 % on the orbit (where the screen-anchored pattern slides under the content anyway);
- the H18 noise radius helps calm under camera motion: `noiseBlend: 0` is +10 % (drift) / +22 % (orbit) worse, −3 % held;
- the stabilizer's own anti-lag (`stabilizeAntiLag` 0 / 16: −1 … −6 %) and a stronger blend (`stabilize: 0.15` / 0.1: ±3 %).

## 5. Detail and contacts

Ours keeps far more detail than FFX on every knot capture; the detail gate ("FLIP better than FFX") is met by a wide margin
already, so phase 2 must not trade it away for calm.

| capture | FLIP ours / FFX / raw | pooled PSNR ours / FFX | edge sharpness ours / FFX (1 = reference) | contact PSNR ours / FFX |
|---|---|---|---|---|
| three-knot-static | 0.0174 / 0.0470 / 0.0907 | 37.13 / 28.68 | 0.950 / 0.677 | 23.90 / 15.21 |
| three-knot-orbit | 0.0193 / 0.0545 / 0.1062 | 33.62 / 26.34 | 0.889 / 0.570 | 16.81 / 11.01 |
| three-knot-drift | 0.0164 / 0.0481 / 0.0935 | 35.64 / 27.14 | – | – |

(FLIP from score-captures.mjs every 4th frame; sharpness
from compare.mjs, contact PSNR from shadow-regions.mjs.)

Where detail is still lost against the reference (shadow-regions, knot-static): contacts 23.9 dB and hard edges 25.4 dB vs
37.1 overall; edge sharpness 0.95 static and **0.89 under camera motion (0.87 in the changing region)**: history resampling
softens moving edges (the SHADOWS-MOTION finding). FFX is 0.68 / 0.57. Contact pixels are also where our pops are (§4.4),
so the q23 / q29 contact options trade detail against pops there.

## 6. Cost

1080p test bed `mode=bench&preset=full`, 200 frames after 20 warm-up, one configuration per page, 3 alternating rounds after a
throwaway page, GPU lock held, no other headless Chrome busy (`tiles` read 0.005 ms on every page: fast clock state). Median
of the three page medians (min of all frames in brackets). Raw: `results/data/s/bench-1080p*.jsonl`, script `bench.mjs`.

| configuration (`orbit` unless said) | total | temporal | spatial 0 + 1 | stabilize | Δ total |
|---|---|---|---|---|---|
| **shipped, `orbit`** | **0.624** (0.571) | 0.428 | 0.074 + 0.072 | 0.038 | |
| **shipped, `thin`** | **0.721** (0.677) | 0.448 | 0.110 + 0.097 | 0.058 | |
| `clampGeometry: false` | 0.566 | 0.358 | 0.078 + 0.076 | 0.040 | −0.058 |
| `noiseBlend: 0` (no H18 E: no noise estimate, no step test) | 0.579 | 0.385 | 0.072 + 0.071 | 0.038 | −0.045 |
| `stabilize: 0` | 0.583 | 0.428 | 0.074 + 0.071 | – | −0.041 |
| `spatialPasses: 1` | 0.547 | 0.427 | 0.074 | 0.038 | −0.077 |
| `youngMean: 0` | 0.594 | 0.401 | 0.073 + 0.071 | 0.037 | −0.030 |
| `stepTest` + `edgeBox` off | 0.605 | 0.410 | 0.074 + 0.072 | 0.037 | −0.019 |
| `catmullRom: false` | 0.618 | 0.404 | 0.082 + 0.081 | 0.041 | −0.006 (temporal −0.024, spatial +0.017: blurrier history widens the penumbra tiles) |
| `tileSkip: false` | 1.114 | 0.426 | 0.274 + 0.272 | 0.134 | +0.49 (the tile skip is worth half the budget) |
| probe: temporal pass without its second unfiltered store | 0.625 / `thin` 0.726 | 0.427 | | | **±0**: the duplicate copy is free |
| probe: temporal pass skips reprojection, clamp and E in tiles whose raw 12×12 samples agree (wrong output; upper bound) | **0.419 / `thin` 0.552** | 0.242 / 0.295 | 0.068 + 0.067 | 0.033 | **−0.205 / −0.169** |

Wall time per frame (submit to done, single denoiser): 1.1 ms `orbit`, 1.3 ms `thin`. FFX was not re-benched this session
(M4 §12.6 / REMEASURE: 0.48–0.61).

**Where the time goes.** The temporal pass is 69 % of `orbit` and 62 % of `thin`, and most of it is per-pixel work in tiles
where nothing is happening: on these views 58–68 % of the 8×8 tiles have no penumbra in their 3×3 neighbourhood (knot
captures, from the outputs), yet every pixel there reprojects 4 geometry + 4 history taps, runs the 5-tap Catmull-Rom,
the clamp, the H18 noise estimate and the step test. The upper-bound probe removes that work and saves 0.19 ms of the
temporal pass on `orbit`. The two r32float copies are not the cost (removing one saved nothing), and the spatial passes are
already restricted to penumbra tiles.

**Ways to ≤ 0.6 ms without losing calm or detail** (all phase 2, each an option first, byte-identical default until
flipped):

1. **Uniform-tile fast path in the temporal pass** (our design): in a workgroup whose shared 12×12 raw tile is uniform and
   whose 4 reprojected history taps are exact 0 / 1 with no young frames (one extra branch on data already loaded), write
   the history as raw value with A + 1, carry g / n_g / E from the nearest tap, skip Catmull-Rom, clamp, E and step test.
   Same output wherever the snap already makes the history exact (uniform windows with `uniformSnap` / `snapHardPx`), so
   it can be checked byte-for-byte on most pixels. Estimate −0.08 … −0.15 ms (the probe's −0.19 is the ceiling; the fast
   path still loads the taps).
2. **E and the step test only where the raw window is mixed** (E is 0 by definition in a uniform 5×5 window, and
   `stepE` already skips there; the `noiseE` loop does not): part of item 1 when it lands, −0.02 … −0.04 alone.
3. **Cheaper geometry-tested clamp window**: `clampGeometry` costs 0.07 ms; its normal tile could be built from the
   geometry texture the pass already writes (packed normal, no second normal fetch) or tested on the 3×3 core only.
   It also matters for calm (§4.3), so its cost and its window shape get decided together. −0.02 … −0.04.
4. Merge the stabilize pass into spatial pass 1 (recompute a 1-px halo of pass 1 in workgroup memory): saves one
   indirect dispatch and the out-texture round trip, −0.01 … −0.02. Lower priority.

Items 1 + 2 bring `orbit` to ~0.47–0.55 and `thin` to ~0.57–0.65; with 3, `thin` ~0.54–0.62. The stabilizer-box and
anti-lag changes of §7 cost nothing (constants / one expression). **Thin stays the risky path**: its screen is mostly
penumbra, so the fast path helps it least.

## 7. Fix plan (phase 2), each with the gate measure it moves

Gate measures (TRACKS "S exit"): **calm ≤ FFX on G2 with the moving occluder** (here: static-penumbra boilG *and* p99 ≤
FFX, moving region ≤ FFX, every knot capture incl. the live drift), **FLIP better than FFX** (today 0.016–0.019 vs
0.047–0.055: keep it), **≤ 0.6 ms at 1080p** (today 0.62 `orbit` / 0.72 `thin`), Dennis's eye. Every fix lands as an option,
default output byte-identical, and is A/B'd on the review bench (TASKS rule 12) before any flip. The estimates below come
from the one-at-a-time measurements in §4; combinations measured where noted.

| # | fix (phase 2) | moves | estimate (static-penumbra boilG / p99 vs shipped; ratio to FFX after) | risk / what it costs |
|---|---|---|---|---|
| 1 | **Significance-gated anti-lag**: restart only when the history is outside the window by more than its own standard error (`antiLagNoise`, built as an experiment) or proportionally (`antiLagGain` ~8); keep the clamp itself | calm (main) | `antiLagNoise: 1`: −10 … −27 % boilG, −11 … −31 % p99 at −0.9 / −1.0 dB tracking (sponza / bistro); **with fix 2** (`antiLagNoise: 2` + `stabilizeBox: 0.1`, measured): drift / orbit / static −29 / −30 / −34 % boilG, −41 / −38 / −45 % p99 = **at or below FFX's boilG and p99 on all three knot captures**; `sponza-move` −27 % (still 1.5× FFX). Phase 2 should combine the history-SE window (`clampHistoryNoise`: +1 dB accuracy) with the significance-gated restart (tracking) and search between them | tracking on truly moving shadows: the measured combinations lose 1.6 … 2.2 dB in the changing region and lag 0.7 frames (shipped 0), still ahead of FFX (sponza 16.0 vs 14.1 dB, bistro 13.7 vs 9.6, FFX lag 1.4 frames); rule 9 will flag it against shipped, so it is Dennis's call |
| 2 | **Wider stabilizer box** (`stabilizeBox` 0.05 → 0.1 at 1080p; better: a box scaled by the local σ instead of a constant) | calm, esp. under camera motion | −6 … −22 % boilG, −21 … −32 % p99; with #1 / `clampHistoryNoise`: drift / orbit / static −29 / −29 / −30 % = **at or below FFX's boilG on all three and at FFX's p99** (p999 still +3 … +28 % above FFX) | lag −0.2 dB at most; a constant box blurs fast hard edges if pushed further (M4 §12.3) |
| 3 | **Uniform-tile fast path** in the temporal pass (+ E only in mixed windows) | cost | −0.08 … −0.15 ms (`orbit` → ~0.50, `thin` → ~0.60) | correctness of carried g / E / young counter; byte check on non-uniform tiles |
| 4 | **clampGeometry decided with cost**: find why the tested window hurts moving cameras (§4.3), keep it only where it helps (held camera, creases), cheaper normal source | calm under motion, cost | −15 … −19 % boilG under motion, −0.02 … −0.07 ms | +32 % on a held camera's moving shadow if simply turned off |
| 5 | Contacts: a slower-moving step / floor decision (E from the accumulated, not the per-frame window; or hysteresis) so contacts stay sharp without flipping | calm at contacts, detail | −10 … −16 % held-camera static boil, p999 −17 % (ceiling: q23 off), keep the +3 dB | detail is the point of q23 / q29: only with Dennis's eye |
| 6 | Fast cameras (orbit-class motion): accept the raw-history variance or add a small filtered-history term for pixels whose input stratification broke (history age vs motion) | calm on G2 orbit | orbit gap closes only via #2 today; this is the remainder | a recurrent term brings back blur drift; research item, after 1–3 |

**Expected outcome of 1 + 2 + 3:** calm at FFX's level in boilG and p99 on the knot captures (live drift included),
FLIP unchanged (static-penumbra PSNR goes *up* by 0.7–1 dB with the clamp change), ≤ 0.6 ms on `orbit` and borderline on
`thin`. Remaining risks: the p999 tail (+3 … +28 % over FFX after the best combination) and `sponza-move`, where ours is
2× FFX today and the best combination reaches −27 %, i.e. still ~1.5× FFX: **G2's exit can be met on the knot
scene before `sponza-move`-like sun penumbrae are**; a second look there (the sun's narrow penumbrae and the q23 / q29
contacts) is the likely second phase-2 attempt.

**Phase 2 estimate:** fixes 1–2 behind options with their rule-9 A/B and bench toggles: 1–2 days; fix 3 (fast path, byte
checks, bench): 1–2 days; 4–5 investigation: 1 day each. About a week of agent time with the GPU queue as it is today,
plus Dennis's review rounds; stop and reassess after two failed attempts per the TRACKS rule.

## 8. Commits, options, byte identity

On `track/s-shadows` (cut from `1c24a8d`):

- `12db104` options `debugStabilize` ('weight' / 'age': the stabilizer's blend weight or the temporal history length,
  written to a separate debug texture, histories untouched) and `clampHistoryNoise` (experiment); scorers and scripts in
  `results/data/s/`.
- `ee515da` option `antiLagNoise` (experiment); round scripts and region scores.
- `53dcbda` this report, round-4 scores, bench data, images.

**Default byte identity:** every new branch is behind a pipeline variant that leaves the default WGSL text unchanged
(`TemporalVariant.historyNoise` / `antiLagNoise` undefined; `SHADOW_STABILIZE_WGSL` untouched, the debug variant is a
separate string; no layout change unless `debugStabilize` is set). Replay check: `three-knot-static` with the default options
before the edits (`s-def`), after `12db104` (`s-def2`) and after `ee515da` (`s-def3`): 48 of 48 frames byte-identical
each (`cmp`). `tsc --noEmit` clean.
Options added: 3 (one diagnostic, two experiments), none proposed as defaults yet.

## 9. Reproduce

```sh
# worktree setup: captures by symlink (read only), outputs local
cd tools/rt-capture && mkdir -p captures && for c in three-knot-static three-knot-orbit three-knot-still sponza-move bistro-move; do
  ln -sfn /Users/dex/Developer/Denoiser-nrd-cleanroom/tools/rt-capture/captures/$c captures/$c; done
RT_NO_HMR=1 node node_modules/vite/bin/vite.js tools/rt-capture --port 5304 --strictPort --host 127.0.0.1   # replay server
D=docs/research/rt-denoiser/results/data/s
# new captures: git apply $D/path-drift.patch (path names knot-drift / knot-drift-frozen / knot-wide), three-temporal server on 5304
$D/capture-drift.sh        # three-knot-drift, three-knot-drift-frozen (session2.sh step 1: three-knot-wide)
# replays (each holds the GPU lock)
$D/replay.sh three-knot-drift s-def:denoiser=shadows s-ffx:denoiser=ffx-shadows s-raw:denoiser=passthrough
$D/ablate.sh three-knot-drift; $D/round23.sh; $D/round4.sh
# scores
node $D/knot-boil.mjs three-knot-drift s-def,s-ffx,a-al0 --json out.json --popmap pops.png --popThr 0.06
node $D/knot-boil.mjs three-knot-drift x --debug dbg-w,dbg-a        # stabilizer weight / history age per region
node $D/ablate-table.mjs out.json
node $D/strip.mjs three-knot-drift s-def,s-ffx --rect 660,130,240,220 --frames 28,29,30,31 --scale 1 --lo 0.1 --hi 1 --gain 25 --out strip.png
node $D/strat.mjs three-knot-orbit 16
node tools/rt-capture/shadow-regions.mjs sponza-move --denoisers s-def,s-ffx,a-al0 --json sr.json
# cost (test bed server on 5304), timing probes are wrong-output patches reverted by git checkout
OUT=$D/bench-1080p.jsonl node $D/bench.mjs 3 200
python3 $D/cost-hacks.py uniform && PAGES_FILTER='^default$' node $D/bench.mjs 3 200; git checkout -- packages/denoiser-realtime/src/shaders/shadow.ts
```

## 10. Needs from T0 / other tracks

- **T0-scorecard:** (1) the calm number's motion compensation must use a **bilinear** history (or another interpolating
  reprojection), not the max-weight tap: on a moving camera the tap switch reads a penumbra's gradient as boil and flips
  rankings (§3 item 3; `knot-boil.mjs` `histOp` is a reference implementation, 20 lines). (2) Report a **tail percentile
  (p99) or a pop count next to the RMS**: our gap to FFX is in the tail (1.4–2.9× p99) while the RMS is within ±30 % and
  sometimes favours us. (3) Regions: under camera motion "static penumbra" loses its edge-adjacent pixels to the
  changing region, so report region pixel counts with each number. These three are the calibration questions for T1.
- **T0-scenes:** G2 needs (a) the free-running page's own camera drift (0.25 px/frame) with the knot turning — that is what
  Dennis watched; my local `knot-drift` path replays it (`pose(camera, 0, f / 60)`), (b) a held-camera twin and a
  frozen-knot twin as controls, (c) a sun-lit moving-occluder view (`sponza-move` is where the gap is largest), (d) one
  fast-camera segment (orbit-class) for the stratification limit. 2048-ray per-pose references were enough (reference
  boil 0.003 in penumbrae).
- **T1 (Dennis):** blind pairs worth asking: shipped vs FFX on the drift (does the tail difference show?), shipped vs
  `antiLagNoise` + `stabilizeBox: 0.1` (calm vs tracking on `sponza-move`), and whether contact pops (q23 / q29) bother him
  more than the softer contacts without them.
- **T0-native:** SIGMA's output on the same drift capture would tell whether a production shadow denoiser keeps p99 near
  the reference's on 1-ray input (black-box only).
- **GPU queue:** short replay batches lost the lock to back-to-back batches for ~40 min twice; a FIFO ticket (e.g. a
  queue file) instead of `mkdir` polling would make the lock fair.

## Phase 2 build (2026-11-28)

_Agent S, implementer role (RULES.md §8): no NRD / NRD-Sample code, README, fork or port opened. Branch `sprint/realtime`,
shared checkout (Track D edits the SVGF core in parallel: replays ran on a frozen copy of the package `src/` with only
the two Track S files from the working tree, `RT_REALTIME_SRC`). Windows laptop, RTX 3060 Laptop GPU (every run printed
the adapter: `nvidia / ampere / NVIDIA GeForce RTX 3060 Laptop GPU`). Items 1–3 of TRACKS "S" (fix plan §7 items 1–3);
items 4–6 not built (tune list / later)._

### Options

| option | default | what it does |
|---|---|---|
| `antiLagSignificance` (k) | 0 (off) | One significance test for the temporal clamp and its anti-lag restart. The clamp compares two noisy means (the 5×5 raw mean, whose standard error the 0.4σ√(25/n) window already holds, and the history, an (A + 1)-sample mean with standard error σ/√(A + 1)). With k > 0 the window becomes √(window² + (k·σ/√(A+1))²) and the restart fires only where the history is outside it by more than k·σ/√(A+1) more (edgeBox's extra move at hard edges still restarts). Replaces the phase-1 experiments `clampHistoryNoise` / `antiLagNoise` when set (they stay, as experiments, until phase 3 prunes). |
| `stabilizeBoxSigma` (k) | 0 (off) | The stabilizer's box gate width = `stabilizeBox` + k·E/√(A + 1), E = the accumulated H18 noise estimate (already in the geometry texture's roughness byte), A = temporal history length. The 3×3 output range is gradient (the constant, resolution-scaled box) plus leftover noise (this term, not resolution-scaled); `stepTest` makes E = 0 at clean hard steps, so hard edges keep the constant box. Needs `noiseBlend` > 0 (default). One extra 8-byte texel read per stabilized pixel. |
| `uniformFastPath` | false | Exact shortcuts in the temporal pass: in an 8×8 tile whose shared raw tile (with halo) is all 0 or all 1, the 25-tap clamp sums, the H18 noise estimate (+ step test) and the edgeBox 3×3 loop are replaced by their known values (mean = value, σ = 0, E = 0, min = max = value); wherever the 4 history taps agree, the Catmull-Rom fetch is skipped (its clamp to the taps' range returns that value anyway). Bit-identical output by construction. Needs `clampGeometry` (default true). |

All three are opaque-path only (ignored with `translucency`), pipeline variants (the default WGSL text is unchanged:
2715 generated variant texts compared before / after each commit, `wgsl-check`), with a review-bench row
(`examples/three-temporal/src/review/options.ts`) and a preset on `realtime-shadows.html` (keys 6–9: `sig`, `box`,
`p2` = items 1 + 2, `fast`). No replay setting row was needed: the registry passes any `sh.<option>`.

### Commits

- `f880b71` item 1, `antiLagSignificance` (+ `knot-boil.mjs --frames N` for short replays).
- `eeb4be1` item 2, `stabilizeBoxSigma`.
- `eefdea6` item 3, `uniformFastPath`.
- this report + `results/data/s/p2/` (scripts, scores, the fast-scorecard table) in the commit after. The scripts carry
  the scratch paths of this run (`C:\dev\sprint-work\s`, deleted afterwards: a junction to the read-only capture,
  `outputs/`, frozen `src-*` copies made by `mk-src.sh`); change them to reuse.

Each commit: `tsc --noEmit` clean for `packages/denoiser-realtime` and `examples/three-temporal` (the only error in the
checkout was Track D's unfinished `shaders/gradient.ts`, `TS6133` unused `i`, not ours), default WGSL identical
(`p2/wgsl-check.mjs`: 2715 temporal / spatial / stabilize / tiles / translucency variant texts, base vs working tree),
default replay byte-identical (below). Only the Track S hunks of `options.ts` were committed for item 3 (Track D had
uncommitted rows in the same file; staged with `git update-index` from HEAD + our row).

### Measurements

**Byte identity** (replay `golden-G2-occluder`, first 32 frames, `p2/replay.sh` + `p2/cmp.sh`, frozen `src/`; HEAD
`3794e90` = `base-def`):

| run | vs | identical frames |
|---|---|---|
| defaults after item 1 / 2 / 3 | `base-def` | 32 / 32 each |
| `uniformFastPath: true` | `base-def` | **32 / 32** |
| `uniformFastPath` + items 1 + 2 (k = 1) | items 1 + 2 without it | **32 / 32** |

So item 3 changes nothing on any tile, uniform or not (NVIDIA / D3D12; the shortcuts are exact algebra, but a Metal
check on the M5 is still owed before it becomes a default).

**One fast scorecard run for all three items** (Tooling's `--fast` was documented in `tools/scorecard/README.md` by
then; one scene, three variants, all 64 frames, 6.2 min, adapter line `NVIDIA GeForce RTX 3060 Laptop GPU`):

```sh
tools/gpu-lock.sh "S scorecard fast" timeout 600 node tools/scorecard/run.mjs --fast --scenes G2-golden-occluder \
  --work C:/dev/sprint-work/s/sc-work --out C:/dev/sprint-work/s/sc-out \
  --variant "sig1:sh.antiLagSignificance=1" --variant "box1:sh.stabilizeBoxSigma=1" --variant "fast:sh.uniformFastPath=true"
```

G2-golden-occluder / visibility (table: `results/data/s/p2/scorecard-fast-G2.md`; regions smooth · dense · moving):

| row | calm k = 8 | boil k = 1 | p99 k = 1 | FLIP | PSNR | lag (start) | bias |
|---|---|---|---|---|---|---|---|
| ours (shipped) | 0.0030 · 0.0106 · 0.0229 | 0.0010 · 0.0056 · 0.0140 | 0.003 · 0.018 · 0.060 | 0.0195 | 36.39 | 2 | −0.19 |
| FFX | 0.0030 · 0.0102 · **0.0190** | 0.0007 · 0.0054 · 0.0219 | 0.003 · 0.012 · 0.104 | 0.0480 | 28.57 | 0 | +0.04 |
| + `antiLagSignificance: 1` | **0.0026 · 0.0095** · 0.0213 | 0.0008 · **0.0042 · 0.0117** | 0.002 · 0.013 · **0.048** | **0.0190** | 36.16 | 1 | −0.14 |
| + `stabilizeBoxSigma: 1` | 0.0028 · 0.0102 · 0.0221 | 0.0008 · 0.0052 · 0.0126 | 0.002 · 0.015 · 0.056 | 0.0195 | 36.38 | 2 | −0.19 |
| + `uniformFastPath` | identical to shipped in every column | | | | | | |
| native SIGMA (imported) | 0.0286 · 0.0720 · 0.2535 | | | 0.0503 | 21.48 | 0 | −0.98 |

(The scorecard's GPU-ms column for variants is copied from the committed baseline, so it is not a measurement here.)

**Static penumbra and moving region** with the phase-1 scorer (`knot-boil.mjs`, bilinear history, first 32 frames,
`p2/kb-i2.txt`), the numbers the fix plan was written against:

| row | static penumbra boilG / p99 / PSNR | moving region boilG / p99 / PSNR / trail |
|---|---|---|
| ours (shipped) | 0.0056 / 0.0192 / 28.47 | 0.0111 / 0.0510 / 28.91 / −0.0016 |
| FFX | 0.0051 / 0.0112 / 20.55 | 0.0095 / 0.0367 / 19.48 / −0.0211 |
| item 1, k = 1 | **0.0041** (−27 %) / 0.0128 (−33 %) / 28.21 | **0.0078** (−30 %) / **0.0320** / 28.92 / −0.0002 |
| item 2, k = 1 | 0.0050 (−11 %) / 0.0141 (−27 %) / 28.49 | 0.0087 (−22 %) / 0.0377 / 28.79 / −0.0011 |
| items 1 + 2 | **0.0038** (−32 %, 0.75× FFX) / **0.0101** (−47 %, 0.90× FFX) / 28.20 | **0.0069** (0.73× FFX) / **0.0287** / 28.67 / +0.0002 |

- Item 1 alone puts static-penumbra boil below FFX and closes most of the p99 gap (1.71× → 1.14× FFX); items 1 + 2
  together are below FFX on both, the phase-1 target, on this capture. The moving region gets calmer too and keeps
  its accuracy (28.9 dB vs FFX 19.5); the cost is −0.26 dB static-penumbra PSNR (knot-boil) / −0.23 dB pooled
  (scorecard); the scorecard's own penumbra PSNR goes *up* +0.35 dB (29.05 → 29.40, `p2/score-i2.json`: different
  region and frame set), and the start-up lag drops 2 → 1 frame.
- Item 2: debug `weight` with it on (`p2/kb-i2dbg.txt`): 13 % of static-penumbra pixels unstabilized, mean weight
  0.37. No PSNR cost (+0.02 static penumbra, −0.12 moving). Smaller than the constant 2× box of phase 1 on the knot
  captures; k is the knob (tune list).
- **Not measured here: the tracking side on sun-lit moving occluders** (`sponza-move`, `bistro-move`, where phase 1
  saw the −0.9 … −2 dB cost of each half): those captures are not on this machine. G2-occluder's moving region shows
  no loss, but its moving region is small (899 px/frame).

**Cost (item 3)**, 1080p test bed (`examples/realtime-denoiser`, `mode=bench&preset=full&path=orbit`, 200 frames after
20 warm-up, one configuration per page, throwaway page first, rounds alternating, GPU lock held; `p2/bench.sh`,
`p2/bench-win.mjs`, frozen `src/` with item 3; raw `p2/bench-i3*.jsonl|log`):

```sh
PAGES='[["shadows default","denoiser=shadows","orbit"],["shadows uniformFastPath","denoiser=shadows&sh.uniformFastPath=true","orbit"],["ffx-shadows","denoiser=ffx-shadows","orbit"]]' \
  tools/gpu-lock.sh "S item3 cost retry" timeout 600 bash p2/bench.sh <frozen src> 3 200 bench-i3b.jsonl
```

| run (GPU ms, median of 200 frames) | ours default: total / temporal | `uniformFastPath`: total / temporal | FFX total |
|---|---|---|---|
| bench 1, round 1 | 1.025 / 0.705 | 0.748 / 0.501 | 0.827 |
| retry, round 1 | 0.937 / 0.635 | 0.773 / 0.515 | 0.682 |
| retry, round 2 | 1.000 / 0.682 | 0.932 / 0.622 | 0.739 |
| retry, round 3 | 2.584 / 0.708 | 1.027 / 0.678 | 0.779 |

**The laptop's clock state moved between pages in every round** (the fixed-cost `tiles` pass read 0.0061 → 0.0072 ms,
the unchanged spatial passes moved by up to 20 % between neighbouring pages; the first bench's rounds 2–3 and every
`thin` page were 2–4× high and are not used). Raw deltas (−0.03 … −0.20 ms in the temporal pass) are therefore mostly
clock. Normalised to the spatial passes of the same page (code the option doesn't touch), the temporal pass is
**3–5 % cheaper with `uniformFastPath`, about −0.02 … −0.035 ms** at 1080p on `orbit`: well short of the −0.08 … −0.15
estimated in §6. The exact shortcuts remove the clamp sums, E and the Catmull-Rom fetch, but the uniform tiles still
reproject and load the 4 history taps (they must, to carry A / g / n_g / E bit for bit), and that is most of the
probe's −0.19 ms ceiling. On this machine ours is 0.94–1.0 ms vs FFX 0.68–0.78 ms (orbit, same rounds); the 0.6 ms
target is for the M5 Pro and not compared here. `thin` not measured (contended twice; rule 7: stopped).

### Tune list (phase 3; no sweeps were run)

| parameter | range | number it should move | other side |
|---|---|---|---|
| `antiLagSignificance` k | 0.5 … 2 | static-penumbra p99 / pop %, k = 1 boil (down as k grows) | moving-region PSNR and lag on `sponza-move` / `bistro-move` (phase 1: k = 2 / 3 cost more tracking than 1) |
| split of k between the window (quadrature term) and the restart margin (one k today) | window k_w ∈ [0, k] | static-penumbra PSNR (the window term reduces clamp bias: phase 1's `clampHistoryNoise` +0.7 … 1 dB) | tracking (the window term lets a moving shadow lag) |
| `antiLagGain` with item 1 on | 8 … 64 | pops that survive the significance test (graded instead of full restarts) | lag after a real change |
| `stabilizeBoxSigma` k | 0.5 … 3 | unstabilized share of penumbra pixels (debug `weight`), static p99, k = 8 calm | edge sharpness / moving PSNR (−0.12 dB at k = 1) |
| `stabilizeBox` (constant) with item 2 on | 0.03 … 0.05 @1080p | edge sharpness on fast hard edges (the σ term covers the noise part, so the constant can shrink) | calm in wide smooth penumbrae |
| √(A + 1) in item 2 | A vs min(A, cap) | box on short-capped near-hard edges | — |
| `uniformFastPath` | none (exact) | — | — |

### Risks

- **Tracking on sun-lit moving occluders is unmeasured for items 1–2** (no `sponza-move` / `bistro-move` capture on
  this machine). Phase 1 measured each half of item 1 at −0.9 … −2.0 dB changing-region PSNR there and 0.6–0.7 frames
  of lag (shipped 0), still ahead of FFX. Rule 9 will flag it against shipped: Dennis's call on the bench.
- Item 2 relies on E being 0 at clean steps, i.e. on `stepTest` (default on). With `stepTest: false`, E is large at
  every hard edge, the box widens there and the stabilizer blurs it (the −5.5 dB mechanism of M4 §12.3).
- Item 3 is exact algebra, checked byte for byte on NVIDIA / D3D12 only. A shader compiler that contracts the
  remaining arithmetic differently across the new branches could in principle move a bit; check on Metal before
  making it a default. Its saving is limited: the reprojection (4 geometry + 4 history loads) still runs in uniform
  tiles, because g / A / n_g / E must be carried exactly.
- G2-occluder's moving region is small (899 px/frame); the moving-region numbers have few pixels behind them.

### What phase 3 should try first

1. Look at preset `p2` (items 1 + 2, k = 1) on `realtime-shadows.html` and the bench rows; replay `sponza-move` /
   `bistro-move` (Mac captures) with `sh.antiLagSignificance=1&sh.stabilizeBoxSigma=1` for the tracking side. If it
   holds, propose both as defaults (calm below FFX on G2 in mean and p99, FLIP unchanged).
2. Prune: with item 1 in, drop `clampHistoryNoise` and `antiLagNoise` (it replaces them) and `debugStabilize` if no
   one uses it.
3. `uniformFastPath` default on after a Metal byte check (it can't change quality); then the next cost step is the
   reprojection in uniform tiles (carry A / g / n_g / E from one tap, an inexact path that needs its own byte budget),
   or fix-plan item 4 (`clampGeometry` cost split).

## Phase 3: tune and prune (2026-11-29)

_Agent P3-S, spec / implementer role (RULES.md §8): no NRD / NRD-Sample code, README, fork or port opened. Branch
`sprint/realtime`, shared checkout; every replay ran on a frozen copy of the package `src/` (`git archive HEAD`, plus the
two Track S files where stated: `p3/mk-src.sh`, `RT_REALTIME_SRC`), so other tracks' edits never reached a measurement.
Windows laptop, RTX 3060 Laptop GPU (every run printed `GPU adapter: NVIDIA GeForce RTX 3060 Laptop GPU`). Scratch in
`C:\dev\sprint-work\s3` (junctions to the read-only captures, outputs), deleted at the end; tables in
`results/data/s/p3/`._

Two scorers on the same outputs, all 48 scored frames of `golden-G2-occluder` (the fast scorecard's frame set):

- the **fast scorecard** (`tools/scorecard/run.mjs --fast --scenes G2-golden-occluder`): calm k = 8 / k = 1 per region
  (smooth · dense · moving), disoccluded k = 1, p99, FLIP, pooled PSNR, lag, bias;
- the **phase-1 scorer** `knot-boil.mjs --frames 48` on the kept outputs (`--keep`, no GPU): static-penumbra boilG / p99,
  moving-region boilG, per-region PSNR. These are the "calm static / p99 / moving" numbers of the target. Phase 2 quoted
  them over the first 32 frames (shipped 0.0056 / 0.0192 / 0.0111, FFX 0.0051 / 0.0112 / 0.0095); over 48 frames shipped
  is 0.0054 / 0.0177 / 0.0108 and FFX 0.0047 / 0.0100 / 0.0084, so every comparison below is within one run and one frame set.

Rule-9 limits used for "no regression" (TASKS rule 9): pooled PSNR ≥ −0.1 dB, FLIP ≤ +5 %, boil ≤ +5 % in every region
(only counted where it ends above both the reference's own and shipped's), on this one scene.

### Tune runs (5 allowed; each ≤ 10 min under the lock)

Every run:

```sh
RT_REALTIME_SRC='C:\dev\sprint-work\s3\src-head\packages\denoiser-realtime\src' \
tools/gpu-lock.sh "P3-S tune runN" timeout 600 node tools/scorecard/run.mjs --fast --scenes G2-golden-occluder --port 5304 \
  --keep --work C:/dev/sprint-work/s3/runN --out C:/dev/sprint-work/s3/runN/scorecard --variant "<name>:<settings>" ...
RT_CAPTURE_DIR='C:\dev\sprint-work\s3' node docs/research/rt-denoiser/results/data/s/knot-boil.mjs golden-G2-occluder \
  shadows,ffx-shadows,ours_<name>--shadows,... --outputs C:/dev/sprint-work/s3/runN/outputs --frames 48
```

Variant names: `sK` = `antiLagSignificance: K`, `bK` = `stabilizeBoxSigma: K`, `gK` = `antiLagGain: K`, `cX` =
`stabilizeBox: 0.X`. Full tables: `p3/runN-scorecard.md`, `p3/runN-kb.txt`. Runs 4 and 5 add G4 (`golden-G4-pan-light-on`,
the fast scorecard's other shadow scene: a camera pan and a light switched on) and use shadows-only rows
(`--rows-file p3/run4-rows.json --rows ffx,sh,...`, so no SVGF replays).

| run | variants | time | why this run |
|---|---|---|---|
| 1 | `s05b1`, `s05b2`, `b3` | 5.9 min | phase 2's k = 1 pair cost −0.23 dB pooled: does a smaller significance k cost less, and how far does the box alone go? |
| 2 | `s2`, `s2b1`, `s2b2` | 8.3 min | run 1: k = 0.5 cost *more* (−0.44 dB) and `b3` blew up disocclusions: try the other direction |
| 3 | `s3b1`, `s2b1g16`, `s2b1c03` | 6.3 min | run 2: k = 2 gains PSNR; one step further, plus the gain and the smaller constant box with σ on |
| 4 | `s2b1`, `s3b1`, `s4b1` on G2 + G4 | 7.1 min | run 3: k = 3 better again; check the trend's end and the light-change lag on G4 |
| 5 | `s3`, `b1`, `s3b05` on G2 + G4 | 6.0 min | run 4: G4 loses −0.24 … −0.29 dB pooled with both on; which half costs it? |

**G2, fast scorecard** (calm k = 8 and k = 1 as smooth · dense · moving; p99 at k = 1 dense · moving; bold = meets / beats FFX):

| row | calm k = 8 | boil k = 1 | disocc k = 1 | p99 | FLIP | PSNR | lag | bias |
|---|---|---|---|---|---|---|---|---|
| reference's own | 0.0012 · 0.0053 · 0.0191 | 0.0004 · 0.0007 · 0.0086 | 0.0003 | | 0 | ∞ | | 0 |
| shipped | 0.0030 · 0.0106 · 0.0229 | 0.0010 · 0.0056 · 0.0140 | 0.0008 | 0.018 · 0.060 | 0.0195 | 36.39 | 2 | −0.19 |
| FFX | 0.0030 · 0.0102 · 0.0190 | 0.0007 · 0.0054 · 0.0219 | 0.0046 | 0.012 · 0.104 | 0.0480 | 28.57 | 0 | +0.04 |
| `s05b1` | 0.0026 · 0.0095 · 0.0212 | 0.0007 · 0.0041 · 0.0112 | 0.0012 | 0.011 · 0.048 | 0.0195 | 35.95 | 1 | −0.15 |
| `s05b2` | 0.0026 · 0.0093 · 0.0198 | 0.0006 · 0.0038 · 0.0093 | 0.0018 | 0.010 · 0.041 | 0.0195 | 35.92 | 1 | −0.15 |
| `b3` | 0.0027 · 0.0096 · 0.0196 | 0.0006 · 0.0040 · 0.0089 | **0.0038** | 0.010 · 0.039 | 0.0195 | 36.35 | 2 | −0.19 |
| `s2` | 0.0026 · 0.0093 · 0.0207 | 0.0008 · 0.0040 · 0.0108 | 0.0006 | 0.013 · 0.046 | 0.0183 | 36.70 | 1 | −0.16 |
| `s2b1` | 0.0025 · 0.0091 · 0.0202 | 0.0007 · 0.0037 · 0.0101 | 0.0006 | 0.011 · 0.044 | 0.0183 | 36.66 | 2 | −0.16 |
| `s2b2` | 0.0025 · 0.0090 · 0.0191 | 0.0006 · 0.0035 · 0.0088 | 0.0018 | 0.009 · 0.040 | 0.0183 | 36.63 | 2 | −0.16 |
| `s2b1g16` | 0.0025 · 0.0090 · 0.0201 | 0.0007 · 0.0037 · 0.0099 | 0.0006 | 0.010 · 0.044 | 0.0185 | 36.62 | 2 | −0.17 |
| `s2b1c03` | 0.0025 · 0.0092 · 0.0205 | 0.0007 · 0.0038 · 0.0104 | 0.0006 | 0.011 · 0.045 | 0.0183 | 36.68 | 2 | −0.16 |
| **`s3b1`** | 0.0025 · 0.0090 · 0.0200 | 0.0007 · 0.0036 · 0.0098 | 0.0006 | 0.010 · 0.043 | 0.0179 | 36.94 | 2 | −0.19 |
| `s4b1` | 0.0025 · 0.0090 · 0.0199 | 0.0007 · 0.0035 · 0.0096 | 0.0006 | 0.010 · 0.043 | 0.0177 | 37.02 | 2 | −0.20 |
| `s3` | 0.0026 · 0.0093 · 0.0205 | 0.0008 · 0.0039 · 0.0103 | 0.0006 | 0.012 · 0.045 | 0.0179 | 36.98 | 2 | −0.19 |
| `b1` | 0.0028 · 0.0102 · 0.0221 | 0.0008 · 0.0052 · 0.0126 | 0.0012 | 0.015 · 0.056 | 0.0195 | 36.38 | 2 | −0.19 |
| `s3b05` | 0.0025 · 0.0091 · 0.0203 | 0.0007 · 0.0038 · 0.0101 | 0.0006 | 0.011 · 0.044 | 0.0179 | 36.96 | 2 | −0.19 |

**G2, phase-1 scorer** (`knot-boil.mjs`, 48 frames; the target's three calm numbers, ≤ FFX in bold) **and G4** (fast scorecard):

| row | static penumbra boilG | static p99 | moving boilG | moving PSNR | disocc PSNR (boilG) | G4 PSNR | G4 FLIP | G4 lag (light) |
|---|---|---|---|---|---|---|---|---|
| shipped | 0.0054 | 0.0177 | 0.0108 | 28.60 | 38.61 (0.0009) | 23.43 | 0.0615 | 11 |
| FFX | 0.0047 | 0.0100 | 0.0084 | 19.26 | 26.80 (0.0046) | 18.41 | 0.1665 | 9 |
| `s05b1` | **0.0039** | **0.0100** | **0.0074** | 28.16 | 36.68 (0.0012) | | | |
| `s05b2` | **0.0035** | **0.0078** | **0.0057** | 27.97 | 34.61 (0.0018) | | | |
| `b3` | **0.0038** | **0.0082** | **0.0056** | 27.67 | 32.21 (0.0040) | | | |
| `s2` | **0.0038** | 0.0120 | **0.0064** | 28.51 | 36.65 (0.0007) | | | |
| `s2b1` | **0.0035** | **0.0094** | **0.0060** | 28.23 | 36.16 (0.0007) | 23.19 | 0.0618 | 11 |
| `s2b2` | **0.0033** | **0.0075** | **0.0050** | 28.11 | 34.44 (0.0018) | | | |
| `s2b1g16` | **0.0035** | **0.0093** | **0.0056** | 28.24 | 36.16 (0.0007) | | | |
| `s2b1c03` | **0.0036** | 0.0103 | **0.0061** | 28.34 | 36.50 (0.0007) | | | |
| **`s3b1`** | **0.0035** | **0.0093** | **0.0056** | 28.31 | 36.02 (0.0007) | 23.16 | 0.0617 | 11 |
| `s4b1` | **0.0034** | **0.0091** | **0.0057** | 28.06 | 36.14 (0.0007) | 23.14 | 0.0617 | 11 |
| `s3` | **0.0038** | 0.0118 | **0.0060** | 28.61 | 36.47 (0.0007) | 23.32 | 0.0605 | 11 |
| `b1` | 0.0049 | 0.0132 | 0.0085 | 28.45 | 36.68 (0.0012) | 23.26 | 0.0627 | 11 |
| `s3b05` | **0.0036** | 0.0103 | **0.0058** | 28.48 | 36.40 (0.0008) | 23.28 | 0.0609 | 11 |

What the runs say:

- **The significance k works the other way round from the tune list's guess.** k = 0.5 costs −0.44 dB pooled, k = 1
  −0.23 (phase 2), k = 2 **+0.31**, k = 3 +0.59, k = 4 +0.63 on G2. A small k widens the window only a little but still
  stops restarts, so a clamped, biased history lives on (phase 1's `antiLagNoise` mechanism); a large k mostly stops the
  clamp from moving a history that agrees within its own noise, which is phase 1's `clampHistoryNoise` gain (+0.7 … 1 dB
  static penumbra). Static-penumbra PSNR: 28.53 → 29.30 at k = 3. The moving region on G2 gives back 0 … −0.5 dB
  (still +9 dB over FFX); lag on G2 (start) and after G4's light change is unchanged.
- **The σ box needs the significance test with it.** Alone it is mild at k = 1 (p99 still 1.3× FFX) and at k = 3
  it wrecks disocclusions (boil 0.0009 → 0.0040, −6.4 dB on the 323 px/frame of disoccluded pixels): with a short
  history E / √(A + 1) is large, the box opens and the stabilizer keeps blending its stale history. With significance
  k ≥ 2 on, box k = 1 keeps disocclusions at 0.0007 (below shipped); k = 2 does not (0.0018).
- `antiLagGain: 16` with significance on: no change in calm, −0.04 dB, FLIP +1 %. `stabilizeBox: 0.03` with σ on: a little
  less calm (p99 0.0103), no gain elsewhere. Both stay as they are.
- **G4 is where every combination loses.** Pooled PSNR on G4: `s3` −0.11 dB, `b1` −0.17, `s3b05` −0.15, `s2b1` −0.24,
  `s3b1` −0.27, `s4b1` −0.29 (FLIP +0.3 … +2 %, every boil region a little lower, lag unchanged). G4's shadows are
  noisy (our pooled PSNR 23.4, FFX 18.4), the camera pans; which pixels lose was not split out (next step below).
- The fast scorecard's own gate "calm k = 8 moving ≤ FFX" stays failed by every variant (best 0.0191 vs FFX 0.0190):
  the reference's own k = 8 moving boil is 0.0191, so FFX sits at the floor there by lagging. The knot-boil moving-region
  number (bilinear history, gated by the reference's own second difference) is the one the target was written against.

### Decision: no quality default flipped

The target (calm static boil, static p99 and moving boil ≤ FFX on G2, FLIP better than FFX) is met by `s2b1`, `s2b1g16`,
**`s3b1`** and `s4b1` (and `s05b2`, `s2b2`, `b3`, which break other rules), and on G2 alone `s3b1` passes rule 9 with room
(+0.55 dB pooled, FLIP −8 %, every boil region lower, disoccluded included). But each of them costs **−0.24 … −0.29 dB
pooled on G4**, past rule 9's −0.1 dB, and the only variants near the limit there (`s3` −0.11, `s3b05` −0.15) miss the
G2 p99 target (0.0118 / 0.0103 vs FFX 0.0100). Per the brief, nothing is flipped. **Best candidate: `{ antiLagSignificance:
3, stabilizeBoxSigma: 1 }`** (G2: static 0.0035 / p99 0.0093 / moving 0.0056 vs FFX 0.0047 / 0.0100 / 0.0084, PSNR 36.94
vs 36.39, FLIP 0.0179 vs 0.0195; G4: 23.16 vs 23.43 dB). The bench rows' candidates and a `p3` preset on
`realtime-shadows.html` now point at it (defaults unchanged). What would settle it: split G4's −0.27 dB by region and by
frame (is it the pan's moving edges, the light-on event, or the disocclusions at the frame edge?), then Dennis's eye on
`knot-orbit` and a G4-like pan with the candidate on.

### Defaults commit: `uniformFastPath` on (the only flip)

`uniformFastPath: false → true`. Byte check on this machine (NVIDIA / D3D12), replays from the frozen HEAD src
(`p3/replay.sh`, `p3/cmp.sh`), all frames:

```sh
tools/gpu-lock.sh "P3-S fastpath byte check" timeout 600 bash -c "bash p3/replay.sh <src-head> golden-G2-occluder 64 def:denoiser=shadows \
  fast:'denoiser=shadows&sh.uniformFastPath=true' cand:'...&sh.antiLagSignificance=3&sh.stabilizeBoxSigma=1' candfast:'...&sh.uniformFastPath=true' \
  && bash p3/replay.sh <src-head> three-knot-orbit 40 def:denoiser=shadows fast:'denoiser=shadows&sh.uniformFastPath=true'"
```

| pair | identical frames |
|---|---|
| golden-G2-occluder, defaults vs + `uniformFastPath` | **64 / 64** |
| golden-G2-occluder, candidate (`s3b1`) vs candidate + `uniformFastPath` | **64 / 64** |
| three-knot-orbit (moving camera), defaults vs + `uniformFastPath` | **40 / 40** |
| control: golden-G2-occluder defaults vs candidate | 1 / 64 (the compare does see differences) |

So the new default's output is the shipped output bit for bit on this machine, and the before / after rows are the same
row (G2, fast scorecard and knot-boil, 48 frames):

| row | calm static boilG / p99 / moving boilG (knot-boil) | calm k = 8 smooth · dense · moving | FLIP | PSNR | lag | bias |
|---|---|---|---|---|---|---|
| shipped before | 0.0054 / 0.0177 / 0.0108 | 0.0030 · 0.0106 · 0.0229 | 0.0195 | 36.39 | 2 | −0.19 |
| new default (`uniformFastPath` on) | identical bytes: 0.0054 / 0.0177 / 0.0108 | 0.0030 · 0.0106 · 0.0229 | 0.0195 | 36.39 | 2 | −0.19 |
| FFX | 0.0047 / 0.0100 / 0.0084 | 0.0030 · 0.0102 · 0.0190 | 0.0480 | 28.57 | 0 | +0.04 |
| best candidate `s3b1` (not flipped) | 0.0035 / 0.0093 / 0.0056 | 0.0025 · 0.0090 · 0.0200 | 0.0179 | 36.94 | 2 | −0.19 |

Cost: phase 2 measured 3–5 % less temporal-pass time (−0.02 … −0.035 ms at 1080p `orbit`); not re-timed here.
The bench row `shadows.uniformFastPath` is now `default`, `shadows.antiLagSignificance`'s candidate is 3 (values 0 / 1 / 3),
and `realtime-shadows.html`'s preset 9 is the candidate (`p3`) instead of the fast path.

### Removed in phase 3

Each row: the option, why it went, and what replaces it. "Fixed" = an internal constant at its last default (`FIXED` in
`src/shadow.ts`); the passes read the same value as before, so output at the defaults is unchanged.

**Prune 1: superseded experiments, debug, deprecated alias**

| option | why | replacement |
|---|---|---|
| `clampHistoryNoise` | phase-1 experiment (window half of the significance test), superseded by `antiLagSignificance` (phase 2: one k for window and restart; §4.1, "Phase 2 build") | `antiLagSignificance` (opt-in; candidate 3) |
| `antiLagNoise` | phase-1 experiment (restart half), same | `antiLagSignificance` |
| `debugStabilize` | debug only (phase-1 diagnosis of the stabilizer weight / history age); no caller outside track S's own scripts | none (re-add as a local patch if needed; `knot-boil.mjs --debug` reads its old outputs only) |
| `antiLag` | deprecated alias of `antiLagGain` since 2026-10 (warned on use) | `antiLagGain` |

Prune 1 check: `p3/wgsl-check.mjs` (every temporal / spatial / stabilize / tiles / translucency variant that still exists,
3739 WGSL texts, HEAD before the prune vs the working tree): 0 differ. `tsc --noEmit` clean for denoiser-realtime,
denoiser-three, denoiser, three-temporal, realtime-denoiser and rt-capture. Replay byte check: after prune 2, below
(it covers both prune commits).

**Prune 2: lost every measured comparison, or flat (now internal constants)**

| option | evidence | fixed at |
|---|---|---|
| `anisotropy`, `anisotropyMax` | non-default lost: −0.26 … −2.7 dB on the test bed (M4.md §3 table, LESSONS "Shadow anisotropy ... only lost") | off, 4 |
| `stabilizeYoung` | non-default lost: std540-object 21.14 dB at 2 vs 22.24 with the clamp-distance anti-lag (M4.md §12.3) | 0 |
| `noiseYoung` | non-default lost: "below the constant blend" (M4.md §10.3) | 0 |
| `catmullRom` | non-default lost: bilinear history −0.65 dB (LESSONS, M4); phase 1 §4.6 ±3 % boil | true |
| `tileSkip` | non-default costs +0.49 ms at 1080p for no quality gain (M4.md §5, tracks/s.md §6: 1.114 vs 0.624 ms); a debug / cost-probe knob | true |
| `mergeMin` | non-default lost: −0.10 dB overall, contacts ±0 (SHADOWS-FOLLOWUPS.md contacts table, 33.09 vs 33.19); as part of `cand` −0.16 dB at 1080p live (SHADOWS-LOOK.md) | true |
| `freshBoost` | non-default lost: young radius boost k = 0.5 … 2 −0.01 … −0.18 dB (M4.md §3), worse again with the young mean (§10.3) | 0 |
| `antiLagHistory` | non-default lost: restart to A = 3 −1.6 dB on `light`, −1.4 on `object` (M4.md §12.2); with 2: lag on light changes (T3-light-changes.md §7) | 0 |
| `pass1Phase` | flat: 0 / 0.25 / 0.382 / 0.5 within ±0.012 dB (M4.md §10.6) | 0.382 |
| `maxScaleHistory` | flat: 3 / 7 / 15 within ±0.01 dB (M4.md §10.6); phase 1: 31 ±1 % boil (§4.6) | 7 |
| `youngFrames`, `youngTaper` | flat pooled (±0.03 dB, M4.md §11.5), 8 frames chosen for the frame-2 dip; never tuned since | 8, 0.25 |
| `youngRadius`, `youngMinPx` | 7×7 / 9×9 young mean worse than 5×5 (M4.md §10.3); gate value never tuned since v2 | 2, 1 |
| `clampMinTaps` | measured once (9 / 7 / 5 / 3 / 1, 3 chosen, M4.md §11.5); never tuned since | 3 |
| `clampEdgePx` | 1 / 3 / 4 lost (−0.03 / −0.02 / −0.1 dB, PROVENANCE v2.1 row) | 2 |
| `historyScale`, `minHistory` | the W_px² cap (PROVENANCE "history cap" row); never tuned since v1 | 1, 1 |
| `historyShrink` | phase 1: 1 (no shrink) ±3 % boil (§4.6); M4.md §12 row | 0.5 |
| `geometryTolerance`, `normalAngle` | spatial / clamp-window geometry weights; never tuned since v1 (SPEC W(x) shape) | 0.02, 30° |
| `normalWeight` | no normal weight in pass 2 lost −2.5 dB (PROVENANCE "tried and removed" row); structural | true |
| `noiseRadius` | 16 / 24 / 32 / 48 / 64: 32 best (PROVENANCE v2 blend row, M4.md §10) | 32 px @1080p |
| `terminatorRadius` | only used with `terminatorAnalytic: false` (default true since q24) | 16 px @1080p |

(`stabilizeAntiLag` was in this table at first; it is public again since the review fixes below.)

Kept on purpose: every option with a review-bench row (Dennis's toggles), the triage's open shadow questions (`clampGeometry`
608, `noiseCap` / `noiseCapSettled` / `backfacePass` / `stepTest` 679 / 926, translucency 791, `minRadius` / `floorE` /
`terminatorAnalytic` 978, `stepTest` / `edgeBox` / `rotationStep` 1026, `stabilizeBox` / `stabilizeAntiLag` 696 (the
stabilizer's own anti-lag gain, not the temporal `antiLagGain`; restored in the review fixes), `antiLagGain` 713,
`lightMotion` 1039), the shared-name options (`planeDistance`, `maxHistory`, `f16Rounding`, `normalThreshold` /
`normalTest`, `timestamps`, `light`) and the cost levers (`spatialPasses`, `youngMean`, `stabilize`, `uniformFastPath`).

Prune 2 checks: `p3/wgsl-check.mjs` 3739 texts, 0 differ (the constants feed the same params and variants). `tsc
--noEmit` clean for denoiser-realtime, denoiser-three, denoiser, three-temporal, realtime-denoiser and rt-capture. No
caller outside `docs/research` set any removed option (`sh.<name>` greps: only old results scripts, which got the
fixed value silently until review fix 2; they now stop with an error).

**Replay byte check, both prune commits** (NVIDIA / D3D12; reference = the pre-prune HEAD at the new defaults, i.e. the
`fast` / `candfast` replays of the defaults check; `p3/replay.sh` on frozen `src-p1` / `src-p2`, `p3/cmp.sh`):

| replay | identical frames |
|---|---|
| golden-G2-occluder, defaults, after prune 1 | 64 / 64 |
| golden-G2-occluder, candidate `s3b1`, after prune 1 | 64 / 64 |
| golden-G2-occluder, defaults, after prune 2 | 64 / 64 |
| golden-G2-occluder, candidate `s3b1`, after prune 2 | 64 / 64 |
| three-knot-orbit, defaults, after prune 2 | 40 / 40 |

**Option count: 71 → 41** (30 removed: 4 in prune 1, 26 in prune 2); **42** after the review fixes (`stabilizeAntiLag`
restored: 29 removed, 25 in prune 2).

### Final fast scorecard at the new defaults

```sh
RT_REALTIME_SRC='C:\dev\sprint-work\s3\src-final\packages\denoiser-realtime\src' \   # git archive of 7250d80
tools/gpu-lock.sh "P3-S final scorecard" timeout 600 node tools/scorecard/run.mjs --fast \
  --scenes G2-golden-occluder,G4-golden-pan-light-on --port 5304 --work C:/dev/sprint-work/s3/final --out C:/dev/sprint-work/s3/final/scorecard
```

4.3 min, the two fast scenes with a shadow signal, written to scratch (`p3/final-scorecard.md`; the committed scorecard is
untouched). The default `ours` row is `"visibility": "shadows"` (registry id `shadows`, `scenes.json`), and the frozen
src resolves `uniformFastPath ?? true`, so the row is the new defaults. It equals shipped in every column, as the byte
checks say it must:

| scene | row | calm k = 8 smooth · dense · moving | p99 dense · moving | FLIP | PSNR | lag | bias |
|---|---|---|---|---|---|---|---|
| G2 | ours (new defaults) | 0.0030 · 0.0106 · 0.0229 | 0.018 · 0.060 | 0.0195 | 36.39 | start 2 | −0.19 |
| G2 | FFX | 0.0030 · 0.0102 · 0.0190 | 0.012 · 0.104 | 0.0480 | 28.57 | start 0 | +0.04 |
| G4 | ours (new defaults) | 0.0130 · 0.0742 · 0.1659 | 0.266 · 0.512 | 0.0615 | 23.43 | start 0, light 11 | +1.49 |
| G4 | FFX | 0.0104 · 0.0447 · 0.0771 | 0.121 · 0.347 | 0.1665 | 18.41 | start 0, light 9 | +6.34 |

**Cost, one locked run** (not a gate check: the 0.6 ms gate is defined on the M5 Pro; this laptop's clocks move between
pages). 1080p test bed, `orbit`, 200 frames after 20 warm-up, 3 alternating rounds after a throwaway page, frozen
`src-final`; `p3/bench.sh` + `p3/bench-win.mjs` (copies of phase 2's), raw `p3/bench-p3.log`:

```sh
PAGES='[[...default...],[...uniformFastPath=false...],[...candidate...],[...ffx-shadows...]]' \
  tools/gpu-lock.sh "P3-S cost" timeout 600 bash p3/bench.sh <src-final> 3 200 bench-p3.jsonl
```

| GPU ms, median of 200 frames (rounds 1 / 2 / 3) | total | temporal |
|---|---|---|
| ours, new defaults (fast path on) | 0.941 / 0.944 / 0.970 | 0.625 / 0.628 / 0.646 |
| ours, `uniformFastPath: false` (= old defaults) | 0.975 / 0.991 / 1.105 | 0.660 / 0.674 / 0.719 |
| ours, candidate `s3b1` | 0.945 / 0.970 / 0.997 | 0.631 / 0.649 / 0.665 |
| FFX shadows | 0.861 / 0.867 / 0.720 | – |

Ours is ~1.1× FFX here (0.94 vs 0.86 ms, round 3's FFX page landed in a fast clock state); the fast path saves 0.03 …
0.07 ms of the temporal pass in the same rounds (5–10 %); the candidate costs ~+0.01 … 0.03 ms over the new default
(the stabilizer's extra E read). The M5 Pro gate stays open.

### Tune list left after phase 3

| item | what to try | why |
|---|---|---|
| G4's −0.27 dB with `s3b1` | split the loss by region and frame (pan edges, light-on event, frame-edge disocclusions) before any new k | the only thing stopping the candidate; G2 has room on every rule-9 number |
| σ box on short histories | gate the box's σ term by history length (e.g. E / √(A + 1) only above A ≥ 2, or min(A, cap)) | `b3` / `s2b2` lose disocclusions because a young history opens the box; a code change, not a value |
| split of k between window and restart | k_w for the quadrature window, k_r for the restart margin | the PSNR gain comes from the window (large k); the tracking cost may come from the restart margin |
| fix-plan items 4–6 | `clampGeometry` cost split, contacts hysteresis, fast-camera term | unchanged from phase 2 |

### Open items

_Checked 2026-12-25._ Done: the visual OK (#69) and an M5 cost run (0.52 to 0.68 ms, #55; the target is 0.7 ms now). **Still
open: the Metal byte check, and a fresh cost run with the defaults since then (#45).** The list below is the state of 2026-11-29.

- **Dennis's visual OK**: preset 9 (`p3`) on `realtime-shadows.html` and the bench rows `shadows.antiLagSignificance` (3) +
  `shadows.stabilizeBoxSigma` (1) on `knot-static` / `knot-orbit` and a panning view; nothing changed visually by
  default tonight (the only flip is bit-identical).
- **Metal byte check** of `uniformFastPath` (now default on): replay a capture on the M5 Pro with
  `sh.uniformFastPath=false` and `=true` and `cmp` the outputs (`p3/replay.sh`, `p3/cmp.sh`). If any byte differs, set
  the default back to false (one line in `resolveShadowOptions`).
- **M5 Pro cost gate** (≤ 0.6 ms at 1080p): not measured; this laptop says ~1.1× FFX.
- Not on this machine: `sponza-move` / `bistro-move` (tracking on sun-lit moving occluders) for the candidate.
- Old results scripts under `docs/research/rt-denoiser/results/data/**` still pass removed `sh.<option>` settings
  (e.g. `sh.catmullRom=false`, `sh.debugStabilize`). Since review fix 2 the replay registry throws on them and the
  example pages warn; the scripts under `results/data/s` carry a "predates the prune" header. SPEC.md still lists some
  removed option names (coordinator's file).

## Phase 3 review fixes (2026-11-29)

_Agent FIX-S, spec / implementer role (no NRD / NRD-Sample code opened). The three should-fix items of the independent
review of phase 3. Scratch `C:\dev\sprint-work\fixs` (junctions to the read-only captures, two synthetic captures,
outputs; deleted at the end). Replays on frozen srcs (`p3/mk-src.sh`, now with `P3_WORK` for the scratch folder)._

### 1. -0.0 and NaN visibility in the tile statistics (787b1e8)

The review's reading holds. `rawVis` was `clamp(v, 0, 1)`; each thread keeps `tHi = max(tHi, v)` from +0.0 and the
tile maximum `wgHi` is an `atomicMax` on the f32 bits. If a thread's `tHi` ends as -0.0 (bits 0x80000000) it beats every
positive value, `wgHi` reads -0.0, `wgMixed` = (−0.0 > 1 − 1) = 0, and with `uniformFastPath` `uHi == 0.0` holds, so a
tile with lit samples is taken as all 0. With the fast path off the same tile skips the normal tile and the young mean
(wrong geometry test, not black). WGSL lets an implementation ignore the sign of zero, so both outcomes are conformant.

Fix: `rawVis` = `select(0.0, min(v, 1.0), v > 0.0)` (−0.0 and NaN become +0.0, every other value is the clamp's), and
the sign bit is masked before the bit atomics `wgHi`, `wgLoInv` and `wgMinG` (the last had the same pattern on
`max(gAcc, 0.0)`). Both fast-path variants run this code.

**Byte check at the defaults** (NVIDIA RTX 3060 Laptop, D3D12; before = 3eb8ed9's src, after = + the fix):

```sh
export P3_WORK=C:/dev/sprint-work/fixs; P=docs/research/rt-denoiser/results/data/s/p3
bash $P/mk-src.sh before; bash $P/mk-src.sh after --wt
node $P/neg0-check.mjs make C:/dev/sprint-work/fixs 6
tools/gpu-lock.sh "FIX-S neg0 byte+synthetic" timeout 600 bash -c "for s in before after; do SRC=<src-\$s>
  bash $P/replay.sh \$SRC golden-G2-occluder 16 \$s:denoiser=shadows \${s}NoFast:'denoiser=shadows&sh.uniformFastPath=false'
  bash $P/replay.sh \$SRC three-knot-orbit 16 \$s:denoiser=shadows
  bash $P/replay.sh \$SRC neg0-g2 6 (same two runs); bash $P/replay.sh \$SRC nan-g2 6 \$s:denoiser=shadows; done"   # 6.1 min
bash $P/cmp.sh golden-G2-occluder before after          # and the other pairs
node $P/neg0-check.mjs cmp C:/dev/sprint-work/fixs golden-G2-occluder/before neg0-g2/before neg0-g2/after ...
```

| pair | identical frames |
|---|---|
| golden-G2-occluder, defaults (fast path on), before vs after | 16 / 16 |
| golden-G2-occluder, `uniformFastPath: false`, before vs after | 16 / 16 |
| three-knot-orbit (moving camera), defaults, before vs after | 16 / 16 |

**Synthetic check.** `p3/neg0-check.mjs make` writes the first 6 frames of golden-G2-occluder with every 0 visibility
texel stored as -0.0 (`neg0-g2`, 549,980 texels) or every 16th one as NaN (`nan-g2`, 33,791); a correct denoiser gives
the original capture's output on both. `neg0-check.mjs cmp` compares by bits and by value per frame. `p3/neg0-probe.mjs`
prints what the ops do on an adapter (inputs from a storage buffer, nothing constant-folded):

| adapter (`CHROME_FLAGS`) | `clamp(-0, 0, 1)` | `max(+0, -0)` | `clamp(NaN, 0, 1)` | `max(+0, NaN)` | new `rawVis(-0)` / `(NaN)` |
|---|---|---|---|---|---|
| NVIDIA, D3D12 (default) | +0 | +0 | 0 | 0 | +0 / +0 |
| NVIDIA, D3D11 (`--use-webgpu-adapter=d3d11`) | +0 | +0 | 0 | 0 | +0 / +0 |
| SwiftShader, Vulkan (`--use-webgpu-adapter=swiftshader --enable-unsafe-swiftshader`) | +0 | **-0** | 0 | 0 | +0 / +0 |
| Intel UHD (`--use-webgpu-power-preference=force-low-power`) | no adapter in headless Chrome (`requestAdapter` null) | | | | |

So on every adapter here the old clamp already turns -0.0 into +0.0, and the old code gives the control output on the
synthetic captures: NVIDIA D3D12, before = after = control, 6 / 6 frames on `neg0-g2` (fast path on and off) and on
`nan-g2`. The hazard needs two things: a `max` that returns the -0.0 operand (SwiftShader does, a shipping backend) and
a `clamp` that keeps -0.0 (not seen here; Metal is untested). To show the mechanism, the old code with `rawVis` = the
raw load (a clamp that keeps -0.0) ran on SwiftShader, 2 frames of `neg0-g2`, against the same shader on the original
frames:

| run (SwiftShader, `neg0-g2` vs the same shader on the original frames) | frame 0 | frame 1 |
|---|---|---|
| old code, clamp keeping -0.0, fast path on | 54,617 px differ, 4,359 by > 0.1, in 1,173 tiles | 67,026 px, 38,064 by > 0.1, in 1,546 tiles |
| same, fast path off | 53,704 px, 548 by > 0.1 | 60,284 px, 234 by > 0.1 |
| same clamp, sign masks on (the atomics half of the fix only), fast on / off | identical / identical | identical / identical |
| the fix (`src-after`), fast on / off | identical / identical | identical / identical |

So the bit atomics are the whole mechanism (the masks alone remove it even with -0.0 in the shared tile), it hits both
fast-path variants, and the fix gives the control image bit for bit. Commands: `CHROME_FLAGS="--use-webgpu-adapter=swiftshader
--enable-unsafe-swiftshader"` before `p3/replay.sh`, 2 frames each (about 5 s a run); the emulated sources were scratch
copies of `src-before` / `src-after` with `rawVis` = `textureLoad(...).r`.

NaN: on these adapters the old clamp maps NaN to 0 before anything else sees it. Where a clamp passes NaN through, it
lands in the shared tile: `max` / `min` drop it from `tHi` / `tLo` (the probe: `max(+0, NaN)` = 0), but the pixel's own
value and everything computed from the 5×5 window take it (SwiftShader, the old code with a NaN-passing clamp on `nan-g2`: about 5.6 k NaN inputs per frame became 60,239 / 60,513 NaN output pixels in frames 0 / 1; the fix: identical to the control). The new `rawVis` maps NaN to 0 (the comparison
is false), so it needs no separate guard. The translucency input T is still `clamp(t, 0, 1)` per channel; it feeds no
bit atomic, so it was left as it is.

Open: run `neg0-check.mjs make` + the replays on the M5 Pro (Metal), next to the `uniformFastPath` byte check.

### 2. Unknown `sh.` settings are no longer ignored (9898d10)

`tools/rt-capture` `shadowOptions()` throws on any `sh.<name>` that is neither an input switch (`sh.light`, `sh.hit`,
`sh.dirScale`, `sh.noHistory`) nor a current option; the example pages (`realtime-shadows.html`, `realtime-gi.html`'s
shadow view, through the new `examples/three-temporal/src/realtime/sh-options.ts`) drop it with a `console.warn` and a
red line at the top of the page. The allow-list is written out and checked against `keyof ShadowDenoiserOptions` both
ways with `satisfies Record<…, true>` (a missing or extra key is a compile error), not taken from
`resolveShadowOptions()`, whose result also holds the removed names. The examples' list types against the package
source (type-only import), so stale built `denoiser/three` types can't hide a change. Scripts under `results/data/s`
that pass removed settings (`ablate.sh`, `round2.sh`, `round23.sh`, `round3.sh`, `round4.sh`, `session2.sh`,
`bench.mjs`) got a one-line "predates the 2026-11-29 prune" header; they were not rewritten. Checked: a replay with `sh.catmullRom=false` stops with `shadows: unknown setting sh.catmullRom (...)`; `realtime-shadows.html?manual&sh.catmullRom=false&sh.stabilizeAntiLag=64` shows `Ignored sh.catmullRom: not a shadow denoiser option (...)` (headless Chrome, three-temporal dev server on 5307).

Not changed (not this track's files), same hazard: `realtime-glass.ts` still forwards every `sh.` key; the occlusion
mapper (`occlusion-entries.ts`) forwards every `o.<key>` / `t.<key>`; the SVGF mapper (`svgfOptions` in
`denoisers.ts`) reads a fixed list of plain keys plus `d.` / `s.` prefixed ones, so a removed or misspelt SVGF setting
(e.g. `momentsAlpha`, removed by P3-DR) is dropped silently and the run is the default under a variant's name.

### 3. `stabilizeAntiLag` is public again; `youngMinPx` / `noiseYoung` stay fixed

`stabilizeAntiLag` [64] is an option again (same default, same parameter slot), because an open tune item points at it:
TASKS row 696 / TRIAGE 2026-11-28 "anti-lag gain" / results/M4.md §12.7 (a larger stabilizer anti-lag gain against
`light`'s −0.19 dB, never swept at 1080p). The "kept on purpose" note above gave that item to `antiLagGain` (the
temporal pass's gain); fixed. Not measured tonight. Option count **42**.

`youngMinPx` / `noiseYoung` (TASKS row 978, "fresh pixels' noisy windows keep the one-frame noise radius"): neither is
needed. `youngMinPx` gates the young 5×5 mean by kernel width, not the noise radius. `noiseYoung` only adds noise-radius
weight on young pixels (saturate(noiseBlend + noiseYoung / (1 + A))) and lost at +1 (M4.md §10.3). Taking the noise
radius away from fresh pixels is what `noiseCap` with `noiseCapSettled: false` does, both still public: it cost the
reset windows 1.5–4.8 dB at frame 0 (SHADOWS-LOOK.md "Fixes tried"; the reason `noiseCapSettled` exists). What the row
still asks for is a test that tells a fresh pixel's noisy window from a clean edge (SHADOWS-FOLLOWUPS.md §2): new code,
not a removed value. So the prune question is closed; the row itself stays open as a code item (TASKS.md is the
coordinator's file).

Byte check (frozen `src-item3` = 9898d10 + this change vs `src-after`): golden-G2-occluder 16 frames at the defaults **16 / 16** identical, and with `sh.stabilizeAntiLag=64` passed explicitly 16 / 16.

Also: the comment and the on-page hint on `realtime-shadows.html` said "keys 1-5"; there are 9 presets (comment "1-9",
the hint now counts them).

Type checks after each commit: `tsc --noEmit -p` denoiser-realtime, denoiser-three, denoiser, three-temporal,
realtime-denoiser, rt-capture: 0 errors each.

## G4 loss split by region (2026-11-29)

Dennis asked for the split before any flip. Four replays of `golden-G4-pan-light-on` (64 frames, frozen HEAD src,
1.8 min under the lock), then `p3/g4-split.mjs` on the CPU. Full tables: `p3/g4-split.md`, `p3/g4-split.json`.

```sh
P3_WORK=C:/dev/sprint-work/g4 tools/gpu-lock.sh "G4 split replays" timeout 600 bash p3/replay.sh <src-head> golden-G4-pan-light-on 64 \
  def:denoiser=shadows s3:'...&sh.antiLagSignificance=3' b1:'...&sh.stabilizeBoxSigma=1' s3b1:'...both'
node p3/g4-split.mjs <captures>/golden-G4-pan-light-on def s3,b1,s3b1 --outputs C:/dev/sprint-work/g4/outputs
```

Candidate `s3b1` against the default (pooled −0.27 dB, same as the scorecard's delta):

| region | pixels | default dB | candidate dB | Δ dB | share of the added error |
|---|---|---|---|---|---|
| penumbra, history ≥ 8 frames | 15.3 % | 17.75 | 17.48 | −0.26 | 64 % |
| young history (< 8 frames) | 30.8 % | 25.09 | 24.88 | −0.21 | 19 % |
| geometry edges | 3.3 % | 20.00 | 19.56 | −0.44 | 14 % |
| shoulder of a shadow edge (≤ 4 px) | 14.4 % | 40.27 | 38.74 | −1.53 | 2 % |
| fully lit / fully shadowed | 36.2 % | 64.1 / 66.1 | 64.7 / 66.3 | +0.6 / +0.2 | 0 % |

- **It is not an event and not the frame edge.** The loss is flat over the clip (−0.23 … −0.32 dB in every 8-frame
  block, before and after frame 32). The lantern casts no shadow in this capture, so the light-on event does not touch
  visibility at all.
- **Two thirds of it is the ordinary penumbra under the pan**, on pixels with a settled history. That is the region the
  candidate is meant to calm: it holds history that agrees within its noise, and under a steady pan that history trails.
- The two halves add: `s3` alone −0.11 dB (69 % penumbra), `b1` alone −0.17 dB (61 % penumbra, 24 % young history).
- Flat areas get slightly better; they carry no error either way.

**Reading:** the G4 loss is the real cost of the candidate under camera motion, not a corner case that can be masked
out. The candidate stays opt-in. Next value-free step is the tune list's "split of k between window and restart", scored
on this split's penumbra row; the σ-box gate by history length would recover at most the young-history 19 %.
Whether 0.26 dB in a 17.7 dB penumbra is visible next to the calmer result is a question for Dennis's eye (preset 9 on
`realtime-shadows.html`, with a pan).

## Small samples in the clamp: `clampSmallSample` (2026-12-17, opt-in, issue #69)

Dennis, on G2: a little blob of noise on the baseboard that the filter cannot resolve. The baseboard's top is one pixel
high. The temporal clamp there only counts the 5 or so samples on that surface. With one sample in five lit, they are all
black about one time in three. Their spread is then 0, the window shuts, and the history jumps to black. A wider spatial
filter on thin surfaces hardly helped (baseboard error 6.11 to 6.09, frames 24 on).

The option takes the spread from the adjusted proportion of Agresti & Coull 1998 (two lit and two blocked samples added).
`'thin'`: only windows of fewer than 25 samples. `'all'`: every window, so the dark end of a wide penumbra too.

![baseboard](../results/img/shadow-clamp-small-sample.png)
*Golden G2, frames 30 and 50, square root of visibility. Columns: off, 'thin', 'all', reference.*

Frames 8 on, off / thin / all. Error and flicker of 255, on pixels where the reference is between 0.02 and 0.98;
"elsewhere" is the error on the fully lit and fully dark rest.

| capture | penumbra error | elsewhere | penumbra flicker | PSNR |
|---|---|---|---|---|
| golden G2 occluder | 6.93 / 6.83 / 6.23 | 0.159 / 0.159 / 0.172 | 0.49 / 0.47 / 0.42 | 36.70 / 36.80 / 37.07 |
| G2, baseboard only (all pixels) | 4.86 / 4.39 / 3.61 | | 0.54 / 0.42 / 0.33 | |
| golden G4 pan, light on | 12.89 / 12.52 / 11.93 | 2.316 / 2.376 / 2.389 | 6.33 / 6.09 / 5.81 | 24.24 / 24.23 / 24.24 |
| golden G4 pan, lamp switch | 13.84 / 13.49 / 13.00 | 2.327 / 2.387 / 2.403 | 6.69 / 6.46 / 6.19 | 24.18 / 24.17 / 24.19 |
| golden G3 orbit | 12.38 / 12.26 / 11.73 | 0.662 / 0.683 / 0.694 | 3.26 / 3.18 / 3.04 | 29.62 / 29.58 / 29.61 |
| three-knot-orbit | 4.74 / 4.67 / 4.27 | 0.348 / 0.395 / 0.418 | 1.46 / 1.43 / 1.36 | 33.51 / 33.12 / 33.18 |
| std540-object | 7.49 / 7.43 / 7.19 | 0.059 / 0.060 / 0.145 | 1.97 / 1.95 / 1.84 | 36.36 / 36.40 / 36.06 |
| std540-light | 7.64 / 7.62 / 7.57 | 0.126 / 0.132 / 0.279 | 2.44 / 2.43 / 2.37 | 35.69 / 35.68 / 35.31 |

- **Penumbrae get better on every capture**, most with 'all'.
- **The price is a trail.** The window stays open, so a small leftover of the old shadow is blended out instead of cut. PSNR
  falls by 0.3 to 0.4 dB with 'all' where an object or the light moves (knot orbit, std540-object, std540-light).
- After the light jump of std540-light, the whole-image error with 'all' is 12 to 22 % higher for the first five frames and
  7 % higher after 12. 'thin': 1 %.
- 'all' leaves a small black patch in the darkest corner of the G2 shadow.
- Tried and dropped: opening the window only as the history grows. Nearly the same trail (5 % after 12 frames).
- The older candidate (`antiLagSignificance: 3`, `stabilizeBoxSigma: 1`) is calmer than 'all' on G2, but follows a light
  jump far worse: 25.4 dB on std540-light, against 35.7 off and 35.3 with 'all'.
- Cost at 1080p (RTX 3060 laptop, GPU shared with another job): 1.526 ms off, 1.537 'thin', 1.533 'all'.

Limits: one run per arm, `warm=0`. Not checked on Metal. Opaque path only.

**2026-12-18: `'thin'` is the default.** Dennis compared off, 'thin' and 'all' side by side on four clips and chose
'thin'. His notes: neither setting fully fixes the baseboard (a small dark knot stays, with 'all' too), and all three
still boil a lot. Both are open.

## Where soft shadows boil, and `clampSmallSample: 'mixed'` (2026-12-19, the default, issue #69)

Dennis: soft shadows still boil with every setting. Measured on golden G2, frames 16 on, pixels where the reference moves
less than 0.01 per frame. Mean change per frame in display levels (gamma 2.2, of 255), by reference brightness:

| | 0.02 to 0.1 | 0.1 to 0.3 | 0.3 to 0.7 | 0.7 to 0.98 | dark pixels that jump more than 4 levels |
|---|---|---|---|---|---|
| reference | 0.44 | 0.33 | 0.13 | 0.09 | 1.4 % |
| off | 1.39 | 0.92 | 0.31 | 0.24 | 6.2 % |
| 'thin' (the default then) | 1.25 | 0.85 | 0.31 | 0.23 | 5.2 % |
| 'all' | 0.75 | 0.69 | 0.29 | 0.20 | 2.9 % |
| 'mixed' | 0.77 | 0.69 | 0.29 | 0.20 | 2.9 % |
| 'thin', `antiLagSignificance` 3, `stabilizeBoxSigma` 1 | 1.15 | 0.55 | 0.18 | 0.18 | 4.5 % |
| 'all' with the same two | 0.66 | 0.49 | 0.18 | 0.16 | 2.3 % |
| `clampFloor` 0.1 | 0.86 | 0.64 | 0.23 | 0.19 | 3.1 % |
| FFX | 0.84 | 0.76 | 0.41 | 0.29 | 2.1 % |

- **The boil is in the dark end.** From 0.1 up 'thin' is level with FFX or calmer. Below 0.1 it is 1.5 times FFX, and
  the display curve makes a dark step two to five times larger than a bright one.
- **Cause: the clamp.** In a dark penumbra the 25 raw samples are all blocked in many frames, the window shuts at its floor
  and the history is pulled to this frame's 25-sample mean. No anti-lag (`antiLagGain: 0`) gives 1.12, so restarts are a
  small part. A wider window ('all', or a higher floor) is what helps.
- **Cold start.** Frame 1 changes 4.5 levels in penumbrae (linear), frame 8 1.0, from frame 16 on 0.6 to 0.7; the reference
  0.4. The four look-check clips of 12-18 looped from a cold start and two were 16 and 24 frames long, so much of what they
  showed was warm-up.
- **'mixed'** is 'all' except in 8x8 tiles whose samples (with the 2 px halo, 144) all agree: there it keeps the tight
  window, because that is a shadow that has left or arrived and no dark penumbra. Needs `uniformFastPath`.

'thin' / 'mixed' / 'all', frames 8 on:

| capture | PSNR | error where the reference is fully lit or dark (of 255) |
|---|---|---|
| golden G2 occluder | 36.81 / 37.08 / 37.08 | 0.159 / 0.168 / 0.172 |
| std540-light | 35.68 / 35.46 / 35.31 | 0.132 / 0.161 / 0.279 |
| std540-object | 36.40 / 36.17 / 36.06 | 0.060 / 0.094 / 0.145 |
| three-knot-orbit | 33.12 / 33.18 / 33.18 | 0.395 / 0.415 / 0.418 |

'mixed' keeps the calm of 'all' and loses about half its trail; the rest sits within a tile of a shadow edge. One run per arm,
`warm=0`. Not timed, not run on Metal.

**2026-12-19: `'mixed'` is the default.** Dennis compared 'thin', 'mixed', 'all', FFX and the reference side by side on
four clips, this time settled (from frame 16) and in display brightness. His notes: 'thin' still boils a lot, 'mixed'
looks best.

## A lone near occluder: `ignoreLoneOccluder` (2026-12-18, opt-in, issue #69)

Dennis marked a square on golden G2 that stays speckled in every frame, with every `clampSmallSample` setting: 15 px at
x 511, y 385. The reference there is a deep penumbra, about 4 % lit. With 'all' the mean is right, but 13.4 % of the
pixels are exactly 0 next to neighbours at 2 to 4 %.

Cause: pixel (512, 378), on the front of the baseboard, reports an occluder at distance 1.7e-6 in every frame (its
neighbours: 0.7). The shadow ray hit the seam of the surface it started on. The temporal pass takes the smallest penumbra
scale of each 8x8 tile, and the spatial passes use the smallest of the 3x3 tiles, so that one pixel gives the 24x24 px
around it a contact-shadow kernel, about 1 px. Turning `floorE` off (the kernel floor then stays 1 px, not 0.5) was the
lead: 13.4 % to 3.9 %.

The option: a tile's smallest value counts only if the second smallest is within 8x of it; else the second smallest is
used. One more `atomicMin` per pixel (`atomicMin` returns the value it replaced; the smallest of max(replaced, own) over
the tile is the second smallest), no extra barrier.

Frames 16 on. "Pure black": pixels below 0.004. Box: Dennis's mark. Dark penumbra: reference 0.01 to 0.15, x 470..560,
y 350..410.

| setting | box: pure black | box: error of 255 | dark penumbra: pure black | dark penumbra: error |
|---|---|---|---|---|
| off | 43.2 % | 8.34 | 25.1 % | 6.73 |
| off + option | 23.6 % | 6.65 | 21.8 % | 6.23 |
| 'thin' | 29.5 % | 6.15 | 20.3 % | 6.01 |
| 'thin' + option | 11.6 % | 4.92 | 18.1 % | 5.61 |
| 'all' | 13.4 % | 3.49 | 2.2 % | 3.08 |
| 'all' + option | 0.1 % | 2.91 | 1.1 % | 2.88 |

- The square needs both: the option removes the hard kernel, 'all' stops the clamp from snapping a dark penumbra to black.
- **'thin' leaves a fifth of the dark penumbra pure black.** That is the crushed dark end of the shadow, a different
  defect from the square, and 'all' is what fixes it.
- Other clips, option off to on (with clampSmallSample off): golden G3 orbit 29.62 to 29.62 dB, G4 pan 24.24 to 24.24,
  std540-light 35.69 to 35.69, std540-object 36.36 to 36.35, three-knot-orbit 33.51 to 33.51; 0.04 to 2.6 % of pixels
  change at all.

Limits: one run per arm. The hard-contact clips (`sm-hard-*`) were not on this machine, so contact sharpness is not
measured. Not checked on Metal. GPU time not measured (one more atomic per pixel). Opaque path only.

Dennis looked at 'all' + option on the marking bench (exact pixels, 64 frames): the square is gone.

**Hard contact shadows, same day: no change, and the option is the default.** `sm-hard-frozen`, `-object` and `-camera`
re-rendered (80 frames, 960x540, 256-spp reference), option off against on, frames 8 on, with 'thin' and with 'all':
frozen and object are identical pixel for pixel; camera differs in 0.003 % of pixels, largest change 0.076. Contact
PSNR 22.70 / 21.58 / 19.51 dB and static edge sharpness 0.954 / 0.953 / 0.941 are the same with and without
(`shadow-regions.mjs`). Dennis's call: on by default. Still open: Metal, GPU time, a contact one pixel wide.
