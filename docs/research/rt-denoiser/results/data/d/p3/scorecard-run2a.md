# Scorecard (latest)

_Generated 2026-11-28T17:18:24.197Z by `node tools/scorecard/run.mjs` (repo a8edca5, packages 4ca50d8). GPU: NVIDIA GeForce RTX 3060 Laptop GPU. Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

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

## G2-occluder (G2): G2 occluder: specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture, 4096 spp: knot over a floor, moving occluder (still camera) [first 48 of 64 frames]_

### G2-occluder / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0007 · 0.0080 · 0.0529 | 0.0004 · 0.0025 · 0.0410 | 0.0096 |  | 0.0001 / 0.0002 / 0.0001 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0320 · 0.0518 · 0.1733 | 0.0329 · 0.0568 · 0.2051 | 0.0362 | 0.162/6.4% · 0.310/8.6% · 0.512/66.4% | – | 0.0971 | 32.98 | start 0 | -1.36 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0020 · 0.0093 · 0.0511 | 0.0008 · 0.0046 · 0.0319 | 0.0083 | 0.001/0.0% · 0.017/0.3% · 0.134/9.5% | – | 0.0243 | 45.47 | start 3 | +0.01 | 38.655 | 47.40 |
| diffuse stabilize a0.15 c0.75 + robust (0.5, 1); specular robust (0.5, 0.5), no stabilize | 0.0017 · 0.0084 · 0.0462 | 0.0007 · 0.0037 · 0.0262 | 0.0069 | 0.001/0.0% · 0.014/0.2% · 0.112/6.5% | – | 0.0244 | 45.33 | start 3 | +0.03 | 38.655 | 47.40 |
| diffuse stabilize a0.15 c0.75 + robust (0.25, 0.5); specular robust (0.5, 0) | 0.0020 · 0.0093 · 0.0509 | 0.0008 · 0.0046 · 0.0318 | 0.0083 | 0.001/0.0% · 0.017/0.3% · 0.134/9.4% | – | 0.0243 | 45.47 | start 3 | +0.02 | 38.655 | 47.40 |
| diffuse stabilize a0.2 c0.75, no robust (0, 0); specular robust (0.25, 0.5) | 0.0018 · 0.0084 · 0.0463 | 0.0007 · 0.0037 · 0.0263 | 0.0069 | 0.001/0.0% · 0.014/0.2% · 0.112/6.6% | – | 0.0244 | 45.33 | start 3 | +0.03 | 38.655 | 47.40 |

![G2-occluder specular: raw | base | C | D | E | reference](crops/G2-occluder-specular.png)
_crop strip, frame 28: raw | base | C | D | E | reference_

## G4-pan-light-on (G4): G4 Bistro pan + light on: diffuse + specular

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0, light@32. _golden capture, 4096 spp: Bistro pan, lantern switches on at frame 32 [first 48 of 64 frames]_

### G4-pan-light-on / diffuse

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.1008 · 0.1007 · 0.1227 | 0.0148 · 0.0289 · 0.0856 | 0.0422 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.2384 · 0.2479 · 0.2489 | 0.2178 · 0.2237 · 0.2362 | 0.2264 | 0.512/83.7% · 0.512/77.0% · 0.512/69.9% | – | 0.7684 | 13.13 | start 0, light 0 | -76.36 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0931 · 0.0955 · 0.1115 | 0.0034 · 0.0249 · 0.0678 | 0.0361 | 0.011/0.0% · 0.110/3.3% · 0.217/7.3% | – | 0.1573 | 29.07 | start 1, light 6 | +0.26 | 43.245 | 53.50 |
| diffuse stabilize a0.15 c0.75 + robust (0.5, 1); specular robust (0.5, 0.5), no stabilize | 0.0893 · 0.0887 · 0.0954 | 0.0027 · 0.0202 · 0.0519 | 0.0224 | 0.006/0.0% · 0.092/1.7% · 0.183/12.9% | – | 0.1605 | 27.41 | start 1, light 5 | -0.35 | 43.245 | 53.50 |
| diffuse stabilize a0.15 c0.75 + robust (0.25, 0.5); specular robust (0.5, 0) | 0.0885 · 0.0881 · 0.1000 | 0.0027 · 0.0202 · 0.0507 | 0.0262 | 0.005/0.0% · 0.092/1.7% · 0.186/6.7% | – | 0.1599 | 28.45 | start 1, light 5 | +0.19 | 43.245 | 53.50 |
| diffuse stabilize a0.2 c0.75, no robust (0, 0); specular robust (0.25, 0.5) | 0.0929 · 0.0924 · 0.1076 | 0.0027 · 0.0206 · 0.0644 | 0.0327 | 0.005/0.0% · 0.094/1.7% · 0.208/5.0% | – | 0.1584 | 29.15 | start 1, light 4 | +0.63 | 43.245 | 53.50 |

![G4-pan-light-on diffuse: raw | base | C | D | E | reference](crops/G4-pan-light-on-diffuse.png)
_crop strip, frame 28: raw | base | C | D | E | reference_

### G4-pan-light-on / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0172 · 0.0107 · 0.0610 | 0.0049 · 0.0073 · 0.0517 | 0.0044 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0563 · 0.0310 · 0.1131 | 0.0453 · 0.0281 · 0.1108 | 0.0132 | 0.199/17.6% · 0.140/5.7% · 0.316/50.4% | – | 0.1829 | 31.12 | start 0, light 12 | -2.72 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0130 · 0.0090 · 0.0390 | 0.0015 · 0.0061 · 0.0270 | 0.0035 | 0.005/0.0% · 0.020/0.1% · 0.104/0.8% | – | 0.0626 | 42.85 | start 0, light 12 | +0.31 | 38.655 | 47.40 |
| diffuse stabilize a0.15 c0.75 + robust (0.5, 1); specular robust (0.5, 0.5), no stabilize | 0.0121 · 0.0087 · 0.0351 | 0.0013 · 0.0060 · 0.0233 | 0.0031 | 0.005/0.0% · 0.020/0.1% · 0.102/0.7% | – | 0.0639 | 42.48 | start 0, light 11 | +0.29 | 38.655 | 47.40 |
| diffuse stabilize a0.15 c0.75 + robust (0.25, 0.5); specular robust (0.5, 0) | 0.0130 · 0.0089 · 0.0389 | 0.0015 · 0.0061 · 0.0269 | 0.0035 | 0.005/0.0% · 0.020/0.1% · 0.104/0.8% | – | 0.0627 | 42.85 | start 0, light 12 | +0.32 | 38.655 | 47.40 |
| diffuse stabilize a0.2 c0.75, no robust (0, 0); specular robust (0.25, 0.5) | 0.0121 · 0.0087 · 0.0351 | 0.0013 · 0.0060 · 0.0234 | 0.0031 | 0.005/0.0% · 0.020/0.1% · 0.102/0.7% | – | 0.0638 | 42.49 | start 0, light 11 | +0.29 | 38.655 | 47.40 |

![G4-pan-light-on specular: raw | base | C | D | E | reference](crops/G4-pan-light-on-specular.png)
_crop strip, frame 28: raw | base | C | D | E | reference_

## G5-turntable (G5): G5 turntable: diffuse + specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture, 4096 spp: turntable, thin and glossy detail [first 48 of 64 frames]_

### G5-turntable / diffuse

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0026 · 0.0171 · 0.1480 | 0.0022 · 0.0141 · 0.1171 | 0.0111 |  | 0.0003 / 0.0010 / 0.0008 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1129 · 0.1023 · 0.2197 | 0.1115 · 0.1034 · 0.2067 | 0.1309 | 0.358/71.9% · 0.334/68.2% · 0.508/61.2% | – | 0.2446 | 21.13 | start 0 | -6.61 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0015 · 0.0099 · 0.0811 | 0.0007 · 0.0071 · 0.0562 | 0.0101 | 0.001/0.0% · 0.019/0.2% · 0.268/7.0% | – | 0.0325 | 37.96 | start 0 | +0.05 | 43.245 | 53.50 |
| diffuse stabilize a0.15 c0.75 + robust (0.5, 1); specular robust (0.5, 0.5), no stabilize | 0.0013 · 0.0083 · 0.0718 | 0.0006 · 0.0061 · 0.0512 | 0.0070 | 0.001/0.0% · 0.012/0.1% · 0.267/4.3% | – | 0.0332 | 37.56 | start 0 | +0.05 | 43.245 | 53.50 |
| diffuse stabilize a0.15 c0.75 + robust (0.25, 0.5); specular robust (0.5, 0) | 0.0013 · 0.0083 · 0.0721 | 0.0006 · 0.0061 · 0.0514 | 0.0070 | 0.001/0.0% · 0.012/0.1% · 0.267/4.4% | – | 0.0331 | 37.59 | start 0 | +0.05 | 43.245 | 53.50 |
| diffuse stabilize a0.2 c0.75, no robust (0, 0); specular robust (0.25, 0.5) | 0.0013 · 0.0085 · 0.0728 | 0.0006 · 0.0061 · 0.0517 | 0.0071 | 0.001/0.0% · 0.013/0.1% · 0.267/4.5% | – | 0.0330 | 37.68 | start 0 | +0.05 | 43.245 | 53.50 |

![G5-turntable diffuse: raw | base | C | D | E | reference](crops/G5-turntable-diffuse.png)
_crop strip, frame 28: raw | base | C | D | E | reference_

### G5-turntable / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0024 · 0.0100 · 0.0753 | 0.0007 · 0.0062 · 0.0418 | 0.0066 |  | 0.0004 / 0.0008 / 0.0006 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0150 · 0.0333 · 0.1120 | 0.0197 · 0.0412 · 0.0840 | 0.0225 | 0.062/13.5% · 0.104/39.6% · 0.292/41.3% | – | 0.2063 | 35.54 | start 0 | -1.42 | 0.000 | 0.00 |
| package defaults at HEAD (svgf-auto, occlusion-svgf-auto) | 0.0022 · 0.0094 · 0.0731 | 0.0005 · 0.0056 · 0.0356 | 0.0041 | 0.001/0.0% · 0.012/0.1% · 0.168/2.8% | – | 0.0361 | 49.23 | start 16 | -0.08 | 38.655 | 47.40 |
| diffuse stabilize a0.15 c0.75 + robust (0.5, 1); specular robust (0.5, 0.5), no stabilize | 0.0023 · 0.0093 · 0.0729 | 0.0005 · 0.0055 · 0.0352 | 0.0040 | 0.001/0.0% · 0.012/0.1% · 0.167/2.7% | – | 0.0365 | 49.03 | start 16 | -0.08 | 38.655 | 47.40 |
| diffuse stabilize a0.15 c0.75 + robust (0.25, 0.5); specular robust (0.5, 0) | 0.0022 · 0.0094 · 0.0731 | 0.0005 · 0.0056 · 0.0356 | 0.0041 | 0.001/0.0% · 0.012/0.1% · 0.168/2.8% | – | 0.0361 | 49.23 | start 16 | -0.08 | 38.655 | 47.40 |
| diffuse stabilize a0.2 c0.75, no robust (0, 0); specular robust (0.25, 0.5) | 0.0023 · 0.0093 · 0.0729 | 0.0005 · 0.0056 · 0.0352 | 0.0040 | 0.001/0.0% · 0.012/0.1% · 0.167/2.7% | – | 0.0364 | 49.04 | start 16 | -0.08 | 38.655 | 47.40 |

![G5-turntable specular: raw | base | C | D | E | reference](crops/G5-turntable-specular.png)
_crop strip, frame 28: raw | base | C | D | E | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
