# Track D (diffuse + AO + cost), phase 1: diagnosis

_Agent D, implementer (RULES.md rule 8: no NRD / NRD-Sample code, README, fork or port opened), 2026-11-07. Branch
`track/d-diffuse`, worktree `Denoiser-track-d`. Measured on the M5 Pro (HeadlessChrome, Metal) from the kept captures
and the test bed. **No default changed in `packages/denoiser-realtime`.** The calm and lag metrics below are ours and
not yet calibrated with Dennis (T1): read every "calm" number as provisional until they are._

## 0. Summary

1. **There is no like-for-like native comparison on G3 / G4 yet.** Native NRD has never been run on the Sponza or Bistro
   captures, and on the captures it was run on (test bed, corner scene) the only temporal outputs we have are
   screen-space flicker and per-frame PSNR, not motion-compensated boil. What can be compared honestly is in §3; the rest
   needs T0-native (§8).
2. **Calm: our shipped default boils 3–6× more than our own recurrent filter** (the closest thing to REBLUR we have)
   in static regions, 2–3× at silhouettes and in disocclusions, on both scenes and for both diffuse and AO. It sits at
   roughly the 1–2 k-spp reference's own per-frame noise level. The boil is **concentrated on geometric detail**: on a
   still camera, flat surfaces are as calm as the recurrent filter, while dense geometry (moldings, window frames,
   railings) boils 6–12× more (boil maps, §2.3). Recurrent buys its calm by smearing that detail (strip, §2.3), so it is a calm bar, not a target. Pooled PSNR hid this completely: SVGF is +1.1–1.5 dB above recurrent
   on the same captures.
3. **Lag:** after a reset 2–11 frames to settle (orbit / move / hold); after a light change 7–12 frames (brightness and
   colour steps, lamp switch), 3–5 on a 16-frame fade. On the one like-for-like capture, `three-orbit`, ours settles in
   6 frames after the reset, the same as REBLUR at its tuned setting (A = 0.01) and faster than RELAX (14).
4. **Ranked causes** (§4), each measured one change at a time:
   1. **No temporal stabilization of the output**: under camera motion the à-trous grid moves over the content every
      frame and nothing re-accumulates the filtered result. A stabilization pass (built as the experiment option
      `stabilize`, default off) cuts static boil −40 % (orbit) to −70 % (still camera), edges −25…−63 %, disocclusions
      −30…−51 %, **and raises PSNR** (+0.2…+0.4 dB); with 4 à-trous iterations instead of 5 it keeps that calm at
      +0.3…+1.1 dB over the shipped default and pays for itself. It adds 1–6 frames of light-change lag as built.
   2. **Anti-lag fires on noise**: on a still camera and a static scene, λ > 0 on 41–72 % of pixel-frames (heavy-tailed
      sun-through-gaps GI), keeping most histories at 4–15 frames. With anti-lag off and α 0.03, still-view
      boil drops −57 % (but light changes then lag).
   3. **Short temporal window where the spatial filter cannot help** (α_min 0.1 ≈ a 19-frame window; the edge-stopping
      weights leave detail pixels to the temporal filter alone).
   4. Minor: the 'soft' normal test is already the right call (the hard test is +16 % boil on Bistro); feedback, Catmull-Rom,
      σ_l, fewer iterations, `luminanceVariance: 'mean'` move boil by < 10 % and trade it against PSNR.
5. **Cost:** the shipped joint default is **4.04 ms** at 1080p on the M5 Pro (1 % over target), 14 passes, no idle gaps on Metal. Fusing the variance pass into à-trous 0 and merging the six-pass anti-lag chain should bring it to ≈ 3.6 ms with identical output, and stabilization + 4 à-trous iterations is ≈ cost-neutral (−0.45 + 0.45 as built; ≈ 3.6 ms with an optimized stabilization, ≈ 3.2 ms with the byte-identical levers too) (§6.1–6.2).
6. **Wall overhead:** on the Mac wall − GPU is only ≈ 0.6 ms (encode 0.1, submit round trip 0.1–0.2, per-pass timestamps 0.2–0.3); the RTX's 2–3.5 ms is therefore not our encode work and needs the same decomposition run on Windows (§6.3, §8). Free cuts: timestamps off by default, one compute pass per frame, cached bind groups / views (139 views + 14 bind groups per frame today).
7. **Phase 2 estimate:** 3–5 working days for D (§7), gated by T1 calibration and native G3 / G4 runs.

## 1. Setup

| | |
|---|---|
| code | `track/d-diffuse` at 1c24a8d (= `feat/rt-denoiser-cleanroom` head), served frozen (`git archive` → `RT_REALTIME_SRC`) on port 5305; experiment option `stabilize` added in b8f0f8b, default off |
| shipped default | joint diffuse + specular A-SVGF (`svgf-auto`: `antiLag: 'auto'` v2 + `antiLagChroma`, `youngNormalPower: 16`, `normalTest: 'soft'`, `f16Rounding: 'nearest'`, `outputAliasing`); AO = `occlusion-svgf-auto` |
| anchors | `svgf` (plain SVGF, pinned to the M1 settings), `recurrent` (our ReBLUR-style filter: the calm reference we own), `accumulate-32`, `occlusion-recurrent` |
| G3 / G4 | the kept captures (`Denoiser-nrd-cleanroom/tools/rt-capture/captures`, symlinked read-only): `sponza-orbit / -pan / -move`, `bistro-orbit / -pan / -move` (48 frames, 960×540, diffuse refs 2048 spp Sponza / 1024 Bistro), `bistro-hold` (still camera and scene, 32 frames, 128-spp refs); `-move` = still camera, moving knot. Scenes are geometry only (no textures, no normal maps: results/SVGF-FOLLOWUPS.md §3.1), so "detail" here is dense tessellation, not normal maps |
| light changes | T3's fixed-camera paths re-captured at HEAD (`lc540-step / -hue / -jump / -fade`, 96 frames, 256-spp refs with fixed per-pixel seeds), scored with `results/data/t3-score.mjs` (`--stat 0`) |
| corner | `three-orbit`, `three-pan`: the only kept captures native NRD was also run on |
| scorers (new, ours) | [`results/data/d/calm.mjs`](../results/data/d/calm.mjs): motion-compensated boil per region (§2.1); [`boilmap.mjs`](../results/data/d/boilmap.mjs): per-pixel boil on still cameras, binned by geometric detail; [`lambda.mjs`](../results/data/d/lambda.mjs): anti-lag statistics from a debug replay; [`flicker.mjs`](../results/data/d/flicker.mjs): the screen-space flicker native has; [`calm-table.mjs`](../results/data/d/calm-table.mjs) |
| scripts | [`replay.sh`](../results/data/d/replay.sh), [`exp1.sh`](../results/data/d/exp1.sh)–[`exp3.sh`](../results/data/d/exp3.sh), [`lc.sh`](../results/data/d/lc.sh), [`tools/bench.mjs`](../results/data/d/tools/bench.mjs), [`tools/wrap.ts`](../results/data/d/tools/wrap.ts) (scratch registry: cost variants, `dbg-n`, `x-auto`), [`cost-pages.json`](../results/data/d/cost-pages.json); scores in [`results/data/d/scores/`](../results/data/d/scores/) |
| GPU lock | every batch under `RT_GPU_LOCK` (shared with R and S, who held it in between) |

### 1.1 What "calm" and "lag" mean here (provisional, for T0-scorecard / T1)

- **Regions** (pixels with a two-step reprojection chain, nearest valid tap of the 2×2 motion footprint, plane test as
  t1-score): *disocc* = history < 8 frames; *edge* = ≥ 8 frames, within 2 px of a depth edge; *dynamic* = the 3×3
  median of the reference changes by > 0.02 (tonemapped) along the chain (moving shadows; on moving-camera captures
  of static scenes it is mostly resampled sub-pixel detail, read it only on `-move`); *static* = the rest.
- **Boil** = RMS of the second temporal difference along the chain / √6 (compare.mjs), of the output; the
  reference's own boil in the same pixels is its per-frame noise floor.
- **Lag** = frames after a reset (or a light event) until the per-frame MSE stays within 10 % of its settled level
  (mean of the last 16 frames). Meaningless on pans (the error never settles: new content every frame, all arms ≈ 37),
  so lag is quoted on orbit / move / hold only. It is relative to each filter's own settled level: a blurrier filter
  settles at a worse level, sooner.
- **Two caveats for calibration (T1).** (a) The G3 / G4 references are independent 1–2 k-spp renders per frame
  (128 on `bistro-hold`) of heavy-tailed GI, so their own boil (5–17 ×10⁻³) is **above every denoiser's**: under rule
  9's q20 (a) floor nothing on these scenes would ever count as boil, yet the boil maps (§2.3) show clearly structured
  temporal noise. A reference with fixed per-pixel seeds (as the test bed's light-change paths have: reference boil 0)
  or ≥ 16 k spp is needed before boil-vs-reference can gate diffuse. Until then the comparisons below are **between
  denoisers** (ours vs recurrent; native when it exists). (b) On moving cameras over dense geometry (Bistro orbit /
  pan) the chain's nearest-tap resampling itself boils (reference 11–16 ×10⁻³ there), so static-region boil there
  measures detail as much as noise; the still-camera captures (`-move`, `bistro-hold`) are the clean test.

## 2. Measurements on G3 / G4 (shipped defaults)

### 2.1 Calm, per region (diffuse; boil ×10⁻³, lower is calmer)

Means over the captures (boil RMS over captures; [scores](../results/data/d/scores/), `calm-table.mjs --mean`):

| scene | denoiser | static | dynamic (err) | edge | disocc | static PSNR | pooled PSNR |
|---|---|---|---|---|---|---|---|
| Sponza (orbit, pan, move) | **svgf-auto (shipped)** | **4.1** | 31.4 | **17.4** | **10.2** | 35.94 | 33.44 |
| | svgf (plain) | 5.7 | 35.5 | 21.0 | 11.7 | 35.36 | 32.79 |
| | recurrent | 1.2 | 33.9 | 6.4 | 4.3 | 34.88 | 32.83 |
| | accumulate-32 | 10.5 | 39.1 | 13.5 | 44.2 | 29.79 | 25.21 |
| | reference (its own) | 7.1 | – | 15.4 | 9.1 | | |
| Bistro (orbit, pan, move, hold) | **svgf-auto (shipped)** | **8.7** | 32.4 | **22.8** | **14.7** | 33.80 | 31.66 |
| | svgf (plain) | 11.9 | 38.0 | 28.5 | 18.0 | 33.19 | 31.01 |
| | recurrent | 2.4 | 35.5 | 9.9 | 6.6 | 32.26 | 30.42 |
| | accumulate-32 | 9.1 | 36.8 | 10.0 | 41.8 | 29.71 | 25.00 |
| | reference (its own) | 13.5 | – | 23.0 | 16.4 | | |

AO (`occlusion-svgf-auto` vs `occlusion-recurrent`, reference): Sponza static 4.9 / 2.2 / 7.3, edge 26.4 / 16.4 / 28.2;
Bistro static 19.0 / 8.3 / 22.9, edge 44.0 / 21.5 / 47.4. Same pattern, with recurrent AO 3–5 dB lower PSNR.

Per capture (diffuse static / edge / disocc ×10⁻³, still σ in 8-bit levels on still cameras):

| capture | svgf-auto | recurrent | reference | svgf-auto still σ | recurrent still σ |
|---|---|---|---|---|---|
| sponza-orbit | 4.81 / 20.0 / 11.7 | 1.33 / 7.5 / 5.0 | 6.99 / 17.3 / 10.0 | | |
| sponza-pan | 4.46 / 20.3 / 10.7 | 1.39 / 7.8 / 4.3 | 6.43 / 18.6 / 9.2 | | |
| sponza-move | 2.93 / 9.5 / 7.9 | 0.91 / 2.5 / 3.4 | 7.77 / 8.1 / 7.9 | 1.92 | 1.64 |
| bistro-orbit | 10.40 / 27.9 / 18.2 | 2.12 / 11.0 / 7.5 | 11.58 / 26.5 / 16.8 | | |
| bistro-pan | 13.56 / 33.7 / 20.6 | 4.25 / 16.1 / 9.7 | 16.11 / 30.8 / 20.2 | | |
| bistro-move | 2.70 / 9.8 / 7.1 | 0.68 / 2.3 / 3.1 | 5.70 / 6.8 / 5.8 | 1.84 | 1.50 |
| bistro-hold | 2.40 / 8.9 / 7.8 | 0.69 / 2.5 / 3.7 | 17.4 / 20.4 / 18.9 | 0.97 | 0.76 |

The moving knot's region on the `-move` captures (dynamic, error boil): svgf-auto 15.5 / 13.9, recurrent 12.7 / 10.9,
reference 12.8 / 10.7 (Sponza / Bistro): our moving shadows in the bounce light undulate ~20–30 % more than recurrent's.

### 2.2 Lag

After a reset (frame 0; frames to within 10 % / 25 % of the settled MSE):

| capture | svgf-auto | svgf | recurrent | native (same capture) |
|---|---|---|---|---|
| sponza-orbit | 6 / 4 | 5 / 4 | 3 / 1 | – |
| sponza-move | 9 / 6 | 6 / 5 | 7 / 4 | – |
| bistro-orbit | 2 / 1 | 2 / 1 | 0 / 0 | – |
| bistro-move | 11 / 6 | 7 / 5 | 2 / 1 | – |
| bistro-hold | 8 / 4 | 6 / 4 | 2 / 1 | – |
| three-orbit (corner) | 6 / 1 | 5 / 2 | 11 / 6 | REBLUR A = 0.01: 6; REBLUR default: 24; RELAX: 14 |
| std540-cut (test bed, cut at frame 8; older commit, from native/results) | ≈ 5 | ≈ 5 | ≈ 4 | REBLUR A = 0.01 ≈ 5; RELAX ≈ 4 (settling 5 dB below ours) |

After a light change (test-bed `lc540-*`, fixed camera, references with fixed per-pixel seeds; `t10` = frames after the
event until < 10 % of the old appearance is left, onset / return; static-region boil ×10⁻⁴ before / during the event):

| path | svgf-auto (shipped) | svgf | recurrent | static boil pre → in (shipped) |
|---|---|---|---|---|
| step (×2.3 brighter + blue) | **7 / 8** | 9 / 10 | 16 / 23 | 6.8 → 9.7 (+43 %) |
| hue (colour only) | **7 / 9** | 10 / 10 | 32 / 40 | 6.8 → 9.4 |
| jump (lamp switch) | **12 / 9** | 11 / 9 | 20 / 15 | 6.8 → 8.4 |
| fade (16-frame ramp) | 3 / 5, lag 3.0 / 3.2 frames | 4 / 5, 3.1 / 3.0 | 17 / 24, 5.0 / 4.3 | 6.8 → 7.8 |

This reproduces T3 / SVGF-FOLLOWUPS at HEAD (chroma gradients now on). **No native light-change data exists**: the
native harness never ran a light-change capture (§8).

### 2.3 Where it boils: dense geometry, creases, silhouettes

On still cameras (no reprojection involved) the per-pixel boil, binned by the largest normal angle to a same-surface
4-neighbour (`boilmap.mjs`; ×10⁻³, RMS over the bin, moving knot excluded):

| capture | bin | px | svgf-auto | plain svgf | recurrent | reference |
|---|---|---|---|---|---|---|
| bistro-move | flat (< 2°) | 325 666 | 0.77 | 1.06 | 0.51 | 5.62 |
| | dense (10–30°) | 22 849 | **5.81** | 7.47 | 0.72 | 6.30 |
| | creases (> 30°) | 88 852 | **6.96** | 9.80 | 1.20 | 6.54 |
| | depth edges | 18 235 | **12.10** | 11.63 | 3.39 | 6.86 |
| sponza-move | flat | 323 934 | 1.09 | 1.87 | 0.80 | 7.32 |
| | dense | 20 931 | **8.48** | 13.52 | 1.17 | 7.78 |
| | creases | 25 638 | 7.61 | 12.55 | 1.31 | 6.96 |
| | depth edges | 11 490 | 8.80 | 11.83 | 2.32 | 7.02 |
| bistro-hold | flat | 75 390 | 0.45 | 0.70 | 0.39 | 9.79 |
| | dense | 4 751 | 3.02 | 3.79 | 0.46 | 9.50 |
| | depth edges | 3 692 | 5.44 | 5.42 | 1.78 | 8.93 |

AO on `bistro-move`: flat 1.22 vs 0.36, dense 5.33 vs 0.49, creases 7.73 vs 0.96, edges 8.89 vs 3.06 (shipped vs
recurrent).

**Reading.** On flat surfaces the à-trous filter averages the residual temporal noise over a wide footprint and we are as
calm as recurrent. Wherever the depth / normal edge-stopping weights shrink the footprint (moldings, window frames,
signs, railings, creases, silhouettes) a pixel is left with its temporal history alone, and A-SVGF's history there is
short (§4). Images (log boil, black 10⁻⁴ … white 3·10⁻²):

![bistro-move boil map: svgf-auto | plain svgf | recurrent | reference](../results/data/d/img/boilmap-bistro-move-diffuse.png)
![sponza-move boil map: svgf-auto | plain svgf | recurrent | reference](../results/data/d/img/boilmap-sponza-move-diffuse.png)
![bistro-move with the two levers: shipped | stabilize | antiLag off α 0.03 | recurrent | reference](../results/data/d/img/boilmap-bistro-move-levers.png)

Frame strip (bistro-move, still camera, frames 30–33, a molded façade; columns shipped | stabilize | recurrent |
reference): the shipped default's sparkle sits on the ledge and molding lines and changes frame to frame; recurrent is
calm but **visibly smears the moldings** (the trade the pooled PSNR rewards us for and the eye may not):

![strip](../results/data/d/img/strip-bistro-move-facade.png)

**What pooled PSNR hid:** SVGF is +1.1–1.5 dB over recurrent on these captures and yet boils 3–6× more on every
non-flat surface. Recurrent's calm costs detail (smeared moldings; −1.5 dB static PSNR; AO −3…−5 dB). Neither is
what Dennis asked for; the target is SVGF's detail with recurrent's calm.

## 3. Comparison with native: what is like-for-like and what isn't

| claim | like-for-like? | why |
|---|---|---|
| "SVGF beats RELAX / REBLUR by 2–4 dB" | **no** | pooled PSNR against our own references; REBLUR moved +4.6 dB on one setting; native flattens detail the references keep (ROUND3 P6). Not a calm or lag measure |
| calm (boil per region) vs native on G3 / G4 | **not measurable yet** | native has never been run on Sponza / Bistro |
| calm vs native anywhere | **no data** | native outputs were scored only with pooled / per-frame PSNR and screen-space flicker; the outputs themselves stay on the Windows machine |
| screen-space flicker, `three-orbit` / `three-pan` (same captures, same metric) | yes, but **uninformative** | ours at HEAD 0.0053 / 0.0055, RELAX 0.0054 / 0.0061, REBLUR A = 0.01 0.0061 / 0.0071; our recurrent 0.0054 / 0.0059 although its motion-compensated boil is 2–5× lower than svgf-auto's. Screen-space flicker is dominated by motion, so it cannot rank calm |
| lag after a reset, `three-orbit` | **yes** (same capture, same per-frame MSE definition; ours re-run at HEAD, `svgf` reproduces the stored 39.89 dB exactly, so the capture is identical) | ours 6 frames = REBLUR at A = 0.01 (6); RELAX 14; REBLUR default 24 |
| lag after a cut, `std540-cut` | roughly (ours from native/results at an older commit; defaults since then don't touch resets) | all ≈ 4–5 frames; ours settles 2.5 dB above REBLUR A = 0.01 and 5 dB above RELAX |
| lag after a light change | **no data** | native never ran a light-change capture |
| cost ratio to native (RTX, locked clocks) | yes for GPU ms, **no for wall** | same GPU and capture; but native's wall is fence-to-fence in-process, ours is `onSubmittedWorkDone` in Chrome (§6) |

**Bottom line:** today we cannot say whether our diffuse / AO calm is above or below native's. We can say it is 3–6×
above our own recurrent filter's in static regions, and that native REBLUR flattens detail the way our recurrent does
(ROUND3 P6: band energy 0.14–0.34 vs our 0.44), so native is likely calmer than the shipped default and blurrier.
The gate needs T0-native's G3 / G4 runs (§8).

## 4. Causes, ranked (each measured one change at a time)

Levers on the shipped default (diffuse; static / edge / disocc boil ×10⁻³, pooled PSNR). Batches
[`exp1.sh`](../results/data/d/exp1.sh), [`exp2.sh`](../results/data/d/exp2.sh); scores `scores/exp1-*.json`,
`scores/exp2-*.json`:

| arm | sponza-orbit | sponza-move (still) | bistro-orbit | bistro-move (still) | bistro-hold (still) |
|---|---|---|---|---|---|
| shipped | 4.81 / 20.0 / 11.7, 32.77 | 2.93 / 9.5 / 7.9, 33.23 | 10.40 / 27.9 / 18.2, 31.66 | 2.70 / 9.8 / 7.1, 34.34 | 2.40 / 8.9 / 7.8, 30.70 |
| **`stabilize` (α 0.1, clip 1σ)** | **2.95 / 14.9 / 8.2, 33.20** | **0.88 / 3.5 / 3.9, 33.61** | 9.10 / 24.4 / 15.8, 31.68 | **0.77 / 4.6 / 3.5, 34.47** | **0.64 / 3.4 / 3.7, 30.78** |
| `stabilize` (α 0.05, clip 1.5σ) | 3.03 / 15.5 / 8.3, 33.13 | 0.74 / 3.2 / 3.5, 33.60 | 9.28 / 24.8 / 16.0, 31.64 | 0.65 / 4.3 / 3.1, 34.63 | 0.53 / 3.1 / 3.3, 30.84 |
| antiLag off, α 0.1 | 4.31 / 17.8 / 11.3, 33.00 | 2.36 / 6.2 / 7.4, 33.32 | 10.22 / 26.3 / 18.0, 31.70 | | |
| antiLag off, α 0.05 | 3.83 / 16.8 / 11.3, 33.02 | 1.45 / 4.2 / 7.4, 33.35 | 9.96 / 26.0 / 18.0, 31.64 | 1.24 / 2.8 / 6.4, 34.35 | 1.32 / 3.2 / 7.2, 30.85 |
| **antiLag off, α 0.03** | 3.75 / 16.7 / 11.3, 32.97 | **1.27 / 3.9 / 7.4, 33.30** | 9.92 / 25.9 / 18.0, 31.60 | **1.08 / 2.4 / 6.4, 34.19** | **1.25 / 3.0 / 7.2, 30.85** |
| noise floor k 3 (diffuse) | 4.44 / 18.7 / 11.5, 32.92 | 2.53 / 7.7 / 7.6, 33.32 | 10.27 / 27.2 / 18.1, 31.68 | | |
| noise floor k 4 | 4.35 / 18.2 / 11.4, 32.96 | 2.42 / 7.0 / 7.5, 33.34 | | | |
| k 3 + α 0.03 | 4.02 / 18.1 / 11.5, 32.92 | 1.77 / 6.8 / 7.6, 33.44 | | | |
| λ gain 0.5 | 4.50 / 18.8 / 11.5, 32.91 | 2.60 / 7.9 / 7.6, 33.31 | | | |
| α 0.05 / 0.03 (anti-lag on) | 4.65 / 19.9 / 11.7, 32.78 | 2.58 / 9.2 / 7.9, 33.29 | 10.25 / 27.8 / 18.2, 31.64 | | |
| feedback | 4.66 / 19.4 / 11.1, 32.79 | 3.13 / 9.7 / 7.8, 33.03 | 10.12 / 27.2 / 17.2, 31.76 | | |
| `luminanceVariance: 'mean'` | 4.97 / 20.4 / 12.0, 33.28 | 3.45 / 10.2 / 8.8, 33.96 | 10.50 / 28.3 / 18.3, 31.97 | | |
| σ_l 8 / 2 | 4.80 / 4.88 … ±3 % | 2.84 / 3.16 | 10.38 / 10.49 | | |
| Catmull-Rom history | 5.19 (+8 %) | 2.93 | 10.93 (+5 %) | | |
| `normalTest: 'center'` (the old hard test) | 5.18 (+8 %) | 2.93 | **12.04 (+16 %)**, 31.35 | | |
| `youngNormalPower: 0` | 4.90, disocc 13.0 | 2.95, disocc 9.1 | 10.71, disocc 19.4 | | |
| `historyFallback: 'off'` | 4.87 | 2.93 | 10.78 | | |
| `atrousIterations: 4` | 4.91, 33.17 | 3.16, 33.78 | 10.49, 31.95 | | |
| recurrent (anchor) | 1.33 / 7.5 / 5.0, 32.64 | 0.91 / 2.5 / 3.4, 32.14 | 2.12 / 11.0 / 7.5, 30.54 | 0.68 / 2.3 / 3.1, 32.81 | 0.69 / 2.5 / 3.7, 29.69 |

Mechanism statistics from a debug replay (`dbg-n`: history length n and λ per pixel; `lambda.mjs`, frames ≥ 8):

| capture | λ > 0 (pixel-frames) | mean λ | n 4–7 | n 8–15 | n 16–31 | n ≥ 32 |
|---|---|---|---|---|---|---|
| sponza-orbit | 45.0 % | 0.017 | 29 % | 49 % | 16 % | 0.5 % |
| sponza-move (still) | 40.6 % | 0.009 | 15 % | 54 % | 28 % | 2.2 % |
| bistro-orbit | 46.6 % | 0.010 | 15 % | 48 % | 29 % | 1.1 % |
| bistro-move (still) | 72.2 % | 0.018 | 36 % | 46 % | 14 % | 0.4 % |
| bistro-hold (still, static scene) | 43.6 % | 0.008 | 13 % | 58 % | 27 % | 0.0 % |

**C1. No temporal stabilization of the filtered output (largest, everywhere).** The à-trous output is never
re-accumulated: under motion the stride-8 / 16 taps land on different surface points every frame, and on detail pixels
the per-frame residual of the temporal window passes straight to the screen. A reprojected, variance-clipped
re-accumulation of the output (`stabilize`, our design after Karis 2014 / Salvi 2016, §5.1) removes 40–76 % of the static
boil, 25–65 % at edges and 30–55 % in disocclusions, and **improves** pooled PSNR (+0.0…+0.4 dB). It is the one lever
that also helps under camera motion (Sponza orbit −39 %). On Bistro under motion it helps least (−12 %), where the
measure is dominated by resampled sub-pixel geometry (caveat 1.1 (b)). Its light-change lag is in §5.1.

**C2. Anti-lag fires on noise (second; the dominant cause on still views).** On a still camera over a static scene
the true temporal gradient is zero, yet λ > 0 on 41–72 % of pixel-frames and histories stay at 4–31 frames. The GI is
heavy-tailed (sun paths through gaps: single samples 20× the mean), so a 3×3 stratum's mean jumps far beyond the
Gaussian noise floor k·σ̂ (k = 2), and the 3×3 max over strata spreads each false trigger over 9×9 px. With anti-lag off
and a long window (α 0.03) still-view boil falls −57 % (Sponza), −60 % (Bistro), edges −59…−75 %, PSNR level. Raising
the floor only partly helps (k = 4: −17 %): heavy tails are not a threshold problem. But anti-lag is also what gives us
the light-change lag of §2.2 (plain SVGF needs 9–11 frames, α 0.03 without it far more, §5.1), so the fix is a
noise-robust gradient, not removing it.

**C3. Short temporal window on detail (part of C2).** Where the edge-stopping weights leave a pixel alone, its noise
is the temporal window's: α_min 0.1 ≈ 19 frames (EMA variance α / (2 − α)). Lowering α_min with anti-lag on does
almost nothing (−3…−12 %: λ caps n first, the table's "α 0.05 / 0.03" row); it only pays once the false triggers are
gone (C2 row with α 0.03).

**C4. Minor or already handled.** The 'soft' normal test (q31) is worth −16 % boil on Bistro orbit versus the hard
test; youngNormalPower 16 helps disocclusions (−7…−14 %); feedback, Catmull-Rom, σ_l and the history fallback move
boil by < 10 % either way. `luminanceVariance: 'mean'` and 4 à-trous iterations buy +0.3–0.7 dB PSNR for +1…+18 %
boil (sharper edges, more residual noise): a trade, not a fix.

**AO** follows the same mechanism (`occlusion-svgf-auto`; the occlusion filter inherits the SVGF core): anti-lag off
+ α 0.05 (`o.antiLag=off&o.temporalAlpha=0.05`) still views −36…−42 % static boil, −36…−51 % edges; noise floor 4 no
effect. Stabilization for AO was not run (OcclusionDenoiser does not expose the option yet).

## 5. The two calm levers in more detail

### 5.1 `stabilize` (experiment option, default off; commit b8f0f8b)

After the last à-trous iteration, per signal: reproject the previous *stabilized* output through the same 2×2 plane /
normal test as the temporal pass, clip it in YCoCg to this frame's 3×3 mean ± 1σ of the filtered output (Salvi 2016's
variance clipping; Karis 2014 for the reprojected-and-clamped history), blend with max(0.1, 1 / n) (n its own history,
cap 32), and let the anti-lag λ raise the blend toward 1 exactly as in the temporal pass. A-SVGF's own history is never
fed from it (no feedback loop, so no compounding blur). One full-resolution pass, both signals per thread; +16 B/px per
signal (two rgba16float). Code: `stabilizePass` in `src/shaders/svgf.ts`, wiring in `src/svgf.ts`
(`stabilize`, `stabilizeAlpha`, `stabilizeClip`, `stabilizeMaxHistory`); PROVENANCE row to add when it leaves
experiment status.

Light-change lag with `stabilize` (same `lc540-*` captures, `t10` onset / return, static boil ×10⁻⁴ before → during):

| path | shipped | `stabilize` | antiLag off, α 0.03 |
|---|---|---|---|
| step | 7 / 8, 6.8 → 9.7 | 7 / **11**, **2.9 → 3.5** | 32 / 40 |
| hue | 7 / 9, 6.8 → 9.4 | 8 / **12**, 2.9 → 3.3 | 32 / 40 |
| jump (lamp switch) | 12 / 9, 6.8 → 8.4 | **18 / 12**, 2.8 → 3.1 | 32 / 40 |
| fade | 3 / 5, lag 3.0 / 3.2 | 3 / 8, lag 3.2 / 3.7 | 17 / 25 |

So stabilization keeps the onset reaction where λ is large, but adds 1–6 frames where λ is small (the return halves and
the lamp switch, whose per-pixel change is a modest fraction): the variance clip at 1σ of the *filtered* neighbourhood is
too wide to reject a stale history whose difference is small relative to the filtered image's local contrast. Phase-2
tuning: tighten the clip where λ > 0 (or scale it by 1 − λ) and test a min / max box. Static boil in the same light-change
scenes drops −57 % and the in-event leak of §2.2 (+43 %) shrinks to +11…+21 %. Anti-lag off with a long window is not an
option on its own (17–40 frames).

**Stabilization with 4 à-trous iterations** (`exp3.sh`, `f8-stab-it4`): calm as with 5 iterations (static 3.01 / 1.00 /
9.20 / 0.84 on sponza-orbit / -move / bistro-orbit / -move vs 2.95 / 0.88 / 9.10 / 0.77) and **+0.3…+1.1 dB pooled
PSNR** over the shipped default (sponza-orbit 33.69 vs 32.77, sponza-move 34.28 vs 33.23, bistro-orbit 31.98 vs 31.66,
bistro-move 34.96 vs 34.34): the stabilizer does the averaging the fifth (stride 16) iteration did, with less blur. Lag
after a reset on the still captures +1…+4 frames (12–13). This drops a 0.45 ms pass. On the corner captures
stabilization gives −22 % static / −24 % edge boil at −0.2 dB.


### 5.2 Anti-lag false triggers

`'auto'` estimates the gradient per 3×3 stratum against a Gaussian noise floor (k σ̂ of the 9 samples' mean). With
heavy-tailed 1-spp GI the stratum mean's distribution has a long tail, so 41–72 % of pixel-frames on still views get
λ > 0, and the 3×3 max spreads each one over 9×9 px. Raising k barely helps (§4: k 4 → −17 %). Directions for phase 2
(none built yet; all would be options first):

- **robust stratum statistics**: compare a clamped or median-of-means estimate instead of the mean (e.g. clamp each
  sample's luminance to the history's mean + c σ before summing: removes the spike's leverage, keeps real steps, which
  move every sample);
- **persistence**: require the same stratum's sign-consistent gradient in two consecutive frames before λ > 0 at full
  strength (a real light change persists; a spike does not), at the cost of one frame of reaction;
- **temporal noise floor**: estimate σ̂ from the history moments (the temporal variance the pixel actually has) instead of
  the 9 samples of one frame.

Each one is judged by the same two numbers: still-view static boil toward the anti-lag-off figure (−57…−60 %), and
light-change t10 staying at 7–12 frames.

## 6. Cost

### 6.1 Per pass, joint default at 1080p (M5 Pro)

Test-bed solo bench, `orbit` 1080p, 200 timed frames after 20 warm-up, one configuration per page, 6 alternating rounds
led by a throwaway page, quiet check before every page (other agents' headless jobs paused the bench many times; the
GPU lock was held throughout). Configurations come from frozen copies of the package with **local patches that are not
committed** (`$S/cost/<variant>`, made by [`tools/wrap.ts`](../results/data/d/tools/wrap.ts)'s header): every variant
reports `span` (first pass begin → last pass end) and the time of the `dispatchBoth()` call itself. Raw:
[`cost-1080p.jsonl`](../results/data/d/cost-1080p.jsonl), summary `node cost-sum.mjs cost-1080p.jsonl`.

| pass | ms | share |
|---|---|---|
| prepass (geometry pack) | 0.151 | 4 % |
| gradient create (strata, luminance + chroma) | 0.293 | 7 % |
| gradient à-trous × 4 (1/3 res) | 0.060 + 0.057 + 0.057 + 0.061 | 6 % |
| gradient λ | 0.126 | 3 % |
| temporal | 0.623 | 15 % |
| variance | 0.457 | 11 % |
| à-trous 0 / 1 / 2 (tiled) | 0.404 / 0.405 / 0.420 | 30 % |
| à-trous 3 / 4 (strides 8, 16, untiled) | 0.474 / 0.452 | 23 % |
| **sum (= span: no idle gaps between passes on Metal)** | **4.040** (span 4.042) | |

- **The shipped joint default is 4.04 ms, 1 % over the 4 ms target** (SVGF-COST read 3.97 with chroma on 10-27; same
  code, bench-day spread). Anti-lag as a whole costs 0.55 ms (antiLag off: 3.49), its chroma part 0.07 (3.97).
- The **anti-lag chain is 0.65 ms in six passes at 1/9 of the pixels**: each 1/3-res à-trous costs 0.06 ms, about 1/7
  of a full-res one rather than 1/9, and λ (a 3×3 max) costs twice an à-trous: these passes are dominated by fixed
  per-pass cost.
- **`stabilize` as built costs +0.45–0.49 ms** (its own pass time; wall +0.4–0.6): it repeats the temporal pass's four
  geometry tap tests and loads a 3×3 neighbourhood per signal untiled.

### 6.2 Concrete ways to ≤ 4 ms (estimates; D4 in §7)

| lever | expected | output | basis |
|---|---|---|---|
| fuse the variance pass into à-trous 0 (its tile already loads the 3×3; add accum + moments and the young-history window for flagged tiles) | −0.25…−0.35 | byte-identical possible | variance 0.457 is one full-res write + read of a ping texture plus a loop that is ALU-bound only in young tiles (SVGF-COST §3) |
| merge the gradient chain: à-trous iterations in pairs (strides 1+2 in one tile, 4+8 in another) and λ folded into the last; chroma packed with the luminance gradient | −0.12…−0.2 | byte-identical possible | six passes at 0.06–0.13 ms each are mostly fixed cost |
| `stabilize` reusing the temporal pass's reprojection (the temporal pass writes the reprojected stabilized history while its taps are live) and a tiled 3×3 | 0.45 → ~0.25 | identical to the option as built | the extra pass is ~70 % geometry tests and untiled loads |
| with stabilization, 4 à-trous iterations instead of 5 | −0.45 | changes output: measured **+0.3…+1.1 dB** and the stabilized calm (rule 9 A/B still to run) | exp3 `f8-stab-it4`, §5.1 |

Budget arithmetic: 4.04 − 0.3 − 0.15 = **≈ 3.6 ms** for today's output (byte-identical levers only). With the calm fix:
4.04 − 0.45 (fifth iteration) + 0.45 (stabilization as built) ≈ **4.0 ms** with no other work, **≈ 3.6 ms** with an
optimized stabilization, **≈ 3.2 ms** with the byte-identical levers on top. Specular is half of every joint pass, so
track R's changes to the specular paths move this budget too.

### 6.3 Wall time beyond GPU time

Same bench (wall = the `dispatchBoth()` call until `onSubmittedWorkDone` resolves; 0.1 ms timer resolution in headless
Chrome, so these are coarse):

| configuration | GPU span | wall | wall − span | `dispatchBoth()` CPU |
|---|---|---|---|---|
| default (per-pass timestamps) | 4.04 | 4.70 | 0.66 | 0.10 |
| default, timestamps off | – | 4.50 | (≈ 0.46) | 0.10 |
| bind-group / view cache | 4.05 | 4.70 | 0.65 | 0.10 |
| bind-group cache, timestamps off | – | 4.40 | (≈ 0.36) | 0.10 |
| one compute pass for the frame (one timestamp pair) | 4.01 | 4.60 | 0.59 | 0.10 |
| one pass + cache, timestamps off | – | 4.50 | (≈ 0.46) | 0.10 |
| empty `submit()` | – | 0.10 | | 0.00 |
| one 1-workgroup dispatch | – | 0.20 | | 0.00 |

What a frame does on the host today (counted from the generated pass definitions): **14 compute passes, 28 timestamp
writes, 14 `createBindGroup` and 139 `createView` calls, one uniform write, a query resolve + copy and a `mapAsync`
per frame**.

- **On the Mac the overhead is small: ≈ 0.6 ms**, of which ≈ 0.1 is the encode call, ≈ 0.1–0.2 the
  submit-to-callback round trip (empty submit / tiny dispatch), and ≈ 0.2–0.3 the per-pass timestamps (wall drops by
  that much with them off, the GPU sum does not move). Bind-group caching and one compute pass are within the 0.1 ms
  timer resolution here: Metal's per-pass cost is low and Chrome's encode of 14 passes is ~0.1 ms.
- **So the 2–3.5 ms on the RTX is not explained by our encode work**, which is the same code. The candidates are
  D3D12-specific: per-pass timestamp queries and their resolve (each pass with `timestampWrites` gets its own query
  pair; on D3D12 Dawn also inserts resource-state transitions between passes), UAV barriers between dispatches,
  and Chrome's GPU-process scheduling / `onSubmittedWorkDone` latency on Windows. Native REBLUR's 5.4 vs 5.5 is measured
  fence to fence inside one process, so the comparison is also not like-for-like: ours includes Chrome's
  IPC round trip. **Needed:** the same bench on the RTX (§8).
- **Reductions to make regardless** (D5): timestamps off by default (they are a profiling aid; today
  `timestamps: true` is the default, so every user pays them), one compute pass per frame when timestamps are off
  (byte-identical: dispatches in a pass are ordered and synchronized), bind groups and views cached per ping-pong parity
  (139 views and 14 bind groups per frame become 0 after the first two frames; no measurable effect on the Mac, likely
  more on Windows where object creation crosses Chrome's wire and D3D12 descriptor heaps).


## 7. Fix plan for phase 2 (after the metrics are calibrated with Dennis)

Each fix goes in as an option first (TASKS rule 9), gets a review-bench toggle (rule 12) and is judged on G3 / G4 with
the calibrated calm / lag / FLIP numbers and native's tuned rows.

| # | fix | gate measure it moves | expected size (from §4–§6) | cost | risk |
|---|---|---|---|---|---|
| D1 | **Output stabilization** (`stabilize`, built as an experiment) with 4 à-trous iterations: tune the clip under λ (light-change lag), α / history cap, AO through `OcclusionDenoiser`, specular left to R | calm (static, edge, disocc) | still views −70…−75 % static, −50…−65 % edges, −50 % disocc; Sponza orbit −39 %; Bistro under motion −12 % | +0.45 ms as built, ≈ +0.25 optimized (§6.2) | light-change lag +1…+6 frames as built (§5.1: must come back to ≤ shipped); moving shadows in the bounce light (clip 1σ held the `-move` dynamic region level or better: 15.5 → 12.8 / 13.9 → 10.9) |
| D2 | **Noise-robust anti-lag** (robust stratum statistics, persistence, temporal noise floor: §5.2) | calm (still views), lag unchanged | toward the anti-lag-off figure: still views −57…−60 % static, −59…−75 % edges on its own; with D1, toward recurrent's calm with SVGF's detail | ±0 (same passes) | slower reaction to real but small changes; must keep t10 ≤ 12 on `lc540-*` |
| D3 | **Longer temporal window once D2 holds** (α_min 0.05–0.03 with anti-lag on) | calm on detail | adds the "α 0.03" step of §4 (only pays once false triggers are gone) | ±0 | light-change lag depends on D2's λ being reliable |
| D4 | GPU: fuse the variance pass into à-trous iteration 0 (tile with the young-history window), merge the gradient à-trous chain, chroma into the luminance gradient texture | cost ≤ 4 ms joint | −0.4…−0.5 ms GPU (§6.2): 4.04 → ≈ 3.6 ms; ≈ 3.85 with an optimized stabilization | − | byte identity is reachable (same arithmetic, as SVGF-COST did) |
| D5 | Host: cache bind groups and views, one compute pass per frame (timestamps only when asked), timestamps off by default | wall overhead | Mac: wall − GPU 0.66 → ≈ 0.4 ms (timestamps off; cache and one pass within timer resolution); RTX: to be measured (§8), the 2–3.5 ms is not our encode work | − | none for output (byte-identical); per-pass timings become opt-in |
| D6 | AO: same D1–D3 through `OcclusionDenoiser` (expose `stabilize`; it pins `antiLagChroma` off already) | AO calm | as diffuse (§4 AO paragraph: −36…−51 % from the anti-lag lever alone) | as D1 | none new |

Order: D5 (free, byte-identical) → D4 (byte-identical, buys the budget D1 needs) → D2 → D1 → D3 → D6. Stop rule: if
D1 + D2 don't bring still-view static boil within 1.5× recurrent's while keeping ≥ +0.5 dB over it, reassess with
Dennis (e.g. a recurrent-style rotated sparse kernel for the wide iterations instead).

**Estimate:** about 3–5 working days of agent time for D1–D6 including the rule-9 A/Bs, if the calibrated metrics land
roughly where ours are; D4 alone ≈ 1 day (byte checks), D1 + D2 ≈ 2 days (two design iterations each), D5 ≈ ½ day.
Not counting waiting for native G3 / G4 runs and Dennis's review.

## 8. Needs from other tracks

**T0-native (Windows):**
- REBLUR (A = 0.01, the tuned setting) and RELAX on `sponza-*`, `bistro-*` (incl. `bistro-hold`) and the four
  `lc540-*` captures (test bed paths `lc-step / -hue / -jump / -fade`, 96 frames, 960×540, diffuse + specular,
  256 spp: regenerate with [`lc.sh`](../results/data/d/lc.sh), 5.4 GB each). Return the **output frames** (or run `calm.mjs` / `t3-score.mjs` there), not only
  PSNR: calm and light-change lag need the images.
- The wall-time decomposition of §6 on the RTX in Chrome: the same `cost-pages.json` through `tools/bench.mjs` (empty
  submit, one tiny dispatch, timestamps off, bind-group cache, one compute pass), so we know how much of the 2–3.5 ms is
  Chrome / Dawn's floor versus ours.

**T0-scenes / T0-scorecard:**
- References whose own boil is a floor: fixed per-pixel seeds across frames on still views (as the test bed's light
  paths), or ≥ 16 k spp, for G3 / G4. With today's 1–2 k-spp independent references, every denoiser sits below the
  reference's boil and rule 9's q20 (a) clause can never fire (§1.1 a).
- Calm on moving cameras over dense geometry needs a resampling-aware measure (the reference's own nearest-tap boil is
  11–16 ×10⁻³ on Bistro orbit / pan): e.g. error boil against a temporally smoothed reference, or score calm on still /
  slow views only. Our `calm.mjs` regions are offered as a starting point.
- A G4 light-switch path on Bistro (today's light-change lag is from the test bed's paths only).

**Track R (shares the SVGF core):**
- The anti-lag false-trigger finding applies to specular at least as much (its noise floor is k = 1). Any D2 change
  touches `shaders/gradient.ts`, shared by both signals: D will make it per signal and tell R before it lands.
- `stabilize` is structural for a joint pipeline (both signals get the pass, each with its own α / clip); R may want a
  different clip for low roughness. D keeps the option per signal.
- `debugTexture('gradient')` returned the last chroma texture instead of λ since `antiLagChroma` became the default:
  fixed in 140b385.
- D5 (bind-group caching in `gpu.ts`, one compute pass) changes `runPass` / `makeBindGroup`, which the recurrent filter and
  shadows also use: byte-identical outputs, but S and R should rebase after it lands.

**Track S:** D5 applies to `shadow.ts` too (it builds its bind groups per frame through `gpu.ts`); same rebase note.

## 9. Commits on `track/d-diffuse`

| commit | what |
|---|---|
| 140b385 | calm / lag scorer, replay + bench scripts; `debugTexture('gradient')` returns λ again with `antiLagChroma` |
| b8f0f8b | experiment option `stabilize` (default off; default pipeline unchanged: the pass, its textures and `s.final` exist only when on), boil map / λ / flicker / cost scripts, scratch registry wrapper |
| 346245f | the `stabilize` pass counted in the timestamp capacity; scores, images, bench data |
| (this file) | report |

Not committed (local patches for the cost bench, in the scratchpad): per-pass `span` in `PassTimer`, bind-group / view
cache in `gpu.ts` / `guides.ts`, one compute pass per frame in `denoisers.ts` (`tools/wrap.ts` names the variants).
Outputs and the re-captured `lc540-*` captures were deleted at the end of the phase (regenerate with
[`lc.sh`](../results/data/d/lc.sh), ≈ 30 s per capture).

## Phase 2 build (2026-11-28)

_Agent D, implementer (RULES.md §8: no NRD / NRD-Sample code, README, fork or port opened). Branch `sprint/realtime`,
Windows laptop, RTX 3060 Laptop on D3D12 (headless Chrome 157; every replay's run.json names the NVIDIA adapter).
Build list: TRACKS.md / issue #39. Every new behaviour is behind an option whose default keeps the output
byte-identical; items 1–2 change no output at all._

### Summary

| item | status | commit |
|---|---|---|
| 1. D5 host overhead | **landed, byte-identical** (206 files) | 591eb6a |
| 2. D4 pass fusion | **landed, byte-identical** (206 files each): gradient chain 6 → 4 passes (default); variance fused into à-trous 0 (byte-identical but +0.36 ms on the RTX, so opt-in `passFusion: 'all'`); chroma-into-luminance texture **not possible** (below). No GPU saving measured on the RTX (below) | 3429162, 2abdc50, c162c3b, bdd4860 |
| 3. D2 noise-robust anti-lag | **landed as option** `antiLagRobust` (default off), per-signal parameters; measured once (below) | d627fd9 |
| 4. D1 / D6 stabilization | **landed as option** `stabilize` (default off) for diffuse, specular and OcclusionDenoiser; measured once (below) | 4bd4cc7 |
| D3 longer window | tune list only (`temporalAlpha` with `antiLagRobust`) | – |

**Track R may start after 2abdc50** (items 2 and 3 are in; later commits only touch the stabilizer and make the variance
fusion opt-in, same output). Current D head: bdd4860.

**Lesson (shared checkout):** `git commit -- <path>` commits the whole working-tree file, including another track's
uncommitted hunks in a shared file (c162c3b took R's `svgf.ts` F2 edits; bdd4860 took them back out of HEAD without
touching R's working copy). For shared files, stage only your hunks (`git apply --cached` of a filtered diff,
`results/data/d/p2/stage.py`) and commit the index.

### Options added

| option | default | what it does |
|---|---|---|
| `timestamps` (SVGF, OcclusionDenoiser 'svgf') | **false** (was true) | per-pass GPU timestamps. Off, a frame's dispatches share one compute pass. The replay registry keeps them on (`timestamps=0` now honoured, so the scorecard's "wall, timestamps off" column works) |
| `passFusion` (@internal) | true | the D4 fusions; false = separate passes, for A/B timing only |
| `antiLagRobust` | false | noise-robust 'auto' anti-lag (needs 'auto' v2, radiance payload). Structural |
| `antiLagTemporalNoise` | −1 = per kind: 1 diffuse / AO, 0 specular / SO | per-sample noise of the gradient = max(spatial variance of the stratum's 9 samples, this × the pixel's temporal luminance variance from its reprojected history moments); chroma floor scaled by the same ratio (≤ 4×) |
| `antiLagPersistence` | −1 = per kind: 1 diffuse / AO, 0 specular / SO | a stratum's λ term t counts as min(t, max(t_prev, (1 − this)·t)), t_prev = the same screen stratum's term last frame (r32float ping-pong at 1/9 res, +8 B per stratum) |
| `stabilize` | false | the phase-1 experiment made a documented option: re-accumulates the filtered output (reprojected, YCoCg variance-clipped, blend max(α, 1/n), λ flushes it); never fed back into the filter. Joint pipelines stabilize both signals; OcclusionDenoiser takes it (AO / SO) |
| `stabilizeAlpha` / `stabilizeClip` / `stabilizeMaxHistory` | 0.1 / 1 / 32 | blend floor, clip half-width in σ, history cap; per signal |
| `stabilizeAntiLagGain` | 1 (= as built) | the stabilizer flushes with min(1, gain·λ): the knob for the +1…+6 frames of lag after small light changes (§5.1) |

All have replay settings in `tools/rt-capture/src/denoisers.ts` (`d.` / `s.` per signal in joint replays) and
review-bench rows (`svgf.antiLagRobust`, `svgf.antiLagTemporalNoise`, `svgf.antiLagPersistence`, `svgf.stabilize`,
`svgf.stabilizeAlpha`, `svgf.stabilizeClip`, `svgf.stabilizeAntiLagGain`, `svgf.stabilizeMaxHistory`; targets gi + ao).
PROVENANCE.md: section "Track D phase 2".

### Item 1: D5 host overhead (591eb6a)

- `gpu.ts`: `viewOf()` caches each texture's default view; `makeBindGroup()` returns a cached bind group when the layout
  and the resource list are identical (16 per layout, most recent first). This covers every caller (SVGF, recurrent,
  shadows, occlusion), so S and R get it without changes. After the first two frames the SVGF pipeline creates no views
  or bind groups.
- `beginSharedPass()` / `endSharedPass()`: without a timer, `SvgfPipeline.encode` (and `OcclusionDenoiser.run`, which
  also folds its prepass and normalization in) records all dispatches in one compute pass. Dispatches in a compute pass
  are each their own usage scope, so the output is the same.
- `timestamps` default false (SVGF; OcclusionDenoiser with 'svgf'). The recurrent filter's own default (true) is
  R's file and unchanged.
- **Not in my files** (for the coordinator): `denoisers.ts` `Base.run` could open the shared pass before
  `gp.encode()` (2 lines: `const own = beginSharedPass(enc, !!this.timer)` … `if (own) endSharedPass(enc)` before
  `timer?.end`) so the prepass joins too (today: 2 passes per joint frame instead of 1); `guides.ts` creates a depth
  view and a bind group per frame (`createView({ aspect: 'depth-only' })`, cache it per depth texture). Tools that show
  GPU ms outside the replay registry (review bench ms readout, golden engine `gpuMs`, `packages/denoiser-three`
  callers) now need `timestamps: true` to get per-pass times.

### Item 2: D4 pass fusion (3429162, 2abdc50)

- **Gradient chain**: à-trous iterations 0 + 1 in one pass (`gradientAtrousPairPassV2`: the 12×12 stride-1 results the
  block's stride-2 taps need, packed in workgroup memory, computed at clamped coordinates exactly as the texture held
  them), and the last iteration + λ max in one pass (`gradientAtrousLambdaPassV2`, radius 1; the last iteration's
  results are never stored). Default chain: create, (0+1), 2, (3+λ) = 4 passes instead of 6. Other radii,
  `antiLagRobust` persistence, v1 and the SH payload keep the separate passes.
- **Variance into à-trous 0**: each 8×8 workgroup computes the variance output of its 10×10 tap tile (1.56× the
  variance work) into workgroup memory, rounded with `rn16_4` exactly as the f16 store would be, then filters; the
  16×16 variance tile also holds the geometry the taps read (15.9 KB of workgroup memory joint). Only with the 3×3
  kernel, the tiled variance pass and `f16Rounding: 'nearest'` (the defaults); 'store' rounding is platform-defined,
  so it keeps the separate pass. The young-tile flags are still written for iterations 1–4.
- **Chroma into the luminance gradient texture: not done, cannot be byte-identical.** The luminance state is 8 halves
  (δ, Δ, σ_δ, 1 + v, mean l, σ_l, z, |dz|) = a full rgba32uint; chroma adds 4 halves. 12 halves don't fit one texel
  (no 96-bit storage format), and the only shareable part (z, |dz|, identical for both signals) frees 2 halves per
  signal, leaving 10. Packing chroma at lower precision would change the output. The gradient passes are cheap enough
  that the second texture load is not worth an output change in phase 2.
- **Byte checks** (all items): 13 replays before (frozen HEAD 3794e90 src) and after (frozen snapshot), `timestamps=0`
  so the shared-pass path runs: std540-orbit (svgf-auto joint 12 frames, plain `svgf`, timestamps on, diffuse only,
  antiLagVersion 1 + feedback, stabilize, chroma off + gain 2), std540-glossy (reflectionReprojection 'dual' +
  reflectionHitTest), golden-G3-orbit (svgf-auto, occlusion-svgf-auto AO+SO and AO only), v1-bumpy (SH payload,
  historyNormal 'geometric'): **206 files, 0 differ** for D5, D5 + gradient fusion, and D5 + all D4. The non-fused
  generators' WGSL text is identical over 1008 variants (rolldown bundle of both trees, string compare).
  Scripts: `results/data/d/p2/` (`replay.sh`, `byteset.sh`, `bytecmp.mjs`, `textcheck.mjs`).

### Cost of items 1–2 (RTX 3060 Laptop, 1080p, synthetic-plane-1080p)

Protocol: the existing cost path (replay of `synthetic-plane-1080p`, 50 ms warm-up before each dispatch, first frame
dropped), 5 rounds per arm, arms interleaved per round, each arm a frozen `src` snapshot, GPU lock held:

```sh
tools/gpu-lock.sh "D cost final" timeout 600 results/data/d/p2/cost2.sh 5 base:<3794e90 src> w1:<D5> w2:<D5 + gradient fusion> w6d4:<D5 + all D4>
node results/data/d/p2/costsum.mjs <arm>        # medians; minima from the same timings.csv
```

**The GPU was not idle**: desktop apps (Chrome windows, Camera Hub, ChatGPT, Cursor) kept it at 20–40 % utilization and
moved it between P0 and P5 during every run, so frame totals scattered 5–80 ms and medians moved ±50 % between rounds
(a 3-round run an hour earlier gave other medians again). The table gives both; **the minimum over the 35 timed frames
per pass is the only stable number** and is what I read.

| pass (GPU ms) | before (3794e90) min / median | D5 (591eb6a) | D5 + gradient fusion (3429162) | + variance fusion ('all') |
|---|---|---|---|---|
| gradient à-trous × 4 + λ (5 passes) | 0.383 / 0.59 | 0.390 / 0.56 | **0.417 / 0.75** (3 passes: 0.180 + 0.079 + 0.158) | 0.430 / 0.77 |
| variance + à-trous 0 | 0.394 + 0.578 = 0.972 | 0.418 + 0.550 | 0.393 + 0.558 | **1.330** (one pass) |
| total (sum of passes) | 5.11 / 9.24 | 5.50 / 10.39 | 5.43 / 10.52 | 5.63 / 18.17 |
| wall, timestamps on | 8.3 / 14.7 | 8.1 / 18.6 | 7.9 / 22.4 | 8.8 / 20.6 |
| wall, timestamps off | 8.7 / 26.7 | 8.1 / 16.9 | **7.0 / 12.6** | 10.0 / 21.6 |

Reading:
- **D5**: no GPU change (as expected). Wall with timestamps off, min 8.7 → 8.1 ms (D5) → 7.0 ms (with the two fewer
  gradient dispatches); the medians agree in direction but not in size. Not a clean number: re-measure on an idle GPU.
- **Gradient fusion**: on this GPU the fused chain is not cheaper in GPU time (0.383 → 0.417 ms min, timestamped, i.e.
  each pass in its own compute pass); the saving on the M5 Pro was expected from per-pass fixed cost (§6.1: 0.06 ms
  per 1/9-res pass), which the RTX doesn't have. It removes two dispatches and two barriers per frame. Kept as the
  default (byte-identical, not slower beyond noise); `passFusion: false` restores the separate passes for an A/B.
- **Variance fusion: slower, +0.36 ms**, so it is opt-in (`passFusion: 'all'`, c162c3b / bdd4860). Likely cause:
  15.9 KB of workgroup memory per 64-thread workgroup (variance tile with colours and moments, geometry, the 10×10
  outputs) caps occupancy, plus the serial second round over the border. Next step if anyone wants it: read the young
  loop's colours and moments from the textures instead of workgroup memory (same values, so still byte-identical;
  7.6 KB), and recompute only the 36 border texels in the second round.
- Totals here (5.1–5.6 ms min, 9–18 ms median) are far above the M5 Pro's 4.04 ms and the committed scorecard's cost
  table; with this contention they are not a statement about the RTX. TRACKS.md numbers are the M5's.

### Item 3: D2 noise-robust anti-lag (d627fd9)

Mechanism in `shaders/gradient.ts` (`GradientVariant.robust`, per-signal constants baked like `gain`): see the options
table. Why these two parts and not the third idea of §5.2 (clamping each sample to history mean + cσ): a clamped mean
is biased low against an unclamped history mean, so on heavy-tailed GI it would read as a steady negative gradient
everywhere; the temporal floor and the persistence test have no such bias. With persistence on, the λ max runs in the
separate lambda pass (the D4 lambda fusion is skipped). Specular / SO keep 0 / 0 (their code is unchanged: G5 specular
is bit-identical with the option on).

**Measurement** (one fast scorecard run, G3 / G4 / G5, 48 frames; rows = package defaults `svgf-auto` +
`occlusion-svgf-auto` vs the same with `antiLagRobust=1`; `src` pinned to the D2 commit):

```sh
RT_REALTIME_SRC=<frozen d627fd9 src> tools/gpu-lock.sh "D scorecard D2" timeout 600 node tools/scorecard/run.mjs --fast \
  --captures C:/dev/nrd-reference/captures --rows-file results/data/d/p2/rows-d.json --rows raw,auto,robust \
  --scenes G3-golden-orbit,G4-golden-pan-light-on,G5-golden-turntable      # 8.4 min
```

| scene / signal | calm k=8 (smooth · dense · moving) | disocc k=1 | FLIP | PSNR | lag | bias |
|---|---|---|---|---|---|---|
| G3 diffuse, defaults | 0.0050 · 0.0246 · 0.0422 | 0.0110 | 0.1715 | 31.95 | start 4 | −0.01 |
| G3 diffuse, robust | **0.0044 · 0.0214 · 0.0378** (−12 · −13 · −10 %) | 0.0094 | **0.1697** | 32.12 | start 4 | +0.57 |
| G3 AO, defaults → robust | 0.0037 · 0.0182 · 0.0475 → 0.0036 · 0.0181 · 0.0472 | 0.0074 → 0.0073 | 0.0624 → 0.0627 | 30.54 → 30.49 | 2 → 2 | 0 → 0 |
| G4 diffuse, defaults | 0.0931 · 0.0955 · 0.1115 | 0.0361 | 0.1573 | 29.07 | start 1, light 6 | +0.26 |
| G4 diffuse, robust | 0.0896 · 0.0916 · **0.0996** (−4 · −4 · −11 %) | **0.0269** | 0.1582 | **27.46 (−1.6 dB)** | start 1, light 6 | −0.69 |
| G5 diffuse, defaults → robust | 0.0015 · 0.0099 · 0.0811 → 0.0015 · 0.0098 · 0.0800 | 0.0101 → 0.0098 | 0.0325 → 0.0327 | 37.96 → 37.87 | 0 → 0 | +0.05 → +0.05 |
| G5 specular | identical (specular defaults 0 / 0) | | | | | |

Reading: calmer everywhere on diffuse (−10…−13 % on G3, −11 % moving and −25 % disoccluded on G4), detail level
(FLIP ±1 %), light-switch lag unchanged (6 frames). But on G4 PSNR drops 1.6 dB and the moving region's pop rate
doubles (7.3 → 14.7 %), bias moves −1 level: some pixels keep stale (dark) history after the light comes on, i.e. the
temporal floor is too high there (bright new light vs a history variance from the dark frames, or persistence
delaying a ramp). AO barely moves: AO's anti-lag rarely fired on noise in the first place on G3 (its gradient is
normalized ĥ, not heavy-tailed radiance). **Not a default candidate as is**; the values are phase 3's (tune list). The
still-camera captures where §4 found the false triggers (bistro-hold, `-move`) are not in the fast set; phase 3 should
add one.

### Item 4: D1 / D6 stabilization (4bd4cc7)

The pass is the phase-1 experiment (b8f0f8b), now documented, counted in OcclusionDenoiser's timestamp capacity, with
replay settings and bench rows, plus one new knob, `stabilizeAntiLagGain` (default 1 = the measured phase-1 pass; its
WGSL is unchanged at 1). The output with `stabilize: true` and the other values at their defaults is byte-identical to
the phase-1 experiment (std540-orbit replay, 16 files). OcclusionDenoiser needed no code beyond the pass count: the
option passes through `resolveOptions` and the pipeline returns the stabilized texture.

**Measurement** (one fast scorecard run, same scenes and protocol as item 3, rows = package defaults vs
`stabilize=1` on diffuse, specular and AO; `src` pinned to 4bd4cc7; 6.1 min):

| scene / signal | calm k=8 (smooth · dense · moving) | disocc k=1 | FLIP | PSNR | lag | bias |
|---|---|---|---|---|---|---|
| G3 diffuse, defaults → stabilize | 0.0050 · 0.0246 · 0.0422 → **0.0039 · 0.0179 · 0.0317** (−22 · −27 · −25 %) | 0.0110 → 0.0070 | 0.1715 → **0.1697** | 31.95 → 32.30 | start 4 → 2 | −0.01 → −0.01 |
| G3 AO | 0.0037 · 0.0182 · 0.0475 → 0.0028 · 0.0159 · 0.0416 (−24 · −13 · −12 %) | 0.0074 → 0.0057 | 0.0624 → 0.0666 (+7 %) | 30.54 → 29.64 | 2 → 1 | 0 → 0 |
| G4 diffuse | 0.0931 · 0.0955 · 0.1115 → 0.0928 · 0.0921 · 0.1075 (0 · −4 · −4 %) | 0.0361 → 0.0327 | 0.1573 → 0.1580 | 29.07 → 29.13 | start 1, light 6 → **light 4** | +0.26 → +0.44 |
| G5 diffuse | 0.0015 · 0.0099 · 0.0811 → 0.0013 · 0.0086 · 0.0742 (−13 · −13 · −9 %) | 0.0101 → 0.0072 | 0.0325 → 0.0332 (+2 %) | 37.96 → 37.61 | 0 → 0 | +0.05 → +0.04 |
| G5 specular | 0.0022 · 0.0094 · 0.0731 → 0.0023 · 0.0087 · 0.0683 (0 · −7 · −7 %) | 0.0041 → 0.0036 | 0.0361 → 0.0381 (+6 %) | 49.23 → 47.77 | 16 → 17 | −0.08 → −0.10 |

```sh
RT_REALTIME_SRC=<frozen 4bd4cc7 src> tools/gpu-lock.sh "D scorecard D1" timeout 600 node tools/scorecard/run.mjs --fast \
  --captures C:/dev/nrd-reference/captures --rows-file results/data/d/p2/rows-d.json --rows raw,auto,stab \
  --scenes G3-golden-orbit,G4-golden-pan-light-on,G5-golden-turntable
```

Reading: the clearest win of phase 2 on diffuse: G3 orbit −22…−27 % boil and −36 % in disocclusions with better
FLIP and PSNR, and on G4 the light-switch lag **drops** 6 → 4 frames (the phase-1 lag concern was the test-bed
`lc540-*` paths; on G4 the anti-lag λ is large enough). AO and specular get calmer but lose detail at the default
α / clip (AO FLIP +7 %, −0.9 dB; specular FLIP +6 %, −1.5 dB): their values want their own tuning (tune list; specular
is R's). Raw tables: `results/data/d/p2/scorecard-d1.md`, `scorecard-d2.md`.

### Tune list (phase 3; no sweeps were run)

| parameter | default now | range to try | number it should move (and the price) |
|---|---|---|---|
| `antiLagRobust` + `antiLagTemporalNoise` (diffuse / AO) | off; 1 when on | 0.25–1 | calm static / dense ↓ (G3 −12 % at 1); price: G4 PSNR / moving-region pops after the light switch (−1.6 dB at 1) and bias. Start at 0.5 |
| `antiLagPersistence` (diffuse / AO) | 1 when on | 0.5–1 | calm ↓ on still views (bistro-hold, `-move`); lag +≤1 frame on light events |
| `antiLagTemporalNoise` / `antiLagPersistence` (specular / SO) | 0 / 0 | 0–1 | **track R**: specular calm on G1 / G5; specular lag under motion (k = 1 floor already) |
| `antiLagNoiseFloor` (diffuse) | 2 | 1.5–3 with robust on | calm vs light-change lag (t10 ≤ 12 on `lc540-*`) |
| D3: `temporalAlpha` (α_min) with robust on | 0.1 | 0.05–0.03 | calm on detail pixels (§4 C3: only pays once false triggers are gone); lag after light changes |
| `stabilizeAlpha` | 0.1 | 0.05–0.2 | calm ↓ / lag ↑ |
| `stabilizeClip` | 1 | 0.5–1.5 | lower: less stale light after small changes (G4 lag), more boil |
| `stabilizeAntiLagGain` | 1 | 1–4 | G4 light lag back to ≤ the defaults' (phase 1: +1…+6 frames at 1) |
| `stabilizeMaxHistory` | 32 | 16–64 | still-view calm vs settle time |
| `atrousIterations` with `stabilize` | 5 | 4 | −1 full-res pass (−0.45 ms on the M5); phase 1: same calm, +0.3…+1.1 dB |
| `passFusion` | true | true / false / 'all' | cost only (byte-identical): re-time on an idle RTX and on the M5 |

### Risks

- `timestamps` default false: anything that shows GPU ms from the package outside the replay registry (review-bench ms
  readout, golden engine `gpuMs`, `denoiser-three` users) now gets `undefined` unless it passes `timestamps: true`.
  The registry and scorecard keep timings (registry default on).
- Bind-group cache: keyed by resource identity; a caller that recreates textures every frame just misses the cache
  (bounded at 16 per layout), no stale binding is possible (a destroyed texture's object is never passed again).
- Persistence works on the screen-space stratum, not a reprojected one: under fast camera motion a real change at a
  moving edge can be held back a frame. Disocclusions are untouched (geometry test, not anti-lag).
- `antiLagRobust` on G4 loses 1.6 dB (see item 3): not a default candidate before phase 3 tunes it.
- `stabilize`'s light-change lag (§5.1) is unchanged at the default gain 1.
- c162c3b picked up track R's uncommitted `svgf.ts` hunk (shared working tree; `git commit -- <path>` takes the whole
  file); bdd4860 takes it back out of HEAD, R's working copy was not touched. Lesson below.

### Notes for track R

- Per-signal anti-lag values for specular / SO: `antiLagTemporalNoise`, `antiLagPersistence` (set them under
  `specular: { … }` in a joint pipeline; replay `s.antiLagTemporalNoise=…`). They need `antiLagRobust: true` (shared,
  structural). With both at 0 the specular code is unchanged (G5 specular bit-identical with robust on).
- `stabilize` is per signal in its values (`specular: { stabilizeAlpha, stabilizeClip, stabilizeAntiLagGain }`); turning
  it off for specular only splits the joint pipeline in two (structural key).
- D4 touched only the gradient chain and (opt-in) variance / à-trous 0; specular branches of the temporal pass and
  `weightsWgsl` are unchanged. `atrousPass` gained `fuseVariance` hooks (`tiG`), text-identical when off.
- `gpu.ts` `runPass` joins an open shared pass when there is no timer: don't record other encoder commands (copies,
  clears, own `beginComputePass`) between `beginSharedPass` and `endSharedPass`.

### Notes for phase 3 and the coordinator

- Scorecard: `scenes.json` row "ours" is labelled "shipped defaults" but maps to the registry's `svgf` /
  `occlusion-svgf`, which pin antiLag 'off', normalTest 'center', f16Rounding 'store' (SVGF_PINNED). The package
  defaults are `svgf-auto` / `occlusion-svgf-auto`. My runs used a rows file (`results/data/d/p2/rows-d.json`); Tooling
  should check which one "ours" should be.
- Add a still-camera diffuse capture (bistro-hold or a G3 hold) to the fast set: it is where anti-lag's false triggers
  live (§4), and none of G3 orbit / G4 pan / G5 turntable is still.
- `denoisers.ts` / `guides.ts` follow-ups of D5 (prepass into the shared pass, cached depth view) are 4 lines, not in
  D's files.
- Cost needs an idle GPU on this laptop (close Chrome windows / Camera Hub, or run when Dennis is away).

## Phase 3 (2026-11-29): tune and prune the SVGF core

_Agent P3-DR, spec author / implementer (RULES.md §8: no NRD / NRD-Sample code, README, fork or port opened). Branch
`sprint/realtime`, Windows laptop, RTX 3060 Laptop on D3D12 (every replay's run.json names the NVIDIA adapter). Brief:
tune `stabilize` / `antiLagRobust` per signal once (≤ 7 fast-scorecard runs), flip only what passes TASKS rule 9 against
today's package defaults, then prune the SVGF / occlusion options with byte-identical output at the new defaults.
The recurrent filter is untouched (open item below)._

### Method

- **Rows.** "base" = today's package defaults (`svgf-auto` joint diffuse + specular, `occlusion-svgf-auto` AO), not the
  scorecard's pinned `svgf` row. Every candidate row sets its per-signal values with `d.` / `s.` keys, so one row tests a
  diffuse, a specular and an AO candidate at once (signals are scored independently).
- **Scenes** (`results/data/d/p3/p3-scenes.json`): G2 occluder (specular), G3 orbit (diffuse, AO), **G3 hold** (diffuse,
  AO; still camera, 32 frames: where anti-lag's false triggers live, D's phase-2 note), G4 pan + light on (diffuse,
  specular), G5 turntable (diffuse, specular). First 48 frames (G3 hold: 32). No shadows.
- **Rule 9 check** against base: pooled PSNR (frame-weighted mean MSE over the scenes of a signal) no worse than −0.1 dB,
  FLIP ≤ +5 % per scene, boil ≤ +5 % in every region (q20: only counts if above both the reference's and base's boil),
  lag no worse. Per-scene PSNR is listed too.
- **Run 1 went over the cap** (exit 124 at 10 min: 5 scenes × 4 rows, 27 replays then 9 scoring jobs in parallel, which
  slowed each other to 5 min per job). The replays had finished, so the run was scored again without the GPU
  (`--skip-replay --keep --work <run 1's work dir>`) in two chunks. From run 2 on, the GPU half and the scoring half are
  separate commands (`results/data/d/p3/replay.mjs` under the lock, then `run.mjs --skip-replay` per chunk), each under
  its own 10-minute cap. Scoring only reads files, so it needs no lock.
- base reproduces phase 2 bit for bit (G3 / G4 / G5 diffuse and G5 specular equal D's and R's phase-2 tables), so the
  replays are deterministic and the later runs reuse run 1's base outputs.
- Tables: `results/data/d/p3/run<N>-table.md` (made by `sum.mjs`), full scorecard pages `scorecard-run<N><a|b>.md`.

```sh
# GPU half (frozen src: git archive HEAD packages/denoiser-realtime/src | tar -x -C C:/dev/sprint-work/p3-dr/src-head)
RT_REALTIME_SRC=C:/dev/sprint-work/p3-dr/src-head/packages/denoiser-realtime/src tools/gpu-lock.sh "P3-DR tune runN replays" timeout 600 \
  node $P/replay.mjs --work $W --scenes-file $P/p3-scenes-noao.json --rows-file $P/p3-rows-runN.json --rows C,D,E
# scoring, no GPU, two chunks
timeout 600 node tools/scorecard/run.mjs --fast --skip-replay --keep --work $W --captures C:/dev/nrd-reference/captures \
  --scenes-file $P/p3-scenes-noao.json --rows-file $P/p3-rows-scoreN.json --rows raw,base,C,D,E --scenes G2-occluder,G4-pan-light-on,G5-turntable --out $S/sc-Na
timeout 600 node tools/scorecard/run.mjs ... --scenes G3-orbit,G3-hold --out $S/sc-Nb
node $P/sum.mjs $S/sc-Na/latest.json $S/sc-Nb/latest.json --base base
```
(`P` = `docs/research/rt-denoiser/results/data/d/p3`, `W` = run 1's kept scorecard work dir, `S` = `C:/dev/sprint-work/p3-dr`.)

### Tuning runs (3 of the 7 allowed; all on `a8edca5`'s package src, frozen)

Each row carries one candidate per signal. Diffuse rows split the joint pipeline (`d.stabilize=1`); the shipped default
runs joint, and the byte check below shows the joint default gives the same output as the measured split rows.

| run | row | diffuse | specular | AO |
|---|---|---|---|---|
| 1 | A | stabilize α 0.15, clip 0.75 | stabilize α 0.2, clip 0.75 | stabilize α 0.2, clip 0.75 |
| 1 | B | stabilize α 0.1, clip 0.5 | stabilize α 0.3, clip 0.5 | stabilize α 0.3, clip 0.5 |
| 2 | C | A + robust (temporal 0.5, persistence 1) | robust (0.5, 0.5) | – |
| 2 | D | A + robust (0.25, 0.5) | robust (0.5, 0) | – |
| 2 | E | stabilize α 0.2, clip 0.75 | robust (0.25, 0.5) | – |
| 3 | F | A + robust (0.25, 0) | robust (0, 0.25) | – |
| 3 | G | A + robust (0, 0.5) | robust (0, 0.15) | – |
| 3 | H | A + robust (0.25, 0.5) + stabilizeAntiLagGain 2 | robust (0, 0.35) | – |

Pooled over the scenes of each signal (frame-weighted MSE), vs base:

| signal | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| diffuse (G3 orbit, G3 hold, G4, G5) | **+0.19 dB**, FLIP −1 % | +0.04, +1 % | −0.82, −1 % | −0.18, −1 % | +0.21, −1 % | **+0.20, −1 %** | −0.18, −1 % | −0.15, −1 % |
| specular (G2, G4, G5) | −0.93, +5 % | −0.98, +7 % | −0.28, +1 % | −0.005, 0 % | −0.27, +1 % | −0.13, +1 % | **−0.075, 0 %** | −0.18, +1 % |
| AO (G3 orbit, G3 hold) | −0.71, +5 % | −0.85, +8 % | | | | | | |

Per scene (calm k=8 smooth · dense · moving, then disoccluded k=1; full tables `run1-table.md`, `run2-table.md`,
`run3-table.md`):

| scene / signal | base | A | F | G (diffuse) / G (specular) |
|---|---|---|---|---|
| G3 orbit diffuse | 0.0050 · 0.0246 · 0.0422 · 0.0110, FLIP 0.1715, 31.95 dB, start 4, bias −0.01 | −18 · −27 · −25 · −34 %, 0.1699, 32.32, start 2, +0.09 | −21 · −28 · −26 · −36 %, 0.1698, 32.33, start 2, +0.22 | −25 · −32 · −29 · −41 %, 0.1695, 32.34, +0.36 |
| G3 hold diffuse (still σ) | 0.0054 · 0.0321, σ 0.00447, 0.1367, 33.30, start 9, −0.95 | −15 · −38 %, σ 0.00204, 0.1326, 33.97, −0.91 | −17 · −40 %, σ 0.00193, 0.1320, 33.99, −0.79 | −21 · −45 %, σ 0.00168, 0.1312, 34.03, −0.65 |
| G4 pan + light on diffuse | 0.0931 · 0.0955 · 0.1115 · 0.0361, 0.1573, 29.07, light 6, +0.26 | −0 · −3 · −4 · −10 %, 0.1588, 29.12, **light 4**, +0.64 | = A | −5 · −8 · −10 · −27 %, 0.1599, **28.45 (−0.62)**, light 5, +0.19 |
| G5 turntable diffuse | 0.0015 · 0.0099 · 0.0811 · 0.0101, 0.0325, 37.96, start 0, +0.05 | −10 · −16 · −11 · −29 %, 0.0330, 37.64 (−0.32), +0.05 | = A | −10 · −16 · −11 · −30 %, 0.0331, 37.59 |
| G2 occluder specular | 0.0020 · 0.0093 · 0.0511 · 0.0083, 0.0243, 45.47, start 3, +0.01 | (stabilize) −34 · −23 · −26 · −37 %, 0.0257, 44.18 | (0, 0.25) −6 · −5 · −5 · −9 %, 0.0243, 45.42 | (0, 0.15) **−4 · −3 · −3 · −5 %, 0.0243, 45.45**, start 3 |
| G4 specular | 0.0130 · 0.0090 · 0.0390 · 0.0035, 0.0626, 42.85, light 12, +0.31 | (stabilize) −2 · −7 · −4 · −7 %, 0.0661, 42.26 | −4 · −2 · −5 · −5 %, 0.0633, 42.68 | **−3 · −1 · −3 · −3 %, 0.0630, 42.75**, light 12 |
| G5 specular | 0.0022 · 0.0094 · 0.0731 · 0.0041, 0.0361, 49.23, start 16, −0.08 | (stabilize) +1 · −9 · −8 · −15 %, 0.0379, 47.86 | +1 · 0 · 0 · −1 %, 0.0363, 49.12 | +1 · 0 · 0 · −1 %, 0.0363, 49.16, start 16 |
| G3 orbit AO | 0.0037 · 0.0182 · 0.0475 · 0.0074, 0.0624, 30.54, start 2 | −19 · −15 · −15 · −23 %, 0.0656 (+5 %), 29.88 (−0.66) | | |
| G3 hold AO | 0.0036 · 0.0116, σ 0.00222, 0.0459, 33.95 | −24 · −31 %, σ 0.00087, 0.0481 (+5 %), 33.07 (−0.87) | | |

Reading:
- **Diffuse: `stabilize` wins** and clip 0.75 beats both 1 (phase 2) and 0.5: with α 0.15 it is calmer than phase 2's
  values on every scene with better PSNR on G3 / G4 and slightly less loss on G5 (−0.32 vs −0.35 dB). α 0.2 (E) trades
  a little calm for +0.04 dB on G5; α 0.15 kept (calm is the gap to native). The light-switch lag on G4 drops 6 → 4.
  Price: G5 −0.32 dB / FLIP +2 % (a little smoothing on the moving object), G4 bias +0.26 → +0.64 levels.
- **Diffuse `antiLagRobust`: only the history-noise part helps.** Temporal 0.25 alone (F) calms G3 a few % more than A
  and changes nothing on G4 / G5 (identical numbers). Any persistence (0.5 in D / G / H) is calmer still on G3 (hold:
  dense −45 %, still σ −62 %) but costs 0.6 dB on the G4 light switch and the lag goes back to 5; `stabilizeAntiLagGain`
  2 does not win that back (H). Persistence stays 0 for diffuse.
- **Specular: `stabilize` loses detail at every value** (pooled −0.9…−1.0 dB, FLIP +5…+7 %) although it is much calmer
  (G2 −23…−37 %): off. **`antiLagRobust` acts only through persistence** (temporal 0.5 without persistence, D: −0.005 dB
  and no calm change); persistence 0.15 (G) is the largest value inside rule 9 (−0.075 dB pooled, FLIP ≤ +1 % per scene,
  calm −3…−5 % on G2 / G4, lag and bias unchanged); 0.25 is −0.13 dB, 0.5 −0.28 dB.
- **AO: `stabilize` fails** (−0.7 / −0.9 dB, FLIP +5 / +8 %) even at α 0.3 / clip 0.5. AO is already 6–8× calmer than
  native REBLUR-occlusion on G3 (static boil 0.0037 vs 0.0279), so no AO default changes. AO `antiLagRobust` was neutral
  in phase 2 (−0.05 dB); `OcclusionDenoiser` pins both off. SO has no reference in these captures: not measured.
- **Reflection motion (brief item d):** no `rm-*` capture exists under `C:\dev\nrd-reference\captures` (the 12 reflection
  paths are test-bed paths on the Mac); `specularMinAlpha` / `specularMirrorHistory` stay off and unmeasured on mirrors.

### New defaults (commits 7be1e03 diffuse, bc11d3d specular; AO / SO unchanged)

**Corrected the same day (FINAL, 200d0ec): diffuse `antiLagRobust` is off by default again** (lag after a lamp switch on the pt Sponza capture 10 → 19 frames; "Phase 3 correction" at the end). Diffuse `stabilize` and specular `antiLagRobust` stay as below; `antiLagRobust: true` still gives the diffuse values below.

| signal | option | old default | new default |
|---|---|---|---|
| diffuse | `stabilize` | false | **true** (radiance payload without `remodulate`; per signal) |
| diffuse | `stabilizeAlpha` / `stabilizeClip` | 0.1 / 1 (when asked) | **0.15 / 0.75** |
| diffuse, specular | `antiLagRobust` | false | **true** where it can run ('auto' v2, radiance); diffuse back to false since 200d0ec |
| diffuse | `antiLagTemporalNoise` / `antiLagPersistence` (−1 = per kind) | 1 / 1 (when asked) | **0.25 / 0** |
| specular | `antiLagTemporalNoise` / `antiLagPersistence` | 1 / 0.5 (when asked) | **0 / 0.15** |
| specular | `stabilize` | false | false (failed) |
| AO / SO (`OcclusionDenoiser`) | `stabilize`, `antiLagRobust` | false | false (pinned; AO stabilize failed, SO unmeasured) |

The pinned registry ids (`svgf`, `svgf-diffuse`, `svgf-specular`, `svgf-plain*`) pin both new options off; `svgf-auto`
is the package defaults.

### Final run (step 4): the new defaults on the fast set + G3 hold, with native and FFX

`GPU adapter seen by the replay pages (run.json): NVIDIA GeForce RTX 3060 Laptop GPU` (D3D12, headless Chrome). Rows:
base = old defaults (run 1's replays of `a8edca5`), new = the package after the phase-3 commits (frozen copy of
`f2b4005` = the landed `44d45c1` SVGF src), FFX (specular), native REBLUR / RELAX (diffuse, specular) and
REBLUR-occlusion (AO) scored from their output images. 48 frames (G3 hold 32). `results/data/d/p3/final-table.md`,
`scorecard-final-{a,b,c,d}.md`.

```sh
RT_REALTIME_SRC=<snap of f2b4005> tools/gpu-lock.sh "P3-DR final run replays" timeout 600 node $P/replay.mjs --work $W \
  --scenes-file $P/p3-scenes-final.json --rows-file $P/p3-rows-final.json --rows new,ffx          # 10 replays, 185 s
timeout 600 node tools/scorecard/run.mjs --fast --skip-replay --keep --work $W --captures C:/dev/nrd-reference/captures \
  --scenes-file $P/p3-scenes-final.json --rows-file $P/p3-rows-final.json --rows raw,base,new,ffx --scenes <chunk>   # 4 chunks, 2.5-3.2 min each
```

calm k=8 boil (smooth · dense · moving), disoccluded k=1 boil (G3 hold: still-camera σ), FLIP, PSNR (dB), lag (frames),
bias (8-bit levels):

| scene, signal | old default | **new default** | FFX | native REBLUR | native RELAX |
|---|---|---|---|---|---|
| G3 orbit, diffuse | .0050 · .0246 · .0422, .0110, .1715, 31.95, start 4, −0.01 | **.0040 · .0177 · .0310, .0071, .1698, 32.33, start 2, +0.22** | – | .0042 · .0118 · .0154, .0063, .1984, 30.59, 3, −0.50 | .0046 · .0135 · .0196, .0097, .1746, 32.50, 3, +1.59 |
| G3 hold, diffuse | .0054 · .0321, σ .00447, .1367, 33.30, 9, −0.95 | **.0045 · .0194, σ .00193, .1320, 33.99, 9, −0.79** | – | .0045 · .0194, σ .00091, .1570, 31.92, 16, −0.45 | .0045 · .0153, σ .00287, .1297, 34.44, 14, −0.38 |
| G4 pan + light on, diffuse | .0931 · .0955 · .1115, .0361, .1573, 29.07, light 6, +0.26 | **.0928 · .0922 · .1074, .0326, .1588, 29.12, light 4, +0.64** | – | .0756 · .0863 · .0892, .0532, .2188, 23.60, light 10, −3.61 | .0784 · .0821 · .0900, .0390, .1852, 26.20, light 11, +0.39 |
| G5 turntable, diffuse | .0015 · .0099 · .0811, .0101, .0325, 37.96, 0, +0.05 | **.0013 · .0084 · .0725, .0071, .0330, 37.64, 0, +0.05** | – | .0010 · .0045 · .0238, .0045, .0405, 35.99, 2, −0.00 | .0010 · .0040 · .0245, .0055, .0356, 36.90, 0, +0.20 |
| G2 occluder, specular | .0020 · .0093 · .0511, .0083, .0243, 45.47, 3, +0.01 | **.0019 · .0090 · .0496, .0078, .0243, 45.45, 3, +0.02** | .0017 · .0062 · .0271, .0023, .0364, 39.48, 0, −0.09 | .0014 · .0058 · .0254, .0035, .0381, 40.28, 2, −0.00 | .0015 · .0066 · .0314, .0063, .0323, 42.20, 3, −0.44 |
| G4 pan + light on, specular | .0130 · .0090 · .0390, .0035, .0626, 42.85, light 12, +0.31 | **.0127 · .0089 · .0377, .0033, .0630, 42.75, light 12, +0.31** | .0075 · .0051 · .0187, .0018, .0976, 38.03, light 12, −2.28 | .0122 · .0069 · .0339, .0024, .0938, 38.32, light 12, −0.26 | .0098 · .0060 · .0269, .0019, .0860, 39.28, light 12, −1.04 |
| G5 turntable, specular | .0022 · .0094 · .0731, .0041, .0361, 49.23, 16, −0.08 | **.0023 · .0093 · .0731, .0041, .0363, 49.16, 16, −0.08** | .0027 · .0061 · .0540, .0045, .0557, 43.08, 0, −0.47 | .0034 · .0051 · .0389, .0017, .0549, 42.31, 0, −0.06 | .0033 · .0055 · .0440, .0026, .0456, 43.71, 3, +0.07 |
| G3 orbit, AO | .0037 · .0182 · .0475, .0074, .0624, 30.54, 2, −0.00 | = old | – | .0279 · .0411 · .0587, .0324, .2430, 16.70, 2, +15.23 (occlusion) | – |
| G3 hold, AO | .0036 · .0116, σ .00222, .0459, 33.95, 8, −0.10 | = old | – | .0174 · .0337, σ .00887, .2249, 17.18, 5, +15.02 (occlusion) | – |

Pooled: diffuse +0.195 dB, mean FLIP −1 % (native REBLUR −4.0 dB, RELAX −1.6 dB vs old); specular −0.075 dB, FLIP +0 %
(FFX −5.4 dB, REBLUR −5.1, RELAX −3.8); AO unchanged.

Against the phase-3 targets (TRACKS.md):
- **Diffuse calm ≤ native (G3 / G4): moved toward it, not met.** G3 orbit static-smooth is now below both natives
  (.0040 vs .0042 / .0046), static-dense and moving are 1.3–2.0× native (were 1.8–2.7×); G3 hold dense equals REBLUR
  (.0194) and is 1.3× RELAX, still σ sits between them; G4 is 1.1–1.2× native in every region. **Lag ≤ native: met**
  (G3 2 vs 3, G3 hold 9 vs 14–16, G4 light 4 vs 10–11). Detail stays ahead of native everywhere (FLIP .1698 vs .1746 /
  .1984 on G3).
- **Reflections calm ≤ FFX, bias within 1 level: not met on these captures** (FFX's k=8 boil is 0.5–0.7× ours on
  G2 / G4; on G5 FFX is calmer in dense / moving, noisier in smooth), and this is the light step inside rule 9; FFX's calm costs 5–6 dB and
  50 % FLIP here. Bias: ours within 0.3 levels of the reference on all three, FFX −2.3 on G4. G1 (the target scene) was
  not run.
- **Cost ≤ 4 ms on the M5 Pro: not measured** (see open items).

### Byte checks

Short replays (`results/data/d/p3/bytecheck.sh`; outputs compared with `bytecmp.mjs`, then deleted), each arm a frozen
copy of `packages/denoiser-realtime/src` at one commit, NVIDIA adapter, `timestamps=0` (shared compute pass):
G3 orbit `svgf-auto` joint (10 frames), the same with stabilize / robust made explicit, G3 orbit `occlusion-svgf-auto`
AO + SO, G4 pan + light `svgf-auto` (8), G5 turntable `svgf-auto` (8), v1-bumpy `svgf-sh-auto` (SH payload, 6):
104 output files per arm.

| check | result |
|---|---|
| shipped defaults (S1) vs the old src with the new defaults written out as the tuning rows had them (`d.stabilize=1&d.stabilizeAlpha=0.15&d.stabilizeClip=0.75&antiLagRobust=1&d.antiLagTemporalNoise=0.25&d.antiLagPersistence=0&s.antiLagTemporalNoise=0&s.antiLagPersistence=0.15`, a split pipeline) | **G3 / G4 / G5: 52 files, 0 differ**: the joint default is exactly what runs 1–3 measured |
| D1 (diffuse defaults) vs S1 (+ specular persistence) | diffuse, AO / SO and SH identical; only specular frames ≥ 1 differ (as intended) |
| P1 … P6 vs S1 (the new defaults), each | **104 files, 0 differ** (P1 `9b1daa3`, P2 `33f1aa9`, P3 `b105152`, P4 `a75035d`, P5 `144cbcc`, P6 `f2b4005` in the work branch = landed 28e9b28 … 44d45c1) |
| before the rebase onto the defaults: P1 … P4 vs `a8edca5` (old defaults, stabilize / robust explicit in `g3s`) | 104 files, 0 differ, each |

Every intermediate commit type-checks in `packages/denoiser-realtime` (+ `dev/`), `tools/rt-capture`,
`examples/three-temporal`, `examples/realtime-denoiser` (and `packages/denoiser-three` at the end).

### Removed in phase 3

Options before: 68 keys in `SvgfOptions` / `SpecularShOptions` / `SpecularSvgfOptions`, plus `OcclusionDenoiser`'s own 3
(`signal`, `hitDistanceScale`, `hitDistanceViewScale`; its `timestamps` is SVGF's) = 71. After: **51 + 3 = 54** (17
removed, −24 %; the brief's target was about half, see "Why not half" below). Every removal is byte-identical at the new defaults
(byte checks below). Callers updated: registry settings (`tools/rt-capture/src/denoisers.ts`), review-bench rows
(`examples/three-temporal/src/review/options.ts`), the dev page (`packages/denoiser-realtime/dev/main.ts`), README,
PROVENANCE. No caller in `packages/denoiser-three`, `docs/site`, `examples/**/explain`, or the pathtracer repo (grep of
`pt-sprint`, read only).

| option | commit | why (evidence) | replacement |
|---|---|---|---|
| `passFusion` (@internal) | P1 | the 'all' branch (variance fused into à-trous 0) is byte-identical but +0.36 ms slower on the RTX 3060 (tracks/d.md "Phase 2 build", cost table); `false` existed only for A/B timing | the D4 gradient fusions always on; the variance fusion code is deleted |
| `antiLagVersion` | P2 | v2 ≥ v1 on every path (diffuse 39.12 vs 39.13, specular 35.04 vs 34.96 dB), 1.4 ms cheaper, histories 36–43 vs 13 frames (results/M1.md §12.3–12.4) | v2 only; the v1 gradient passes are deleted |
| `gradientIterations` | P2 | 4 = 5 within ±0.01 dB, 3 = −0.04 dB (M1.md §12.5); 2 trades spill for static boil, "none proposed" (SVGF-FOLLOWUPS §2.3, §6) | constant `GRADIENT_ITERATIONS` = 4 |
| `feedback` | P3 | off wins on all 7 paths, +0.6…+2.6 dB diffuse, cheaper (M1.md §4; LESSONS) | always off (no history texture) |
| `momentsAlpha` | P3 | no recorded use or comparison; defaulted to `temporalAlpha` | = `temporalAlpha` |
| `spatialVarianceBoost` | P3 | A-SVGF code constant; only a cause check, no quality A/B (SVGF-FOLLOWUPS §2.2) | constant 3 |
| `spatialHistoryWeight` | P3 | null result (T1-recovery §5.3: 35.79 vs 35.80 dB) | removed (its variance variant deleted) |
| `youngLuminanceWeight` | P3 | a loss (T1-recovery §5.4: specular −0.3…−0.6 dB, blotches unchanged) | removed (its à-trous variant deleted) |
| `specularNormalWeight` | P3 | 'lobe' +0.65 dB over 'power' (SPEC §4.4 v0.1, PROVENANCE) | 'lobe' only |
| `shDetailNormalStride` | P4 | "documented dead end": still-view boil +26…+62 % (T5-normal-detail §5, §7) | constant 1 |
| `shEncoding` | P4 | 'textbook' lost 2.9–7.7 dB (M7 §4–§7) | 'normal-exact' only (the textbook WGSL is deleted) |
| `shGuard` | P4 | k ≥ 1 identical, 0.5 loses 0.3–0.4 dB (M7 §4, §7) | constant 1 |
| `shPackTruncate` (@internal) | P4 | test-only emulation of Metal's truncating stores (M7 §1, §7) | removed with registry `m7.truncate` |
| `shSpecularRatio` | P4 | 'l1' below 'sg' on both pages (M7 §5, §7) | 'sg' (the WGSL keeps its 'l1' branch for sharpness ≤ 0) |
| `shLightSharpness` | P4 | 2 best of 2 / 8 / 32 on both pages (M7 §5) | constant 2 |
| `outputAliasing` | P5 | byte-identical, same cost (SVGF-COST §2, §4–§5); no user value | internal: on for the radiance payload, off in `OcclusionDenoiser` |
| `stabilizeMaxHistory` | P6 | with blend max(α, 1/n) the cap binds only for α < 1/32; at the new α 0.15 it never acts | constant 32 |

Registry settings removed with them: `momentsAlpha`, `spatialVarianceBoost`, `gradientIterations`,
`spatialHistoryWeight`, `youngLuminanceWeight`, `specularNormalWeight`, `feedback`, `outputAliasing`,
`stabilizeMaxHistory`, `m7.guard`, `m7.enc`, `m7.ratio`, `m7.lightSharp`, `m7.detailStride`, `m7.truncate`. Review-bench
rows removed: `svgf.outputAliasing`, `svgf.stabilizeMaxHistory`. Dev page params removed: `feedback`, `specNormal`,
`boost`, `guard`, `enc`, `lightSharp`, `specRatio`.

**Why not half.** Kept on purpose:
- used by the pathtracer chain (`pt-sprint` bench / examples): `temporalAlpha`, `maxHistory`, `planeDistance`,
  `normalThreshold`, `normalTest` (all three values), `historyFallback` (all three), `historyFilter`, `kernel` (both),
  `atrousIterations`, `sigmaDepth` / `sigmaNormal` / `sigmaLuminance`, `antiLag`, `antiLagRadius`,
  `antiLagHistoryScale`, `reflectionReprojection`, `reflectionHitTest`, `remodulate`, `timestamps`, `youngNormalPower`,
  `f16Rounding` (19);
- open questions in TRIAGE-2026-11-28 / tune lists: `varianceRampFrames` (909 b), `youngNormalPower` (909 a),
  `f16Rounding` (831), `spatialVarianceRadius` (549), `antiLagGain` (1405), `antiLagNoiseFloor`, `antiLagTemporalNoise` /
  `antiLagPersistence` / `stabilizeAlpha` / `stabilizeClip` / `stabilizeAntiLagGain` (now defaults or their knobs; the
  gain's target, lag after small light changes, was not on these captures), `specularMinAlpha` / `specularMirrorHistory`
  (brief: unmeasured on mirrors);
- a comparison that did not lose everywhere: `luminanceVariance` 'mean' (+0.3…+0.7 dB, more boil: "a trade"),
  `historyNormal` 'geometric' (AO +0.40 dB), `shPingPacking` 'u8' (−16 B/px), `shDetailNormalPower` (q27 b), `shSharpen`
  (the `svgf-sh` registry ids pin 0.75), `shMaxRatio` / `shFadeRoughness` (no conclusion in M7);
- untested specular model constants (`specularHistoryScale`, `specularHistoryCurve`, `lobeFraction`, `radiusScale`):
  no evidence either way; candidates once G1 runs;
- API: `filter`, `payload`, `resolve`, `antiLagChroma` (OcclusionDenoiser pins it), `normalSoftThreshold` /
  `normalSoftHistory`, `stabilize`, `antiLagRobust`, and the occlusion curve.

### Open items

_Checked 2026-12-25._ Done: the visual OK (#69), the M5 cost run (#55), the recurrent decision (it stays, #52) and the
mirror captures (PR #70, no default change). The 4 ms target is 5 ms now. **Still open: the Metal run (#45).** The list below is the state of
2026-11-29.

- **Dennis's visual OK, per signal**, on the review bench (`yarn workspace three-temporal review`): diffuse (`svgf.stabilize`
  is now "default"; compare "defaults before 2026-11-29" with "shipped" on sponza-orbit and bistro-hold, and the lamp
  step), specular (`svgf.antiLagRobust` / `svgf.antiLagPersistence` at 0.15 on bistro / sponza pans), AO (unchanged; the
  stabilize candidate is there to look at). The explain page's stabilize / antiLagRobust cards (examples agent's files)
  still show "off = {}": with the new defaults their "off" side needs `{ stabilize: false }` / `{ antiLagRobust: false }`.
- **M5 Pro cost gates** (diffuse + specular ≤ 4 ms at 1080p): not measured. The new defaults add one full-resolution
  stabilize pass for diffuse (+16 B/px; ~0.45 ms per full-res pass on the M5 in phase 1) and the robust gradient variant
  (momentsPrev read; specular persistence: a 1/9-res r32float ping-pong and the separate lambda pass instead of the
  fused one). Cost on this laptop is unreliable (2–3× spread), so no number is quoted.
- **Recurrent filter: the retire decision and its G1 check** (track R: SVGF with `specularMinAlpha: 0.001`,
  `specularMirrorHistory: 8` on Ben's hybrid table ≤ FFX 0.59 with FSR3 1.5×, 1.58 without). Needs the reflect bench
  (Mac). `recurrent.ts` / `shaders/recurrent.ts` were not touched; `OcclusionDenoiser`'s `filter: 'recurrent'` stays.
- **Mirror-roughness captures**: no capture here has roughness < 0.0316 and no `rm-*` capture exists on this machine, so
  `specularMinAlpha` / `specularMirrorHistory` stay off and unmeasured where they act. Capture G1 / `rm-*` before any
  default change there.
- **Metal checks**: every number here is D3D12 on the RTX 3060. Run the final fast set on the M5 (Chrome / Metal) once:
  f16 store rounding differs there (`f16Rounding` 'nearest' is the default), and the stabilizer stores rgba16float.
- **SO**: no SO reference in the golden captures; SO keeps its old defaults (both new options off in `OcclusionDenoiser`).
- **pt chain** (corrected 2026-11-29, follow-up FIX): the pathtracer's joint arms and chain variants (`default`, `auto`, `paper`, `recurrent`) pass `remodulate: true`, so
  the diffuse stabilizer stays off there; but its two pair arms (`auto+ffx`, `gi1+auto`: bench `svgf-auto+ffx`, `gi1+svgf-auto`) build a `DiffuseDenoiser` / `SpecularDenoiser` without
  `remodulate`, so the `svgf-auto+ffx` diffuse side has the stabilizer on, and every SVGF arm on the defaults picks up `antiLagRobust` (diffuse temporal 0.25, specular persistence
  0.15) after `yarn build:lib`. The paper presets (`svgf`, `paper`) now pin `stabilize: false, antiLagRobust: false` explicitly (pt `e9730f7`).
- **Old results do not reproduce under the same ids**: registry ids `svgf-auto` (diffuse `stabilize`, `antiLagRobust`, specular persistence) and `recurrent-svgfspec` (its SVGF specular half: persistence 0.15; its recurrent diffuse is unchanged) now include the phase-3 defaults, so any
  result cited before 2026-11-29 03:21 under those ids (phase-2 tables, the 2026-11-29 shoot-out's "A-SVGF" rows, scorecards) was made with the old defaults and will not reproduce byte for byte. To get them back run
  `svgf-auto?stabilize=false&antiLagRobust=false` (checked in the follow-up above: the outputs differ from the defaults). The pinned ids (`svgf`, `svgf-diffuse`, `svgf-specular`) pin both off in `SVGF_PINNED`.
- **Missing JSDoc (not fixed here, `src/` is another agent's)**: `remodulate` in `svgf.ts` (line ~141) does not say that it turns the diffuse `stabilize` default off (`stabilizeOf`: diffuse, payload 'radiance', no `remodulate`).
- **Prune candidates without evidence yet** (kept): `specularHistoryScale` / `specularHistoryCurve` / `lobeFraction` /
  `radiusScale` (untested SPEC tune ranges), `luminanceVariance` 'mean', `historyNormal` 'geometric', `shMaxRatio` /
  `shFadeRoughness`, `stabilizeAntiLagGain` (its target, lag after small light changes, is not in the fast set).

### Commits (sprint/realtime, not pushed), revert newest first

| commit | what |
|---|---|
| `44d45c1` | P6 prune: `stabilizeMaxHistory` |
| `3531cd7` | P5 prune: `outputAliasing` internal |
| `170c209` | P4 prune: SH `shDetailNormalStride`, `shEncoding`, `shGuard`, `shPackTruncate`, `shSpecularRatio`, `shLightSharpness` |
| `15e5cf9` | P3 prune: `feedback`, `momentsAlpha`, `spatialVarianceBoost`, `spatialHistoryWeight`, `youngLuminanceWeight`, `specularNormalWeight` |
| `a34be53` | P2 prune: `antiLagVersion` (v1 passes), `gradientIterations` |
| `28e9b28` | P1 prune: `passFusion` (and the variance-fusion code) |
| `bc11d3d` | specular default: `antiLagPersistence` 0.15 |
| `7be1e03` | diffuse defaults: `stabilize` (0.15 / 0.75, per signal), `antiLagRobust` (diffuse temporal 0.25) |

Shared files (`examples/three-temporal/src/review/options.ts`, `tools/rt-capture/src/denoisers.ts`, README,
PROVENANCE) were committed hunk by hunk (`git apply --cached` of each commit's own diff), never as whole files:
track S had uncommitted edits in README / PROVENANCE / `shadow.ts` the whole time. The work happened in a private
worktree (`C:\dev\sprint-work\p3-dr\wt`, branch `p3dr-work`, deleted afterwards), so the shared checkout's `src/` never
held a half-edited SVGF file while other agents replayed from it. `yarn build:lib` ran once at the end (it swaps the
dist under the pathtracer bench).

## Phase 3 follow-up: lag on light changes (2026-11-29)

_Outcome (FINAL, 200d0ec): diffuse `antiLagRobust` is off by default again; see "Phase 3 correction" below._

**Lag after a light change is no worse at the new defaults on all five events of the four golden G4 captures (new ≤ old everywhere), but it IS worse on the pathtracer's Sponza lamps-switch capture of the shoot-out (10 → 19 frames, caused by `antiLagRobust`; see the last bullet), so rule 9's "lag no worse" does not hold across the board.** No default was changed. The review's worry was real in phase 1, where `stabilize` added 1–6 frames on the `lc540-*` test-bed paths. It does not show up with the phase-3 values (α 0.15, clip 0.75, `antiLagRobust`) on the four golden light-change captures. The caveats are at the end, and FLIP / PSNR are slightly worse (also below).

_Agent FIX. Tooling and measurement only; no default and no `src/` file was touched. Diffuse signal only, Bistro (960×540, all frames, 4096-spp references), RTX 3060 Laptop on D3D12. The replays ran from a frozen copy of `packages/denoiser-realtime/src` at HEAD `3eb8ed9` (the new defaults); native NRD rows are scored from `C:\dev\nrd-reference` outputs._

Rows: "old defaults" = registry `svgf-auto?stabilize=false&antiLagRobust=false`; "new defaults" = plain `svgf-auto`. The two rows really differ (replay outputs differ in every capture, checked byte-wise; the registry's `svgfOptions` reads both keys).

| capture, event (frame) | lag old → new | native lag reblur / relax | FLIP old → new | PSNR old → new (dB) | calm k=8 smooth · dense · moving, old → new | bias old → new |
|---|---|---|---|---|---|---|
| `golden-G4-pan-lamp-switch`, lamp switch (32) | 12 → **11** (start 4 → 2) | 16 / 16 | 0.1313 → 0.1337 (+1.8 %) | 29.17 → 29.10 (−0.07) | 0.0494 · 0.0591 · 0.0859 → 0.0490 · 0.0550 · 0.0808 | +1.85 → +2.35 |
| `golden-G4-pan-light-colour`, colour step (32) | 8 → **4** (start 4 → 2) | 16 / 12 | 0.1192 → 0.1213 (+1.8 %) | 28.68 → 28.53 (−0.15) | 0.0368 · 0.0447 · 0.0800 → 0.0365 · 0.0408 · 0.0708 | +1.07 → +1.41 |
| `golden-G4-pan-light-fade`, ramp start (25) | 0 → 0 | 0 / 0 | 0.1468 → 0.1493 (+1.7 %) | 29.15 → 29.07 (−0.08) | 0.0278 · 0.0429 · 0.0705 → 0.0276 · 0.0381 · 0.0654 | −0.69 → −0.49 |
| `golden-G4-pan-light-fade`, ramp end (40) | 4 → **2** (start 1 → 1) | 12 / 7 | (same run) | (same run) | | |
| `golden-G4-hold-light-on`, lamp on, still camera (16) | 7 → **5** (start 7 → 5) | 12 / 12 | 0.1242 → 0.1300 (+4.7 %) | 30.56 → 30.40 (−0.16) | 0.1194 · 0.1059 · 0.1167 → 0.1191 · 0.1011 · 0.1136 | −0.98 → −0.56 |

Pooled PSNR over the four captures (frame-weighted MSE): 29.19 → 29.08 dB (**−0.11 dB**, just past rule 9's −0.1 dB; these captures are not the rule-9 set, and the rule-9 set's PSNR was measured in phase 3). FLIP is +1.7…+4.7 % (hold is next to the +5 % line). Boil is lower in every region of every capture (−0 … −12 %; the still-camera hold −0 … −5 %). Lag here is the scorecard's, from the per-frame whole-frame RMSE.

Reading and caveats:
- The phase-1 numbers (step 8 → 11, hue 9 → 12, lamp switch 12/9 → 18/12, fade 5 → 8) were for `stabilize` as first built (clip 1σ, `stabilizeAntiLagGain` 1, no robust anti-lag) on the test bed's `lc540-*` paths with fixed-seed 256-spp references. Those captures are not on this machine, so **the phase-1 paths themselves were not re-run**; what is shown is the phase-3 defaults on the golden captures, which contain the same four event types (step, colour change, lamp switch, fade).
- Lag from a whole-frame RMSE has one-frame resolution and can hide a small stale patch: the light-colour change at constant luminance is a small error step, and the fade ramp start never leaves the 10 % band (0 for every row, native included). The stale-history risk is in a small region, so the lag numbers do not prove it away; the crop strips (`G4-pan-lamp-switch-diffuse.png` etc. in the scorecard output) were not inspected by eye. The bias columns show no sign of a stale-dark leftover (they move toward 0 or by about 0.4 levels).
- Likely why the new defaults do not lag (not isolated by a separate run): `antiLagRobust` adds a temporal-noise floor of 0.25, which makes the anti-lag trigger fire on small real changes; the stabilizer's blend is raised by λ the same way, and clip 0.75 (not 1) rejects stale history sooner. Phase 1 had neither.
- The `lamp-switch` and `light-colour` captures do not record the change in the per-frame `lights`, so the scorecard found no event in them. `tools/scorecard/lib/metrics.mjs` `captureInfo` now also takes the manifest's `golden.events`, and counts a fade (a run of per-frame light changes) as its first and last change. No existing scene's events change (checked: the committed scenes' captures have no `golden.events` except `golden-G4-pan-light-on`, whose frame 32 was already an event).
- **Counter-example, found while adding the shoot-out row (item 4): `pt-sponza-lamps-switch` (pathtracer capture, 1 spp, Sponza lights switch at frame 24, 960×540, 48 frames).** Diffuse lag after the switch: old defaults (A-SVGF row as scored 03:19) **10 frames**, new defaults **19 frames** (FLIP 0.159 → 0.163, PSNR 25.8 → 26.5 dB, so the settled picture is a little better). The per-frame error at the event: old 0.0052 → 0.0023 → 0.0018 (the history is flushed in the event frame itself); new 0.0583 → 0.0158 → 0.0093 → 0.0070 → 0.0058 (frame 24 still shows the old light, at the error level of before the event, then about a quarter of it each frame); plain SVGF is 0.265 and takes 20 frames. One isolation run on the same capture (2 replays, not a sweep): new defaults with `stabilize=false` still 19 frames (0.0581 at frame 24), new defaults with `antiLagRobust=false` **10 frames** (0.0051 at frame 24). So `antiLagRobust` (diffuse `antiLagTemporalNoise` 0.25: the history's own noise raises the anti-lag threshold, and on a 1-spp input a big change in dark pixels does not clear it in the event frame) costs one frame of stale light and about 9 frames to the 10 % band on this capture. The pathtracer chain keeps `antiLagRobust` on (its `remodulate` only turns `stabilize` off), so it is affected. The golden captures do not show it (G4 lantern on: 6 → 4); why is not isolated (their input is noisier and the changes are smaller). It is on the open items: a call for Dennis on `antiLagTemporalNoise` (0.25 → lower, or a gain on large changes) and on whether the lag clause of rule 9 is judged on the pathtracer capture too.
- Nothing else is left on the tune list from this run.

```sh
# frozen src: git archive HEAD packages/denoiser-realtime/src | tar -x -C C:/dev/sprint-work/fix/src-head   (HEAD 3eb8ed9)
export RT_REALTIME_SRC=C:/dev/sprint-work/fix/src-head/packages/denoiser-realtime/src
tools/gpu-lock.sh "FIX lag replays" timeout 600 node tools/scorecard/run.mjs --fast --replay-only --keep --work C:/dev/sprint-work/fix/work \
  --captures C:/dev/nrd-reference/captures --scenes-file fix-scenes.json --rows-file fix-rows.json --rows old,new --scenes <two scenes> --frames 0 --out C:/dev/sprint-work/fix/out-a
timeout 600 node tools/scorecard/run.mjs --fast --skip-replay --keep --work ... (same flags) --out C:/dev/sprint-work/fix/out-a   # scoring, no GPU
```
Two replay runs (lamp-switch + colour 2.2 min, fade + hold 1.8 min) and two scoring runs (3.0 and 2.5 min). `fix-rows.json`: `old` = `{"diffuse": "svgf-auto?stabilize=false&antiLagRobust=false"}`, `new` = `{"diffuse": "svgf-auto"}`; `fix-scenes.json` = the four scenes, `signals: ["diffuse"]`, native NRD from the outputs folder. The committed `scorecard/latest.*` was not touched (`--out`); the raw outputs were deleted.

## Phase 3 correction: diffuse antiLagRobust default off (2026-11-29)

**Verdict: the new default (c) passes rule 9 against the defaults before phase 3 (a) on pooled PSNR (+0.38 dB), FLIP (≤ +2 % per scene), boil (lower in every region) and the lag after every light event (pt lamps switch 10 → 10, G4 lantern 9 → 6, G4 lamp switch 12 → 11); one lag number is worse: on the pt lamps-switch capture the start settles in 8 frames against 7 (the diffuse stabilizer; phase 3 had 9).** What passes with no exception: `stabilize` off for diffuse too, which makes the diffuse output (a) again (not run; only `antiLagRobust` was changed tonight). Specular keeps phase 3's `antiLagRobust` (persistence 0.15): its lag is the same as (a) on both light events (G4 lantern 22 = 22; the lamp switch has no measurable specular step), so it stays on.

_Agent FINAL, spec author / implementer (no NRD code opened). Branch `sprint/realtime`, RTX 3060 Laptop on D3D12 (run.json names the NVIDIA adapter)._

What changed (commit below): `antiLagRobust` is per signal now. Unset, it is on for specular where it can run (antiLag 'auto', radiance payload) and off for diffuse (`robustOnOf` in `svgf.ts`); `true` turns it on for every signal with the phase-3 values (diffuse temporal noise 0.25, persistence 0; specular 0, 0.15), so `antiLagRobust: true` is exactly what phase 3 shipped. It is no longer a structural option: in the default joint pipeline the diffuse lane runs the plain anti-lag code inside the robust variant, so diffuse + specular stay one pipeline. `DiffuseDenoiser.options.antiLagRobust` shows the resolved per-signal value. AO / SO unchanged (OcclusionDenoiser pins it off). The review bench row `svgf.antiLagRobust` (it shows diffuse's value) is back to default false.

Rows: (a) `svgf-auto?stabilize=false&antiLagRobust=false` (defaults before phase 3); (b) `svgf-auto?d.stabilize=true&antiLagRobust=true` (phase 3 written out; a shared `stabilize=true` would also turn specular's on, which phase 3 never shipped); (c) plain `svgf-auto` after the change. The rows differ byte-wise (`rowdiff`): a vs b and a vs c differ in every frame ≥ 1 of every output; b vs c differ in every diffuse frame ≥ 2 and **not at all in specular** (G4 light-on, G4 lamp switch, G5: 0 of 64 / 64 / 48 files), so the specular default is exactly phase 3's. (a) reproduces FIX's G4 lamp-switch "old" numbers and phase 3's G3 / G5 base numbers to the last digit.

Diffuse, then specular. calm k=8 boil (smooth · dense · moving), FLIP, PSNR (dB), lag (frames; start and each light event), bias (8-bit levels). G4 and the pt capture are scored on all frames (64 / 48), G3 / G5 on the fast 48.

| scene, signal | (a) before phase 3 | (b) phase 3 | **(c) final** |
|---|---|---|---|
| G3 orbit, diffuse | .0050 · .0246 · .0422, .1715, 31.95, start 4, −0.01 | .0040 · .0177 · .0310, .1698, 32.33, start 2, +0.22 | **.0041 · .0180 · .0315, .1699, 32.32, start 2, +0.09** |
| G4 pan + light on, diffuse | .0731 · .0786 · .1085, .1399, 29.29, start 1, light 9, +0.50 | .0729 · .0756 · .1040, .1417, 29.23, start 1, light 6, +0.86 | **.0729 · .0756 · .1040, .1417, 29.23, start 1, light 6, +0.85** |
| G4 pan, lamp switch, diffuse | .0494 · .0591 · .0859, .1313, 29.17, start 4, switch 12, +1.85 | .0490 · .0550 · .0808, .1337, 29.10, start 2, switch 11, +2.35 | **.0490 · .0550 · .0808, .1336, 29.11, start 2, switch 11, +2.34** |
| G5 turntable, diffuse | .0015 · .0099 · .0811, .0325, 37.96, start 0, +0.05 | .0013 · .0084 · .0725, .0330, 37.64, start 0, +0.05 | **= (b)** |
| pt Sponza lamps off at 24, diffuse | .1357 · .1288 · .2104, .1591, 25.82, start 7, light 10, −3.94 | .1325 · .1208 · .1997, .1632, 26.48, start 9, **light 19**, −0.70 | **.1352 · .1240 · .2073, .1539, 26.54, start 8, light 10, −3.59** |
| G4 pan + light on, specular | .0105 · .0080 · .0389, .0574, 43.76, start 0, light 22, +0.23 | .0103 · .0079 · .0377, .0577, 43.66, start 0, light 22, +0.23 | **= (b) (byte-identical)** |
| G4 pan, lamp switch, specular | .0113 · .0088 · .0418, .0576, 43.27, start 0, switch –, +0.55 | .0112 · .0088 · .0410, .0580, 43.17, start 0, switch –, +0.60 | **= (b) (byte-identical)** |
| G5 turntable, specular | .0022 · .0094 · .0731, .0361, 49.23, start 16, −0.08 | .0023 · .0093 · .0731, .0363, 49.16, start 16, −0.08 | **= (b) (byte-identical)** |

Rule 9, (c) against (a):
- **Pooled PSNR** (frame-weighted MSE): diffuse over G3 / G4 light-on / G5 / pt **+0.38 dB** (b +0.35), with the G4 lamp switch +0.27 dB; specular over G4 light-on / G5 −0.094 dB (with the lamp switch −0.096), the same as phase 3 (inside −0.1).
- **Worst single scene:** G5 diffuse still **−0.32 dB** (FLIP +2 %): it comes from the stabilizer (b and c are identical there), not from `antiLagRobust`. Next: G4 light-on −0.06, lamp switch −0.06. The pt capture gains +0.73 dB (b +0.66).
- **FLIP** per scene: diffuse −1 % (G3), +1 % (G4 light-on), +2 % (lamp switch, G5), **−3 %** (pt; b was +3 %); specular +0…+1 %.
- **Boil** per region (smooth · dense · moving · disoccluded): diffuse −18 · −27 · −25 · −34 % (G3), −0 · −4 · −4 · −11 % (G4), −1 · −7 · −6 · −19 % (lamp switch), −10 · −16 · −11 · −29 % (G5), −0 · −4 · −1 % (pt; still σ −15 %); specular −2…+1 % (G5 smooth +1 %, under +5 %).
- **Lag:** light events no worse (pt 10 → 10, b 19; G4 lantern 9 → 6; lamp switch 12 → 11; specular 22 → 22); starts G3 4 → 2, G4 1 → 1, lamp switch 4 → 2, G5 0 → 0, **pt 7 → 8** (b 9).
- What `antiLagRobust` bought on diffuse (b vs c): G3 orbit 2–3 % less boil and +0.01 dB, nothing on G4 / G5 (within 0.0001 FLIP and 0.01 dB), and on the pt capture +1 frame of start lag, +9 frames after the switch and +6 % FLIP. Off is the better default on every number but G3's few % of calm.

```sh
# frozen src: cp -r packages/denoiser-realtime/src C:/dev/sprint-work/final/src-c   (working tree with the change)
export RT_REALTIME_SRC=C:/dev/sprint-work/final/src-c
P=docs/research/rt-denoiser/results/data/d/final   # final-scenes.json, final-rows.json, abc-table.md
tools/gpu-lock.sh "FINAL item1 replays run1" timeout 600 node tools/scorecard/run.mjs --fast --replay-only --keep --work $W \
  --scenes-file $P/final-scenes.json --rows-file $P/final-rows.json --rows a,b,c --scenes G4-pan-light-on,G4-pan-lamp-switch,pt-sponza-lamps-switch --frames 0   # 9 replays, 3.9 min
tools/gpu-lock.sh "FINAL item1 replays run2" timeout 600 node tools/scorecard/run.mjs ... --scenes G3-orbit,G5-turntable   # 48 frames, 6 replays, 2.7 min
timeout 600 node tools/scorecard/run.mjs --fast --skip-replay --keep --work $W ... --rows raw,a,b,c --scenes <one scene> [--frames 0]   # CPU, 1.2-3.5 min per scene
node docs/research/rt-denoiser/results/data/d/p3/sum.mjs <latest.json>... --base a --rows a,b,c
```
Two GPU runs (3.9 and 2.7 min), five scoring runs (no GPU); raw outputs deleted afterwards.

### Unknown replay settings stop the replay (FINAL item 3)

The SVGF and occlusion registry entries ignored settings they did not know (`svgfOptions` read a fixed list, `d.` / `s.` sub-settings the same, the occlusion mapper passed any `o.` / `t.` key on), so a settings file with a typo or a removed option (`feedback`, `stabilizeMaxHistory`, …) silently measured the defaults. Now, as for shadows in 9898d10: `svgfOptions` reads every key through `SVGF_SETTINGS` (every `SpecularSvgfOptions` key with how a setting sets it, checked against the type both ways with `satisfies`) and throws on anything else; prefixes belong to their caller (`d.` / `s.` in the joint entry, `r.` / `t.` / `d.` in `recurrent-svgfspec`, `m7.` in `svgf-sh*`, which checks its own four `m7.` keys). `occlusionOptions` checks `o.` keys against the mode's options (SVGF: the SVGF keys plus `signal`, `hitDistanceScale`, `hitDistanceViewScale`; recurrent: every `OcclusionRecurrentOptions` key) and `t.` keys against `RecurrentTune`, both `satisfies`-checked; a plain key in the recurrent mode throws too. `realtime-glass.html` now uses `shOptionsFromUrl` (console warning and a red line). Not covered: the plain `recurrent*` entries still ignore unprefixed keys, and the `occlusion-accumulate-32` / `-noisy` / `-radiance-alpha` entries read only their few keys.

Every rows file used tonight parses (`results/data/d/final/check-settings.mjs`: loads the registry through vite's SSR loader and calls each row's `create()` with a fake device; an "unknown setting" error fails): `tools/scorecard/shootout-rows.json`, `d/p2/rows-d.json`, the seven `d/p3/p3-rows-*.json`, `r/p2-rows-f1.json`, `r/p2-rows-f2.json`, `s/p3/run4-rows.json`, `run5-rows.json`, `d/final/final-rows.json`; a negative file (removed keys, `d.` on a single-signal id, `s.` on `recurrent-svgfspec`, `o.foo`, `t.nope`) fails on each line. Older scripts that pass removed SVGF settings got a one-line "predates the 2026-11-29 prune" header: `d/exp1.sh` (feedback), `d/p2/byteset.sh` (antiLagVersion, feedback), `d/tools/wrap.ts` (stabilizeMaxHistory), `r/rb-plans.py` (feedback, a review-bench setting).

### Baseline → final (fast scorecard, 2026-11-29)

`node tools/scorecard/run.mjs --fast` at the final defaults (replays under the lock 5.1 min, scoring 2.8 min, RTX 3060 Laptop / D3D12), with one extra row: **package defaults** (`svgf-auto` diffuse + specular, `occlusion-svgf-auto` AO, `shadows`; `results/data/d/final/scorecard-rows.json`), because the scorecard's own "ours" row is the pinned `svgf` / `occlusion-svgf` ids (the paper's SVGF), not what the package ships. Written to `scorecard/latest.*` and copied to `scorecard/final-2026-11-29.{json,md}` beside `baseline-2026-11-28.*`. The pinned "ours" row reproduces the baseline to the last digit on every scene; the cost table is carried over from the baseline (not re-measured). Calm k=8 boil (static · dense · moving), FLIP, PSNR, lag; "vs baseline" = package defaults against the baseline's ours row:

- **Diffuse:** G3 orbit calm −39 · −39 · −38 %, FLIP .1746 → .1699, start 3 → 2; G5 −19 · −32 · −29 %, FLIP .0318 → .0330 (+4 %); G4 pan + lantern FLIP .1747 → .1588, PSNR 26.18 → 29.12, lag after the light 9 → 4, but calm +35 · +15 · +14 % (A-SVGF's anti-lag under the pan). vs native: FLIP below REBLUR and RELAX on all three (G3 .1699 vs .1984 / .1746), lag 4 vs 10 / 11; G3 static calm below both, dense / moving still 1.3–2× native.
- **Specular:** G2 FLIP .0243 = .0243, PSNR 45.20 → 45.45, calm −17 · +10 · +12 %; G5 FLIP .0385 → .0363, PSNR 47.49 → 49.16, calm +10 · +4 · +5 %, start lag 0 → 16. vs FFX: FLIP .0243 vs .0364 and .0363 vs .0557, but FFX is calmer in dense / moving (0.55–0.75×); vs native REBLUR / RELAX: better FLIP (.0243 vs .0381 / .0323), native calmer in dense / moving (0.5–0.75×).
- **AO** (`occlusion-svgf-auto` vs pinned `occlusion-svgf`): G3 calm −31 · −16 · −17 %, FLIP .0616 → .0624 (+1 %), PSNR −0.05 dB, lag 2 = 2. vs native REBLUR-occlusion: 7× calmer static, FLIP .0624 vs .2430.
- **Shadows** (`shadows` = package defaults, same row in both runs): identical to the baseline (G2 FLIP .0195, G4 .0615, lag after the light 11). vs FFX: FLIP .0195 vs .0480 (G2), .0615 vs .1665 (G4), FFX calmer on G4 dense / moving (0.6 / 0.5×) and 2 frames quicker after the light; vs native SIGMA (G2): calmer in every region, FLIP .0195 vs .0503.
- **Not covered:** cost (carried over), Metal / M5 (every number is D3D12 on the RTX 3060), the pt captures (shoot-out, separate tables), SO (no reference).

Full table: `results/data/d/final/baseline-final.md`.

### Whole-branch checks (FINAL item 5)

- `yarn build:lib`: all library packages rebuilt (dist is gitignored; the denoiser-realtime dist now has `robustOnOf` and no trace of the abandoned `antiLagSurfaceTest`).
- `tsc --noEmit` in every workspace with a tsconfig (10 packages, 21 examples, `packages/denoiser-realtime/dev`, `tools/rt-capture`): 0 errors except two that predate tonight and are outside this work: `examples/realtime-compare` (2 × TS2769 in `main.ts`, a three r187 TSL overload on `mul(bool)` and `ImageData`) and `packages/denoiser-react` (6, `react` not installed in the workspace).
- pt (`sprint/shootout`, against the rebuilt dist): `pnpm typecheck` clean, `pnpm test` 131 files / 1603 tests passed (1 file, 3 tests skipped); headless shoot-out check (`bench/runner/run.ts --page denoiser-shootout --gpu nvidia ... check=1 scene=cornell frames=16`) PASS, `identity_max_abs_diff` 0 and `identity_final_max_abs_diff` 0 (the adapter path matches the chain's built-in SVGF exactly), 0 non-finite (it appended 38 rows to the untracked `bench/results/denoiser-shootout.csv` and wrote `bench/results/incoming/20261128T193923Z-denoiser-shootout`).
- Explain page smoke (`examples/three-temporal/src/explain/smoke.mjs`): 0 GPU errors, every card as before (`anti-lag-robust`: no visible difference in this room, as its card says); screenshots and `smoke.json` refreshed.

### FINAL commits (sprint/realtime, not pushed), revert newest first

| commit | what |
|---|---|
| (this one) | item 5: final fast scorecard (`scorecard/latest.*`, `final-2026-11-29.*`) with a package-defaults row, baseline → final, checks, smoke screenshots |
| `2c1ae9d` | item 4: shoot-out row "ours, final defaults (2026-11-29)", phase-3 row relabelled, tables and head |
| `5e8959e` | item 3: unknown SVGF / occlusion replay settings throw, glass page warns, old scripts noted |
| `b5767ae` | item 2: docs state the final defaults; `remodulate` JSDoc; PROVENANCE `stabilizeAntiLag` |
| `200d0ec` | item 1: diffuse `antiLagRobust` default off (per-signal `robustOnOf`), measurement |
