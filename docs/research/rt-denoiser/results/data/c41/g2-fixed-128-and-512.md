# Scorecard (latest)

_Generated 2026-12-16T02:47:44.263Z by `node tools/scorecard/run.mjs` (repo ec36376, packages 3a29b55). GPU: NVIDIA GeForce RTX 3060 Laptop GPU (nvidia ampere). Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

Five numbers per scene and signal (TRACKS.md): **calm** = error boil per region (headline: the boil of out − reference, so the reference's own change does not count), then motion-compensated boil at stride 8 and stride 1 with the reference's own boil as floor, plus still-camera σ of luma at stride 1 / 8 / all frames where the camera is static; **detail** = FLIP vs the capture's reference (PSNR secondary); **lag** = frames after the event until the error is within 10 % of the best settled level in the table (the common bar; "never" = it settles above the bar), and in brackets the excess: frames' worth of extra error over the bar; **bias** = mean display luma minus the reference, 8-bit levels; **cost** = GPU ms and wall ms at 1080p on this machine.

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

## G2-fix128 (G2): G2 occluder: shadows + specular

960x540, 64 frames, reference 128 spp, static camera, events: start@0. _128_

| gate | ours | bar | result |
|---|---|---|---|
| calm: moving error boil <= FFX | 0.0152 | <= 0.0224 (FFX) | PASS |
| calm: smooth error boil <= FFX | 0.0012 | <= 0.0009 (FFX) | FAIL |
| calm tail (k=1): moving p99 <= FFX | 0.0610 | <= 0.0950 (FFX) | PASS |
| calm: still-camera sigma <= FFX | 0.0008 | <= 0.0016 (FFX) | PASS |
| detail: FLIP < FFX | 0.0210 | < 0.0484 (FFX) | PASS |

### G2-fix128 / visibility

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0017 · 0.0056 · 0.0226 | 0.0006 · 0.0010 · 0.0102 | 0.0006 |  | 0.0001 / 0.0003 / 0.0002 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1442 · 0.1732 · 0.3579 | 0.1248 · 0.1227 · 0.3016 | 0.1442 · 0.1732 · 0.3579 | 0.0236 | 0.512/6.8% · 0.512/11.9% · 0.512/80.1% | – | 0.0898 | 16.84 | start never (511.8) | -5.92 | 0.000 | 0.00 |
| accumulate-32 | 0.0042 · 0.0053 · 0.0151 | 0.0119 · 0.0146 · 0.0280 | 0.0042 · 0.0052 · 0.0113 | 0.0048 | 0.020/0.4% · 0.027/0.7% · 0.040/1.8% | – | 0.0250 | 29.68 | start never (40.8) | -0.08 | 0.000 | 10.80 |
| plain SVGF (pinned), shadows | 0.0012 · 0.0056 · 0.0152 | 0.0027 · 0.0102 · 0.0222 | 0.0010 · 0.0056 · 0.0138 | 0.0038 | 0.003/0.0% · 0.018/0.5% · 0.061/2.0% | – | 0.0210 | 35.72 | start 2 (1.3) | -0.18 | 8.573 | 13.50 |
| ours (package defaults) | 0.0012 · 0.0056 · 0.0152 | 0.0027 · 0.0102 · 0.0222 | 0.0010 · 0.0056 · 0.0138 | 0.0038 | 0.003/0.0% · 0.018/0.5% · 0.061/2.0% | – | 0.0210 | 35.72 | start 2 (1.3) | -0.18 | – | – |
| FFX (MIT port) | 0.0009 · 0.0053 · 0.0224 | 0.0026 · 0.0091 · 0.0179 | 0.0006 · 0.0052 · 0.0210 | 0.0059 | 0.003/0.0% · 0.012/0.2% · 0.095/3.3% | – | 0.0484 | 28.39 | start never (87.9) | +0.01 | 14.710 | 25.00 |

![G2-fix128 visibility: raw | accumulate | ours | pkg | ffx | reference](crops/G2-fix128-visibility.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

### G2-fix128 / specular

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0008 · 0.0070 · 0.0476 | 0.0004 · 0.0025 · 0.0360 | 0.0078 |  | 0.0000 / 0.0001 / 0.0001 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0347 · 0.0622 · 0.2128 | 0.0338 · 0.0560 · 0.1723 | 0.0347 · 0.0622 · 0.2143 | 0.0336 | 0.173/7.6% · 0.330/10.6% · 0.512/69.3% | – | 0.0998 | 32.49 | start never (261.3) | -1.48 | 0.000 | 0.00 |
| accumulate-32 | 0.0011 · 0.0032 · 0.0364 | 0.0037 · 0.0075 · 0.0278 | 0.0011 · 0.0021 · 0.0096 | 0.0048 | 0.005/0.0% · 0.009/0.0% · 0.039/0.9% | – | 0.0350 | 41.08 | start never (52.2) | +0.00 | 0.000 | 10.80 |
| plain SVGF (pinned), shadows | 0.0012 · 0.0044 · 0.0391 | 0.0026 · 0.0091 · 0.0437 | 0.0012 · 0.0039 · 0.0229 | 0.0048 | 0.003/0.0% · 0.016/0.3% · 0.089/6.9% | – | 0.0209 | 46.03 | start 41 (4.2) | +0.01 | 38.655 | 47.40 |
| ours (package defaults) | 0.0011 · 0.0055 · 0.0442 | 0.0023 · 0.0100 · 0.0495 | 0.0010 · 0.0052 · 0.0325 | 0.0071 | 0.002/0.0% · 0.019/0.4% · 0.138/10.5% | – | 0.0208 | 46.15 | start 4 (3.4) | -0.01 | – | – |
| FFX (MIT port) | 0.0009 · 0.0030 · 0.0341 | 0.0015 · 0.0056 · 0.0213 | 0.0008 · 0.0021 · 0.0170 | 0.0020 | 0.003/0.0% · 0.007/0.1% · 0.073/1.0% | – | 0.0342 | 39.10 | start never (87.6) | -0.28 | 49.619 | 59.70 |

![G2-fix128 specular: raw | accumulate | ours | pkg | ffx | reference](crops/G2-fix128-specular.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

## G2-fix512 (G2): G2 occluder: shadows + specular

960x540, 64 frames, reference 512 spp, static camera, events: start@0. _512_

| gate | ours | bar | result |
|---|---|---|---|
| calm: moving error boil <= FFX | 0.0127 | <= 0.0208 (FFX) | PASS |
| calm: smooth error boil <= FFX | 0.0010 | <= 0.0007 (FFX) | FAIL |
| calm tail (k=1): moving p99 <= FFX | 0.0560 | <= 0.0930 (FFX) | PASS |
| calm: still-camera sigma <= FFX | 0.0009 | <= 0.0017 (FFX) | PASS |
| detail: FLIP < FFX | 0.0185 | < 0.0471 (FFX) | PASS |

### G2-fix512 / visibility

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0009 · 0.0050 · 0.0155 | 0.0003 · 0.0006 · 0.0074 | 0.0005 |  | 0.0001 / 0.0003 / 0.0003 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1441 · 0.1732 · 0.3553 | 0.1248 · 0.1228 · 0.2976 | 0.1441 · 0.1732 · 0.3554 | 0.0236 | 0.512/6.8% · 0.512/11.9% · 0.512/80.8% | – | 0.0904 | 16.85 | start never (599.4) | -5.95 | 0.000 | 0.00 |
| accumulate-32 | 0.0042 · 0.0053 · 0.0132 | 0.0119 · 0.0146 · 0.0277 | 0.0042 · 0.0052 · 0.0111 | 0.0048 | 0.020/0.5% · 0.027/0.7% · 0.040/2.1% | – | 0.0240 | 29.95 | start never (49.7) | -0.12 | 0.000 | 10.80 |
| plain SVGF (pinned), shadows | 0.0010 · 0.0056 · 0.0127 | 0.0027 · 0.0102 · 0.0214 | 0.0010 · 0.0056 · 0.0130 | 0.0038 | 0.003/0.0% · 0.018/0.5% · 0.056/2.0% | – | 0.0185 | 36.89 | start 2 (1.7) | -0.21 | 8.573 | 13.50 |
| ours (package defaults) | 0.0010 · 0.0056 · 0.0127 | 0.0027 · 0.0102 · 0.0214 | 0.0010 · 0.0056 · 0.0130 | 0.0038 | 0.003/0.0% · 0.018/0.5% · 0.056/2.0% | – | 0.0185 | 36.89 | start 2 (1.7) | -0.21 | – | – |
| FFX (MIT port) | 0.0007 · 0.0052 · 0.0208 | 0.0026 · 0.0091 · 0.0176 | 0.0006 · 0.0052 · 0.0205 | 0.0059 | 0.003/0.0% · 0.012/0.2% · 0.093/3.3% | – | 0.0471 | 28.59 | start never (107.2) | -0.02 | 14.710 | 25.00 |

![G2-fix512 visibility: raw | accumulate | ours | pkg | ffx | reference](crops/G2-fix512-visibility.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

### G2-fix512 / specular

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0006 · 0.0065 · 0.0480 | 0.0002 · 0.0021 · 0.0369 | 0.0078 |  | 0.0000 / 0.0001 / 0.0001 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0348 · 0.0628 · 0.2125 | 0.0338 · 0.0565 · 0.1701 | 0.0348 · 0.0628 · 0.2146 | 0.0337 | 0.174/7.6% · 0.332/10.8% · 0.512/72.0% | – | 0.0995 | 32.50 | start never (278.7) | -1.49 | 0.000 | 0.00 |
| accumulate-32 | 0.0011 · 0.0030 · 0.0371 | 0.0037 · 0.0077 · 0.0269 | 0.0011 · 0.0022 · 0.0092 | 0.0048 | 0.005/0.0% · 0.010/0.1% · 0.037/0.9% | – | 0.0342 | 41.19 | start never (56.8) | -0.01 | 0.000 | 10.80 |
| plain SVGF (pinned), shadows | 0.0012 · 0.0043 · 0.0396 | 0.0027 · 0.0092 · 0.0445 | 0.0012 · 0.0040 · 0.0232 | 0.0048 | 0.003/0.0% · 0.017/0.3% · 0.091/7.6% | – | 0.0168 | 46.43 | start 41 (4.6) | +0.00 | 38.655 | 47.40 |
| ours (package defaults) | 0.0010 · 0.0054 · 0.0449 | 0.0024 · 0.0101 · 0.0508 | 0.0010 · 0.0053 · 0.0334 | 0.0071 | 0.002/0.0% · 0.020/0.4% · 0.142/11.7% | – | 0.0166 | 46.56 | start 41 (3.7) | -0.02 | – | – |
| FFX (MIT port) | 0.0008 · 0.0027 · 0.0346 | 0.0015 · 0.0057 · 0.0218 | 0.0008 · 0.0022 · 0.0181 | 0.0020 | 0.003/0.0% · 0.007/0.1% · 0.082/1.2% | – | 0.0325 | 39.17 | start never (94.7) | -0.29 | 49.619 | 59.70 |

![G2-fix512 specular: raw | accumulate | ours | pkg | ffx | reference](crops/G2-fix512-specular.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Headline choices follow the blind A/B (pmndrs/denoiser#43, 10 pairs per number): error boil agreed with Dennis on 8 of 10 calm pairs, boil at stride 8 on 6, at stride 1 on 4. Lag against the row's own settled level agreed on 4 of 10; against the common bar on 7 of 10 (5 of 7 where he picked a side; lags within 2 frames count as a tie). In those pairs he picked the option with the lower error level every time, so most of what he judged was level, not timing. The old lag is kept in the JSON as `own`. The lag gates use the excess, which always has a value; it has not been checked against him yet.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
