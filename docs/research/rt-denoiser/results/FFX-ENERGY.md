# FFX reflections: where the light goes (issue #28)

2026-12-09. `FfxReflectionDenoiser` comes out darker than its input on glossy surfaces that see small bright things.
pmndrs/reflections measured 26 to 46 % on a car scene. This reproduces it on captures, finds the two steps that cause
it, and adds an option that turns them off: **`preserveEnergy`** (on by default since 2026-12-17; `false` = FFX as is).

## What loses the light

FFX suppresses fireflies by pulling toward an 8x8 average. Two steps do it, and both remove light when rare bright
samples are the signal and not noise:

1. **The 8x8 average weights each sample by exp(-0.3 luminance).** A bright sample counts for less, so the average
   sits under the true mean.
2. **The prefilter weights every tap by its radiance distance to that average.** A tap far from the average (a bright
   one) gets a weight down to 0.01.

Each was switched off alone and together on two still captures (light kept = mean output / mean reference on the
reflector, frames 16 to 30):

| | FFX as is | plain average | no radiance weight | both | both, and no history clip |
|---|---|---|---|---|---|
| plane, roughness 0.1 | 77.0 % | 86.4 % | 96.7 % | 99.0 % | 99.2 % |
| plane, roughness 0.35 | 73.0 % | 75.9 % | 91.2 % | 93.8 % | 95.9 % |

The temporal resolve's outlier clip changes nothing (79.3 % with and without it on the moving roughness-0.1 capture).
The history clip alone changes nothing either; with the two steps off it holds back another 0 to 2 %. It stays as it
is: it is what rejects stale history.

## The option

`preserveEnergy: true` = both steps off (the average is a plain mean; the prefilter keeps its normal, depth and
variance weights). With it off the output is byte-identical to before (48 of 48 frames).

Captures: the test bed's plane mirror with two bright markers reflected in it, 960x540, specular only. "still" = 31
frames of the held state, 1024-spp reference, scored on frames 16 to 30. "moving" = the reflect set of
`tracks/r.md` (camera, marker or mirror moves on frames 1 to 40), scored on the 7 held frames after the stop for light
and flicker, and on frames 1 to 40 for the error under motion. Scores are on the reflector's pixels, relative to the
mean reference (`tools/rt-capture/mirror-score.mjs`). "ours" is `svgf-auto` for scale.

| capture | light kept: FFX | preserveEnergy | ours | error, held: FFX | preserveEnergy | ours | flicker, held: FFX | preserveEnergy | ours |
|---|---|---|---|---|---|---|---|---|---|
| still, roughness 0.02 | 83.4 % | 100.5 % | 99.8 % | 0.2115 | 0.1472 | 0.0296 | 0.0043 | 0.0050 | 0.0169 |
| still, roughness 0.1 | 77.0 % | 99.0 % | 98.5 % | 0.2439 | 0.0771 | 0.0464 | 0.0042 | 0.0074 | 0.0120 |
| still, roughness 0.2 | 69.6 % | 96.1 % | 96.8 % | 0.3185 | 0.0765 | 0.0542 | 0.0049 | 0.0110 | 0.0129 |
| still, roughness 0.35 | 73.0 % | 93.8 % | 96.5 % | 0.2785 | 0.0905 | 0.0596 | 0.0052 | 0.0123 | 0.0127 |
| moving: camera, plane | 86.5 % | 102.0 % | 99.8 % | 0.2276 | 0.1916 | 0.0357 | 0.0104 | 0.0156 | 0.0213 |
| moving: camera, plane, roughness 0.1 | 79.3 % | 93.4 % | 98.3 % | 0.2622 | 0.2060 | 0.0601 | 0.0069 | 0.0142 | 0.0198 |
| moving: marker, plane | 80.8 % | 94.6 % | 99.8 % | 0.2537 | 0.2111 | 0.0346 | 0.0134 | 0.0177 | 0.0173 |
| moving: mirror turns | 82.8 % | 94.4 % | 99.6 % | 0.2490 | 0.2264 | 0.0429 | 0.0148 | 0.0207 | 0.0211 |
| moving: camera, mirror ball | 91.0 % | 98.8 % | 99.9 % | 0.1570 | 0.1463 | 0.0142 | 0.0050 | 0.0084 | 0.0066 |
| moving: camera, concave mirror | 81.3 % | 96.3 % | 99.9 % | 0.2455 | 0.1910 | 0.0436 | 0.0187 | 0.0210 | 0.0277 |

Error while the state moves (frames 1 to 40), FFX to preserveEnergy: 0.2370 to 0.2281, 0.2515 to 0.2308, 0.3017 to
0.2701, 0.2954 to 0.2941, 0.1822 to 0.1729, 0.2962 to 0.2692. Lower on all six.

- **Light:** FFX keeps 70 to 91 %, with the option 93 to 102 %.
- **Error:** lower on every capture; on the stills at roughness 0.1 to 0.35 it falls to a third or a quarter.
- **Price:** flicker rises 1.1 to 2.4 times. It stays at or under ours on eight of ten captures. Real fireflies in the
  input are no longer suppressed, so a signal with true outliers (not light) will show them more.

## The car scene of the issue (2026-12-16)

pmndrs/reflections at b190d5f with this repo's FFX source, carConcept, hero pose, 1280x720, camera still, RTX laptop. Light kept =
the denoiser's output over its input, linear, mean of 64 frames after 48. "Off" / "on" = `preserveEnergy`; filter =
reflections' `hitLobeFilter` (1 is its default). Screen-space hits only; with ray-traced hits added the picture is the same.

| area | filter 1, off | filter 1, on | filter 0, off | filter 0, on |
|---|---|---|---|---|
| lower door, light kept | 86.0 % | 94.5 % | 78.7 % | 91.3 % |
| side skirt, light kept | 75.9 % | 96.6 % | 47.3 % | 79.3 % |
| front wheel seen in the floor, light kept | 38.7 % | 93.9 % | 38.8 % | 93.7 % |
| rear wheel seen in the floor, light kept | 49.7 % | 98.9 % | 49.6 % | 98.8 % |
| skirt, flicker (std / mean) | 0.7 % | 1.3 % | 1.1 % | 6.2 % |
| skirt, error against the path tracer | 8.9 | 6.4 | 31.8 | 23.4 |
| door, error against the path tracer | 21.0 | 20.4 | 25.7 | 22.8 |
| wheels in the floor, error (front, rear) | 31, 48 | 38, 56 | 31, 48 | 38, 55 |
| all glossy pixels, error | 16.1 | 16.3 | 16.7 | 16.4 |

Error = mean |difference| in 8-bit display units against 64 path-traced samples plus OIDN. The four areas are hand-placed boxes
read from one frame; the last row is the page's own measure over 32 frames.

![Crops, ray-traced hits on: path tracer, then the four settings in the table's order](img/ffx-energy-car.png)

- **The loss reproduces, and the option removes most of it.** With the filter on, the skirt matches the path tracer's brightness
  (mean difference -7.8 to -0.1).
- **`hitLobeFilter` can not go to 0.** The skirt turns blotchy (flicker 6 %) and stays dark. Part of that is not the denoiser's:
  without the filter its input on the skirt is itself 27 % darker (0.64 against 0.87).
- **The option has a cost here.** The wheels' bolt highlights, seen in the floor, become white blobs. FFX as is wipes them out;
  the path tracer shows them small and sharp. Error there goes up, and over all glossy pixels it is a wash.

So: keep the filter at 1, and the option stays a choice per scene. Runner, patch and full tables: `data/c28/car/` (the runner has this
machine's paths in it).

## Limits

- One scene: two small bright markers in a plane, ball or concave mirror. The car scene is in the section
  above: one pose, one run per setting.
- The moving captures hold for 7 frames only. One run per arm. Nothing was looked at by eye.
- GPU time not measured. The option removes work and adds two uniform tests, so no cost is expected.
- With the option on, FFX is still far from ours on the mirror itself (error 0.15 against 0.03 at roughness 0.02):
  FFX prefilters a roughness-0.02 surface, which blurs a sharp reflection. That is a separate matter from the light.
- **On by default since 2026-12-17.** Dennis compared both on the moving mirror and on the car: off is much darker and the
  light in the reflection almost vanishes. Still visible with it on: ghosting behind the moving light, and sparkles.
- **The ghosting and sparkles follow FFX's history setting, `temporalStabilityFactor`** (0.7, the FidelityFX sample's value).
  Both were there before and are stronger with the option on, because more of the light is kept. 0.3 halves the trail and
  takes a quarter off the sparkles, with about the same light. Frames 8 on, as a share of the reference's light:

  | capture | setting | light where the reference has less | light missing | pixels jumping by > 0.25 per frame |
  |---|---|---|---|---|
  | `rm540-cam-plane-r10` | option off | 0.006 | 0.181 | 270 |
  | | on, 0.7 (default) | 0.030 | 0.086 | 544 |
  | | on, 0.3 | 0.015 | 0.083 | 398 |
  | `hold540-plane-r20` | option off | 0.002 | 0.187 | 128 |
  | | on, 0.7 (default) | 0.012 | 0.072 | 199 |
  | | on, 0.3 | 0.007 | 0.078 | 149 |

  **0.3 is the default since 2026-12-18.** Dennis compared 0.7 and 0.3 side by side on these two clips and on the
  helmet turntable and the Sponza orbit, and chose 0.3. On those two, 0.3 flickers about a third less (0.0102 to 0.0063,
  0.0222 to 0.0154 of the reference's light) and loses a little more light (missing 0.049 to 0.059, 0.123 to 0.145).

Per-capture tables: `data/c28/`.
