# Scorecard (latest)

_Generated 2026-11-28T16:17:03.022Z by `node tools/scorecard/run.mjs` (repo 54ff82e, packages 4ca50d8). GPU: NVIDIA GeForce RTX 3060 Laptop GPU (nvidia ampere). Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

Five numbers per scene and signal (TRACKS.md): **calm** = motion-compensated boil per region at stride 8 (headline) and stride 1, with the reference's own boil as floor, plus still-camera σ of luma at stride 1 / 8 / all frames where the camera is static; **detail** = FLIP vs the capture's reference (PSNR secondary); **lag** = frames until the error is within 10 % of its settled level after the event; **bias** = mean display luma minus the reference, 8-bit levels; **cost** = GPU ms and wall ms at 1080p on this machine.

## G2-golden-occluder-spec (G2): G2 occluder: specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): knot over a floor, moving occluder [first 48 of 64 frames]_

### G2-golden-occluder-spec / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0007 · 0.0080 · 0.0529 | 0.0004 · 0.0025 · 0.0410 | 0.0096 |  | 0.0001 / 0.0002 / 0.0001 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0320 · 0.0518 · 0.1733 | 0.0329 · 0.0568 · 0.2051 | 0.0362 | 0.162/6.4% · 0.310/8.6% · 0.512/66.4% | – | 0.0971 | 32.98 | start 0 | -1.36 | 0.000 | 0.00 |
| ours: svgf-auto (package defaults) | 0.0020 · 0.0093 · 0.0511 | 0.0008 · 0.0046 · 0.0319 | 0.0083 | 0.001/0.0% · 0.017/0.3% · 0.134/9.5% | – | 0.0243 | 45.47 | start 3 | +0.01 | 38.655 | 47.40 |
| ours + antiLagRobust with R's starting specular values (antiLagTemporalNoise 1, antiLagPersistence 0.5) | 0.0017 · 0.0083 · 0.0458 | 0.0006 · 0.0037 · 0.0260 | 0.0069 | 0.001/0.0% · 0.013/0.2% · 0.111/6.4% | – | 0.0244 | 45.31 | start 3 | +0.03 | 38.655 | 47.40 |


## G3-golden-orbit-spec (G3): G3 Sponza orbit: specular

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0. _golden capture (T0-scenes, 4096 spp): Sponza orbit [first 48 of 64 frames]_

### G3-golden-orbit-spec / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0008 · 0.0032 · 0.0368 | 0.0005 · 0.0026 · 0.0316 | 0.0012 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0107 · 0.0155 · 0.1263 | 0.0103 · 0.0156 · 0.1212 | 0.0137 | 0.046/1.7% · 0.067/2.7% · 0.344/53.2% | – | 0.1288 | 38.04 | start 0 | -0.53 | 0.000 | 0.00 |
| ours: svgf-auto (package defaults) | 0.0006 · 0.0028 · 0.0269 | 0.0003 · 0.0023 · 0.0188 | 0.0010 | 0.001/0.0% · 0.004/0.0% · 0.081/1.6% | – | 0.0375 | 50.19 | start 0 | -0.16 | 38.655 | 47.40 |
| ours + antiLagRobust with R's starting specular values (antiLagTemporalNoise 1, antiLagPersistence 0.5) | 0.0005 · 0.0027 · 0.0258 | 0.0002 · 0.0022 · 0.0183 | 0.0011 | 0.001/0.0% · 0.004/0.0% · 0.082/1.3% | – | 0.0379 | 49.99 | start 0 | -0.15 | 38.655 | 47.40 |


## G4-golden-pan-light-on-spec (G4): G4 Bistro pan + light switching on: specular

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0, light@32. _golden capture (T0-scenes, 4096 spp, fixed reference seeds): Bistro pan, lantern switches on at frame 32 [first 48 of 64 frames]_

### G4-golden-pan-light-on-spec / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0172 · 0.0107 · 0.0610 | 0.0049 · 0.0073 · 0.0517 | 0.0044 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0563 · 0.0310 · 0.1131 | 0.0453 · 0.0281 · 0.1108 | 0.0132 | 0.199/17.6% · 0.140/5.7% · 0.316/50.4% | – | 0.1829 | 31.12 | start 0, light 12 | -2.72 | 0.000 | 0.00 |
| ours: svgf-auto (package defaults) | 0.0130 · 0.0090 · 0.0390 | 0.0015 · 0.0061 · 0.0270 | 0.0035 | 0.005/0.0% · 0.020/0.1% · 0.104/0.8% | – | 0.0626 | 42.85 | start 0, light 12 | +0.31 | 38.655 | 47.40 |
| ours + antiLagRobust with R's starting specular values (antiLagTemporalNoise 1, antiLagPersistence 0.5) | 0.0121 · 0.0087 · 0.0350 | 0.0013 · 0.0060 · 0.0233 | 0.0031 | 0.005/0.0% · 0.020/0.1% · 0.102/0.7% | – | 0.0640 | 42.46 | start 0, light 11 | +0.30 | 38.655 | 47.40 |


## G5-golden-turntable-spec (G5): G5 turntable: specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): turntable, thin and glossy detail [first 48 of 64 frames]_

### G5-golden-turntable-spec / specular

| row | CALM k=8 boil (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag (frames) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0.0024 · 0.0100 · 0.0753 | 0.0007 · 0.0062 · 0.0418 | 0.0066 |  | 0.0004 / 0.0008 / 0.0006 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0150 · 0.0333 · 0.1120 | 0.0197 · 0.0412 · 0.0840 | 0.0225 | 0.062/13.5% · 0.104/39.6% · 0.292/41.3% | – | 0.2063 | 35.54 | start 0 | -1.42 | 0.000 | 0.00 |
| ours: svgf-auto (package defaults) | 0.0022 · 0.0094 · 0.0731 | 0.0005 · 0.0056 · 0.0356 | 0.0041 | 0.001/0.0% · 0.012/0.1% · 0.168/2.8% | – | 0.0361 | 49.23 | start 16 | -0.08 | 38.655 | 47.40 |
| ours + antiLagRobust with R's starting specular values (antiLagTemporalNoise 1, antiLagPersistence 0.5) | 0.0023 · 0.0093 · 0.0728 | 0.0005 · 0.0055 · 0.0352 | 0.0040 | 0.001/0.0% · 0.012/0.1% · 0.167/2.6% | – | 0.0365 | 49.02 | start 16 | -0.08 | 38.655 | 47.40 |


## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
