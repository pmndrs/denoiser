# Scorecard (latest)

_Generated 2026-12-16T06:34:18.069Z by `node tools/scorecard/run.mjs` (repo d53c01c, packages 3a29b55). GPU: NVIDIA GeForce RTX 3060 Laptop GPU (nvidia ampere). Details: [tools/scorecard/README.md](../../../../tools/scorecard/README.md)._

Five numbers per scene and signal (TRACKS.md): **calm** = display error step (mean frame-to-frame change of out − reference as shown, 8-bit code values), then error boil per region, then motion-compensated boil at stride 8 and stride 1 with the reference's own boil as floor, plus still-camera σ of luma at stride 1 / 8 / all frames where the camera is static; **detail** = FLIP vs the capture's reference (PSNR secondary); **lag** = frames after the event until the error is within 10 % of the best settled level in the table (the common bar; "never" = it settles above the bar), and in brackets the excess: frames' worth of extra error over the bar; **bias** = mean display luma minus the reference, 8-bit levels; **cost** = GPU ms and wall ms at 1080p on this machine.

## Cost at 1080p (2026-12-16T06:37:18.904Z)

Test bed under steady load: orbit path, 200 frames after 20 warm-up frames, median of 3 rounds in alternating order; GPU lock held, no other headless Chrome. GPU clock under load (median, not locked): 780 MHz.

| row | GPU ms | wall ms | rounds (GPU ms) | passes (ms) |
|---|---|---|---|---|
| ours diffuse+specular (svgf) | 7.702 | 10.30 | 7.7015 / 7.7025 / 7.7046 | prepass 0.309, despike 0.505, temporal 0.965, variance 1.410, atrous_0 1.073, atrous_1 1.154, atrous_2 1.207, atrous_3 1.016 |
| ours diffuse only (svgf-diffuse) | 4.348 | 6.30 | 4.352 / 4.3479 / 4.3479 | prepass 0.310, despike 0.505, temporal 0.706, variance 0.370, atrous_0 0.564, atrous_1 0.615, atrous_2 0.686, atrous_3 0.583 |
| ours specular only (svgf-specular) | 6.155 | 7.70 | 6.1563 / 6.1553 / 6.1553 | prepass 0.309, temporal 0.770, variance 1.156, atrous_0 0.731, atrous_1 0.781, atrous_2 0.857, atrous_3 0.753, atrous_4 0.739 |
| ours shadows | 1.529 | 3.00 | 1.5278 / 1.5288 / 1.5309 | temporal 1.019, tiles 0.010, spatial0 0.192, spatial1 0.193, stabilize 0.103 |
| ours AO (occlusion-svgf) | 3.422 | 5.00 | 3.4222 / 3.414 / 3.4447 | prepass 0.313, normalize 0.162, temporal 0.711, variance 0.380, atrous_0 0.566, atrous_1 0.616, atrous_2 0.681 |
| FFX shadows | 1.426 | 3.10 | 1.4254 / 1.4275 / 1.4264 | prepare 0.272, tile_classification 0.328, filter_0 0.276, filter_1 0.268, filter_2 0.283 |
| FFX reflections | 4.897 | 6.20 | 4.8988 / 4.8804 / 4.8968 | prepare 0.185, reproject 1.971, prefilter 1.254, resolve_temporal 1.472 |
| accumulate-32 (baseline) | – | – | skipped: no GPU timestamps | |

## G2-golden-occluder (G2): G2 occluder: shadows + specular

960x540, 64 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): knot over a floor, moving occluder_

| gate | ours | bar | result |
|---|---|---|---|
| calm: display error step not worse than FFX | 0.1157 | not worse 0.1631 (FFX (MIT port)) | PASS |
| calm: moving error boil <= FFX | 0.0137 | <= 0.0214 (FFX) | watch: PASS |
| calm: smooth error boil <= FFX | 0.0011 | <= 0.0008 (FFX) | watch: FAIL |
| calm tail (k=1): moving p99 <= FFX | 0.0560 | <= 0.0950 (FFX) | watch: PASS |
| calm: still-camera sigma <= FFX | 0.0008 | <= 0.0016 (FFX) | watch: PASS |
| detail: FLIP < FFX | 0.0195 | < 0.0476 (FFX) | watch: PASS |
| cost: <= 0.6 ms GPU at 1080p (M5 Pro target) | 1.5288 | <= 0.6000 (0.6) | watch: FAIL |

### G2-golden-occluder / visibility

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0012 · 0.0052 · 0.0184 | 0.0004 · 0.0007 · 0.0085 | 0.0006 |  | 0.0001 / 0.0003 / 0.0003 | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 11.931 | 0.1441 · 0.1732 · 0.3554 | 0.1248 · 0.1227 · 0.2988 | 0.1441 · 0.1732 · 0.3555 | 0.0236 | 0.512/6.8% · 0.512/11.9% · 0.512/80.5% | – | 0.0902 | 16.85 | start never | start never (566.5) | -5.95 | 0.000 | 0.00 |
| accumulate-32 | 0.372 | 0.0042 · 0.0053 · 0.0139 | 0.0119 · 0.0146 · 0.0281 | 0.0042 · 0.0052 · 0.0112 | 0.0048 | 0.020/0.5% · 0.027/0.7% · 0.040/2.0% | – | 0.0244 | 29.86 | start 6 | start never (46.3) | -0.11 | – | – |
| plain SVGF (pinned), shadows | 0.116 | 0.0011 · 0.0056 · 0.0137 | 0.0027 · 0.0102 · 0.0220 | 0.0010 · 0.0056 · 0.0134 | 0.0038 | 0.003/0.0% · 0.018/0.5% · 0.056/2.0% | – | 0.0195 | 36.47 | start 0 | start 2 (1.6) | -0.21 | 1.529 | 3.00 |
| ours (package defaults) | 0.116 | 0.0011 · 0.0056 · 0.0137 | 0.0027 · 0.0102 · 0.0220 | 0.0010 · 0.0056 · 0.0134 | 0.0038 | 0.003/0.0% · 0.018/0.5% · 0.056/2.0% | – | 0.0195 | 36.47 | start 0 | start 2 (1.6) | -0.21 | – | – |
| FFX (MIT port) | 0.163 | 0.0008 · 0.0052 · 0.0214 | 0.0026 · 0.0091 · 0.0177 | 0.0006 · 0.0052 · 0.0207 | 0.0059 | 0.003/0.0% · 0.012/0.2% · 0.095/3.3% | – | 0.0476 | 28.53 | start never | start never (99.9) | -0.01 | 1.426 | 3.10 |
| native nrd-sigma | 3.846 | 0.0653 · 0.1303 · 0.2773 | 0.0285 · 0.0718 · 0.2500 | 0.0652 · 0.1303 · 0.2773 | 0.0239 | 0.409/1.9% · 0.512/8.2% · 0.512/58.6% | – | 0.0502 | 21.49 | start never | start never (305.3) | -0.98 | 1.115 † | 1.41 † |

![G2-golden-occluder visibility: raw | accumulate | ours | pkg | ffx | reference](crops/G2-golden-occluder-visibility.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

### G2-golden-occluder / specular

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0007 · 0.0081 · 0.0530 | 0.0004 · 0.0025 · 0.0398 | 0.0081 |  | 0.0001 / 0.0002 / 0.0002 | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 8.434 | 0.0327 · 0.0562 · 0.1997 | 0.0319 · 0.0512 · 0.1706 | 0.0329 · 0.0566 · 0.2040 | 0.0327 | 0.162/6.4% · 0.310/8.5% · 0.512/66.6% | – | 0.0972 | 32.99 | start never | start never (223.2) | -1.36 | 0.000 | 0.00 |
| accumulate-32 | 0.333 | 0.0008 · 0.0028 · 0.0394 | 0.0036 · 0.0068 · 0.0273 | 0.0010 · 0.0018 · 0.0087 | 0.0045 | 0.005/0.0% · 0.008/0.0% · 0.035/0.6% | – | 0.0344 | 40.71 | start 4 | start never (50.5) | +0.07 | – | – |
| plain SVGF (pinned), shadows | 0.197 | 0.0010 · 0.0037 · 0.0403 | 0.0022 · 0.0082 · 0.0442 | 0.0010 · 0.0032 · 0.0221 | 0.0048 | 0.002/0.0% · 0.014/0.1% · 0.088/4.9% | – | 0.0242 | 45.29 | start 0 | start 41 (5.5) | +0.03 | 6.155 | 7.70 |
| ours (package defaults) | 0.172 | 0.0008 · 0.0045 · 0.0433 | 0.0019 · 0.0089 · 0.0497 | 0.0008 · 0.0042 · 0.0296 | 0.0066 | 0.001/0.0% · 0.015/0.3% · 0.123/8.2% | – | 0.0242 | 45.58 | start 0 | start 3 (3.3) | +0.01 | – | – |
| FFX (MIT port) | 0.328 | 0.0009 · 0.0030 · 0.0362 | 0.0016 · 0.0057 · 0.0244 | 0.0009 · 0.0021 · 0.0172 | 0.0020 | 0.003/0.0% · 0.007/0.1% · 0.075/0.8% | – | 0.0357 | 39.18 | start 1 | start never (76.3) | -0.13 | 4.897 | 6.20 |
| native nrd-reblur | 0.151 | 0.0004 · 0.0025 · 0.0392 | 0.0011 · 0.0053 · 0.0230 | 0.0002 · 0.0007 · 0.0056 | 0.0030 | 0.001/0.0% · 0.002/0.0% · 0.010/0.1% | – | 0.0373 | 39.94 | start 0 | start never (64.3) | -0.10 | 5.664 † | 5.85 † |
| native nrd-relax | 0.173 | 0.0005 · 0.0027 · 0.0385 | 0.0013 · 0.0060 · 0.0287 | 0.0004 · 0.0015 · 0.0105 | 0.0053 | 0.002/0.0% · 0.006/0.0% · 0.042/0.8% | – | 0.0319 | 41.95 | start 0 | start never (37.4) | -0.47 | 5.664 † | 5.85 † |

![G2-golden-occluder specular: raw | accumulate | ours | pkg | ffx | reference](crops/G2-golden-occluder-specular.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

## G3-golden-orbit (G3): G3 Sponza orbit: diffuse + AO

960x540, 64 frames, reference 4096 spp, moving camera, events: start@0. _golden capture (T0-scenes, 4096 spp): Sponza orbit_

| gate | ours | bar | result |
|---|---|---|---|
| calm: display error step not worse than native | 5.2531 | not worse 5.1830 (native nrd-relax) | PASS (tie) |
| calm: static boil <= native | 0.0110 | <= 0.0076 (best native) | watch: FAIL |
| lag: visible lag after start not worse than native | 6.0000 | not worse 0.0000 (native nrd-relax) | PASS (tie) |
| lag: excess error after start <= native | 4.4958 | <= 1.3706 (best native) | watch: FAIL |

### G3-golden-orbit / diffuse

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0166 · 0.0245 · 0.0409 | 0.0139 · 0.0190 · 0.0394 | 0.0126 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 40.474 | 0.1300 · 0.1597 · 0.1891 | 0.1319 · 0.1562 · 0.1820 | 0.1293 · 0.1590 · 0.1865 | 0.0963 | 0.500/31.1% · 0.512/36.2% · 0.512/46.1% | – | 0.6116 | 16.23 | start never | start never (316.7) | -59.88 | 0.000 | 0.00 |
| accumulate-32 | 9.440 | 0.0182 · 0.0232 · 0.0422 | 0.0284 · 0.0342 · 0.0384 | 0.0117 · 0.0137 · 0.0166 | 0.0313 | 0.056/2.1% · 0.062/2.7% · 0.068/2.8% | – | 0.2377 | 26.86 | start 22 | start never (34.7) | -0.37 | – | – |
| plain SVGF (pinned), shadows | 5.253 | 0.0142 · 0.0223 · 0.0449 | 0.0073 · 0.0301 · 0.0475 | 0.0028 · 0.0181 · 0.0341 | 0.0106 | 0.011/0.0% · 0.080/2.2% · 0.160/5.0% | – | 0.1876 | 31.12 | start 6 | start never (4.5) | -2.09 | 4.348 | 6.30 |
| ours (package defaults) | 4.404 | 0.0140 · 0.0175 · 0.0377 | 0.0039 · 0.0160 · 0.0263 | 0.0008 · 0.0099 · 0.0203 | 0.0056 | 0.003/0.0% · 0.043/0.3% · 0.096/1.2% | – | 0.1846 | 31.90 | start 7 | start 5 (1.2) | -1.50 | – | – |
| native nrd-reblur | 5.921 | 0.0151 · 0.0204 · 0.0401 | 0.0067 · 0.0130 · 0.0148 | 0.0058 · 0.0085 · 0.0099 | 0.0082 | 0.027/0.3% · 0.039/0.9% · 0.043/0.6% | – | 0.2095 | 30.28 | start never | start never (11.2) | +0.30 | 5.664 † | 5.85 † |
| native nrd-relax | 5.183 | 0.0153 · 0.0196 · 0.0395 | 0.0067 · 0.0142 · 0.0185 | 0.0064 · 0.0109 · 0.0148 | 0.0108 | 0.030/0.3% · 0.046/0.9% · 0.060/1.2% | – | 0.1849 | 32.14 | start 0 | start never (1.4) | +2.12 | 5.664 † | 5.85 † |

![G3-golden-orbit diffuse: raw | accumulate | ours | pkg | reference](crops/G3-golden-orbit-diffuse.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | reference_

### G3-golden-orbit / ao

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0071 · 0.0200 · 0.0596 | 0.0063 · 0.0159 · 0.0554 | 0.0082 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 43.628 | 0.1374 · 0.1575 · 0.2191 | 0.1382 · 0.1562 · 0.2255 | 0.1373 · 0.1581 · 0.2257 | 0.1414 | 0.432/68.3% · 0.481/71.5% · 0.512/76.9% | – | 0.3703 | 13.44 | start never | start never (415.4) | -6.09 | 0.000 | 0.00 |
| accumulate-32 | 4.576 | 0.0079 · 0.0161 · 0.0541 | 0.0134 · 0.0164 · 0.0228 | 0.0049 · 0.0062 · 0.0089 | 0.0237 | 0.020/0.0% · 0.024/0.1% · 0.031/0.2% | – | 0.0942 | 25.03 | start 11 | start never (49.5) | -0.36 | – | – |
| plain SVGF (pinned), shadows | 2.592 | 0.0063 · 0.0130 · 0.0463 | 0.0053 · 0.0215 · 0.0585 | 0.0027 · 0.0152 · 0.0504 | 0.0079 | 0.008/0.0% · 0.066/0.9% · 0.226/8.7% | – | 0.0608 | 30.67 | start 0 | start 3 (2.1) | +0.11 | 3.422 | 5.00 |
| ours (package defaults) | 2.344 | 0.0061 · 0.0114 · 0.0427 | 0.0036 · 0.0180 · 0.0480 | 0.0019 · 0.0130 · 0.0425 | 0.0070 | 0.004/0.0% · 0.059/0.4% · 0.191/4.6% | – | 0.0621 | 30.59 | start 0 | start 3 (2.8) | -0.05 | – | – |
| native nrd-reblur-occlusion | 7.339 | 0.0322 · 0.0450 · 0.0758 | 0.0324 · 0.0453 · 0.0660 | 0.0317 · 0.0435 · 0.0606 | 0.0421 | 0.158/8.0% · 0.219/9.1% · 0.296/11.0% | – | 0.2478 | 16.53 | start never | start never (270.9) | +15.37 | 5.664 † | 5.85 † |

![G3-golden-orbit ao: raw | accumulate | ours | pkg | reference](crops/G3-golden-orbit-ao.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | reference_

## G4-golden-pan-light-on (G4): G4 Bistro pan + light switching on

960x540, 64 frames, reference 4096 spp, moving camera, events: start@0, light@32. _golden capture (T0-scenes, 4096 spp, fixed reference seeds): Bistro pan, lantern switches on at frame 32_

| gate | ours | bar | result |
|---|---|---|---|
| calm: display error step not worse than native | 8.4607 | not worse 8.6331 (native nrd-relax) | PASS (tie) |
| calm: static boil <= native | 0.0186 | <= 0.0183 (best native) | watch: FAIL |
| lag: visible lag after light-on not worse than native | 9.0000 | not worse 13.0000 (native nrd-relax) | PASS (tie) |
| lag: excess error after light-on <= native | 14.3153 | <= 21.3974 (best native) | watch: PASS |

### G4-golden-pan-light-on / diffuse

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0793 · 0.0836 · 0.1211 | 0.0134 · 0.0284 · 0.0861 | 0.0364 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 82.803 | 0.2222 · 0.2251 · 0.2288 | 0.2383 · 0.2439 · 0.2480 | 0.2218 · 0.2254 · 0.2357 | 0.2242 | 0.512/85.6% · 0.512/79.7% · 0.512/70.0% | – | 0.7353 | 12.76 | start never, light never | start never (161.5), light never (230.9) | -71.22 | 0.000 | 0.00 |
| accumulate-32 | 18.651 | 0.0197 · 0.0312 · 0.0848 | 0.0479 · 0.0491 · 0.0517 | 0.0144 · 0.0147 · 0.0200 | 0.0579 | 0.054/2.7% · 0.057/2.6% · 0.074/3.0% | – | 0.3131 | 19.99 | start never, light never | start never (38.2), light never (87.1) | -11.41 | – | – |
| plain SVGF (pinned), shadows | 8.461 | 0.0136 · 0.0307 · 0.0791 | 0.0569 · 0.0692 · 0.0951 | 0.0037 · 0.0292 · 0.0626 | 0.0272 | 0.011/0.0% · 0.132/4.6% · 0.253/11.5% | – | 0.1533 | 26.87 | start 4, light 9 | start never (4.3), light 16 (14.3) | -1.83 | 4.348 | 6.30 |
| ours (package defaults) | 7.427 | 0.0133 · 0.0255 · 0.0585 | 0.0702 · 0.0719 · 0.0992 | 0.0022 · 0.0185 · 0.0587 | 0.0257 | 0.004/0.0% · 0.085/1.3% · 0.198/4.7% | – | 0.1442 | 28.96 | start 1, light 4 | start 1 (0.2), light 21 (6.2) | +0.46 | – | – |
| native nrd-reblur | 12.105 | 0.0177 · 0.0529 · 0.0890 | 0.0650 · 0.0797 · 0.0906 | 0.0117 · 0.0488 · 0.0706 | 0.0489 | 0.048/1.5% · 0.213/15.7% · 0.272/14.0% | – | 0.2000 | 23.88 | start never, light never | start never (12.6), light never (43.9) | -2.86 | 5.664 † | 5.85 † |
| native nrd-relax | 8.633 | 0.0151 · 0.0317 · 0.0738 | 0.0653 · 0.0709 · 0.0899 | 0.0073 · 0.0260 · 0.0603 | 0.0332 | 0.028/0.3% · 0.106/4.9% · 0.219/8.8% | – | 0.1661 | 26.62 | start 10, light 13 | start 0 (1.6), light never (21.4) | +0.56 | 5.664 † | 5.85 † |

![G4-golden-pan-light-on diffuse: raw | accumulate | ours | pkg | reference](crops/G4-golden-pan-light-on-diffuse.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | reference_

### G4-golden-pan-light-on / visibility

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0149 · 0.0798 · 0.1814 | 0.0122 · 0.0632 · 0.1759 | 0.0383 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 18.313 | 0.0988 · 0.0715 · 0.2601 | 0.1052 · 0.1077 · 0.3210 | 0.0993 · 0.0952 · 0.3133 | 0.0984 | 0.512/9.7% · 0.482/5.8% · 0.512/62.3% | – | 0.0892 | 17.25 | start never, light never | start never (26.6), light never (69.1) | -5.85 | 0.000 | 0.00 |
| accumulate-32 | 20.153 | 0.0123 · 0.0611 · 0.1695 | 0.0135 · 0.0231 · 0.0436 | 0.0048 · 0.0078 · 0.0158 | 0.0199 | 0.022/0.2% · 0.026/0.2% · 0.049/0.9% | – | 0.1313 | 18.47 | start never, light never | start never (21.8), light never (49.6) | +6.82 | – | – |
| plain SVGF (pinned), shadows | 7.661 | 0.0097 · 0.0370 · 0.0995 | 0.0116 · 0.0674 · 0.1484 | 0.0078 · 0.0493 · 0.1360 | 0.0329 | 0.015/0.1% · 0.249/1.9% · 0.512/9.2% | – | 0.0567 | 24.12 | start 0, light 5 | start 0 (0.0), light 13 (6.3) | +1.25 | 1.529 | 3.00 |
| ours (package defaults) | 7.661 | 0.0097 · 0.0370 · 0.0995 | 0.0116 · 0.0674 · 0.1484 | 0.0078 · 0.0493 · 0.1360 | 0.0329 | 0.015/0.1% · 0.249/1.9% · 0.512/9.2% | – | 0.0567 | 24.12 | start 0, light 5 | start 0 (0.0), light 13 (6.3) | +1.25 | – | – |
| FFX (MIT port) | 21.351 | 0.0114 · 0.0543 · 0.1507 | 0.0093 · 0.0402 · 0.0673 | 0.0048 · 0.0245 · 0.0636 | 0.0298 | 0.009/0.2% · 0.110/1.9% · 0.325/3.6% | – | 0.1590 | 18.80 | start never, light never | start never (18.6), light never (48.2) | +5.93 | 1.426 | 3.10 |

![G4-golden-pan-light-on visibility: raw | accumulate | ours | pkg | ffx | reference](crops/G4-golden-pan-light-on-visibility.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

## G5-golden-turntable (G5): G5 turntable: diffuse + specular

960x540, 64 frames, reference 4096 spp, static camera, events: start@0. _golden capture (T0-scenes, 4096 spp): turntable, thin and glossy detail_

| gate | ours | bar | result |
|---|---|---|---|
| calm: display error step not worse than native | 0.4643 | not worse 0.4228 (native nrd-relax) | PASS (tie) |
| calm: static boil <= native | 0.0031 | <= 0.0011 (best native) | watch: FAIL |

### G5-golden-turntable / diffuse

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0025 · 0.0168 · 0.1364 | 0.0021 · 0.0139 · 0.1099 | 0.0111 |  | 0.0003 / 0.0008 / 0.0008 | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 21.615 | 0.1112 · 0.1035 · 0.1838 | 0.1127 · 0.1033 · 0.2195 | 0.1111 · 0.1043 · 0.2089 | 0.1285 | 0.358/71.7% · 0.342/68.1% · 0.512/63.4% | – | 0.2438 | 21.13 | start never | start never (389.6) | -6.60 | 0.000 | 0.00 |
| accumulate-32 | 1.281 | 0.0042 · 0.0141 · 0.1080 | 0.0094 · 0.0096 · 0.0290 | 0.0036 · 0.0037 · 0.0125 | 0.0223 | 0.014/0.0% · 0.014/0.0% · 0.045/0.7% | – | 0.0550 | 32.84 | start 6 | start never (40.1) | -0.26 | – | – |
| plain SVGF (pinned), shadows | 0.464 | 0.0021 · 0.0132 · 0.1002 | 0.0015 · 0.0123 · 0.0976 | 0.0007 · 0.0096 · 0.0735 | 0.0125 | 0.002/0.0% · 0.028/0.4% · 0.302/12.8% | – | 0.0317 | 38.01 | start 0 | start 2 (1.2) | +0.04 | 4.348 | 6.30 |
| ours (package defaults) | 0.402 | 0.0021 · 0.0127 · 0.0997 | 0.0012 · 0.0079 · 0.0668 | 0.0005 · 0.0059 · 0.0486 | 0.0073 | 0.001/0.0% · 0.012/0.1% · 0.249/4.0% | – | 0.0337 | 37.48 | start 0 | start 40 (5.0) | +0.01 | – | – |
| native nrd-reblur | 0.466 | 0.0021 · 0.0138 · 0.1091 | 0.0009 · 0.0042 · 0.0219 | 0.0002 · 0.0015 · 0.0103 | 0.0045 | 0.001/0.0% · 0.003/0.0% · 0.047/0.3% | – | 0.0428 | 35.94 | start 0 | start never (18.3) | -0.23 | 5.664 † | 5.85 † |
| native nrd-relax | 0.423 | 0.0021 · 0.0137 · 0.1084 | 0.0010 · 0.0039 · 0.0231 | 0.0003 · 0.0022 · 0.0134 | 0.0057 | 0.002/0.0% · 0.008/0.0% · 0.053/0.5% | – | 0.0365 | 36.95 | start 0 | start never (9.3) | +0.10 | 5.664 † | 5.85 † |

![G5-golden-turntable diffuse: raw | accumulate | ours | pkg | reference](crops/G5-golden-turntable-diffuse.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | reference_

### G5-golden-turntable / specular

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0033 · 0.0097 · 0.0735 | 0.0007 · 0.0058 · 0.0445 | 0.0062 |  | 0.0004 / 0.0007 / 0.0006 | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 14.307 | 0.0196 · 0.0404 · 0.0773 | 0.0151 · 0.0329 · 0.1134 | 0.0198 · 0.0410 · 0.0877 | 0.0210 | 0.062/13.6% · 0.104/39.3% · 0.297/41.7% | – | 0.2057 | 35.59 | start never | start never (263.3) | -1.41 | 0.000 | 0.00 |
| accumulate-32 | 1.083 | 0.0008 · 0.0057 · 0.0430 | 0.0020 · 0.0045 · 0.0223 | 0.0005 · 0.0014 · 0.0057 | 0.0035 | 0.003/0.0% · 0.005/0.0% · 0.019/0.1% | – | 0.0777 | 40.60 | start never | start never (116.1) | +0.83 | – | – |
| plain SVGF (pinned), shadows | 0.541 | 0.0004 · 0.0035 · 0.0317 | 0.0027 · 0.0088 · 0.0675 | 0.0005 · 0.0052 · 0.0356 | 0.0036 | 0.001/0.0% · 0.011/0.0% · 0.166/2.8% | – | 0.0388 | 47.69 | start 0 | start never (17.0) | +0.09 | 6.155 | 7.70 |
| ours (package defaults) | 0.508 | 0.0004 · 0.0035 · 0.0311 | 0.0033 · 0.0092 · 0.0708 | 0.0005 · 0.0053 · 0.0373 | 0.0038 | 0.001/0.0% · 0.012/0.1% · 0.172/3.3% | – | 0.0361 | 49.30 | start 0 | start 41 (3.9) | -0.09 | – | – |
| FFX (MIT port) | 0.840 | 0.0008 · 0.0049 · 0.0364 | 0.0034 · 0.0060 · 0.0500 | 0.0006 · 0.0029 · 0.0230 | 0.0043 | 0.002/0.0% · 0.006/0.0% · 0.102/1.8% | – | 0.0552 | 43.04 | start 0 | start never (74.7) | -0.50 | 4.897 | 6.20 |
| native nrd-reblur | 0.781 | 0.0007 · 0.0055 · 0.0434 | 0.0036 · 0.0053 · 0.0356 | 0.0002 · 0.0019 · 0.0097 | 0.0017 | 0.001/0.0% · 0.003/0.0% · 0.040/0.3% | – | 0.0568 | 42.23 | start 0 | start never (86.9) | -0.02 | 5.664 † | 5.85 † |
| native nrd-relax | 0.711 | 0.0005 · 0.0048 · 0.0406 | 0.0036 · 0.0055 · 0.0396 | 0.0004 · 0.0022 · 0.0107 | 0.0026 | 0.001/0.0% · 0.005/0.0% · 0.048/0.1% | – | 0.0459 | 43.83 | start 0 | start never (62.4) | +0.09 | 5.664 † | 5.85 † |

![G5-golden-turntable specular: raw | accumulate | ours | pkg | ffx | reference](crops/G5-golden-turntable-specular.png)
_crop strip, frame 38: raw | accumulate | ours | pkg | ffx | reference_

## G2-knot-static (G2): Knot over a floor, moving occluder (static camera, knot rotating)

960x540, 48 frames, reference 2048 spp, static camera, events: start@0. _provisional (kept capture three-knot-static; golden G2 pending T0-scenes)_

| gate | ours | bar | result |
|---|---|---|---|
| calm: display error step not worse than FFX | 0.2260 | not worse 0.2750 (FFX (MIT port)) | PASS |
| calm: moving error boil <= FFX | 0.0130 | <= 0.0226 (FFX) | watch: PASS |
| calm: smooth error boil <= FFX | 0.0020 | <= 0.0018 (FFX) | watch: FAIL |
| calm tail (k=1): moving p99 <= FFX | 0.0640 | <= 0.1070 (FFX) | watch: PASS |
| calm: still-camera sigma <= FFX | 0.0010 | <= 0.0020 (FFX) | watch: PASS |
| detail: FLIP < FFX | 0.0174 | < 0.0470 (FFX) | watch: PASS |
| cost: <= 0.6 ms GPU at 1080p (M5 Pro target) | 1.5288 | <= 0.6000 (0.6) | watch: FAIL |

### G2-knot-static / visibility

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0017 · 0.0053 · 0.0142 | 0.0017 · 0.0021 · 0.0077 | 0.0003 |  | 0.0005 / 0.0007 / 0.0006 | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 12.043 | 0.1440 · 0.1737 · 0.3563 | 0.1239 · 0.1233 · 0.3001 | 0.1440 · 0.1737 · 0.3565 | 0.0224 | 0.512/6.8% · 0.512/12.0% · 0.512/81.1% | – | 0.0907 | 16.85 | start never | start never (472.6) | -5.98 | 0.000 | 0.00 |
| accumulate-32 | 0.455 | 0.0049 · 0.0062 · 0.0142 | 0.0141 · 0.0172 · 0.0326 | 0.0046 · 0.0058 · 0.0122 | 0.0047 | 0.025/0.5% · 0.031/0.8% · 0.043/2.7% | – | 0.0261 | 29.03 | start 6 | start 43 (50.5) | -0.15 | – | – |
| plain SVGF (pinned), shadows | 0.226 | 0.0020 · 0.0060 · 0.0130 | 0.0030 · 0.0108 · 0.0235 | 0.0010 · 0.0056 · 0.0135 | 0.0007 | 0.003/0.0% · 0.019/0.5% · 0.064/2.6% | – | 0.0174 | 37.18 | start 0 | start 2 (1.7) | -0.21 | 1.529 | 3.00 |
| ours (package defaults) | 0.226 | 0.0020 · 0.0060 · 0.0130 | 0.0030 · 0.0108 · 0.0235 | 0.0010 · 0.0056 · 0.0135 | 0.0007 | 0.003/0.0% · 0.019/0.5% · 0.064/2.6% | – | 0.0174 | 37.18 | start 0 | start 2 (1.7) | -0.21 | – | – |
| FFX (MIT port) | 0.275 | 0.0018 · 0.0059 · 0.0226 | 0.0030 · 0.0102 · 0.0196 | 0.0007 · 0.0055 · 0.0224 | 0.0045 | 0.003/0.0% · 0.012/0.2% · 0.107/3.8% | – | 0.0470 | 28.68 | start never | start never (84.7) | +0.01 | 1.426 | 3.10 |
| native nrd-sigma | 3.937 | 0.0653 · 0.1303 · 0.2801 | 0.0286 · 0.0719 · 0.2531 | 0.0653 · 0.1303 · 0.2803 | 0.0225 | 0.409/1.9% · 0.512/8.2% · 0.512/61.0% | – | 0.0496 | 21.50 | start never | start never (256.5) | -1.00 | 1.115 † | 1.41 † |

![G2-knot-static visibility: raw | accumulate | ours | pkg | ffx | reference](crops/G2-knot-static-visibility.png)
_crop strip, frame 28: raw | accumulate | ours | pkg | ffx | reference_

### G2-knot-static / specular

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0008 · 0.0048 · 0.0376 | 0.0010 · 0.0022 · 0.0333 | 0.0061 |  | 0.0004 / 0.0005 / 0.0004 | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 8.678 | 0.0196 · 0.0336 · 0.1261 | 0.0153 · 0.0293 · 0.1100 | 0.0196 · 0.0336 · 0.1305 | 0.0195 | 0.094/5.8% · 0.176/7.4% · 0.401/55.9% | – | 0.1100 | 32.92 | start never | start never (170.6) | -2.01 | 0.000 | 0.00 |
| accumulate-32 | 0.765 | 0.0011 · 0.0025 · 0.0326 | 0.0021 · 0.0045 · 0.0196 | 0.0006 · 0.0012 · 0.0052 | 0.0024 | 0.003/0.0% · 0.006/0.0% · 0.021/0.0% | – | 0.0431 | 40.94 | start 6 | start never (35.7) | -0.01 | – | – |
| plain SVGF (pinned), shadows | 0.664 | 0.0012 · 0.0029 · 0.0311 | 0.0012 · 0.0049 · 0.0300 | 0.0007 · 0.0021 · 0.0139 | 0.0027 | 0.001/0.0% · 0.009/0.0% · 0.051/1.9% | – | 0.0210 | 45.67 | start 0 | start 2 (2.5) | +0.05 | 6.155 | 7.70 |
| ours (package defaults) | 0.656 | 0.0011 · 0.0034 · 0.0321 | 0.0010 · 0.0054 · 0.0338 | 0.0005 · 0.0027 · 0.0191 | 0.0039 | 0.001/0.0% · 0.011/0.1% · 0.078/4.0% | – | 0.0209 | 45.95 | start 0 | start 2 (1.4) | +0.05 | – | – |
| FFX (MIT port) | 0.792 | 0.0013 · 0.0027 · 0.0292 | 0.0011 · 0.0036 · 0.0161 | 0.0009 · 0.0017 · 0.0131 | 0.0024 | 0.002/0.0% · 0.005/0.1% · 0.077/0.8% | – | 0.0382 | 39.52 | start 2 | start never (54.0) | +0.03 | 4.897 | 6.20 |
| native nrd-reblur | 0.646 | 0.0010 · 0.0022 · 0.0327 | 0.0007 · 0.0032 · 0.0162 | 0.0001 · 0.0004 · 0.0039 | 0.0015 | 0.001/0.0% · 0.001/0.0% · 0.007/0.0% | – | 0.0368 | 40.42 | start 0 | start never (43.6) | -0.15 | 5.664 † | 5.85 † |
| native nrd-relax | 0.658 | 0.0010 · 0.0024 · 0.0317 | 0.0008 · 0.0038 · 0.0204 | 0.0002 · 0.0010 · 0.0069 | 0.0037 | 0.001/0.0% · 0.004/0.0% · 0.026/0.2% | – | 0.0304 | 42.39 | start 0 | start never (24.7) | -0.28 | 5.664 † | 5.85 † |

![G2-knot-static specular: raw | accumulate | ours | pkg | ffx | reference](crops/G2-knot-static-specular.png)
_crop strip, frame 28: raw | accumulate | ours | pkg | ffx | reference_

## G2-knot-orbit (G2): Knot over a floor, moving occluder (camera orbit)

960x540, 40 frames, reference 2048 spp, moving camera, events: start@0. _provisional (kept capture three-knot-orbit)_

| gate | ours | bar | result |
|---|---|---|---|
| calm: display error step not worse than FFX | 0.9623 | not worse 2.1749 (FFX (MIT port)) | PASS |
| calm: moving error boil <= FFX | 0.0420 | <= 0.0577 (FFX) | watch: PASS |
| calm: smooth error boil <= FFX | 0.0018 | <= 0.0018 (FFX) | watch: FAIL |
| calm tail (k=1): moving p99 <= FFX | 0.2570 | <= 0.1110 (FFX) | watch: FAIL |
| detail: FLIP < FFX | 0.0194 | < 0.0545 (FFX) | watch: PASS |

### G2-knot-orbit / visibility

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0025 · 0.0436 · 0.0667 | 0.0015 · 0.0341 · 0.0614 | 0.0062 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 16.337 | 0.0968 · 0.1344 · 0.2670 | 0.1035 · 0.1460 · 0.2907 | 0.0968 · 0.1386 · 0.2740 | 0.0996 | 0.510/10.0% · 0.512/18.3% · 0.512/77.0% | – | 0.1062 | 16.06 | start never | start never (251.5) | -6.84 | 0.000 | 0.00 |
| accumulate-32 | 2.566 | 0.0043 · 0.0334 · 0.0605 | 0.0126 · 0.0236 · 0.0388 | 0.0040 · 0.0061 · 0.0123 | 0.0172 | 0.021/0.3% · 0.029/0.6% · 0.041/2.1% | – | 0.0399 | 26.02 | start 5 | start never (45.5) | +0.94 | – | – |
| plain SVGF (pinned), shadows | 0.962 | 0.0018 · 0.0330 · 0.0420 | 0.0033 · 0.0368 · 0.0669 | 0.0011 · 0.0261 · 0.0519 | 0.0088 | 0.004/0.0% · 0.138/2.0% · 0.257/5.5% | – | 0.0194 | 33.61 | start 0 | start 0 (0.1) | +0.16 | 1.529 | 3.00 |
| ours (package defaults) | 0.962 | 0.0018 · 0.0330 · 0.0420 | 0.0033 · 0.0368 · 0.0669 | 0.0011 · 0.0261 · 0.0519 | 0.0088 | 0.004/0.0% · 0.138/2.0% · 0.257/5.5% | – | 0.0194 | 33.61 | start 0 | start 0 (0.1) | +0.16 | – | – |
| FFX (MIT port) | 2.175 | 0.0018 · 0.0352 · 0.0577 | 0.0034 · 0.0265 · 0.0359 | 0.0010 · 0.0130 · 0.0241 | 0.0090 | 0.004/0.0% · 0.055/1.2% · 0.111/2.8% | – | 0.0545 | 26.34 | start never | start never (48.1) | +0.22 | 1.426 | 3.10 |
| native nrd-sigma | 2.635 | 0.0161 · 0.0782 · 0.1621 | 0.0156 · 0.0805 · 0.1761 | 0.0160 · 0.0764 · 0.1646 | 0.0138 | 0.006/0.2% · 0.420/5.9% · 0.512/27.0% | – | 0.0495 | 24.93 | start never | start never (64.9) | +1.11 | 1.115 † | 1.41 † |

![G2-knot-orbit visibility: raw | accumulate | ours | pkg | ffx | reference](crops/G2-knot-orbit-visibility.png)
_crop strip, frame 24: raw | accumulate | ours | pkg | ffx | reference_

## corner-orbit: Corner scene, slow orbit

960x540, 40 frames, reference 1024 spp, moving camera, events: start@0. _kept capture three-orbit (the corner scene); native imported_

### corner-orbit / diffuse

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0029 · 0.0117 · 0.0713 | 0.0028 · 0.0093 · 0.0658 | 0.0031 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 53.770 | 0.0941 · 0.1060 · 0.1164 | 0.0981 · 0.1031 · 0.1274 | 0.0941 · 0.1063 · 0.1296 | 0.0915 | 0.273/66.9% · 0.306/67.8% · 0.343/57.5% | – | 0.4461 | 16.88 | start never | start never (538.8) | -18.95 | 0.000 | 0.00 |
| accumulate-32 | 4.581 | 0.0055 · 0.0102 · 0.0639 | 0.0144 · 0.0152 · 0.0193 | 0.0048 · 0.0050 · 0.0062 | 0.0179 | 0.019/0.1% · 0.019/0.1% · 0.021/0.0% | – | 0.0960 | 28.54 | start 20 | start never (77.4) | -0.34 | – | – |
| plain SVGF (pinned), shadows | 1.484 | 0.0028 · 0.0095 · 0.0557 | 0.0015 · 0.0119 · 0.0495 | 0.0006 · 0.0078 · 0.0406 | 0.0024 | 0.002/0.0% · 0.032/0.4% · 0.146/6.5% | – | 0.0373 | 39.88 | start 0 | start 3 (1.0) | -0.26 | 4.348 | 6.30 |
| ours (package defaults) | 1.410 | 0.0028 · 0.0086 · 0.0599 | 0.0009 · 0.0064 · 0.0291 | 0.0002 · 0.0036 · 0.0211 | 0.0015 | 0.001/0.0% · 0.015/0.1% · 0.097/1.2% | – | 0.0369 | 39.81 | start 0 | start 1 (1.3) | -0.17 | – | – |
| native nrd-reblur | 2.071 | 0.0044 · 0.0232 · 0.0669 | 0.0036 · 0.0224 · 0.0377 | 0.0035 · 0.0215 · 0.0303 | 0.0050 | 0.017/0.1% · 0.107/6.9% · 0.115/12.0% | – | 0.0780 | 32.93 | start never | start never (51.0) | -2.41 | 5.664 † | 5.85 † |
| native nrd-relax | 1.464 | 0.0031 · 0.0095 · 0.0635 | 0.0015 · 0.0060 · 0.0230 | 0.0013 · 0.0047 · 0.0177 | 0.0019 | 0.006/0.0% · 0.020/0.1% · 0.068/1.8% | – | 0.0563 | 37.59 | start 0 | start never (13.3) | -1.22 | 5.664 † | 5.85 † |

![corner-orbit diffuse: raw | accumulate | ours | pkg | reference](crops/corner-orbit-diffuse.png)
_crop strip, frame 24: raw | accumulate | ours | pkg | reference_

### corner-orbit / specular

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0031 · 0.0092 · 0.0450 | 0.0007 · 0.0059 · 0.0389 | 0.0029 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 10.770 | 0.0119 · 0.0188 · 0.0740 | 0.0124 · 0.0209 · 0.0864 | 0.0119 · 0.0196 · 0.0828 | 0.0133 | 0.055/3.6% · 0.089/4.6% · 0.299/30.7% | – | 0.1378 | 34.79 | start never | start never (111.5) | -2.31 | 0.000 | 0.00 |
| accumulate-32 | 2.109 | 0.0009 · 0.0058 · 0.0374 | 0.0019 · 0.0042 · 0.0155 | 0.0005 · 0.0009 · 0.0042 | 0.0022 | 0.003/0.0% · 0.004/0.0% · 0.017/0.0% | – | 0.0708 | 39.31 | start never | start never (48.6) | +1.33 | – | – |
| plain SVGF (pinned), shadows | 1.168 | 0.0007 · 0.0048 · 0.0336 | 0.0019 · 0.0081 · 0.0325 | 0.0004 · 0.0055 · 0.0266 | 0.0023 | 0.001/0.0% · 0.025/0.1% · 0.130/3.1% | – | 0.0407 | 44.34 | start 0 | start 38 (10.4) | +0.83 | 6.155 | 7.70 |
| ours (package defaults) | 1.143 | 0.0007 · 0.0051 · 0.0344 | 0.0022 · 0.0087 · 0.0387 | 0.0004 · 0.0058 · 0.0294 | 0.0024 | 0.002/0.0% · 0.026/0.2% · 0.137/4.7% | – | 0.0386 | 45.29 | start 0 | start 30 (5.4) | +0.72 | – | – |
| FFX (MIT port) | 2.617 | 0.0020 · 0.0049 · 0.0341 | 0.0028 · 0.0053 · 0.0198 | 0.0019 · 0.0037 · 0.0141 | 0.0035 | 0.009/0.0% · 0.016/0.0% · 0.057/0.7% | – | 0.0708 | 39.11 | start never | start never (52.0) | +0.73 | 4.897 | 6.20 |
| native nrd-reblur | 1.479 | 0.0008 · 0.0075 · 0.0441 | 0.0018 · 0.0090 · 0.0401 | 0.0005 · 0.0071 · 0.0309 | 0.0020 | 0.002/0.0% · 0.031/0.5% · 0.145/7.9% | – | 0.0625 | 39.91 | start 0 | start never (44.0) | +0.23 | 5.664 † | 5.85 † |
| native nrd-relax | 1.292 | 0.0007 · 0.0047 · 0.0348 | 0.0021 · 0.0057 · 0.0235 | 0.0004 · 0.0033 · 0.0126 | 0.0017 | 0.001/0.0% · 0.015/0.0% · 0.053/0.4% | – | 0.0583 | 41.41 | start 0 | start never (30.7) | +0.21 | 5.664 † | 5.85 † |

![corner-orbit specular: raw | accumulate | ours | pkg | ffx | reference](crops/corner-orbit-specular.png)
_crop strip, frame 24: raw | accumulate | ours | pkg | ffx | reference_

### corner-orbit / visibility

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0028 · 0.0436 · 0.0688 | 0.0020 · 0.0340 · 0.0635 | 0.0063 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 16.367 | 0.0972 · 0.1351 · 0.2679 | 0.1040 · 0.1467 · 0.2912 | 0.0972 · 0.1393 · 0.2754 | 0.0992 | 0.512/10.0% · 0.512/18.3% · 0.512/76.6% | – | 0.1063 | 16.05 | start never | start never (252.5) | -6.86 | 0.000 | 0.00 |
| accumulate-32 | 2.597 | 0.0045 · 0.0334 · 0.0625 | 0.0127 · 0.0236 · 0.0389 | 0.0040 · 0.0061 · 0.0124 | 0.0172 | 0.021/0.2% · 0.029/0.5% · 0.041/1.9% | – | 0.0398 | 26.03 | start 5 | start never (45.6) | +0.92 | – | – |
| plain SVGF (pinned), shadows | 1.008 | 0.0022 · 0.0329 · 0.0434 | 0.0033 · 0.0368 · 0.0686 | 0.0011 · 0.0261 · 0.0535 | 0.0089 | 0.004/0.0% · 0.138/2.0% · 0.265/5.8% | – | 0.0196 | 33.61 | start 0 | start 0 (0.1) | +0.14 | 1.529 | 3.00 |
| ours (package defaults) | 1.008 | 0.0022 · 0.0329 · 0.0434 | 0.0033 · 0.0368 · 0.0686 | 0.0011 · 0.0261 · 0.0535 | 0.0089 | 0.004/0.0% · 0.138/2.0% · 0.265/5.8% | – | 0.0196 | 33.61 | start 0 | start 0 (0.1) | +0.14 | – | – |
| FFX (MIT port) | 2.226 | 0.0022 · 0.0351 · 0.0597 | 0.0034 · 0.0265 · 0.0369 | 0.0010 · 0.0130 · 0.0249 | 0.0090 | 0.004/0.0% · 0.056/1.2% · 0.116/2.9% | – | 0.0551 | 26.32 | start never | start never (48.5) | +0.18 | 1.426 | 3.10 |
| native nrd-sigma | 2.676 | 0.0161 · 0.0783 · 0.1678 | 0.0156 · 0.0806 · 0.1814 | 0.0160 · 0.0765 · 0.1703 | 0.0138 | 0.006/0.2% · 0.420/5.8% · 0.512/28.6% | – | 0.0493 | 24.93 | start never | start never (65.2) | +1.08 | 1.115 † | 1.41 † |

![corner-orbit visibility: raw | accumulate | ours | pkg | ffx | reference](crops/corner-orbit-visibility.png)
_crop strip, frame 24: raw | accumulate | ours | pkg | ffx | reference_

### corner-orbit / ao

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0037 · 0.0218 · 0.1080 | 0.0035 · 0.0177 · 0.0983 | 0.0065 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 49.799 | 0.1452 · 0.2148 · 0.2556 | 0.1523 · 0.2121 · 0.2727 | 0.1452 · 0.2155 · 0.2732 | 0.1725 | 0.411/79.2% · 0.512/83.7% · 0.512/79.4% | – | 0.4222 | 12.52 | start never | start never (395.6) | -4.46 | 0.000 | 0.00 |
| accumulate-32 | 4.035 | 0.0072 · 0.0195 · 0.0955 | 0.0190 · 0.0270 · 0.0347 | 0.0063 · 0.0094 · 0.0115 | 0.0316 | 0.022/0.1% · 0.032/0.7% · 0.038/0.7% | – | 0.0778 | 24.44 | start 14 | start never (46.2) | -0.42 | – | – |
| plain SVGF (pinned), shadows | 1.420 | 0.0039 · 0.0211 · 0.1077 | 0.0036 · 0.0203 · 0.0781 | 0.0017 · 0.0131 · 0.0573 | 0.0063 | 0.006/0.0% · 0.053/1.7% · 0.228/14.8% | – | 0.0318 | 33.42 | start 0 | start 1 (0.2) | -0.12 | 3.422 | 5.00 |
| ours (package defaults) | 1.276 | 0.0036 · 0.0197 · 0.1082 | 0.0022 · 0.0155 · 0.0550 | 0.0008 · 0.0091 · 0.0365 | 0.0058 | 0.003/0.0% · 0.040/0.7% · 0.149/6.4% | – | 0.0322 | 33.33 | start 0 | start 1 (0.5) | -0.26 | – | – |
| native nrd-reblur-occlusion | 4.158 | 0.0210 · 0.0622 · 0.1235 | 0.0212 · 0.0604 · 0.0966 | 0.0207 · 0.0598 · 0.0755 | 0.0199 | 0.105/5.3% · 0.285/15.3% · 0.320/19.2% | – | 0.1266 | 23.01 | start never | start never (89.3) | +2.38 | 5.664 † | 5.85 † |

![corner-orbit ao: raw | accumulate | ours | pkg | reference](crops/corner-orbit-ao.png)
_crop strip, frame 24: raw | accumulate | ours | pkg | reference_

## corner-pan: Corner scene, pan

960x540, 32 frames, reference 1024 spp, moving camera, events: start@0. _kept capture three-pan (the corner scene); native imported_

### corner-pan / diffuse

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0029 · 0.0125 · 0.0877 | 0.0028 · 0.0096 · 0.0714 | 0.0031 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 51.539 | 0.0934 · 0.0999 · 0.1152 | 0.0949 · 0.1044 · 0.1434 | 0.0934 · 0.1002 · 0.1306 | 0.0865 | 0.269/67.3% · 0.291/66.9% · 0.347/57.3% | – | 0.4394 | 17.09 | start never | start never (455.1) | -18.33 | 0.000 | 0.00 |
| accumulate-32 | 7.579 | 0.0065 · 0.0108 · 0.0694 | 0.0182 · 0.0178 · 0.0249 | 0.0058 · 0.0054 · 0.0068 | 0.0206 | 0.023/0.2% · 0.020/0.1% · 0.023/0.1% | – | 0.1264 | 26.48 | start never | start never (114.0) | -0.92 | – | – |
| plain SVGF (pinned), shadows | 1.606 | 0.0028 · 0.0102 · 0.0608 | 0.0016 · 0.0137 · 0.0730 | 0.0006 · 0.0081 · 0.0513 | 0.0018 | 0.002/0.0% · 0.034/0.5% · 0.191/10.4% | – | 0.0370 | 40.26 | start 0 | start 4 (1.7) | -0.30 | 4.348 | 6.30 |
| ours (package defaults) | 1.550 | 0.0028 · 0.0087 · 0.0575 | 0.0010 · 0.0078 · 0.0465 | 0.0002 · 0.0037 · 0.0301 | 0.0012 | 0.001/0.0% · 0.015/0.0% · 0.124/2.0% | – | 0.0364 | 40.59 | start 0 | start 1 (0.7) | -0.23 | – | – |
| native nrd-reblur | 2.598 | 0.0049 · 0.0322 · 0.0774 | 0.0047 · 0.0356 · 0.0702 | 0.0040 · 0.0312 · 0.0631 | 0.0053 | 0.013/0.1% · 0.141/12.0% · 0.193/26.5% | – | 0.0714 | 33.18 | start 20 | start never (44.1) | -1.42 | 5.664 † | 5.85 † |
| native nrd-relax | 1.728 | 0.0035 · 0.0104 · 0.0608 | 0.0022 · 0.0084 · 0.0437 | 0.0021 · 0.0067 · 0.0344 | 0.0031 | 0.007/0.0% · 0.027/0.4% · 0.134/5.2% | – | 0.0510 | 38.73 | start 0 | start never (8.2) | -0.65 | 5.664 † | 5.85 † |

![corner-pan diffuse: raw | accumulate | ours | pkg | reference](crops/corner-pan-diffuse.png)
_crop strip, frame 19: raw | accumulate | ours | pkg | reference_

### corner-pan / specular

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0056 · 0.0149 · 0.0424 | 0.0009 · 0.0052 · 0.0205 | 0.0023 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 10.679 | 0.0115 · 0.0132 · 0.0344 | 0.0132 · 0.0209 · 0.0517 | 0.0115 · 0.0141 · 0.0399 | 0.0090 | 0.053/3.9% · 0.065/3.4% · 0.150/15.2% | – | 0.1338 | 35.87 | start never | start never (102.9) | -1.99 | 0.000 | 0.00 |
| accumulate-32 | 3.298 | 0.0010 · 0.0050 · 0.0197 | 0.0026 · 0.0046 · 0.0104 | 0.0006 · 0.0007 · 0.0020 | 0.0017 | 0.003/0.0% · 0.004/0.0% · 0.009/0.0% | – | 0.0800 | 37.22 | start never | start never (77.6) | +0.95 | – | – |
| plain SVGF (pinned), shadows | 1.339 | 0.0009 · 0.0046 · 0.0192 | 0.0042 · 0.0141 · 0.0339 | 0.0006 · 0.0057 · 0.0182 | 0.0017 | 0.002/0.0% · 0.026/0.2% · 0.093/1.6% | – | 0.0399 | 46.11 | start 0 | start never (9.5) | +0.69 | 6.155 | 7.70 |
| ours (package defaults) | 1.248 | 0.0009 · 0.0047 · 0.0188 | 0.0045 · 0.0146 · 0.0387 | 0.0007 · 0.0059 · 0.0199 | 0.0019 | 0.003/0.0% · 0.026/0.2% · 0.096/1.7% | – | 0.0361 | 47.54 | start 0 | start 18 (3.2) | +0.57 | – | – |
| FFX (MIT port) | 3.452 | 0.0021 · 0.0043 · 0.0196 | 0.0046 · 0.0113 · 0.0300 | 0.0019 · 0.0034 · 0.0106 | 0.0022 | 0.009/0.0% · 0.016/0.0% · 0.039/0.9% | – | 0.0695 | 40.85 | start never | start never (44.1) | +0.59 | 4.897 | 6.20 |
| native nrd-reblur | 2.040 | 0.0017 · 0.0055 · 0.0215 | 0.0048 · 0.0144 · 0.0363 | 0.0016 · 0.0053 · 0.0149 | 0.0023 | 0.008/0.0% · 0.023/0.2% · 0.065/1.8% | – | 0.0596 | 41.65 | start 0 | start never (37.3) | +1.28 | 5.664 † | 5.85 † |
| native nrd-relax | 1.650 | 0.0009 · 0.0039 · 0.0191 | 0.0039 · 0.0121 · 0.0297 | 0.0006 · 0.0036 · 0.0078 | 0.0014 | 0.002/0.0% · 0.017/0.0% · 0.030/0.2% | – | 0.0566 | 42.67 | start 0 | start never (29.5) | +0.23 | 5.664 † | 5.85 † |

![corner-pan specular: raw | accumulate | ours | pkg | ffx | reference](crops/corner-pan-specular.png)
_crop strip, frame 19: raw | accumulate | ours | pkg | ffx | reference_

### corner-pan / visibility

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0026 · 0.0422 · 0.0663 | 0.0018 · 0.0312 · 0.0601 | 0.0048 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 14.565 | 0.0913 · 0.1273 · 0.2723 | 0.0949 · 0.1394 · 0.2879 | 0.0913 · 0.1310 · 0.2786 | 0.0573 | 0.500/8.5% · 0.512/17.3% · 0.512/76.3% | – | 0.0867 | 16.79 | start never | start never (195.9) | -5.16 | 0.000 | 0.00 |
| accumulate-32 | 3.087 | 0.0049 · 0.0306 · 0.0591 | 0.0153 · 0.0271 · 0.0463 | 0.0045 · 0.0067 · 0.0139 | 0.0116 | 0.025/0.4% · 0.033/0.8% · 0.044/2.7% | – | 0.0344 | 25.75 | start 7 | start never (40.6) | +0.51 | – | – |
| plain SVGF (pinned), shadows | 1.257 | 0.0020 · 0.0305 · 0.0473 | 0.0032 · 0.0340 · 0.0644 | 0.0010 · 0.0217 · 0.0524 | 0.0058 | 0.004/0.0% · 0.106/2.0% · 0.221/9.4% | – | 0.0166 | 33.88 | start 0 | start 1 (0.3) | +0.17 | 1.529 | 3.00 |
| ours (package defaults) | 1.257 | 0.0020 · 0.0305 · 0.0473 | 0.0032 · 0.0340 · 0.0644 | 0.0010 · 0.0217 · 0.0524 | 0.0058 | 0.004/0.0% · 0.106/2.0% · 0.221/9.4% | – | 0.0166 | 33.88 | start 0 | start 1 (0.3) | +0.17 | – | – |
| FFX (MIT port) | 3.066 | 0.0022 · 0.0336 · 0.0549 | 0.0039 · 0.0309 · 0.0482 | 0.0013 · 0.0165 · 0.0330 | 0.0057 | 0.004/0.0% · 0.070/1.3% · 0.152/4.0% | – | 0.0408 | 27.86 | start 18 | start never (31.8) | -0.10 | 1.426 | 3.10 |
| native nrd-sigma | 3.203 | 0.0079 · 0.0781 · 0.1786 | 0.0097 · 0.0927 · 0.1972 | 0.0077 · 0.0774 · 0.1816 | 0.0082 | 0.025/0.5% · 0.437/7.6% · 0.512/36.5% | – | 0.0403 | 25.79 | start never | start never (49.1) | +0.92 | 1.115 † | 1.41 † |

![corner-pan visibility: raw | accumulate | ours | pkg | ffx | reference](crops/corner-pan-visibility.png)
_crop strip, frame 19: raw | accumulate | ours | pkg | ffx | reference_

### corner-pan / ao

| row | CALM display error step ↓ | error boil (smooth · dense · moving) | boil k=8 (smooth · dense · moving) | boil k=1 (smooth · dense · moving) | disoccluded k=1 | tail p99 / pop % at k=1 (smooth · dense · moving) | still σ k=1 / k=8 / all frames | FLIP ↓ | PSNR dB ↑ | LAG visible, frames ↓ | lag to the common bar, frames (excess) ↓ | bias (8-bit levels) | GPU ms 1080p | wall ms 1080p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| reference floor (its own noise) | 0 | 0 · 0 · 0 | 0.0036 · 0.0229 · 0.0869 | 0.0035 · 0.0167 · 0.0813 | 0.0048 |  | – | 0 | ∞ | – | – | 0 | – | – |
| raw 1-ray input | 47.968 | 0.1468 · 0.2092 · 0.2337 | 0.1490 · 0.2077 · 0.2616 | 0.1468 · 0.2098 · 0.2475 | 0.1518 | 0.410/80.1% · 0.512/83.4% · 0.512/79.1% | – | 0.4135 | 12.74 | start never | start never (358.2) | -4.14 | 0.000 | 0.00 |
| accumulate-32 | 6.605 | 0.0083 · 0.0193 · 0.0785 | 0.0236 · 0.0329 · 0.0418 | 0.0075 · 0.0108 · 0.0120 | 0.0314 | 0.025/0.2% · 0.036/1.1% · 0.039/0.7% | – | 0.0995 | 22.72 | start never | start never (76.6) | -0.42 | – | – |
| plain SVGF (pinned), shadows | 1.551 | 0.0039 · 0.0203 · 0.0927 | 0.0039 · 0.0237 · 0.0854 | 0.0017 · 0.0137 · 0.0583 | 0.0048 | 0.006/0.0% · 0.056/1.6% · 0.241/16.1% | – | 0.0308 | 33.55 | start 0 | start 15 (3.5) | -0.11 | 3.422 | 5.00 |
| ours (package defaults) | 1.440 | 0.0036 · 0.0186 · 0.0887 | 0.0025 · 0.0185 · 0.0658 | 0.0008 · 0.0092 · 0.0397 | 0.0046 | 0.003/0.0% · 0.039/0.6% · 0.150/6.4% | – | 0.0308 | 33.68 | start 0 | start 13 (3.0) | -0.21 | – | – |
| native nrd-reblur-occlusion | 7.085 | 0.0271 · 0.0912 · 0.1325 | 0.0262 · 0.0966 · 0.1309 | 0.0269 · 0.0900 · 0.1132 | 0.0426 | 0.116/10.7% · 0.360/31.9% · 0.444/29.4% | – | 0.1461 | 21.74 | start never | start never (105.9) | +3.55 | 5.664 † | 5.85 † |

![corner-pan ao: raw | accumulate | ours | pkg | reference](crops/corner-pan-ao.png)
_crop strip, frame 19: raw | accumulate | ours | pkg | reference_

## Notes

- Boil: RMS of the second temporal difference x_t − 2x_(t−1) + x_(t−2) along the reprojected history, / √6, on tonemapped values (Reinhard per channel for rgb, clamp for visibility / AO). **Stride k**: x_t − 2·x_(t−k) + x_(t−2k) with the reprojection chained over every hop (each hop must be valid; the valid fraction is in the JSON, `validFrac`), bilinear sample at the end; k = 8 is the headline calm, k = 1 the frame-to-frame boil (a temporal filter correlates neighbouring frames, so k = 1 can rank a slowly rippling filter as calm). Still σ: RMS of (x_t − x_(t−k)) / √2 on static pixels at k = 1 and 8, and σ over all settled frames. Regions (per pixel and frame, ≥ 8 frames after a reset): **moving** = the reference changed by > 0.05 along its history within 4 frames; **disoccluded** = history age 2..6 frames; **dense geometry** = static pixels within 1 px of a crease (normal > 10° off a neighbour within 2 px) or silhouette (view-z jump > 2 %); **static (smooth)** = the rest. Boil is shown absolute; the reference row is its own boil in the same pixels, context only (the 1024–2048-spp references boil more than most denoisers, so a ratio to it means nothing). Read calm together with FLIP: a filter can buy calm by smearing detail.
- The calm and lag gates use the two numbers that held on blind pairs they were not found on (pmndrs/denoiser#41, 2026-12-16): display error step 8 of 10, visible lag 10 of 10. Both allow ties (10 %; 8 frames), and a tie passes. Gates marked **watch** are shown but decide nothing: error boil and excess 7 of 10, FLIP 11 of 20 over two sets, the rest lower or never tested.
- Tail numbers (next to the mean boil): p99 of the per-pixel boil and the pop fraction (pixels whose boil exceeds the reference's own at that pixel by 0.03), per region; the means can be level while the tail differs. Motion compensation samples the reprojected history bilinearly (two hops, valid taps only), not the nearest tap.
- Native rows are **imported** from `docs/research/rt-denoiser/native/results/*/score-captures.json` (default settings, RTX 3060 Laptop): FLIP, PSNR and lag (from per-frame PSNR) are comparable; boil regions, σ and bias need the native outputs (set `RT_NATIVE_OUTPUTS`). † = timed on the Windows RTX, not this GPU.
- Cost is timed under steady load, so rows of one run compare. The clock is not locked: compare runs only at the same GPU clock (printed with the table). The 0.6 ms shadow target is for the M5 Pro; on another GPU it is a watch row.
- Cost "GPU ms" for `ours diffuse+specular` is the joint dispatch; the same figure is shown on both signals.
