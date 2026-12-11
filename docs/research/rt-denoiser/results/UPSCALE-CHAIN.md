# Denoiser into upscaler, in a three.js scene (issue #30)

2026-12-09, RTX 3060 laptop, Chrome, three r187, `@pmndrs/upscaler` 0.5.0 (the version this repo installs).

The jitter bench ([JITTER-NATIVE-BENCH.md](JITTER-NATIVE-BENCH.md)) answered the chain question for path-traced diffuse.
This covers what it left open: shadows and reflections, in a three.js raster scene, with FFX and with
`denoiser/realtime`.

## Answers

- **Shadows: denoise before the upscaler.** Raw 1-ray shadows through the upscaler have 1.6 to 2.7 times the error of
  denoised ones and flicker about 10 times more, on a still camera and a moving one. The upscaler does not clean them
  up by itself.
- **`realtimeShadows()` is close to a noise-free shadow** through the same upscaler (error 6.7 to 10.7 against 5.6 to
  9.7). `ffxShadows()` sits between it and raw (9.6 to 12.7) and comes out darker.
- **Reflections: denoising buys stability, not accuracy.** Raw SSR through the upscaler is about as accurate as
  `ffxReflections()` on a still camera; under motion FFX's error is 11 to 15 % higher. It flickers 3.5 times more and is
  slower after a reset. `realtimeSpecular()` has the lowest error in every run and the same low flicker as FFX.
- **The old "FFX reflections are 5 to 7 dB worse than raw" result does not come back** in this scene. FFX is level
  with raw on a still camera here.
- **Jitter needs nothing.** The denoisers ran under the upscaler's jitter as shipped: jitter-free velocity, the view
  offset stripped from the projection. `compensateJitter` from `exp/jitter-study` is not on main and is not needed.
- `preserveEnergy` on `ffxReflections()` changes nothing measurable here (no small bright lights in this scene).

## What was run

`examples/three-temporal/chain.html`: the furnished room of the shadows demo, rendered at 640x360 under the upscaler's
jitter, one signal traced at 1 sample per pixel, denoised at 640x360, composed, upscaled 2x (temporal path, default
settings) to 1280x720.

- **Shadows**: one ray per pixel to the area light (three-mesh-bvh), blue-noise samples.
- **Reflections**: three's stochastic SSR of the lit image. The shadow under it is noise-free (64 fixed rays), so
  SSR is the only noise.
- **Into the upscaler**: the raw signal, the FFX denoiser, the `denoiser/realtime` denoiser, and for shadows a
  noise-free signal (64 rays per pixel) as the best a denoiser could do.
- **Reference**: the same frame at 1280x720, accumulated under a jittered camera (256 frames still, 96 per moving
  pose; 16 shadow rays per pixel per frame, or SSR's own average).

Numbers are on display-encoded luminance (ACES, sRGB), in code values of 255. **Error** = rms distance to the
reference. **Flicker** = mean change between consecutive frames, still camera. Shadows are scored on penumbra pixels
(12 to 14 % of the frame), reflections on the whole frame. Still: 64 frames to settle, then 32 scored, at two poses.
Moving: the page's orbit at 1x and 4x, 60 frames from a reset, scored at frames 30, 40, 50 and 60.

```sh
yarn workspace three-temporal dev
node examples/three-temporal/run-realtime.mjs chain --phase=still [--t0=12] [--query=signal=reflections]
node examples/three-temporal/run-realtime.mjs chain --phase=moving --speed=4 [--query=signal=reflections]
```

## Shadows

Error on penumbra pixels:

| into the upscaler | still, pose 1 | still, pose 2 | moving 1x | moving 4x |
|---|---|---|---|---|
| raw, 1 ray | 16.6 | 18.3 | 17.3 | 19.8 |
| `ffxShadows()` | 9.7 | 9.6 | 10.4 | 12.7 |
| `realtimeShadows()` | 6.7 | 6.8 | 8.3 | 10.7 |
| noise-free shadow | 6.0 | 5.6 | 7.9 | 9.7 |

Still camera, both poses:

| into the upscaler | flicker | mean error (negative = darker) |
|---|---|---|
| raw, 1 ray | 1.32 · 1.41 | -5.6 · -6.4 |
| `ffxShadows()` | 0.13 · 0.12 | -3.8 · -3.8 |
| `realtimeShadows()` | 0.15 · 0.15 | -0.6 · -0.8 |
| noise-free shadow | 0.14 · 0.14 | -0.4 · -0.3 |

After a reset (pose 1, error at frame 1 / 4 / 16): raw 26.6 / 32.6 / 19.2, FFX 13.1 / 10.5 / 9.6, ours 12.1 / 8.4 /
7.0, noise-free 11.2 / 7.6 / 6.1.

- Raw penumbrae stay grainy through the upscaler and come out darker.
- The denoised flicker is the upscaler's own: a noise-free shadow flickers the same.
- What is left with a noise-free shadow (6 to 10) is the upscale itself.

## Reflections

Error on the whole frame:

| into the upscaler | still, pose 1 | still, pose 2 | moving 1x | moving 4x |
|---|---|---|---|---|
| raw SSR | 4.35 | 3.85 | 5.08 | 6.21 |
| `ffxReflections()` | 4.40 | 3.97 | 5.65 | 7.12 |
| `ffxReflections()`, `preserveEnergy` | 4.37 | 3.95 | 5.68 | 7.12 |
| `realtimeSpecular()` | 3.85 | 3.48 | 4.95 | 6.12 |

Still-camera flicker: raw 0.21 · 0.20, FFX 0.06 · 0.06, `preserveEnergy` 0.06 · 0.06, ours 0.06 · 0.05.

After a reset (pose 1, error at frame 1 / 4 / 16): raw 8.0 / 8.0 / 5.0, FFX 7.4 / 5.6 / 4.7, ours 6.9 / 4.8 / 3.9.

- The reflection is a small part of each pixel here, so all the numbers are close. The order is the same in all four
  runs.
- FFX's loss under motion (0.6 to 0.9 code values against raw) is its blur and lag; raw SSR has none and the upscaler
  averages its noise.

## Limits

- One scene, one GPU, one run per row. The two still poses agree on the order; differences under about 0.1 are noise.
- Upscaler 0.5.0 at its defaults, ratio 2 only. The bench used 0.6.
- Reflections are SSR, and the reference is SSR's own average, so SSR's errors are not in the score.
- Reflections are scored on the whole frame; the scene has no mirror and no small bright light.
- Flicker is still-camera only. Not looked at by eye beyond the screenshots.

Data: `data/c30/`.
