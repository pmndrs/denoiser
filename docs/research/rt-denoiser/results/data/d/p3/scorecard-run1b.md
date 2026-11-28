# Scorecard (latest)

_Generated 2026-11-28T16:51:40.301Z by `node tools/scorecard/run.mjs` (repo a8edca5, packages 4ca50d8). GPU: NVIDIA GeForce RTX 3060 Laptop GPU. Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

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

## G3-orbit (G3): G3 Sponza orbit: diffuse + AO

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0. _golden capture, 4096 spp: Sponza orbit [first 48 of 64 frames]_

### G3-orbit / diffuse

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0157 · 0.0238 · 0.0421 | 0.0130 · 0.0180 · 0.0396 | 0.0127 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1277 · 0.1510 · 0.1829 | 0.1271 · 0.1583 · 0.1926 | 0.0984 | 0.501/29.7% · 0.512/34.4% · 0.512/45.8% | – | 0.5824 | 16.54 | start 0 | -55.90 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0050 · 0.0246 · 0.0422 | 0.0020 · 0.0149 · 0.0297 | 0.0110 | 0.008/0.0% · 0.067/1.5% · 0.139/4.1% | – | 0.1715 | 31.95 | start 4 | -0.01 | 43.245 | 53.50 |
| stabilize: diffuse a0.15 c0.75, specular a0.2 c0.75, AO a0.2 c0.75 | 0.0041 · 0.0180 · 0.0315 | 0.0009 · 0.0101 · 0.0220 | 0.0072 | 0.004/0.0% · 0.043/0.4% · 0.105/1.6% | – | 0.1699 | 32.32 | start 2 | +0.09 | 43.245 | 53.50 |
| stabilize: diffuse a0.1 c0.5, specular a0.3 c0.5, AO a0.3 c0.5 | 0.0042 · 0.0172 · 0.0299 | 0.0010 · 0.0093 · 0.0210 | 0.0076 | 0.004/0.0% · 0.039/0.4% · 0.097/1.5% | – | 0.1719 | 32.18 | start 1 | +0.33 | 43.245 | 53.50 |

![G3-orbit diffuse: raw | base | A | B | reference](crops/G3-orbit-diffuse.png)
_crop strip, frame 28: raw | base | A | B | reference_

### G3-orbit / ao

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0072 · 0.0202 · 0.0592 | 0.0063 · 0.0159 · 0.0544 | 0.0085 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1401 · 0.1580 · 0.2252 | 0.1405 · 0.1623 · 0.2297 | 0.1471 | 0.439/68.7% · 0.489/72.3% · 0.512/77.4% | – | 0.3751 | 13.37 | start 0 | -6.24 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0037 · 0.0182 · 0.0475 | 0.0019 · 0.0131 · 0.0418 | 0.0074 | 0.004/0.0% · 0.060/0.4% · 0.188/4.5% | – | 0.0624 | 30.54 | start 2 | -0.00 | 16.732 | 22.00 |
| stabilize: diffuse a0.15 c0.75, specular a0.2 c0.75, AO a0.2 c0.75 | 0.0030 · 0.0154 · 0.0404 | 0.0015 · 0.0111 · 0.0373 | 0.0057 | 0.002/0.0% · 0.051/0.2% · 0.174/3.2% | – | 0.0656 | 29.88 | start 1 | +0.05 | 16.732 | 22.00 |
| stabilize: diffuse a0.1 c0.5, specular a0.3 c0.5, AO a0.3 c0.5 | 0.0031 · 0.0145 · 0.0385 | 0.0015 · 0.0103 · 0.0358 | 0.0059 | 0.002/0.0% · 0.046/0.2% · 0.168/2.7% | – | 0.0665 | 29.86 | start 1 | +0.12 | 16.732 | 22.00 |

![G3-orbit ao: raw | base | A | B | reference](crops/G3-orbit-ao.png)
_crop strip, frame 28: raw | base | A | B | reference_

## G3-hold (G3): G3 Sponza hold: diffuse + AO

960x540, 32 frames, reference 16384 spp, static camera, events: start@0. _golden capture, 16384 spp: Sponza, still camera (32 frames)_

### G3-hold / diffuse

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0000 · 0.0000 · – | 0.0000 · 0.0000 · – | – |  | 0.0000 / 0.0000 / 0.0000 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1731 · 0.2293 · – | 0.1751 · 0.2277 · – | – | 0.512/20.1% · 0.512/27.9% · – | – | 0.5620 | 16.75 | start 0 | -53.11 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0054 · 0.0321 · – | 0.0016 · 0.0130 · – | – | 0.007/0.0% · 0.054/2.7% · – | – | 0.1367 | 33.30 | start 9 | -0.95 | 43.245 | 53.50 |
| stabilize: diffuse a0.15 c0.75, specular a0.2 c0.75, AO a0.2 c0.75 | 0.0046 · 0.0200 · – | 0.0009 · 0.0044 · – | – | 0.004/0.0% · 0.019/0.3% · – | – | 0.1326 | 33.97 | start 9 | -0.91 | 43.245 | 53.50 |
| stabilize: diffuse a0.1 c0.5, specular a0.3 c0.5, AO a0.3 c0.5 | 0.0047 · 0.0193 · – | 0.0010 · 0.0048 · – | – | 0.004/0.0% · 0.020/0.4% · – | – | 0.1344 | 33.77 | start 7 | -0.63 | 43.245 | 53.50 |

![G3-hold diffuse: raw | base | A | B | reference](crops/G3-hold-diffuse.png)
_crop strip, frame 19: raw | base | A | B | reference_

### G3-hold / ao

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0000 · 0.0000 · – | 0.0000 · 0.0000 · – | – |  | 0.0000 / 0.0000 / 0.0000 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.2325 · 0.2826 · – | 0.2317 · 0.2790 · – | – | 0.512/81.2% · 0.512/84.7% · – | – | 0.3763 | 13.40 | start 0 | -6.10 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0036 · 0.0116 · – | 0.0011 · 0.0048 · – | – | 0.004/0.0% · 0.023/0.3% · – | – | 0.0459 | 33.95 | start 8 | -0.10 | 16.732 | 22.00 |
| stabilize: diffuse a0.15 c0.75, specular a0.2 c0.75, AO a0.2 c0.75 | 0.0027 · 0.0079 · – | 0.0004 · 0.0014 · – | – | 0.002/0.0% · 0.006/0.0% · – | – | 0.0481 | 33.07 | start 8 | +0.02 | 16.732 | 22.00 |
| stabilize: diffuse a0.1 c0.5, specular a0.3 c0.5, AO a0.3 c0.5 | 0.0030 · 0.0086 · – | 0.0005 · 0.0019 · – | – | 0.002/0.0% · 0.009/0.0% · – | – | 0.0504 | 32.59 | start 6 | +0.10 | 16.732 | 22.00 |

![G3-hold ao: raw | base | A | B | reference](crops/G3-hold-ao.png)
_crop strip, frame 19: raw | base | A | B | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
