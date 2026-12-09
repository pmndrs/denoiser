# FFX reflections: where the light goes (issue #28)

2026-12-09. `FfxReflectionDenoiser` comes out darker than its input on glossy surfaces that see small bright things.
pmndrs/reflections measured 26 to 46 % on a car scene. This reproduces it on captures, finds the two steps that cause
it, and adds an option that turns them off: **`preserveEnergy`** (default false, FFX as is).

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

## Limits

- One scene: two small bright markers in a plane, ball or concave mirror. The car scene of the issue was not run here;
  the loss it reports (26 to 46 %) is in the range found at roughness 0.2 and 0.35 (27 to 30 %).
- The moving captures hold for 7 frames only. One run per arm. Nothing was looked at by eye.
- GPU time not measured. The option removes work and adds two uniform tests, so no cost is expected.
- With the option on, FFX is still far from ours on the mirror itself (error 0.15 against 0.03 at roughness 0.02):
  FFX prefilters a roughness-0.02 surface, which blurs a sharp reflection. That is a separate matter from the light.
- The default is unchanged. Whether `preserveEnergy` should be the default is open: it makes the output differ from
  FFX's, which this port otherwise keeps.

Per-capture tables: `data/c28/`.
