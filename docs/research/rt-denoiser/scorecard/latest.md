# Scorecard (latest)

_Generated 2026-11-28T19:50:03.517Z by `node tools/scorecard/run.mjs` (repo 2c1ae9d, packages b5767ae). GPU: NVIDIA GeForce RTX 3060 Laptop GPU. Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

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

## G2-golden-occluder (G2): G2 occluder: shadows + specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): knot over a floor, moving occluder [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: moving error boil <= FFX | 0.0143 | <= 0.0226 (FFX) | PASS |
| calm: smooth error boil <= FFX | 0.0011 | <= 0.0008 (FFX) | FAIL |
| calm tail (k=1): moving p99 <= FFX | 0.0600 | <= 0.1040 (FFX) | PASS |
| calm: still-camera sigma <= FFX | 0.0010 | <= 0.0020 (FFX) | PASS |
| detail: FLIP < FFX | 0.0195 | < 0.0480 (FFX) | PASS |
| cost: <= 0.6 ms GPU at 1080p | 8.5729 | <= 0.6000 (0.6) | FAIL |

### G2-golden-occluder / visibility

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0012 · 0.0053 · 0.0191 | 0.0004 · 0.0007 · 0.0086 | 0.0003 |  | 0.0001 / 0.0003 / 0.0003 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1440 · 0.1735 · 0.3547 | 0.1240 · 0.1231 · 0.3034 | 0.1440 · 0.1735 · 0.3548 | 0.0237 | 0.512/6.8% · 0.512/12.0% · 0.512/80.2% | – | 0.0904 | 16.84 | start never (424.8) | -5.96 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0011 · 0.0057 · 0.0143 | 0.0030 · 0.0106 · 0.0229 | 0.0010 · 0.0056 · 0.0140 | 0.0008 | 0.003/0.0% · 0.018/0.5% · 0.060/2.3% | – | 0.0195 | 36.39 | start 2 (1.5) | -0.19 | 8.573 | 13.50 |
| FFX (MIT port) | 0.0008 · 0.0054 · 0.0226 | 0.0030 · 0.0102 · 0.0190 | 0.0007 · 0.0054 · 0.0219 | 0.0046 | 0.003/0.0% · 0.012/0.3% · 0.104/3.6% | – | 0.0480 | 28.57 | start never (74.0) | +0.04 | 14.710 | 25.00 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0011 · 0.0057 · 0.0143 | 0.0030 · 0.0106 · 0.0229 | 0.0010 · 0.0056 · 0.0140 | 0.0008 | 0.003/0.0% · 0.018/0.5% · 0.060/2.3% | – | 0.0195 | 36.39 | start 2 (1.5) | -0.19 | – | – |
| native nrd-sigma | 0.0653 · 0.1301 · 0.2778 | 0.0286 · 0.0720 · 0.2535 | 0.0653 · 0.1301 · 0.2778 | 0.0239 | 0.409/1.9% · 0.512/8.2% · 0.512/59.2% | – | 0.0503 | 21.48 | start never (229.0) | -0.98 | 1.115 † | 1.41 † |

![G2-golden-occluder visibility: raw | ours | ffx | pkg | reference](crops/G2-golden-occluder-visibility.png)
_crop strip, frame 28: raw | ours | ffx | pkg | reference_

### G2-golden-occluder / specular

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0007 · 0.0080 · 0.0529 | 0.0004 · 0.0025 · 0.0410 | 0.0096 |  | 0.0001 / 0.0002 / 0.0001 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0327 · 0.0564 · 0.2009 | 0.0320 · 0.0518 · 0.1733 | 0.0329 · 0.0568 · 0.2051 | 0.0362 | 0.162/6.4% · 0.310/8.6% · 0.512/66.4% | – | 0.0971 | 32.98 | start never (157.5) | -1.36 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0010 · 0.0037 · 0.0416 | 0.0023 · 0.0082 · 0.0444 | 0.0010 · 0.0032 · 0.0224 | 0.0057 | 0.002/0.0% · 0.014/0.2% · 0.090/5.1% | – | 0.0243 | 45.20 | start 3 (2.3) | +0.03 | 38.655 | 47.40 |
| FFX (MIT port) | 0.0009 · 0.0030 · 0.0373 | 0.0017 · 0.0062 · 0.0271 | 0.0009 · 0.0021 · 0.0187 | 0.0023 | 0.003/0.0% · 0.008/0.1% · 0.092/0.9% | – | 0.0364 | 39.48 | start never (49.0) | -0.09 | 49.619 | 59.70 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0008 · 0.0046 · 0.0447 | 0.0019 · 0.0090 · 0.0496 | 0.0008 · 0.0043 · 0.0301 | 0.0078 | 0.001/0.0% · 0.016/0.3% · 0.127/8.5% | – | 0.0243 | 45.45 | start 3 (1.4) | +0.02 | – | – |
| native nrd-reblur | 0.0004 · 0.0025 · 0.0405 | 0.0014 · 0.0058 · 0.0254 | 0.0002 · 0.0006 · 0.0052 | 0.0035 | 0.001/0.0% · 0.002/0.0% · 0.011/0.1% | – | 0.0381 | 40.28 | start never (40.2) | -0.00 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0005 · 0.0028 · 0.0397 | 0.0015 · 0.0066 · 0.0314 | 0.0004 · 0.0016 · 0.0113 | 0.0063 | 0.002/0.0% · 0.007/0.0% · 0.045/1.0% | – | 0.0323 | 42.20 | start never (22.4) | -0.44 | 5.664 † | 5.85 † |

![G2-golden-occluder specular: raw | ours | ffx | pkg | reference](crops/G2-golden-occluder-specular.png)
_crop strip, frame 28: raw | ours | ffx | pkg | reference_

## G3-golden-orbit (G3): G3 Sponza orbit: diffuse + AO

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0. _golden capture (T0-scenes, 4096 spp): Sponza orbit [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: static boil <= native | 0.0109 | <= 0.0064 (best native) | FAIL |
| lag: excess error after start <= native | 4.6082 | <= 0.7244 (best native) | FAIL |

### G3-golden-orbit / diffuse

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0157 · 0.0238 · 0.0421 | 0.0130 · 0.0180 · 0.0396 | 0.0127 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1278 · 0.1590 · 0.1951 | 0.1277 · 0.1510 · 0.1829 | 0.1271 · 0.1583 · 0.1926 | 0.0984 | 0.501/29.7% · 0.512/34.4% · 0.512/45.8% | – | 0.5824 | 16.54 | start never (242.7) | -55.90 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0132 · 0.0215 · 0.0462 | 0.0067 · 0.0296 · 0.0511 | 0.0026 · 0.0177 · 0.0361 | 0.0119 | 0.011/0.0% · 0.078/2.2% · 0.170/5.8% | – | 0.1746 | 31.36 | start never (4.6) | -0.53 | 43.245 | 53.50 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0130 · 0.0169 · 0.0385 | 0.0041 · 0.0180 · 0.0315 | 0.0009 · 0.0101 · 0.0220 | 0.0072 | 0.004/0.0% · 0.043/0.4% · 0.105/1.6% | – | 0.1699 | 32.32 | start 2 (0.7) | +0.09 | – | – |
| native nrd-reblur | 0.0134 · 0.0184 · 0.0395 | 0.0042 · 0.0118 · 0.0154 | 0.0032 · 0.0054 · 0.0062 | 0.0063 | 0.016/0.1% · 0.024/0.4% · 0.026/0.2% | – | 0.1984 | 30.59 | start never (9.3) | -0.50 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0135 · 0.0179 · 0.0390 | 0.0046 · 0.0135 · 0.0196 | 0.0039 · 0.0092 · 0.0137 | 0.0097 | 0.018/0.1% · 0.039/0.5% · 0.058/0.8% | – | 0.1746 | 32.50 | start 3 (0.7) | +1.59 | 5.664 † | 5.85 † |

![G3-golden-orbit diffuse: raw | ours | pkg | reference](crops/G3-golden-orbit-diffuse.png)
_crop strip, frame 28: raw | ours | pkg | reference_

### G3-golden-orbit / ao

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0072 · 0.0202 · 0.0592 | 0.0063 · 0.0159 · 0.0544 | 0.0085 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1406 · 0.1618 · 0.2235 | 0.1401 · 0.1580 · 0.2252 | 0.1405 · 0.1623 · 0.2297 | 0.1471 | 0.439/68.7% · 0.489/72.3% · 0.512/77.4% | – | 0.3751 | 13.37 | start never (300.0) | -6.24 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0063 · 0.0129 · 0.0454 | 0.0054 · 0.0217 · 0.0574 | 0.0027 · 0.0153 · 0.0496 | 0.0084 | 0.008/0.0% · 0.067/0.9% · 0.223/8.5% | – | 0.0616 | 30.59 | start 2 (0.9) | +0.14 | 16.732 | 22.00 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0061 · 0.0113 · 0.0419 | 0.0037 · 0.0182 · 0.0475 | 0.0019 · 0.0131 · 0.0418 | 0.0074 | 0.004/0.0% · 0.060/0.4% · 0.188/4.5% | – | 0.0624 | 30.54 | start 2 (1.1) | -0.00 | – | – |
| native nrd-reblur-occlusion | 0.0280 · 0.0401 · 0.0695 | 0.0279 · 0.0411 · 0.0587 | 0.0273 · 0.0384 · 0.0529 | 0.0324 | 0.140/6.0% · 0.196/7.2% · 0.263/9.1% | – | 0.2430 | 16.70 | start never (188.3) | +15.23 | 5.664 † | 5.85 † |

![G3-golden-orbit ao: raw | ours | pkg | reference](crops/G3-golden-orbit-ao.png)
_crop strip, frame 28: raw | ours | pkg | reference_

## G4-golden-pan-light-on (G4): G4 Bistro pan + light switching on

960x540, 48 frames, reference 4096 spp, moving camera, events: start@0, light@32. _golden capture (T0-scenes, 4096 spp, fixed reference seeds): Bistro pan, lantern switches on at frame 32 [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: static boil <= native | 0.0214 | <= 0.0202 (best native) | FAIL |
| lag: excess error after light-on <= native | 11.0948 | <= 14.1054 (best native) | PASS |

### G4-golden-pan-light-on / diffuse

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.1008 · 0.1007 · 0.1227 | 0.0148 · 0.0289 · 0.0856 | 0.0422 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.2182 · 0.2236 · 0.2291 | 0.2384 · 0.2479 · 0.2489 | 0.2178 · 0.2237 · 0.2362 | 0.2264 | 0.512/83.7% · 0.512/77.0% · 0.512/69.9% | – | 0.7684 | 13.13 | start never (161.9), light never (102.1) | -76.36 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0150 · 0.0331 · 0.0787 | 0.0688 · 0.0802 · 0.0945 | 0.0043 · 0.0315 · 0.0616 | 0.0306 | 0.012/0.0% · 0.141/5.5% · 0.249/11.2% | – | 0.1747 | 26.18 | start never (4.3), light 11 (11.1) | -2.74 | 43.245 | 53.50 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0147 · 0.0266 · 0.0538 | 0.0929 · 0.0923 · 0.1074 | 0.0027 · 0.0204 · 0.0643 | 0.0326 | 0.005/0.0% · 0.093/1.7% · 0.208/5.0% | – | 0.1588 | 29.12 | start 1 (0.2), light 4 (1.7) | +0.64 | – | – |
| native nrd-reblur | 0.0185 · 0.0528 · 0.0877 | 0.0756 · 0.0863 · 0.0892 | 0.0114 · 0.0481 · 0.0692 | 0.0532 | 0.045/1.3% · 0.212/14.4% · 0.268/13.1% | – | 0.2188 | 23.60 | start never (12.7), light never (25.9) | -3.61 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0166 · 0.0332 · 0.0722 | 0.0784 · 0.0821 · 0.0900 | 0.0081 · 0.0271 · 0.0597 | 0.0390 | 0.030/0.4% · 0.110/5.7% · 0.213/8.5% | – | 0.1852 | 26.20 | start 0 (1.7), light never (14.1) | +0.39 | 5.664 † | 5.85 † |

![G4-golden-pan-light-on diffuse: raw | ours | pkg | reference](crops/G4-golden-pan-light-on-diffuse.png)
_crop strip, frame 28: raw | ours | pkg | reference_

### G4-golden-pan-light-on / visibility

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0171 · 0.0881 · 0.2052 | 0.0136 · 0.0684 · 0.1946 | 0.0398 |  | – | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1014 · 0.0716 · 0.2514 | 0.1073 · 0.1147 · 0.3261 | 0.1019 · 0.0989 · 0.3173 | 0.1078 | 0.512/10.5% · 0.494/5.9% · 0.512/58.8% | – | 0.0921 | 17.14 | start never (26.6), light never (32.0) | -6.12 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0108 · 0.0400 · 0.1093 | 0.0130 · 0.0742 · 0.1659 | 0.0083 · 0.0531 · 0.1499 | 0.0342 | 0.016/0.1% · 0.266/2.1% · 0.512/9.7% | – | 0.0615 | 23.43 | start 0 (0.0), light 11 (4.5) | +1.49 | 8.573 | 13.50 |
| FFX (MIT port) | 0.0124 · 0.0584 · 0.1661 | 0.0104 · 0.0447 · 0.0771 | 0.0055 · 0.0267 · 0.0708 | 0.0313 | 0.010/0.2% · 0.121/2.2% · 0.347/4.0% | – | 0.1665 | 18.41 | start never (18.6), light never (24.6) | +6.34 | 14.710 | 25.00 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0108 · 0.0400 · 0.1093 | 0.0130 · 0.0742 · 0.1659 | 0.0083 · 0.0531 · 0.1499 | 0.0342 | 0.016/0.1% · 0.266/2.1% · 0.512/9.7% | – | 0.0615 | 23.43 | start 0 (0.0), light 11 (4.5) | +1.49 | – | – |

![G4-golden-pan-light-on visibility: raw | ours | ffx | pkg | reference](crops/G4-golden-pan-light-on-visibility.png)
_crop strip, frame 28: raw | ours | ffx | pkg | reference_

## G5-golden-turntable (G5): G5 turntable: diffuse + specular

960x540, 48 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): turntable, thin and glossy detail [first 48 of 64 frames]_

| gate | ours | bar | result |
|---|---|---|---|
| calm: static boil <= native | 0.0031 | <= 0.0010 (best native) | FAIL |

### G5-golden-turntable / diffuse

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0026 · 0.0171 · 0.1480 | 0.0022 · 0.0141 · 0.1171 | 0.0111 |  | 0.0003 / 0.0010 / 0.0008 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.1115 · 0.1026 · 0.1773 | 0.1129 · 0.1023 · 0.2197 | 0.1115 · 0.1034 · 0.2067 | 0.1309 | 0.358/71.9% · 0.334/68.2% · 0.508/61.2% | – | 0.2446 | 21.13 | start never (283.1) | -6.61 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0022 · 0.0133 · 0.1064 | 0.0016 · 0.0124 · 0.1026 | 0.0008 · 0.0096 · 0.0761 | 0.0122 | 0.002/0.0% · 0.027/0.4% · 0.306/12.6% | – | 0.0318 | 37.97 | start 1 (0.4) | +0.06 | 43.245 | 53.50 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0021 · 0.0129 · 0.1062 | 0.0013 · 0.0084 · 0.0725 | 0.0006 · 0.0061 · 0.0516 | 0.0071 | 0.001/0.0% · 0.012/0.1% · 0.268/4.5% | – | 0.0330 | 37.64 | start 0 (1.5) | +0.05 | – | – |
| native nrd-reblur | 0.0022 · 0.0140 · 0.1165 | 0.0010 · 0.0045 · 0.0238 | 0.0002 · 0.0014 · 0.0101 | 0.0045 | 0.001/0.0% · 0.003/0.0% · 0.046/0.3% | – | 0.0405 | 35.99 | start never (11.7) | -0.00 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0022 · 0.0139 · 0.1156 | 0.0010 · 0.0040 · 0.0245 | 0.0003 · 0.0021 · 0.0137 | 0.0055 | 0.002/0.0% · 0.008/0.0% · 0.054/0.5% | – | 0.0356 | 36.90 | start never (5.9) | +0.20 | 5.664 † | 5.85 † |

![G5-golden-turntable diffuse: raw | ours | pkg | reference](crops/G5-golden-turntable-diffuse.png)
_crop strip, frame 28: raw | ours | pkg | reference_

### G5-golden-turntable / specular

| row | CALM error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 · 0 · 0 | 0.0024 · 0.0100 · 0.0753 | 0.0007 · 0.0062 · 0.0418 | 0.0066 |  | 0.0004 / 0.0008 / 0.0006 | 0 | ∞ | – | 0 | – | – |
| raw 1-ray input | 0.0195 · 0.0405 · 0.0745 | 0.0150 · 0.0333 · 0.1120 | 0.0197 · 0.0412 · 0.0840 | 0.0225 | 0.062/13.5% · 0.104/39.6% · 0.292/41.3% | – | 0.2063 | 35.54 | start never (180.9) | -1.42 | 0.000 | 0.00 |
| ours (shipped defaults) | 0.0004 · 0.0036 · 0.0292 | 0.0021 · 0.0089 · 0.0693 | 0.0005 · 0.0054 · 0.0337 | 0.0039 | 0.001/0.0% · 0.011/0.0% · 0.163/2.3% | – | 0.0385 | 47.49 | start never (9.9) | +0.07 | 38.655 | 47.40 |
| FFX (MIT port) | 0.0008 · 0.0051 · 0.0337 | 0.0027 · 0.0061 · 0.0540 | 0.0006 · 0.0030 · 0.0224 | 0.0045 | 0.002/0.0% · 0.007/0.0% · 0.100/1.8% | – | 0.0557 | 43.08 | start never (47.9) | -0.47 | 49.619 | 59.70 |
| package defaults (svgf-auto, occlusion-svgf-auto, shadows) | 0.0004 · 0.0036 · 0.0286 | 0.0023 · 0.0093 · 0.0731 | 0.0005 · 0.0056 · 0.0354 | 0.0041 | 0.001/0.0% · 0.012/0.1% · 0.168/2.7% | – | 0.0363 | 49.16 | start 0 (0.8) | -0.08 | – | – |
| native nrd-reblur | 0.0007 · 0.0058 · 0.0408 | 0.0034 · 0.0051 · 0.0389 | 0.0002 · 0.0020 · 0.0089 | 0.0017 | 0.001/0.0% · 0.003/0.0% · 0.035/0.2% | – | 0.0549 | 42.31 | start never (55.6) | -0.06 | 5.664 † | 5.85 † |
| native nrd-relax | 0.0005 · 0.0050 · 0.0380 | 0.0033 · 0.0055 · 0.0440 | 0.0003 · 0.0023 · 0.0101 | 0.0026 | 0.001/0.0% · 0.005/0.0% · 0.045/0.1% | – | 0.0456 | 43.71 | start never (41.0) | +0.07 | 5.664 † | 5.85 † |

![G5-golden-turntable specular: raw | ours | ffx | pkg | reference](crops/G5-golden-turntable-specular.png)
_crop strip, frame 28: raw | ours | ffx | pkg | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- Headline choices follow the blind A/B (pmndrs/denoiser#43, 10 pairs per number): error boil agreed with Dennis on 8 of 10 calm pairs, boil at stride 8 on 6, at stride 1 on 4. Lag against the row's own settled level agreed on 4 of 10; against the common bar on 7 of 10 (5 of 7 where he picked a side; lags within 2 frames count as a tie). In those pairs he picked the option with the lower error level every time, so most of what he judged was level, not timing. The old lag is kept in the JSON as `own`. The lag gates use the excess, which always has a value; it has not been checked against him yet.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost on the Windows laptop is measured with unlocked clocks and the laptop throttles: the rounds of one row differ by 2-3x. Read it as order of magnitude, compare rows only inside one run, and take locked-clock numbers from `native/results/golden/cost`. The cost gates are not meaningful there.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
