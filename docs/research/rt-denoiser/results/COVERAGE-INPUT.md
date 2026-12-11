# Coverage input mode (issue #23, 2026-12-12): steadier where rays miss, the whole-lobe fallback costs accuracy on rough surfaces

`input: 'coverage'` on `DiffuseDenoiser` / `SpecularDenoiser` (`realtimeDiffuse` / `realtimeSpecular`), both filters.
Default `'radiance'`: nothing changes (no existing shader or pass is edited; the three new passes are only built for
`'coverage'`).

## The contract

- Radiance = the average over rays that hit, 0 where none did. Coverage = the fraction that hit (1 ray: 0 or 1).
  Hit distance as before, 0 = miss.
- Output: denoised radiance and denoised coverage (`denoiser.coverage`, the node's `.coverage`).
- The app composites after denoising: `radiance · C + fallback · (1 − C)`. The fallback is for the whole lobe
  (a prefiltered environment or probe), so it is smooth and needs no denoiser.

## How it works (our design)

Three passes in front of the unchanged filter (`src/shaders/coverage.ts`):

1. `cov_fill`: a miss takes the hit-weighted mean of the nearest hits on the same surface (3×3, then rings of 8 taps
   out to 24 px). The filter then sees a sample everywhere, and a miss never darkens a hit.
2. `cov_temporal`: this frame's coverage (3×3 mean) blended with reprojected history, shortened where a 5×5 mean
   disagrees with the history.
3. `cov_blur`: 8-tap disk blur of coverage, radius by roughness and history length, geometry weights only. Its output
   is the next frame's history.

Not built: the joint `DiffuseSpecularDenoiser` and the SH payload (both throw with `input: 'coverage'`).

## Measurements

Reflection bench (`reflect-bench.html`: steampunk camera on a disc, analytic environment), SSR + environment, FSR3 1.5x,
1400×757 headless on the RTX. New denoiser choices "ours: …, coverage input" and new sources "… accumulated" (the
source's own estimator averaged in linear HDR, the reference below). Luma in code values (0–255). Flicker = temporal σ
over 16 still frames; error = RMSE of the 16-frame mean against the reference. Driver and rows: `data/c23/`.

Still camera, model roughness 0 (Ben's scene), by table roughness:

| table roughness | | raw | FFX | recurrent | SVGF | recurrent + coverage | SVGF + coverage |
|---|---|---|---|---|---|---|---|
| 0 | flicker | 0.42 | 0.24 | 0.35 | 0.40 | **0.11** | 0.12 |
| 0 | error | 6.10 | 4.29 | 4.17 | 6.10 | **3.95** | 3.97 |
| 0.25 | flicker | 0.73 | 0.29 | 0.27 | 0.25 | **0.11** | 0.12 |
| 0.25 | error | 9.20 | 9.59 | **3.98** | 5.44 | 5.48 | 5.49 |
| 0.5 | flicker | 0.83 | 0.23 | 0.27 | 0.26 | **0.11** | 0.11 |
| 0.5 | error | 10.68 | 11.83 | **3.95** | 5.14 | 4.23 | 4.24 |

Model roughness from the file ("model defaults"), table 0: flicker 0.30 / 0.31 → **0.07** / 0.07, error 4.48 / 4.77 →
4.50 / 4.47 (recurrent / SVGF → with coverage).

Orbiting camera (error at frames 60, 90, 120 of the scripted orbit against a reference at each pose):

| table roughness | raw | FFX | recurrent | SVGF | recurrent + coverage | SVGF + coverage |
|---|---|---|---|---|---|---|
| 0 | 4.71 | 5.00 | **4.15** | 4.73 | 4.44 | 4.44 |
| 0.25 | 5.65 | 6.50 | **4.14** | 4.71 | 6.72 | 6.71 |
| 0.5 | 8.83 | 9.95 | **4.19** | 5.00 | 4.63 | 4.62 |

Hybrid source (SSR, traced where SSR misses), still: almost every ray hits something, so coverage is ~1 and the mode
does little. Ben's scene: flicker 0.25 / 0.28 → 0.22 / 0.26, error 6.26 / 8.29 → 6.34 / 7.88. Model defaults: flicker
0.21 / 0.28 → 0.18 / 0.23, error 5.55 / 5.79 → 6.11 / 6.30.

## Reading

- **Flicker drops 2–4x wherever rays miss** (SSR + environment), at every roughness, for both filters. Hit/miss
  flips no longer reach the radiance filter; they go to coverage, which is cheap to smooth.
- **Mirrors get more accurate too** (table 0: 3.95 against 4.17 / 6.10).
- **Rough surfaces pay for the whole-lobe fallback.** The reference fills each miss with the environment along that
  ray; the contract uses one prefiltered lookup for the lobe. The contract's own converged image ("SSR hits +
  prefiltered environment, accumulated") is already 5.33 / 5.33 / 4.43 away from the reference at table 0 / 0.25 / 0.5,
  so at 0.25 nearly all of the 5.5 is the contract, not the filter. The bias at 0.25 is +1.2 (brighter).
- **In motion it is behind the recurrent filter** at every roughness here and ahead of SVGF at 0 and 0.5. 0.25 is
  the bad case (6.7).
- The two filters score the same with coverage on SSR: the fill removes what they differed on.

## Not measured, open

- GPU cost: one headless sample put the three passes at about +5 ms on top of 5.7 ms (933×505), but the timestamps
  in that run were noisy (the same filter read 0.6 to 7.5 ms across runs). Needs a proper timing run; `cov_fill` and
  `cov_temporal` should be far cheaper than that.
- The hallway and two-rooms scenes, and by-eye review. Diffuse / SSGI input is implemented but not measured.
- The first chain-page run (glossy floor, `chain.html?signal=reflections`, view "coverage input"): flicker 0.053
  against 0.058, error 4.78 against 3.85 for the fill-before-denoise path. Same picture: steadier, less accurate on a
  rough surface.
- Rule 12: the review bench runs the joint denoiser, which has no coverage mode yet, so the toggle is in the
  reflection bench and the chain page.
