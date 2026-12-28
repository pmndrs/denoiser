# OIDN 3 live

A small WGSL path tracer at one sample per pixel, denoised every frame by the OIDN 3 alpha
(`@pmndrs/denoiser-oidn3`). Drag to orbit, and switch between the noisy frames, the spatial
filter, the temporal filter, the temporal filter with 2x upscale, and a converged reference.

```sh
yarn workspace @pmndrs/denoiser-oidn3 build
yarn workspace oidn3-live-example dev   # http://localhost:5198
yarn workspace oidn3-live-example build # a static site in dist/, weights included
```

The build needs the real weights, not Git LFS pointers (`git lfs pull --include
'packages/denoiser-oidn3/tzas/*'`), and stops if it finds pointers. `dist` uses relative URLs, so
it works at any path. The page starts at 640x360, which leaves room for GPUs slower than the one
measured below; `?size=1` and `?size=2` start it at 960x540 and 1280x720.

The path tracer is deliberately naive (no light sampling), so one sample per pixel is mostly
black with a few bright dots. That is the input the filters get.

Whole frames (path tracing, filter, display) in Chrome on an RTX 3060 laptop, camera orbiting:

| output | noisy | spatial | temporal | temporal + 2x |
| --- | ---: | ---: | ---: | ---: |
| 640x360 | 0.9 ms | 12.9 ms | 15.3 ms | 15.0 ms |
| 960x540 | 4.2 ms | 29.9 ms | 36.8 ms | 44.0 ms |
| 1280x720 | 4.3 ms | 59.4 ms | 69.9 ms | 71.0 ms |

With the camera still, at 960x540, PSNR against 600 accumulated samples: noisy 6.7 dB, spatial
24.4, temporal 27.0, temporal + 2x (rendered at 480x270) 26.7.

What the page shows about using the temporal filter:

- It takes diffuse and specular albedo, normal, roughness, linear depth and motion, all from the
  first hit. `src/tracer.wgsl` writes them in two small passes next to the path tracing pass.
- Motion is in pixels here: where the surface was in the previous frame minus where it is now,
  both without jitter.
- Every frame samples a different spot in the pixel (a 16 step Halton sequence), and the filter
  gets that offset negated. `?jitterSign=1` passes it the wrong way round: 2x upscale loses 0.9 dB.

`node examples/oidn3-live/run.mjs [shots=<dir>]` measures the tables above in headless Chrome.
`?matrix=1` turns on the experimental subgroup-matrix kernels where the browser has them.
