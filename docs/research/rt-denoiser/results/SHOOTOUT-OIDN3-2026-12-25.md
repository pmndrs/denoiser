# Denoiser shoot-out with OIDN 3, 2026-12-25

The OIDN 3 alpha (our WebGPU port, [docs/specs/oidn3.md](../../../specs/oidn3.md)) on the path-traced captures of the
[2026-11-29 shoot-out](SHOOTOUT-2026-11-29.md), next to our real-time filters and OIDN 2. That report had the OIDN 3 row
as "not run".

Everything is scored on the final colour (diffuse x albedo + specular x F0 + emission), 1 sample per pixel, against a
many-sample reference of the same frame, with the scorecard's metrics and the ACES display transform.

> **Read this first**
> - **Two kinds of capture.** The three jittered ones (640x360) move the sample inside the pixel each frame, the way an
>   upscaler wants it, and their reference is the average over the pixel: no aliasing. The four others sample the pixel
>   centre, in the frames and in the reference, so the reference has hard, aliased edges.
> - **OIDN 3 temporal smooths edges**, with or without jitter. Against an aliased reference that counts as error. On a
>   clean scene (Cornell) it costs 6 dB of PSNR on the first frame already, before any history. Judge it on the jittered
>   captures and on FLIP.
> - **Two references are noisy**: glossy orbit has 64 samples, white Sponza strafe 128. Small gaps there mean nothing.
> - **No times in these tables.** The replay times one frame at a time with copies between two GPU devices in between,
>   and the GPU clocks down in the gaps. Speed is measured under steady load, below.
> - **OIDN gets one image**, the final colour. Our filters get diffuse and specular separately, demodulated, with hit
>   distances. That is how each is meant to be used.
> - Same caveats as the first report: do not compare with the golden-scene scorecard, only rows inside one table.

## What this shows

1. **OIDN 3 temporal has the best FLIP on five of the seven captures and the best PSNR on six.** On glossy orbit it
   ties with our filters on FLIP (0.192 against 0.188 to 0.189, on a noisy reference). On the jittered captures the gap
   to our A-SVGF is 0.013 to 0.036 FLIP and 0.3 to 4.0 dB.
2. **It is as steady as our filters.** Its frame-to-frame error step and still-region flicker are the lowest or within
   a few percent of the lowest in every table but Cornell (error step 0.95 against 0.65). The single-frame denoisers
   (OIDN 2, OIDN 3 spatial) flicker 6 to 27 times more than it in still regions of the Sponza and Classroom captures.
3. **It follows a light change at once.** When the lamps go off, the shown error is back to its settled level in the
   same frame (A-SVGF: 1 frame; SVGF and recurrent: 19 frames or more). It does this without the hit distances or the
   lag detector our filters use.
4. **It needs a few frames to get there.** Its first frame is 0.9 to 1.3 dB behind OIDN 3 spatial on the jittered
   captures; from then on it is ahead.
5. **It loses on the clean Cornell box**, where the reference is aliased and SVGF is nearly exact (52.8 dB against 35.8).
   FLIP is close (0.055 against 0.050).
6. **OIDN 3 spatial is OIDN 2 with slightly better FLIP** (0.003 to 0.013 lower than OIDN 2 balanced) and the same
   flicker. No reason to pick it over the temporal filter when motion and depth are available.
7. **Speed is the catch.** Under steady load at 1080p our SVGF takes 7.7 ms for diffuse and specular
   ([scorecard](../scorecard/latest.md)); OIDN 3 takes about 290 ms (OIDN 2 balanced: 255 ms) on the same laptop GPU.
   That is nearly 40 times more. It is a quality reference and an option for slower frame rates, not a replacement.

Not covered: upscaling on these captures (the display-resolution references exist for a few poses only and need their
own scorer), moving objects, and any GPU but the RTX 3060 laptop.

## Tables

FLIP: lower is better. PSNR: higher. Error step: mean change of (output - reference) from one frame to the next, in
8-bit code values, lower is steadier. Flicker, still: boil in regions where nothing moves. Bias: mean brightness
difference in 8-bit levels.

### White Sponza, strafe, jittered (`pt-sponza-white-strafe-jitter`)

640x360, 64 frames, reference 128 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.578 | 16.3 | 16.3 | 34.29 | 0.1487 | -50.9 |
| accumulate-32 | 0.305 | 25.2 | 16.3 | 13.27 | 0.0081 | -2.0 |
| SVGF (paper, pinned) | 0.250 | 27.5 | 25.9 | 12.69 | 0.0032 | -1.1 |
| ours (A-SVGF, package defaults) | 0.242 | 28.4 | 26.9 | 10.55 | 0.0006 | 2.6 |
| recurrent | 0.237 | 28.4 | 26.3 | 10.89 | 0.0011 | -0.6 |
| OIDN 2 fast | 0.264 | 28.6 | 29.0 | 12.78 | 0.0094 | -0.1 |
| OIDN 2 balanced | 0.260 | 28.8 | 29.2 | 13.08 | 0.0093 | -0.1 |
| OIDN 3 spatial | 0.251 | 29.2 | 29.5 | 12.40 | 0.0087 | 0.3 |
| OIDN 3 temporal | 0.227 | 31.2 | 28.6 | 10.26 | 0.0006 | -0.0 |

### Classroom, strafe, jittered (`pt-classroom-strafe-jitter`)

640x360, 64 frames, reference 256 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.406 | 20.5 | 20.5 | 31.82 | 0.1026 | -22.8 |
| accumulate-32 | 0.201 | 28.7 | 20.5 | 8.21 | 0.0077 | -0.3 |
| SVGF (paper, pinned) | 0.191 | 29.9 | 29.5 | 8.35 | 0.0066 | 0.6 |
| ours (A-SVGF, package defaults) | 0.191 | 30.3 | 29.6 | 6.69 | 0.0048 | 2.3 |
| recurrent | 0.189 | 29.9 | 28.6 | 6.62 | 0.0050 | 1.7 |
| OIDN 2 fast | 0.193 | 29.8 | 30.0 | 9.25 | 0.0151 | 0.1 |
| OIDN 2 balanced | 0.189 | 30.1 | 30.4 | 9.09 | 0.0153 | -0.1 |
| OIDN 3 spatial | 0.185 | 30.1 | 30.4 | 9.10 | 0.0149 | -0.4 |
| OIDN 3 temporal | 0.155 | 30.5 | 29.3 | 6.64 | 0.0009 | -0.2 |

### White Sponza, still, jittered (`pt-sponza-white-still-jitter`)

640x360, 64 frames, reference 2048 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.585 | 16.3 | 16.3 | 25.40 | 0.2076 | -51.9 |
| accumulate-32 | 0.377 | 23.4 | 16.3 | 3.14 | 0.0141 | -8.1 |
| SVGF (paper, pinned) | 0.176 | 28.5 | 26.6 | 5.10 | 0.0056 | -2.7 |
| ours (A-SVGF, package defaults) | 0.137 | 31.1 | 27.8 | 0.99 | 0.0013 | 0.4 |
| recurrent | 0.150 | 29.6 | 27.2 | 1.74 | 0.0020 | -1.9 |
| OIDN 2 fast | 0.188 | 30.1 | 30.7 | 6.63 | 0.0166 | -1.1 |
| OIDN 2 balanced | 0.183 | 30.3 | 31.0 | 7.13 | 0.0163 | -1.2 |
| OIDN 3 spatial | 0.170 | 30.8 | 31.4 | 6.19 | 0.0152 | -0.7 |
| OIDN 3 temporal | 0.124 | 35.1 | 30.1 | 0.37 | 0.0010 | -0.2 |

### Sponza lamps, still (`pt-sponza-lamps-still`)

960x540, 48 frames, reference 2048 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.768 | 13.3 | 13.3 | 27.24 | 0.1829 | -101.5 |
| accumulate-32 | 0.631 | 16.1 | 13.3 | 2.65 | 0.0334 | -41.4 |
| SVGF (paper, pinned) | 0.318 | 25.5 | 21.8 | 3.05 | 0.0072 | -15.0 |
| ours (A-SVGF, package defaults) | 0.252 | 27.7 | 24.1 | 1.03 | 0.0025 | -5.1 |
| recurrent | 0.300 | 26.2 | 23.1 | 1.63 | 0.0054 | -15.9 |
| OIDN 2 fast | 0.292 | 26.9 | 26.7 | 7.16 | 0.0285 | -2.8 |
| OIDN 2 balanced | 0.283 | 27.1 | 26.7 | 7.74 | 0.0293 | -1.6 |
| OIDN 3 spatial | 0.277 | 26.7 | 26.8 | 8.63 | 0.0317 | -3.8 |
| OIDN 3 temporal | 0.226 | 29.8 | 26.9 | 0.43 | 0.0012 | 1.9 |

### Sponza lamps, lamps off at frame 24 (`pt-sponza-lamps-switch`)

960x540, 48 frames, reference 2048 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.413 | 16.3 | 13.3 | 16.56 | 0.1214 | -40.2 |
| accumulate-32 | 0.587 | 15.0 | 13.3 | 4.19 | 0.0281 | 16.8 |
| SVGF (paper, pinned) | 0.281 | 23.8 | 21.8 | 5.24 | 0.0048 | 9.3 |
| ours (A-SVGF, package defaults) | 0.139 | 30.0 | 24.1 | 0.93 | 0.0023 | -2.7 |
| recurrent | 0.227 | 25.1 | 23.1 | 4.63 | 0.0039 | 6.2 |
| OIDN 2 fast | 0.151 | 29.9 | 26.7 | 3.63 | 0.0188 | -1.1 |
| OIDN 2 balanced | 0.146 | 30.0 | 26.7 | 3.87 | 0.0194 | -0.6 |
| OIDN 3 spatial | 0.143 | 29.8 | 26.8 | 4.16 | 0.0208 | -1.5 |
| OIDN 3 temporal | 0.121 | 32.3 | 26.9 | 0.48 | 0.0020 | 1.0 |

### Sponza glossy, orbit (`pt-sponza-glossy-orbit`)

960x540, 48 frames, reference 64 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.326 | 17.6 | 16.3 | 31.37 | 0.0880 | -29.8 |
| accumulate-32 | 0.216 | 25.6 | 16.3 | 19.53 | 0.0057 | 0.7 |
| SVGF (paper, pinned) | 0.189 | 28.5 | 25.6 | 16.39 | 0.0020 | 0.1 |
| ours (A-SVGF, package defaults) | 0.189 | 28.6 | 25.6 | 16.16 | 0.0016 | 1.3 |
| recurrent | 0.188 | 27.1 | 24.2 | 16.06 | 0.0023 | -1.1 |
| OIDN 2 fast | 0.206 | 28.4 | 27.0 | 17.24 | 0.0068 | 0.3 |
| OIDN 2 balanced | 0.203 | 28.7 | 27.2 | 17.05 | 0.0066 | 0.8 |
| OIDN 3 spatial | 0.201 | 28.6 | 27.1 | 17.24 | 0.0063 | 0.6 |
| OIDN 3 temporal | 0.192 | 29.0 | 26.3 | 15.66 | 0.0010 | 1.3 |

### Cornell box, orbit (`pt-cornell-orbit`)

512x512, 48 frames, reference 256 spp.

| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |
|---|---:|---:|---:|---:|---:|---:|
| raw (1 spp) | 0.373 | 29.0 | 29.1 | 20.47 | 0.0482 | -4.9 |
| accumulate-32 | 0.089 | 41.5 | 29.1 | 1.73 | 0.0081 | -0.2 |
| SVGF (paper, pinned) | 0.051 | 52.8 | 50.2 | 0.70 | 0.0078 | -0.2 |
| ours (A-SVGF, package defaults) | 0.050 | 52.6 | 50.2 | 0.65 | 0.0078 | 0.1 |
| recurrent | 0.049 | 49.9 | 45.2 | 0.70 | 0.0078 | 0.0 |
| OIDN 2 fast | 0.062 | 42.4 | 42.8 | 1.19 | 0.0066 | 0.1 |
| OIDN 2 balanced | 0.057 | 42.2 | 42.9 | 1.12 | 0.0065 | -0.0 |
| OIDN 3 spatial | 0.054 | 41.8 | 42.1 | 1.11 | 0.0063 | -0.2 |
| OIDN 3 temporal | 0.055 | 35.8 | 36.3 | 0.95 | 0.0034 | -0.6 |

## How it was made

`tools/scorecard/shootout-oidn3.sh <capture>` does one capture end to end: replays our filters, builds the beauty
capture, replays OIDN 2 and OIDN 3 on it (`oidn3-spatial` and `oidn3-temporal` in `tools/rt-capture`), and scores.
The scored data is in `docs/research/rt-denoiser/shootout/oidn3/data`; `build-tables.mjs` next to it writes the
tables. OIDN 2 fast and balanced are the `*_small` and base weights with albedo and normal, fp32.

The temporal filter ran at 1x with the capture's motion, depth and jitter. With the jitter sign flipped it loses 0.3 dB
on the white Sponza strafe, so the sign we use is the right one.
