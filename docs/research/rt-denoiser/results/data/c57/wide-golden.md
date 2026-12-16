# Scorecard (latest)

_Generated 2026-12-15T23:30:00.892Z by `node tools/scorecard/run.mjs` (repo b52071b, packages b52071b). GPU: NVIDIA GeForce RTX 3060 Laptop GPU (nvidia ampere). Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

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

## G3-golden-orbit (G3): G3 Sponza orbit: diffuse + AO

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0. _golden capture (T0-scenes, 4096 spp): Sponza orbit [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: static boil <= native | – | <= 0.0064 (best native) | n/a (no value for ours) |
| lag: excess error after start <= native | – | <= 0.7244 (best native) | n/a (no value for ours) |

### G3-golden-orbit / diffuse

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0157 · 0.0238 · 0.0421 | 0.0130 · 0.0180 · 0.0396 | 0.0127 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1278 · 0.1590 · 0.1951 | 0.1277 · 0.1510 · 0.1829 | 0.1271 · 0.1583 · 0.1926 | 0.0984 | 0.501/29.7% · 0.512/34.4% · 0.512/45.8% | – | 0.5824 | 16.54 | start never (242.7) | -55.90 | 0.000 | 0.00 |
| ours (package defaults) | 0.0130 · 0.0166 · 0.0381 | 0.0039 · 0.0158 · 0.0284 | 0.0007 · 0.0095 · 0.0211 | 0.0058 | 0.003/0.0% · 0.041/0.3% · 0.101/1.4% | – | 0.1816 | 31.95 | start 7 (1.9) | -2.17 | – | – |
| defaults + wide 8 | 0.0130 · 0.0166 · 0.0381 | 0.0035 · 0.0158 · 0.0284 | 0.0007 · 0.0096 · 0.0211 | 0.0060 | 0.003/0.0% · 0.041/0.3% · 0.101/1.4% | – | 0.1695 | 32.33 | start 2 (0.7) | +0.26 | – | – |
| defaults, clamp off | 0.0130 · 0.0166 · 0.0381 | 0.0035 · 0.0158 · 0.0284 | 0.0007 · 0.0096 · 0.0211 | 0.0061 | 0.003/0.0% · 0.041/0.3% · 0.101/1.4% | – | 0.1696 | 32.33 | start 2 (0.7) | +0.68 | – | – |
| native nrd-reblur | 0.0134 · 0.0184 · 0.0395 | 0.0042 · 0.0118 · 0.0154 | 0.0032 · 0.0054 · 0.0062 | 0.0063 | 0.016/0.1% · 0.024/0.4% · 0.026/0.2% | – | 0.1984 | 30.59 | start never (9.3) | -0.50 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0135 · 0.0179 · 0.0390 | 0.0046 · 0.0135 · 0.0196 | 0.0039 · 0.0092 · 0.0137 | 0.0097 | 0.018/0.1% · 0.039/0.5% · 0.058/0.8% | – | 0.1746 | 32.50 | start 3 (0.7) | +1.59 | 5.664 † | 5.85 † |

![G3-golden-orbit diffuse: raw | pkg | wide8 | noclamp | reference](crops/G3-golden-orbit-diffuse.png)
_crop strip, frame 28: raw | pkg | wide8 | noclamp | reference_

### G3-golden-orbit / ao

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0072 · 0.0202 · 0.0592 | 0.0063 · 0.0159 · 0.0544 | 0.0085 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1406 · 0.1618 · 0.2235 | 0.1401 · 0.1580 · 0.2252 | 0.1405 · 0.1623 · 0.2297 | 0.1471 | 0.439/68.7% · 0.489/72.3% · 0.512/77.4% | – | 0.3751 | 13.37 | start never (293.6) | -6.24 | 0.000 | 0.00 |
| ours (package defaults) | 0.0061 · 0.0113 · 0.0419 | 0.0037 · 0.0182 · 0.0475 | 0.0019 · 0.0131 · 0.0418 | 0.0074 | 0.004/0.0% · 0.060/0.4% · 0.188/4.5% | – | 0.0624 | 30.54 | start 2 (0.7) | -0.00 | – | – |
| native nrd-reblur-occlusion | 0.0280 · 0.0401 · 0.0695 | 0.0279 · 0.0411 · 0.0587 | 0.0273 · 0.0384 · 0.0529 | 0.0324 | 0.140/6.0% · 0.196/7.2% · 0.263/9.1% | – | 0.2430 | 16.70 | start never (183.9) | +15.23 | 5.664 † | 5.85 † |

![G3-golden-orbit ao: raw | pkg | reference](crops/G3-golden-orbit-ao.png)
_crop strip, frame 28: raw | pkg | reference_

## G4-golden-pan-light-on (G4): G4 Bistro pan + light switching on

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0, light@32. _golden capture (T0-scenes, 4096 spp, fixed reference seeds): Bistro pan, lantern switches on at frame 32 [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: static boil <= native | – | <= 0.0202 (best native) | n/a (no value for ours) |
| lag: excess error after light-on <= native | – | <= 13.8680 (best native) | n/a (no value for ours) |

### G4-golden-pan-light-on / diffuse

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.1008 · 0.1007 · 0.1227 | 0.0148 · 0.0289 · 0.0856 | 0.0422 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.2182 · 0.2236 · 0.2291 | 0.2384 · 0.2479 · 0.2489 | 0.2178 · 0.2237 · 0.2362 | 0.2264 | 0.512/83.7% · 0.512/77.0% · 0.512/69.9% | – | 0.7684 | 13.13 | start never (161.5), light never (101.1) | -76.36 | 0.000 | 0.00 |
| ours (package defaults) | 0.0147 · 0.0265 · 0.0560 | 0.0893 · 0.0876 · 0.1023 | 0.0026 · 0.0201 · 0.0598 | 0.0307 | 0.004/0.0% · 0.092/1.6% · 0.199/4.8% | – | 0.1619 | 28.79 | start 1 (0.2), light 6 (2.9) | +0.13 | – | – |
| defaults + wide 8 | 0.0147 · 0.0265 · 0.0560 | 0.0892 · 0.0875 · 0.1023 | 0.0026 · 0.0201 · 0.0597 | 0.0305 | 0.004/0.0% · 0.092/1.6% · 0.198/4.8% | – | 0.1617 | 28.79 | start 1 (0.2), light 6 (2.9) | +0.26 | – | – |
| defaults, clamp off | 0.0147 · 0.0265 · 0.0560 | 0.0892 · 0.0875 · 0.1023 | 0.0026 · 0.0201 · 0.0597 | 0.0305 | 0.004/0.0% · 0.092/1.6% · 0.199/4.8% | – | 0.1617 | 28.79 | start 1 (0.2), light 6 (2.9) | +0.26 | – | – |
| native nrd-reblur | 0.0185 · 0.0528 · 0.0877 | 0.0756 · 0.0863 · 0.0892 | 0.0114 · 0.0481 · 0.0692 | 0.0532 | 0.045/1.3% · 0.212/14.4% · 0.268/13.1% | – | 0.2188 | 23.60 | start never (12.6), light never (25.6) | -3.61 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0166 · 0.0332 · 0.0722 | 0.0784 · 0.0821 · 0.0900 | 0.0081 · 0.0271 · 0.0597 | 0.0390 | 0.030/0.4% · 0.110/5.7% · 0.213/8.5% | – | 0.1852 | 26.20 | start 0 (1.6), light never (13.9) | +0.39 | 5.664 † | 5.85 † |

![G4-golden-pan-light-on diffuse: raw | pkg | wide8 | noclamp | reference](crops/G4-golden-pan-light-on-diffuse.png)
_crop strip, frame 28: raw | pkg | wide8 | noclamp | reference_

### G4-golden-pan-light-on / visibility

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0171 · 0.0881 · 0.2052 | 0.0136 · 0.0684 · 0.1946 | 0.0398 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1014 · 0.0716 · 0.2514 | 0.1073 · 0.1147 · 0.3261 | 0.1019 · 0.0989 · 0.3173 | 0.1078 | 0.512/10.5% · 0.494/5.9% · 0.512/58.8% | – | 0.0921 | 17.14 | start never (26.6), light never (32.0) | -6.12 | 0.000 | 0.00 |
| ours (package defaults) | 0.0108 · 0.0400 · 0.1093 | 0.0130 · 0.0742 · 0.1659 | 0.0083 · 0.0531 · 0.1499 | 0.0342 | 0.016/0.1% · 0.266/2.1% · 0.512/9.7% | – | 0.0615 | 23.43 | start 0 (0.0), light 11 (4.5) | +1.49 | – | – |

![G4-golden-pan-light-on visibility: raw | pkg | reference](crops/G4-golden-pan-light-on-visibility.png)
_crop strip, frame 28: raw | pkg | reference_

## G5-golden-turntable (G5): G5 turntable: diffuse + specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): turntable, thin and glossy detail [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: static boil <= native | – | <= 0.0010 (best native) | n/a (no value for ours) |

### G5-golden-turntable / diffuse

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0026 · 0.0171 · 0.1480 | 0.0022 · 0.0141 · 0.1171 | 0.0111 |  | 0.0003 / 0.0010 / 0.0008 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1115 · 0.1026 · 0.1773 | 0.1129 · 0.1023 · 0.2197 | 0.1115 · 0.1034 · 0.2067 | 0.1309 | 0.358/71.9% · 0.334/68.2% · 0.508/61.2% | – | 0.2446 | 21.13 | start never (261.2) | -6.61 | 0.000 | 0.00 |
| ours (package defaults) | 0.0021 · 0.0129 · 0.1064 | 0.0013 · 0.0081 · 0.0709 | 0.0006 · 0.0060 · 0.0509 | 0.0069 | 0.001/0.0% · 0.012/0.1% · 0.267/4.2% | – | 0.0335 | 37.42 | start 0 (0.3) | +0.04 | – | – |
| defaults + wide 8 | 0.0021 · 0.0129 · 0.1064 | 0.0013 · 0.0081 · 0.0709 | 0.0006 · 0.0060 · 0.0509 | 0.0069 | 0.001/0.0% · 0.012/0.1% · 0.267/4.2% | – | 0.0335 | 37.42 | start 0 (0.3) | +0.04 | – | – |
| defaults, clamp off | 0.0021 · 0.0129 · 0.1064 | 0.0013 · 0.0081 · 0.0709 | 0.0006 · 0.0060 · 0.0509 | 0.0069 | 0.001/0.0% · 0.012/0.1% · 0.267/4.2% | – | 0.0335 | 37.42 | start 0 (0.3) | +0.04 | – | – |
| native nrd-reblur | 0.0022 · 0.0140 · 0.1165 | 0.0010 · 0.0045 · 0.0238 | 0.0002 · 0.0014 · 0.0101 | 0.0045 | 0.001/0.0% · 0.003/0.0% · 0.046/0.3% | – | 0.0405 | 35.99 | start never (7.8) | -0.00 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0022 · 0.0139 · 0.1156 | 0.0010 · 0.0040 · 0.0245 | 0.0003 · 0.0021 · 0.0137 | 0.0055 | 0.002/0.0% · 0.008/0.0% · 0.054/0.5% | – | 0.0356 | 36.90 | start 5 (2.3) | +0.20 | 5.664 † | 5.85 † |

![G5-golden-turntable diffuse: raw | pkg | wide8 | noclamp | reference](crops/G5-golden-turntable-diffuse.png)
_crop strip, frame 28: raw | pkg | wide8 | noclamp | reference_

### G5-golden-turntable / specular

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0024 · 0.0100 · 0.0753 | 0.0007 · 0.0062 · 0.0418 | 0.0066 |  | 0.0004 / 0.0008 / 0.0006 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0195 · 0.0405 · 0.0745 | 0.0150 · 0.0333 · 0.1120 | 0.0197 · 0.0412 · 0.0840 | 0.0225 | 0.062/13.5% · 0.104/39.6% · 0.292/41.3% | – | 0.2063 | 35.54 | start never (180.9) | -1.42 | 0.000 | 0.00 |
| ours (package defaults) | 0.0004 · 0.0036 · 0.0286 | 0.0023 · 0.0093 · 0.0731 | 0.0005 · 0.0056 · 0.0354 | 0.0041 | 0.001/0.0% · 0.012/0.1% · 0.168/2.7% | – | 0.0363 | 49.16 | start 0 (0.8) | -0.08 | – | – |
| native nrd-reblur | 0.0007 · 0.0058 · 0.0408 | 0.0034 · 0.0051 · 0.0389 | 0.0002 · 0.0020 · 0.0089 | 0.0017 | 0.001/0.0% · 0.003/0.0% · 0.035/0.2% | – | 0.0549 | 42.31 | start never (55.6) | -0.06 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0005 · 0.0050 · 0.0380 | 0.0033 · 0.0055 · 0.0440 | 0.0003 · 0.0023 · 0.0101 | 0.0026 | 0.001/0.0% · 0.005/0.0% · 0.045/0.1% | – | 0.0456 | 43.71 | start never (41.0) | +0.07 | 5.664 † | 5.85 † |

![G5-golden-turntable specular: raw | pkg | reference](crops/G5-golden-turntable-specular.png)
_crop strip, frame 28: raw | pkg | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Headline choices follow the blind A/B (pmndrs/denoiser#43, 10 pairs per number): error boil agreed with Dennis on 8 of 10 calm pairs, boil at stride 8 on 6, at stride 1 on 4. Lag against the row's own settled level agreed on 4 of 10; against the common bar on 7 of 10 (5 of 7 where he picked a side; lags within 2 frames count as a tie). In those pairs he picked the option with the lower error level every time, so most of what he judged was level, not timing. The old lag is kept in the JSON as `own`. The lag gates use the excess, which always has a value; it has not been checked against him yet.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
