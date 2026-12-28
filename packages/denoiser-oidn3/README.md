# @pmndrs/denoiser-oidn3

**Experimental.** Open Image Denoise 3 (alpha) on WebGPU.

OIDN 3 is a new network, not an update of the OIDN 2 one, so it has its own package. This port
runs both filters of the alpha, with Intel's weights unchanged:

- **Spatial** (`Oidn3SpatialDenoiser`): noisy color, albedo and normal in, clean color out, one
  frame at a time.
- **Temporal** (`Oidn3TemporalDenoiser`): denoises a sequence using its own previous output, and
  can upscale 1x to 3x. Needs depth and motion vectors.

## Spatial

```ts
import { Oidn3SpatialDenoiser, oidn3RequiredLimits } from '@pmndrs/denoiser-oidn3';

const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice({ requiredLimits: oidn3RequiredLimits(adapter) });

const denoiser = await Oidn3SpatialDenoiser.create(device);

// color: linear HDR. albedo: [0, 1]. normal: [-1, 1]. All three are required.
const output = await denoiser.denoise({ color, albedo, normal });
// output: rgba16float GPUTexture, linear, same size as the inputs
```

## Temporal

```ts
import { Oidn3TemporalDenoiser } from '@pmndrs/denoiser-oidn3';

const denoiser = await Oidn3TemporalDenoiser.create(device);

// once per frame, in order
const output = await denoiser.denoise({
  color,           // noisy linear HDR, at render resolution
  diffuseAlbedo,   // [0, 1]
  specularAlbedo,  // [0, 1]
  normal,          // [-1, 1]
  roughness,       // [0, 1], red channel
  depth,           // linear depth, red channel (or a depth buffer, see hwDepth)
  motion,          // xy: to the previous position. z: depth then minus depth now
  motionScale: [-0.5 * width, 0.5 * height], // turns motion.xy into input pixels (here: from NDC, +y up)
  jitter: [jx, jy],                          // this frame's sub-pixel jitter, in input pixels
  outputWidth: 2 * width, outputHeight: 2 * height, // optional, 1x to 3x
});
```

- **Motion** points backwards: `pixel + motion.xy * motionScale` is where that surface was in the
  previous frame, in input pixels. `motion.z` is its depth in the previous frame minus its depth
  now, in the same units as `depth`. Leave z at 0 if you do not have it; fast depth changes then
  count as disocclusions.
- **Depth** is linear and positive (distance along the view axis). To pass a depth buffer instead,
  set `hwDepth: { near, far, inverted }`. Use full float textures for depth and motion.
- **Jitter** is the offset from a pixel's centre to where it was sampled, negated: if your
  projection shifts the sample by (+0.25, 0) pixels, pass `[-0.25, 0]`. Upscaling needs jitter to
  recover detail; at 1x it is optional.
- **Camera cuts:** pass `resetHistory: true` on the first frame after a cut, or call `reset()`.
  Changing the size also drops the history.
- The output is anti-aliased, also at 1x.

## Weights

By default each filter fetches its file from
`https://cdn.jsdelivr.net/gh/pmndrs/denoiser-weights@models-v4/tzas` (`DEFAULT_OIDN3_TZA_URL`),
pinned to a tag. To serve it yourself, which we recommend in production, pass a URL or an
`ArrayBuffer`:

```ts
await Oidn3SpatialDenoiser.create(device, { weights: '/weights/rtvsd_col_alb_nrm_i8.tza' });
await Oidn3TemporalDenoiser.create(device, { weights: '/weights/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza' });
```

The same files are in [`tzas/`](tzas) (Apache 2.0, unmodified from
[RenderKit/oidn-weights](https://github.com/RenderKit/oidn-weights)).

## Things to know

- **Exposure.** The color is scaled before the network sees it. By default the scale comes from
  the frame's average brightness (smoothed over time in the temporal filter); pass `exposure` to
  set it yourself (OIDN 3 renamed `inputScale` to `exposure`). The output is not scaled.
- **Any size.** Frames are padded to a multiple of 32 internally. There is no tiling yet, so
  memory grows with the (output) frame: about 500 MB at 1080p.
- **Cost** follows the output size. Upscaling 540p to 1080p costs about the same as denoising 1080p.
- **Limits.** 1080p needs a storage buffer larger than WebGPU's default 128 MB, which is why
  the example requests `oidn3RequiredLimits(adapter)`.
- **Alpha.** The color's alpha channel is filtered with the same kernels as RGB.

## How close is it to Intel's?

The alpha only runs on Intel Arc GPUs, so there is no native build to compare with on other
machines. The port is checked against a NumPy version of the same math
([tools/oidn3-reference](../../tools/oidn3-reference)): the network's integer layers match bit
for bit, and the final image is within FP16 rounding. The temporal filter is checked the same way
over a sequence, at 1x, 1.5x and 2x.

How it works, numbers, and what is left: [docs/specs/oidn3.md](../../docs/specs/oidn3.md).
Demo and benchmark: [examples/oidn3](../../examples/oidn3).
