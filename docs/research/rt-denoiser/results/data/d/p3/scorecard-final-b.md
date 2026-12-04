# Scorecard (latest)

_Generated 2026-11-28T18:13:15.676Z by `node tools/scorecard/run.mjs` (repo 2d29813, packages 4ca50d8). GPU: NVIDIA GeForce RTX 3060 Laptop GPU. Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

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

## G4-pan-light-on (G4): G4 Bistro pan + light on: diffuse + specular

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0, light@32. _golden capture, 4096 spp: Bistro pan, lantern switches on at frame 32 [first 48 of 64 frames]_

### G4-pan-light-on / diffuse

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.1008 · 0.1007 · 0.1227 | 0.0148 · 0.0289 · 0.0856 | 0.0422 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.2384 · 0.2479 · 0.2489 | 0.2178 · 0.2237 · 0.2362 | 0.2264 | 0.512/83.7% · 0.512/77.0% · 0.512/69.9% | – | 0.7684 | 13.13 | start 0, light 0 | -76.36 | 0.000 | 0.00 |
| old package defaults (a8edca5: svgf-auto, occlusion-svgf-auto) | 0.0931 · 0.0955 · 0.1115 | 0.0034 · 0.0249 · 0.0678 | 0.0361 | 0.011/0.0% · 0.110/3.3% · 0.217/7.3% | – | 0.1573 | 29.07 | start 1, light 6 | +0.26 | 43.245 | 53.50 |
| new package defaults (phase 3) | 0.0928 · 0.0922 · 0.1074 | 0.0027 · 0.0204 · 0.0643 | 0.0326 | 0.005/0.0% · 0.093/1.7% · 0.208/5.0% | – | 0.1588 | 29.12 | start 1, light 4 | +0.64 | 43.245 | 53.50 |
| native nrd-reblur | 0.0756 · 0.0863 · 0.0892 | 0.0114 · 0.0481 · 0.0692 | 0.0532 | 0.045/1.3% · 0.212/14.4% · 0.268/13.1% | – | 0.2188 | 23.60 | start 2, light 10 | -3.61 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0784 · 0.0821 · 0.0900 | 0.0081 · 0.0271 · 0.0597 | 0.0390 | 0.030/0.4% · 0.110/5.7% · 0.213/8.5% | – | 0.1852 | 26.20 | start 0, light 11 | +0.39 | 5.664 † | 5.85 † |

![G4-pan-light-on diffuse: raw | base | new | reference](crops/G4-pan-light-on-diffuse.png)
_crop strip, frame 28: raw | base | new | reference_

### G4-pan-light-on / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0172 · 0.0107 · 0.0610 | 0.0049 · 0.0073 · 0.0517 | 0.0044 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0563 · 0.0310 · 0.1131 | 0.0453 · 0.0281 · 0.1108 | 0.0132 | 0.199/17.6% · 0.140/5.7% · 0.316/50.4% | – | 0.1829 | 31.12 | start 0, light 12 | -2.72 | 0.000 | 0.00 |
| FFX (MIT port) | 0.0075 · 0.0051 · 0.0187 | 0.0018 · 0.0031 · 0.0125 | 0.0018 | 0.009/0.0% · 0.010/0.0% · 0.053/0.1% | – | 0.0976 | 38.03 | start 31, light 12 | -2.28 | 49.619 | 59.70 |
| old package defaults (a8edca5: svgf-auto, occlusion-svgf-auto) | 0.0130 · 0.0090 · 0.0390 | 0.0015 · 0.0061 · 0.0270 | 0.0035 | 0.005/0.0% · 0.020/0.1% · 0.104/0.8% | – | 0.0626 | 42.85 | start 0, light 12 | +0.31 | 38.655 | 47.40 |
| new package defaults (phase 3) | 0.0127 · 0.0089 · 0.0377 | 0.0014 · 0.0061 · 0.0256 | 0.0033 | 0.005/0.0% · 0.020/0.1% · 0.103/0.7% | – | 0.0630 | 42.75 | start 0, light 12 | +0.31 | 38.655 | 47.40 |
| native nrd-reblur | 0.0122 · 0.0069 · 0.0339 | 0.0033 · 0.0040 · 0.0229 | 0.0024 | 0.016/0.1% · 0.015/0.1% · 0.084/1.9% | – | 0.0938 | 38.32 | start 0, light 12 | -0.26 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0098 · 0.0060 · 0.0269 | 0.0011 · 0.0036 · 0.0149 | 0.0019 | 0.004/0.0% · 0.011/0.0% · 0.052/0.2% | – | 0.0860 | 39.28 | start 31, light 12 | -1.04 | 5.664 † | 5.85 † |

![G4-pan-light-on specular: raw | ffx | base | new | reference](crops/G4-pan-light-on-specular.png)
_crop strip, frame 28: raw | ffx | base | new | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
