# Scorecard (latest)

_Generated 2026-11-28T17:05:37.166Z by `node tools/scorecard/run.mjs` (repo a8edca5, packages 4ca50d8). GPU: NVIDIA GeForce RTX 3060 Laptop GPU (nvidia ampere). Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

Five numbers per scene and signal (TRACKS.md): **calm** = motion-compensated boil per region at stride 8 (headline) and stride 1, with the reference's own boil as floor, plus still-camera σ of luma at stride 1 / 8 / all frames where the camera is static; **detail** = FLIP vs the capture's reference (PSNR secondary); **lag** = frames until the error is within 10 % of its settled level after the event; **bias** = mean display luma minus the reference, 8-bit levels; **cost** = GPU ms and wall ms at 1080p on this machine.

## Cost at 1080p (2026-11-28T15:14:43.393Z)

rule 11: GPU lock, no other headless Chrome, 50 ms warm-up before each timed dispatch, first frame dropped, median of 3 round(s). Laptop GPU, clocks NOT locked (needs an admin shell): rounds differ by 2-3x, so these are order-of-magnitude only; locked-clock numbers are in docs/research/rt-denoiser/native/results/golden/cost. Capture `synthetic-plane-1080p`.

| row | GPU ms | wall ms | wall ms, timestamps off | rounds (GPU ms) | passes (ms) |
|---|---|---|---|---|---|
| ours diffuse+specular (svgf) | 36.438 | 41.10 | n/a (registry ignores timestamps=0) | 36.438 / 62.0954 / 23.2315 | prepass 0.302, temporal 3.548, variance 13.028, atrous_0 3.451, atrous_1 5.313, atrous_2 5.334, atrous_3 3.804, atrous_4 3.568 |
| ours diffuse only (svgf-diffuse) | 43.245 | 53.50 | n/a (registry ignores timestamps=0) | 18.9686 / 45.9725 / 43.2445 | prepass 0.306, temporal 9.341, variance 0.241, atrous_0 6.038, atrous_1 5.086, atrous_2 4.786, atrous_3 4.821, atrous_4 4.549 |
| ours specular only (svgf-specular) | 38.655 | 47.40 | n/a (registry ignores timestamps=0) | 64.0799 / 38.655 / 28.8727 | prepass 0.306, temporal 4.005, variance 7.532, atrous_0 3.636, atrous_1 3.777, atrous_2 5.693, atrous_3 4.385, atrous_4 5.782 |
| ours shadows | 8.573 | 13.50 | n/a (registry ignores timestamps=0) | 8.5729 / 5.8921 / 16.0174 | temporal 5.913, tiles 0.009, spatial0 0.256, spatial1 1.526, stabilize 0.123 |
| ours AO (occlusion-svgf) | 16.732 | 22.00 | n/a (registry ignores timestamps=0) | 16.7322 / 16.212 / 33.622 | prepass 0.302, normalize 1.544, temporal 2.134, variance 4.743, atrous_0 1.915, atrous_1 3.153, atrous_2 3.498 |
| FFX shadows | 14.710 | 25.00 | n/a (registry ignores timestamps=0) | 15.8239 / 14.7098 / 7.1025 | prepare 0.229, tile_classification 5.005, filter_0 4.465, filter_1 0.286, filter_2 4.617 |
| FFX reflections | 49.619 | 59.70 | n/a (registry ignores timestamps=0) | 49.6189 / 49.8145 / 46.9258 | prepare 0.236, reproject 23.697, prefilter 10.313, resolve_temporal 14.337 |
| accumulate-32 (baseline) | 0.000 | 10.80 | n/a (registry ignores timestamps=0) | 0 / 0 / 0 |  |

## G2-golden-occluder (G2): G2 occluder: shadows + specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): knot over a floor, moving occluder [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm k=8: moving boil <= FFX | 0.0229 | <= 0.0190 (FFX) | FAIL |
| calm k=8: smooth boil <= FFX | 0.0030 | <= 0.0030 (FFX) | PASS |
| calm tail (k=1): moving p99 <= FFX | 0.0600 | <= 0.1040 (FFX) | PASS |
| calm: still-camera sigma <= FFX | 0.0010 | <= 0.0020 (FFX) | PASS |
| detail: FLIP < FFX | 0.0195 | < 0.0480 (FFX) | PASS |
| cost: <= 0.6 ms GPU at 1080p | 8.5729 | <= 0.6000 (0.6) | FAIL |

### G2-golden-occluder / visibility

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0012 · 0.0053 · 0.0191 | 0.0004 · 0.0007 · 0.0086 | 0.0003 |  | 0.0001 / 0.0003 / 0.0003 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1240 · 0.1231 · 0.3034 | 0.1440 · 0.1735 · 0.3548 | 0.0237 | 0.512/6.8% · 0.512/12.0% · 0.512/80.2% | – | 0.0904 | 16.84 | start 0 | -5.96 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0030 · 0.0106 · 0.0229 | 0.0010 · 0.0056 · 0.0140 | 0.0008 | 0.003/0.0% · 0.018/0.5% · 0.060/2.3% | – | 0.0195 | 36.39 | start 2 | -0.19 | 8.573 | 13.50 |
| FFX (MIT port) | 0.0030 · 0.0102 · 0.0190 | 0.0007 · 0.0054 · 0.0219 | 0.0046 | 0.003/0.0% · 0.012/0.3% · 0.104/3.6% | – | 0.0480 | 28.57 | start 0 | +0.04 | 14.710 | 25.00 |
| ours + s3b1 | 0.0025 · 0.0090 · 0.0200 | 0.0007 · 0.0036 · 0.0098 | 0.0006 | 0.002/0.0% · 0.010/0.2% · 0.043/1.0% | – | 0.0179 | 36.94 | start 2 | -0.19 | 8.573 | 13.50 |
| ours + s2b1g16 | 0.0025 · 0.0090 · 0.0201 | 0.0007 · 0.0037 · 0.0099 | 0.0006 | 0.002/0.0% · 0.010/0.2% · 0.044/1.1% | – | 0.0185 | 36.62 | start 2 | -0.17 | 8.573 | 13.50 |
| ours + s2b1c03 | 0.0025 · 0.0092 · 0.0205 | 0.0007 · 0.0038 · 0.0104 | 0.0006 | 0.002/0.0% · 0.011/0.3% · 0.045/1.2% | – | 0.0183 | 36.68 | start 2 | -0.16 | 8.573 | 13.50 |
| native nrd-sigma | 0.0286 · 0.0720 · 0.2535 | 0.0653 · 0.1301 · 0.2778 | 0.0239 | 0.409/1.9% · 0.512/8.2% · 0.512/59.2% | – | 0.0503 | 21.48 | start 0 | -0.98 | 1.115 † | 1.41 † |

![G2-golden-occluder visibility: raw | ours | ffx | ours+s3b1 | ours+s2b1g16 | ours+s2b1c03 | reference](crops/G2-golden-occluder-visibility.png)
_crop strip, frame 28: raw | ours | ffx | ours+s3b1 | ours+s2b1g16 | ours+s2b1c03 | reference_

### G2-golden-occluder / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0007 · 0.0080 · 0.0529 | 0.0004 · 0.0025 · 0.0410 | 0.0096 |  | 0.0001 / 0.0002 / 0.0001 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0320 · 0.0518 · 0.1733 | 0.0329 · 0.0568 · 0.2051 | 0.0362 | 0.162/6.4% · 0.310/8.6% · 0.512/66.4% | – | 0.0971 | 32.98 | start 0 | -1.36 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0023 · 0.0082 · 0.0444 | 0.0010 · 0.0032 · 0.0224 | 0.0057 | 0.002/0.0% · 0.014/0.2% · 0.090/5.1% | – | 0.0243 | 45.20 | start 3 | +0.03 | 38.655 | 47.40 |
| FFX (MIT port) | 0.0017 · 0.0062 · 0.0271 | 0.0009 · 0.0021 · 0.0187 | 0.0023 | 0.003/0.0% · 0.008/0.1% · 0.092/0.9% | – | 0.0364 | 39.48 | start 0 | -0.09 | 49.619 | 59.70 |
| ours + s3b1 | 0.0023 · 0.0082 · 0.0444 | 0.0010 · 0.0032 · 0.0224 | 0.0057 | 0.002/0.0% · 0.014/0.2% · 0.090/5.1% | – | 0.0243 | 45.20 | start 3 | +0.03 | 38.655 | 47.40 |
| ours + s2b1g16 | 0.0023 · 0.0082 · 0.0444 | 0.0010 · 0.0032 · 0.0224 | 0.0057 | 0.002/0.0% · 0.014/0.2% · 0.090/5.1% | – | 0.0243 | 45.20 | start 3 | +0.03 | 38.655 | 47.40 |
| ours + s2b1c03 | 0.0023 · 0.0082 · 0.0444 | 0.0010 · 0.0032 · 0.0224 | 0.0057 | 0.002/0.0% · 0.014/0.2% · 0.090/5.1% | – | 0.0243 | 45.20 | start 3 | +0.03 | 38.655 | 47.40 |
| native nrd-reblur | 0.0014 · 0.0058 · 0.0254 | 0.0002 · 0.0006 · 0.0052 | 0.0035 | 0.001/0.0% · 0.002/0.0% · 0.011/0.1% | – | 0.0381 | 40.28 | start 2 | -0.00 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0015 · 0.0066 · 0.0314 | 0.0004 · 0.0016 · 0.0113 | 0.0063 | 0.002/0.0% · 0.007/0.0% · 0.045/1.0% | – | 0.0323 | 42.20 | start 3 | -0.44 | 5.664 † | 5.85 † |

![G2-golden-occluder specular: raw | ours | ffx | ours+s3b1 | ours+s2b1g16 | ours+s2b1c03 | reference](crops/G2-golden-occluder-specular.png)
_crop strip, frame 28: raw | ours | ffx | ours+s3b1 | ours+s2b1g16 | ours+s2b1c03 | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
