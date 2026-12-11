### pt Sponza lamps, still — diffuse

960x540, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.855 | 10.6 | n/a | 0.2066 | 0 | -134.87 | - |
| accumulate-32 | 0.678 | 13.5 | n/a | 0.0384 | 30 | -59.04 | - |
| SVGF (paper, pinned) | 0.294 | 23.1 | n/a | 0.0126 | 8 | -8.40 | 0.91 |
| A-SVGF, defaults before phase 3 | 0.295 | 23.1 | n/a | 0.0133 | 7 | -9.51 | 4.53 |
| recurrent | 0.325 | 23.0 | n/a | 0.0083 | 6 | -18.12 | 2.81 |
| AMD GI-1.0 (port) diffuse | 0.506 | 18.1 | n/a | 0.0641 | 0 | -45.95 | 0.77 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.280 | 24.1 | n/a | 0.0079 | 10 | -7.22 | 4.32 |
| ours, final defaults (2026-11-29) | 0.285 | 23.9 | n/a | 0.0095 | 8 | -8.54 | 2.15 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":233609,"moving":0,"disocc":0,"dense":282389}.

### pt-sponza-lamps-still: beauty (remodulated, incl. emission) — diffuse

960x540, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.768 | 13.3 | n/a | 0.1829 | 0 | -101.49 | - |
| accumulate-32 | 0.631 | 16.1 | n/a | 0.0334 | 31 | -41.45 | - |
| SVGF (paper, pinned) | 0.276 | 26.1 | n/a | 0.0082 | 7 | -7.72 | 0.91 |
| A-SVGF, defaults before phase 3 | 0.275 | 26.2 | n/a | 0.0080 | 8 | -8.44 | 4.53 |
| recurrent | 0.301 | 26.2 | n/a | 0.0054 | 6 | -16.13 | 2.81 |
| AMD GI-1.0 (port) diffuse | 0.475 | 20.8 | n/a | 0.0575 | 0 | -39.71 | 0.77 |
| OIDN 2 (fast, async) | 0.292 | 26.9 | n/a | 0.0285 | 0 | -2.84 | 39.10 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.260 | 27.3 | n/a | 0.0047 | 9 | -6.88 | 4.32 |
| ours, final defaults (2026-11-29) | 0.265 | 27.1 | n/a | 0.0055 | 8 | -7.97 | 2.15 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":233609,"moving":0,"disocc":0,"dense":282389}.

### pt Sponza lamps, orbit — diffuse

960x540, 48 frames scored, reference 64 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.694 | 10.5 | 0.1401 | 0.1253 | 0 | -93.06 | - |
| accumulate-32 | 0.568 | 14.3 | 0.0259 | 0.0198 | 12 | 15.46 | - |
| SVGF (paper, pinned) | 0.569 | 16.4 | 0.0343 | 0.0099 | 2 | 29.98 | 0.83 |
| A-SVGF, defaults before phase 3 | 0.566 | 16.4 | 0.0370 | 0.0114 | 1 | 28.25 | 1.05 |
| recurrent | 0.559 | 16.6 | 0.0111 | 0.0069 | 1 | 21.44 | 0.93 |
| AMD GI-1.0 (port) diffuse | 0.530 | 15.7 | 0.0540 | 0.0415 | 1 | -5.98 | 0.64 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving 0.1846, still 0.1209. Pixels per frame: {"static":100079,"moving":279111,"disocc":36965,"dense":86560}.

### pt-sponza-lamps-orbit: beauty (remodulated, incl. emission) — diffuse

960x540, 48 frames scored, reference 64 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.609 | 12.9 | 0.1374 | 0.0924 | 0 | -73.28 | - |
| accumulate-32 | 0.525 | 16.9 | 0.0237 | 0.0190 | 13 | 8.25 | - |
| SVGF (paper, pinned) | 0.522 | 19.2 | 0.0283 | 0.0063 | 2 | 17.71 | 0.83 |
| A-SVGF, defaults before phase 3 | 0.518 | 19.3 | 0.0294 | 0.0069 | 0 | 16.40 | 1.05 |
| recurrent | 0.506 | 19.4 | 0.0074 | 0.0041 | 1 | 10.17 | 0.93 |
| AMD GI-1.0 (port) diffuse | 0.483 | 18.2 | 0.0465 | 0.0354 | 1 | -11.77 | 0.64 |
| OIDN 2 (fast, async) | 0.551 | 19.4 | 0.0425 | 0.0211 | 0 | 18.47 | 158.90 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving 0.1466, still 0.0944. Pixels per frame: {"static":117799,"moving":239954,"disocc":36965,"dense":107997}.

### pt Sponza lamps, lamps off at frame 24 — diffuse

960x540, 48 frames scored, reference 2048 spp, events: start@0, light@24.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.478 | 13.6 | 0.1064 | 0.1387 | 0 | -53.89 | - |
| accumulate-32 | 0.660 | 12.3 | 0.0130 | 0.0323 | 15 | 18.86 | - |
| SVGF (paper, pinned) | 0.312 | 20.5 | 0.0142 | 0.0085 | 20 | 23.69 | 5.04 |
| A-SVGF, defaults before phase 3 | 0.159 | 25.8 | 0.1413 | 0.0092 | 10 | -3.94 | 1.03 |
| recurrent | 0.276 | 21.5 | 0.0137 | 0.0058 | 20 | 12.00 | 0.96 |
| AMD GI-1.0 (port) diffuse | 0.437 | 19.0 | 0.0329 | 0.0400 | 20 | 15.40 | 0.71 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.163 | 26.5 | 0.1132 | 0.0055 | 19 | -0.70 | 6.43 |
| ours, final defaults (2026-11-29) | 0.154 | 26.5 | 0.1407 | 0.0066 | 10 | -3.59 | 3.13 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving 0.1481, still 0.0006. Pixels per frame: {"static":211831,"moving":46786,"disocc":0,"dense":257381}.

### pt-sponza-lamps-switch: beauty (remodulated, incl. emission) — diffuse

960x540, 48 frames scored, reference 2048 spp, events: start@0, light@24.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.413 | 16.3 | 0.0961 | 0.1214 | 0 | -40.23 | - |
| accumulate-32 | 0.587 | 15.0 | 0.0113 | 0.0281 | 16 | 16.80 | - |
| SVGF (paper, pinned) | 0.252 | 24.1 | 0.0119 | 0.0055 | 20 | 14.60 | 5.04 |
| A-SVGF, defaults before phase 3 | 0.145 | 28.9 | 0.1093 | 0.0057 | 10 | -3.56 | 1.03 |
| recurrent | 0.227 | 25.1 | 0.0115 | 0.0039 | 20 | 6.00 | 0.96 |
| AMD GI-1.0 (port) diffuse | 0.360 | 22.4 | 0.0297 | 0.0364 | 20 | 6.54 | 0.71 |
| OIDN 2 (fast, async) | 0.151 | 29.9 | 0.1108 | 0.0188 | 0 | -1.10 | 112.60 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.145 | 29.7 | 0.0957 | 0.0034 | 19 | -1.81 | 6.43 |
| ours, final defaults (2026-11-29) | 0.140 | 29.7 | 0.1085 | 0.0040 | 10 | -3.41 | 3.13 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving 0.1128, still 0.0010. Pixels per frame: {"static":213641,"moving":42390,"disocc":0,"dense":259968}.

### pt Sponza glossy, still — diffuse

960x540, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.328 | 16.0 | n/a | 0.1516 | 0 | -39.26 | - |
| accumulate-32 | 0.218 | 23.0 | n/a | 0.0141 | 33 | -6.53 | - |
| SVGF (paper, pinned) | 0.105 | 29.6 | n/a | 0.0028 | 5 | -1.08 | 7.59 |
| A-SVGF, defaults before phase 3 | 0.104 | 29.7 | n/a | 0.0022 | 5 | -0.92 | 10.21 |
| recurrent | 0.105 | 28.4 | n/a | 0.0016 | 5 | -1.28 | 5.58 |
| AMD GI-1.0 (port) diffuse | 0.175 | 26.7 | n/a | 0.0288 | 0 | -11.68 | 4.08 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.099 | 30.2 | n/a | 0.0012 | 6 | -0.65 | 5.75 |
| ours, final defaults (2026-11-29) | 0.100 | 30.1 | n/a | 0.0013 | 5 | -0.79 | 3.26 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":234992,"moving":0,"disocc":0,"dense":281006}.

### pt Sponza glossy, still — specular

960x540, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.070 | 28.4 | n/a | 0.0601 | 0 | -4.43 | - |
| accumulate-32 | 0.066 | 33.7 | n/a | 0.0055 | 33 | -0.62 | - |
| SVGF (paper, pinned) | 0.029 | 45.4 | n/a | 0.0018 | 6 | -0.53 | 7.59 |
| A-SVGF, defaults before phase 3 | 0.031 | 44.1 | n/a | 0.0023 | 2 | -0.65 | 10.21 |
| recurrent | 0.047 | 40.3 | n/a | 0.0055 | 1 | -3.21 | 5.81 |
| FFX reflections | 0.060 | 32.2 | n/a | 0.0003 | 0 | -5.60 | 6.13 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.031 | 44.3 | n/a | 0.0021 | 3 | -0.64 | 5.75 |
| ours, final defaults (2026-11-29) | 0.031 | 44.3 | n/a | 0.0021 | 3 | -0.64 | 3.26 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":234992,"moving":0,"disocc":0,"dense":281006}.

### pt-sponza-glossy-still: beauty (remodulated, incl. emission) — diffuse

960x540, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.326 | 18.0 | n/a | 0.1485 | 0 | -29.75 | - |
| accumulate-32 | 0.229 | 25.8 | n/a | 0.0108 | 33 | -3.81 | - |
| SVGF (paper, pinned) | 0.107 | 31.7 | n/a | 0.0025 | 4 | -1.19 | 7.59 |
| A-SVGF, defaults before phase 3 | 0.107 | 31.7 | n/a | 0.0024 | 4 | -1.14 | 10.21 |
| recurrent | 0.122 | 29.5 | n/a | 0.0046 | 5 | -3.21 | 11.40 |
| GI-1.0 diffuse + A-SVGF specular (A-SVGF: defaults before phase 3) | 0.164 | 29.7 | n/a | 0.0213 | 1 | -9.19 | 14.30 |
| A-SVGF diffuse + FFX reflections (A-SVGF: defaults before phase 3) | 0.132 | 29.7 | n/a | 0.0014 | 2 | -5.25 | 16.34 |
| OIDN 2 (fast, async) | 0.136 | 30.6 | n/a | 0.0148 | 0 | -0.93 | 38.70 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.104 | 32.0 | n/a | 0.0020 | 5 | -0.97 | 5.75 |
| ours, final defaults (2026-11-29) | 0.104 | 32.0 | n/a | 0.0020 | 5 | -1.07 | 3.26 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":234992,"moving":0,"disocc":0,"dense":281006}.

### pt Sponza glossy, orbit — diffuse

960x540, 48 frames scored, reference 64 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.330 | 15.8 | 0.1817 | 0.0914 | 0 | -39.44 | - |
| accumulate-32 | 0.201 | 24.2 | 0.0216 | 0.0063 | 30 | 1.31 | - |
| SVGF (paper, pinned) | 0.184 | 26.2 | 0.0345 | 0.0019 | 27 | 1.70 | 5.80 |
| A-SVGF, defaults before phase 3 | 0.184 | 26.3 | 0.0323 | 0.0018 | 28 | 1.84 | 10.40 |
| recurrent | 0.186 | 25.5 | 0.0086 | 0.0008 | 31 | 1.30 | 5.37 |
| AMD GI-1.0 (port) diffuse | 0.202 | 24.8 | 0.0507 | 0.0117 | 0 | -9.60 | 0.71 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving 0.0897, still 0.0167. Pixels per frame: {"static":202458,"moving":104693,"disocc":35093,"dense":161299}.

### pt Sponza glossy, orbit — specular

960x540, 48 frames scored, reference 64 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.068 | 25.8 | 0.1369 | 0.0295 | 34 | -3.94 | - |
| accumulate-32 | 0.067 | 30.0 | 0.0269 | 0.0033 | 35 | 0.02 | - |
| SVGF (paper, pinned) | 0.055 | 36.4 | 0.0267 | 0.0013 | 37 | -0.04 | 5.80 |
| A-SVGF, defaults before phase 3 | 0.055 | 36.6 | 0.0346 | 0.0017 | 36 | -0.23 | 10.40 |
| recurrent | 0.051 | 35.4 | 0.0471 | 0.0026 | 35 | -2.24 | 3.94 |
| FFX reflections | 0.061 | 28.4 | 0.0117 | 0.0004 | 35 | -4.80 | 0.53 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving 0.0740, still 0.0071. Pixels per frame: {"static":234755,"moving":11665,"disocc":35093,"dense":222031}.

### pt-sponza-glossy-orbit: beauty (remodulated, incl. emission) — diffuse

960x540, 48 frames scored, reference 64 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.326 | 17.6 | 0.1783 | 0.0880 | 25 | -29.84 | - |
| accumulate-32 | 0.216 | 25.6 | 0.0206 | 0.0057 | 33 | 0.71 | - |
| SVGF (paper, pinned) | 0.190 | 28.4 | 0.0325 | 0.0020 | 33 | 0.65 | 5.80 |
| A-SVGF, defaults before phase 3 | 0.189 | 28.5 | 0.0311 | 0.0021 | 34 | 0.61 | 10.40 |
| recurrent | 0.188 | 27.2 | 0.0174 | 0.0023 | 34 | -1.21 | 9.31 |
| GI-1.0 diffuse + A-SVGF specular (A-SVGF: defaults before phase 3) | 0.205 | 27.5 | 0.0454 | 0.0086 | 5 | -8.00 | 11.12 |
| A-SVGF diffuse + FFX reflections (A-SVGF: defaults before phase 3) | 0.195 | 26.3 | 0.0291 | 0.0015 | 34 | -3.22 | 10.93 |
| OIDN 2 (fast, async) | 0.206 | 28.4 | 0.0563 | 0.0068 | 32 | 0.33 | 136.00 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving 0.0754, still 0.0129. Pixels per frame: {"static":206788,"moving":85636,"disocc":35093,"dense":176026}.

### pt Cornell, still — diffuse

512x512, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.449 | 26.2 | n/a | 0.0976 | 0 | -8.27 | - |
| accumulate-32 | 0.158 | 36.6 | n/a | 0.0039 | 31 | -0.59 | - |
| SVGF (paper, pinned) | 0.050 | 50.6 | n/a | 0.0009 | 3 | -0.23 | 0.55 |
| A-SVGF, defaults before phase 3 | 0.049 | 50.8 | n/a | 0.0004 | 4 | -0.13 | 0.68 |
| recurrent | 0.049 | 48.3 | n/a | 0.0002 | 11 | -0.13 | 0.58 |
| AMD GI-1.0 (port) diffuse | 0.080 | 46.0 | n/a | 0.0057 | 13 | -1.49 | 0.35 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.049 | 50.7 | n/a | 0.0001 | 6 | -0.20 | 6.21 |
| ours, final defaults (2026-11-29) | 0.049 | 50.7 | n/a | 0.0001 | 6 | -0.20 | 2.58 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":221462,"moving":0,"disocc":0,"dense":22922}.

### pt-cornell-still: beauty (remodulated, incl. emission) — diffuse

512x512, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.371 | 29.1 | n/a | 0.0687 | 0 | -4.84 | - |
| accumulate-32 | 0.131 | 39.6 | n/a | 0.0026 | 31 | -0.39 | - |
| SVGF (paper, pinned) | 0.043 | 54.3 | n/a | 0.0005 | 4 | -0.26 | 0.55 |
| A-SVGF, defaults before phase 3 | 0.041 | 54.5 | n/a | 0.0003 | 5 | -0.20 | 0.68 |
| recurrent | 0.041 | 52.0 | n/a | 0.0001 | 9 | -0.22 | 0.58 |
| AMD GI-1.0 (port) diffuse | 0.065 | 49.1 | n/a | 0.0037 | 12 | -1.17 | 0.35 |
| OIDN 2 (fast, async) | 0.056 | 42.7 | n/a | 0.0029 | 0 | 0.11 | 29.60 |
| phase-3 defaults (superseded: diffuse antiLagRobust on) | 0.041 | 54.4 | n/a | 0.0001 | 6 | -0.24 | 6.21 |
| ours, final defaults (2026-11-29) | 0.041 | 54.4 | n/a | 0.0001 | 6 | -0.24 | 2.58 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":221462,"moving":0,"disocc":0,"dense":22922}.

### pt Cornell, orbit — diffuse

512x512, 48 frames scored, reference 256 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.449 | 26.1 | 0.0761 | 0.0673 | 0 | -8.39 | - |
| accumulate-32 | 0.107 | 38.5 | 0.0039 | 0.0032 | 20 | -0.18 | - |
| SVGF (paper, pinned) | 0.061 | 48.9 | 0.0229 | 0.0008 | 2 | -0.09 | 0.41 |
| A-SVGF, defaults before phase 3 | 0.061 | 48.8 | 0.0228 | 0.0005 | 2 | -0.02 | 0.56 |
| recurrent | 0.063 | 46.3 | 0.0021 | 0.0002 | 5 | -0.07 | 1.43 |
| AMD GI-1.0 (port) diffuse | 0.084 | 45.2 | 0.0229 | 0.0039 | 11 | -1.48 | 0.48 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving 0.0231, still 0.0025. Pixels per frame: {"static":237934,"moving":34,"disocc":160,"dense":21873}.

### pt-cornell-orbit: beauty (remodulated, incl. emission) — diffuse

512x512, 48 frames scored, reference 256 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.373 | 29.0 | 0.1895 | 0.0482 | 0 | -4.94 | - |
| accumulate-32 | 0.089 | 41.5 | 0.1733 | 0.0081 | 20 | -0.19 | - |
| SVGF (paper, pinned) | 0.051 | 52.8 | 0.1743 | 0.0078 | 2 | -0.19 | 0.41 |
| A-SVGF, defaults before phase 3 | 0.051 | 52.8 | 0.1742 | 0.0078 | 2 | -0.15 | 0.56 |
| recurrent | 0.052 | 49.8 | 0.1721 | 0.0078 | 4 | -0.22 | 1.43 |
| AMD GI-1.0 (port) diffuse | 0.070 | 48.4 | 0.1766 | 0.0083 | 11 | -1.18 | 0.48 |
| OIDN 2 (fast, async) | 0.062 | 42.4 | 0.1297 | 0.0066 | 0 | 0.10 | 49.10 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |
| OIDN 3 | not run | | | | | | |

Reference's own boil (the floor): moving 0.1830, still 0.0076. Pixels per frame: {"static":237952,"moving":16,"disocc":160,"dense":21874}.

### pt Classroom, still — diffuse

960x540, 48 frames scored, reference 2048 spp.

| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |
|---|---|---|---|---|---|---|---|
| raw (1 spp) | 0.625 | 15.2 | n/a | 0.2241 | 0 | -53.82 | - |
| accumulate-32 | 0.345 | 23.3 | n/a | 0.0152 | 33 | -7.38 | - |
| SVGF (paper, pinned) | 0.220 | 26.1 | n/a | 0.0042 | 2 | 2.33 | 11.76 |
| ours, final defaults (2026-11-29) | 0.219 | 26.1 | n/a | 0.0023 | 2 | 3.08 | 17.18 |
| recurrent | 0.241 | 23.9 | n/a | 0.0017 | 4 | 4.91 | 13.09 |
| AMD GI-1.0 (port) diffuse | 0.305 | 25.7 | n/a | 0.0313 | 1 | -13.50 | 8.78 |
| native NRD REBLUR | not run | | | | | | |
| native NRD RELAX | not run | | | | | | |

Reference's own boil (the floor): moving n/a, still 0.0000. Pixels per frame: {"static":271700,"moving":0,"disocc":0,"dense":244172}.

