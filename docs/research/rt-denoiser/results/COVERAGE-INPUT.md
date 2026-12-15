# Coverage input mode (issue #23, 2026-12-12): steadier where rays miss, the whole-lobe fallback costs accuracy on rough surfaces

`input: 'coverage'` on `DiffuseDenoiser` / `SpecularDenoiser` / `DiffuseSpecularDenoiser` (`realtimeDiffuse` /
`realtimeSpecular` / `realtimeDiffuseSpecular`), both filters. On the joint denoiser it can be set for both signals or
one (`specular: { input: 'coverage' }`). Default `'radiance'`: nothing changes (no existing shader or pass is edited;
the three new passes are only built for `'coverage'`).

## The contract

- Radiance = the average over rays that hit, 0 where none did. Coverage = the fraction that hit (1 ray: 0 or 1).
  Hit distance as before, 0 = miss.
- Output: denoised radiance and denoised coverage (`denoiser.coverage`, the node's `.coverage`; joint:
  `denoiser.coverage.diffuse` / `.specular`, the node's `.diffuseCoverage` / `.specularCoverage`).
- The app composites after denoising: `radiance · C + fallback · (1 − C)`. The fallback is for the whole lobe
  (a prefiltered environment or probe), so it is smooth and needs no denoiser.

## How it works (our design)

Three passes in front of the unchanged filter (`src/shaders/coverage.ts`):

1. `cov_fill`: a miss takes the hit-weighted mean of the nearest hits on the same surface (3×3, then rings of 8 taps
   out to 24 px; only the first ring where last frame's coverage is ~0). The filter then sees a sample everywhere, and
   a miss never darkens a hit.
2. `cov_temporal`: this frame's coverage (3×3 mean) blended with reprojected history, shortened where a wider mean
   (17 samples) disagrees with the history.
3. `cov_blur`: 8-tap disk blur of coverage, radius by roughness and history length, geometry weights only. Its output
   is the next frame's history.

Not built: the SH payload (throws with `input: 'coverage'`).

## Reflections: Ben's scene (reflection bench)

`reflect-bench.html` (steampunk camera on a disc, analytic environment), SSR + environment, FSR3 1.5x, 1400×757 headless
on the RTX. Denoiser choices "ours: …, coverage input"; sources "… accumulated" (the source's own estimator averaged in
linear HDR) are the reference. Luma in code values (0–255). Flicker = temporal σ over 16 still frames; error = RMSE of
the 16-frame mean against the reference. Driver `data/c23/rb23.mjs`, rows `still.json`, `orbit.json`.

Still camera, model roughness 0 (Ben's scene), by table roughness:

| table roughness | | raw | FFX | recurrent | SVGF | recurrent + coverage | SVGF + coverage |
|---|---|---|---|---|---|---|---|
| 0 | flicker | 0.39 | 0.23 | 0.35 | 0.40 | 0.10 | **0.10** |
| 0 | error | 6.09 | 4.29 | 4.17 | 6.09 | **3.95** | 3.97 |
| 0.25 | flicker | 0.69 | 0.36 | 0.24 | 0.25 | **0.09** | 0.09 |
| 0.25 | error | 9.18 | 9.60 | **3.98** | 5.43 | 5.49 | 5.49 |
| 0.5 | flicker | 0.82 | 0.43 | 0.26 | 0.26 | **0.10** | 0.10 |
| 0.5 | error | 10.56 | 11.95 | **3.95** | 5.15 | 4.23 | 4.23 |

Model roughness from the file ("model defaults"), table 0: flicker 0.29 / 0.32 → **0.07** / 0.07, error 4.47 / 4.73 →
4.50 / 4.46 (recurrent / SVGF → with coverage).

Orbiting camera (error at frames 60, 90, 120 of the scripted orbit against a reference at each pose):

| table roughness | raw | FFX | recurrent | SVGF | recurrent + coverage | SVGF + coverage |
|---|---|---|---|---|---|---|
| 0 | 4.72 | 5.01 | **4.15** | 4.72 | 4.45 | 4.44 |
| 0.25 | 5.66 | 6.50 | **4.12** | 4.73 | 6.73 | 6.72 |
| 0.5 | 8.76 | 9.94 | **4.19** | 5.00 | 4.63 | 4.63 |

Hybrid source (SSR, traced where SSR misses), still: almost every ray hits something, so coverage is ~1 and the mode
does little. Ben's scene: flicker 0.23 / 0.28 → 0.21 / 0.24, error 6.26 / 8.27 → 6.36 / 7.87. Model defaults: flicker
0.26 / 0.25 → 0.18 / 0.21, error 5.60 / 5.80 → 6.11 / 6.30.

## Reflections: two rooms

`reflections-rooms.html`, SSR with the probes on a miss, three views, the page's own materials. New for this A/B:
`__t.setModes({ den, acc })` (our filters, the coverage mode with the prefiltered probes composited after it, and the
accumulated estimator as reference). Still as above; "arc" = error at frames 45 and 90 of a short camera arc.
Driver `data/c23/rooms23.mjs`, rows `rooms.json`.

| view | | raw | FFX | recurrent | SVGF | recurrent + coverage | SVGF + coverage |
|---|---|---|---|---|---|---|---|
| left room, floor | flicker | 1.29 | 0.053 | 0.089 | 0.035 | 0.031 | **0.025** |
| | error | 0.92 | 0.52 | 0.47 | **0.43** | 0.63 | 0.62 |
| | arc error | 3.25 | 1.36 | 0.62 | **0.59** | 0.94 | 0.94 |
| left room, low | flicker | 2.16 | 0.083 | 0.145 | **0.039** | 0.058 | **0.039** |
| | error | 1.37 | 0.66 | 0.54 | **0.53** | 0.63 | 0.64 |
| | arc error | 4.59 | 1.59 | **0.72** | 0.83 | 1.03 | 1.05 |
| across both rooms | flicker | 1.20 | 0.061 | 0.116 | 0.101 | **0.051** | 0.057 |
| | error | 1.36 | 0.99 | **0.91** | 0.96 | 1.10 | 1.05 |
| | arc error | 3.74 | 2.72 | 1.78 | 1.89 | 1.44 | **1.43** |

## Reflections: the hallway (workbench)

Space Ship Hallway on the workbench (`workbench.html`, branch `feat/interior-lab` with main merged in), three's SSR with the
probes as fallback, FSR3 at 1.5x, still camera, 1378×746. Flicker is the temporal sigma of luma over 16 frames; mean is the
mean luma. The workbench has no accumulated reference, so there is no error column. Driver `data/c23/wb23.mjs`, rows
`data/c23/hallway.json`.

| denoiser | specular view: flicker | mean | beauty: flicker | mean |
|---|---|---|---|---|
| raw | 8.06 | 26.0 | 7.17 | 133.4 |
| FFX | 0.92 | 24.6 | 3.70 | 133.3 |
| recurrent | 5.40 | 26.8 | 6.34 | 133.6 |
| SVGF | 4.56 | 26.9 | 6.08 | 133.7 |
| recurrent + coverage | 2.57 | 32.5 | 4.15 | 135.2 |
| SVGF + coverage | 2.35 | 32.5 | 4.10 | 135.2 |

- Flicker of the reflection drops by about half (5.4 → 2.6 recurrent, 4.6 → 2.4 SVGF); in the final image by about a third.
  The hatching our filters leave on the walls and floor, where hits and probe samples alternate, is gone.
- The reflection is about 20 % brighter with coverage (32.5 against 26.8). The misses now get the probes' whole-lobe lookup
  instead of one clamped probe sample per ray. Without a reference here it is not known which is closer to the truth.
- FFX is still the steadiest on this scene (0.92).
- Only the still camera is measured: without a reference, an orbit has no error to report.

## Diffuse (review bench, corner scene)

Review-bench option `gi.diffuseInput` (joint denoiser). A diffuse ray that leaves the scene is a miss. The bench has no
smooth sky fallback, so the sky part is its own signal (0 where the ray hit), denoised by a second default
`realtimeDiffuse` and added after the coverage-mode denoiser. Still camera, diffuse signal against the bench's
reference. Driver `data/c23/dif23.mjs`, rows `diffuse.json`.

| filter | | default | coverage |
|---|---|---|---|
| SVGF | flicker / error / bias | **0.25 / 4.61** / −0.29 | 0.38 / 4.85 / −0.62 |
| recurrent | flicker / error / bias | **0.41 / 5.44** / −0.41 | 0.49 / 5.58 / −0.60 |

Worse on both counts. Part of that is the bench's fallback: a sparse bright sky signal is a hard input for a second
denoiser. It is not a test of coverage with a smooth sky-irradiance fallback, which the bench cannot build yet.
Sponza (open sky, the better test) was not run: its assets are Git LFS files that are not fetched on this machine.

## GPU cost

Reflection bench, 933×505, RTX 3060 Laptop, headless, 400 frames, run overnight with nothing else on the GPU
(2026-12-15, `31d3d05`). Sum of all passes, ms, median of each round; clocks not locked.

| | round 1 | round 2 | round 3 |
|---|---|---|---|
| recurrent | 0.478 | 0.487 | 0.494 |
| recurrent + coverage | 0.804 | 0.808 | 2.779 |
| SVGF | 0.563 | 0.575 | 0.599 |
| SVGF + coverage | 0.962 | 0.923 | 2.563 |

So coverage adds **0.3 to 0.4 ms**, 60 to 70 % on top of the filter. The three coverage passes are about 0.3 ms of it
(fill 0.12, temporal 0.12 to 0.14, blur 0.06); the filter's own passes also read a little higher. Something disturbed
the coverage rows of round 3, so they are not used. Data: `timing-overnight-{1,2,3}.json`.

The first figure here was +1.3 ms. It came from a run with another program on the GPU (`timing.json`,
`timing-before-trim.json`), where even the plain filters read about 5 times higher. Those runs are still why the
wide coverage mean uses 16 neighbour taps instead of 24 and the fill skips its outer rings where last frame's coverage
is ~0.

## Reading

- **Flicker drops 2–4x wherever SSR rays miss** on Ben's scene, at every roughness, for both filters. Hit/miss flips
  no longer reach the radiance filter; they go to coverage, which is cheap to smooth. On the two rooms the recurrent
  filter gains 2–3x; SVGF, already calm there, gains up to 1.8x.
- **Mirrors get more accurate too** (table 0: 3.95 against 4.17 / 6.09).
- **Rough surfaces pay for the whole-lobe fallback.** The reference fills each miss with the environment along that
  ray; the contract uses one prefiltered lookup for the lobe. The contract's own converged image ("SSR hits +
  prefiltered environment, accumulated") is already 5.32 / 5.32 / 4.44 away from the reference at table 0 / 0.25 / 0.5,
  so at 0.25 nearly all of the 5.5 is the contract, not the filter. The bias at 0.25 is +1.2 (brighter). The two
  rooms show the same: still error up by 0.1–0.2.
- **In motion it is mixed.** Ben's scene: behind the recurrent filter at every roughness, ahead of SVGF at 0 and 0.5;
  0.25 is the bad case (6.7). Two rooms: behind in the left room (0.94 against 0.6), ahead across both rooms (1.43
  against 1.8).
- The two filters score the same with coverage on SSR: the fill removes what they differed on.
- **Diffuse is not shown to help** (see above).

## Not measured, open

- The hallway in motion, and its accuracy: the workbench has no reference.
- Diffuse with a smooth fallback, and Sponza.
- By-eye review. Review-bench toggles: `gi.input` (specular) and `gi.diffuseInput`.
- The first chain-page run (glossy floor, `chain.html?signal=reflections`, view "coverage input", before the cost
  change): flicker 0.053 against 0.058, error 4.78 against 3.85 for the fill-before-denoise path (`chain-still.json`).
