# OIDN 3 (alpha) on WebGPU

> Status 2026-12-25: both filters of the alpha are ported (`packages/denoiser-oidn3`), checked
> against a NumPy reference and benchmarked next to the OIDN 2 models and, on path-traced
> sequences, next to our real-time filters
> ([shoot-out](../research/rt-denoiser/results/SHOOTOUT-OIDN3-2026-12-25.md)). Upstream has published no docs or examples for 3.0; this page is our notes from
> reading the `oidn3` branch (commit b5a6e46, "update to 3.0.0-alpha").

Status and next steps in short: [the report](../research/rt-denoiser/results/OIDN3-REPORT-2026-12-25.md).
What to test on a Mac: [oidn3-mac.md](oidn3-mac.md).

## What the alpha ships

Two filters, both for interactive viewports. The final-frame (`RT`) and lightmap filters of
OIDN 2 are not in the alpha.

| Filter | Weights | Inputs | Does |
|---|---|---|---|
| `RTViewportSpatialDenoise` | `rtvsd_col_alb_nrm_i8.tza` (1.9 MB) | color, albedo, normal | one frame in, one frame out |
| `RTViewportTemporalDenoiseUpscale` | `rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza` (1.9 MB) | color, diffuse and specular albedo, normal, roughness, depth, motion | keeps history, upscales 1x to 3x |

Native OIDN 3 alpha runs on Intel Arc GPUs only (it needs XMX). There is no CPU, CUDA or Metal
device yet.

API changes from OIDN 2 that matter to us:

- `inputScale` is now `exposure`. The `hdr` and `srgb` flags are gone: color is always linear.
- New images: `diffuseAlbedo`, `specularAlbedo`, `roughness`, `depth`, `motion`.
- New parameters for the temporal filter: `hwDepth`, `invertedDepth`, `cameraNear`, `cameraFar`,
  `jitterOffset`, `motionScale`, `resetHistory`.

## How the network differs from OIDN 2

OIDN 2 is a U-Net that outputs the denoised color. OIDN 3 is a U-Net that outputs **filter
kernels**. The clean image is the noisy image filtered with them. That is why it could not be a
new model name on our existing runtimes.

1. **Embed.** Each pixel's 9 inputs go through two small 1x1 layers (FP16), are rounded to 8 bits,
   and 2x2 pixels are folded into one. The network runs at half resolution and below.
2. **U-Net, in 8-bit integers.** Activations are u8, weights are s8. Each block is a 3x3
   convolution, then a 1x1 expansion to twice the channels, then a 1x1 projection back with a
   residual. Encoder blocks end in a 2x2 max pool. Skips are added, not concatenated.
3. **Feature heads.** Five blocks each output per-pixel filter features, at five resolutions
   from full to 1/16, stored as 8-bit floats (3 bit exponent, 4 bit mantissa).
4. **Filtering.** The color is averaged down into a five level pyramid. From the coarsest level
   up, each level is filtered with its own 5x5 kernel per pixel (25 features, softmax), then
   blended with an upsampled copy of the coarser result (4 features for the upsample, 1 for the
   blend).

Exposure only changes what the network sees. The filters run on the original linear color, so
there is no inverse transfer function at the end, and the output cannot contain colors that
were not in the input.

Work per pixel is about the same as OIDN 2's base model (roughly 120 thousand multiply-adds),
but in int8.

### The temporal filter

The same U-Net, with more around it. Per frame:

1. **Disocclusion** (input resolution). Depth and motion are dilated to the closest pixel in each
   3x3 neighborhood. The previous frame's depth is looked up at the reprojected position and
   compared with the depth the point had then (relative difference under 1.25% = history valid).
2. **Embed** (output resolution). Each output pixel takes its nearest input pixel. The network
   gets 26 channels: color, diffuse and specular albedo, normal, roughness, the disocclusion mask,
   a depth slope, the sub-pixel position of the sample, the motion speed, and the previous output
   and a 4 channel hidden state, both warped by the motion (4x4 Catmull-Rom, clamped).
3. **U-Net**, as above. The finest head outputs 30 features instead of 14: 14 for the filter and
   16 for the next step.
4. **Resample and blend.** Level 0 of the pyramid is not the input color. It is a learned 3x3
   resample of the low resolution color, blended with the warped previous output by a learned
   weight. The network also writes the next hidden state here.
5. **Filtering**, with 3x3 kernels. The result is the output and the next frame's history.

On the first frame, and after a reset, the history weights are zero. The weights file also
carries two scalars: how much history to keep at most (0.96875) and the disocclusion threshold.

## The port

`packages/denoiser-oidn3`, classes `Oidn3SpatialDenoiser` and `Oidn3TemporalDenoiser` on a shared
base. Usage is in its [README](../../packages/denoiser-oidn3/README.md).

- It reads Intel's `.tza` file directly (format version 3: adds int8 tensors, a compression byte
  and a size per tensor). No conversion step.
- 47 compute dispatches per frame, one command buffer. Activations live in storage buffers,
  four channels to a `u32`.
- Convolution kernels, all producing the same integers:
  - `tile`, for the 3x3 convolutions: a workgroup stages its 16x16 pixel tile (plus rim) once in
    workgroup memory, and every thread computes 2x2 pixels and 32 output channels from it.
  - `point`, for the 1x1 convolutions: no tile; a thread computes 2 pixels and up to 64 output
    channels, with the residual add and the 2x2 max pool where the layer has them.
  - Both come in two flavours. The integer one keeps the packed words as they are and uses
    `dot4I8Packed` (four multiply-adds per call); it needs the WGSL feature
    `packed_4x8_integer_dot_product` (Chrome has it). The FP32 one unpacks to floats and uses
    `mat4x4<f32> * vec4<f32>`; it is exact because the sums stay integers below 2^24, which is
    checked on each layer's weights when they load (all layers of both models pass, the worst at
    56% of the limit). On the RTX 3060 the integer flavour is 2 to 3 times as fast.
  - The feature heads use `point` too, writing E3M4 features instead of activations.
  - `matrix` (mma.ts), off by default: int8 subgroup matrices where the device has them. See
    "What is left".
- Autoexposure runs on the GPU, so `denoise()` never reads anything back.
- The temporal filter adds one pass (disocclusion) and swaps two (embed, pyramid level 0): 48
  dispatches. Its history is three textures at output size and one depth texture at input size.

### Checked against

`tools/oidn3-reference` holds a NumPy version of the filter and a script that compares the port
with it in dawn.node. At 512x512, 500x300, 1280x720 and 1920x1080:

- every integer tensor (encoder skips, all five feature levels) is identical,
- the final image is 68 to 69 dB PSNR from the reference. The gap is FP16 rounding in the embed
  layers (1.7% of its bytes differ by one step) and in the filters.

The temporal filter is compared frame by frame over a sequence (`verify-temporal.mjs`), at 1x
(256x256, 8 frames), 2x (256x256 to 512x512) and 1.5x with jitter at an odd size (250x190 to
375x285):

- on the first frame, with the reference's embedding, all features are identical,
- every frame's output is 59 to 62 dB from the reference. Rounding differences carry over through
  the history, so it drifts slowly: 62 dB on the first frame, 59 dB on the eighth.

Not checked: the reference itself against native OIDN 3. That needs an Intel Arc GPU. For the
temporal filter this matters more, because the conventions (motion direction, depth delta sign,
jitter sign) are our reading of the code. What we have instead: with our conventions the filter
accepts the history for 94% of pixels on a moving camera and gains quality over time; with any
of them flipped it rejects most of the history and loses quality.

## Benchmark

`examples/oidn3` (page with a "Run benchmark" button; `node examples/oidn3/run.mjs` runs it in
headless Chrome). OIDN 3 next to the three OIDN 2 models that take the same inputs, all on the
WGSL runtime at fp16, on one device. PSNR is in display space against the converged render.

Chrome 159, NVIDIA RTX 3060 Laptop, D3D12:

| PSNR (dB) | noisy | OIDN 3 | OIDN 2 small | OIDN 2 | OIDN 2 large |
|---|---:|---:|---:|---:|---:|
| spheres, 1 spp | 16.79 | **34.56** | 34.19 | 34.09 | 34.28 |
| spheres, 2 spp | 19.85 | **38.00** | 37.07 | 37.46 | 37.55 |
| spheres, 4 spp | 23.08 | **39.96** | 39.08 | 39.47 | 39.47 |
| spheres, 8 spp | 26.59 | **40.92** | 40.37 | 40.60 | 40.57 |
| spheres, 16 spp | 29.82 | **41.32** | 40.93 | 41.13 | 41.04 |
| eiffel, 1 spp | 16.28 | 24.47 | **24.66** | 24.63 | 24.42 |
| eiffel, 2 spp | 17.99 | 25.02 | **25.21** | 25.18 | 25.01 |
| eiffel, 4 spp | 19.57 | 25.61 | **25.78** | 25.73 | 25.63 |
| eiffel, 8 spp | 21.10 | 26.17 | **26.34** | 26.24 | 26.19 |
| eiffel, 16 spp | 22.60 | 26.79 | **26.92** | 26.86 | 26.81 |

OIDN 2 large is `rt_hdr_calb_cnrm_large`; the others are `rt_hdr_alb_nrm[_small]`.

| ms per frame (median of 10) | OIDN 3 | OIDN 2 small | OIDN 2 | OIDN 2 large |
|---|---:|---:|---:|---:|
| 512x512 | 13.9 | **11.3** | 19.2 | 47.7 |
| 1280x720 | 41.2 | **37.6** | 74.6 | 177.9 |
| 1920x1080 | **101.0** | 108.4 | 213.3 | 521.1 |

(From the temporal run below, which times the same arms. The first version of the port took 45,
192 and 586 ms; the FP32 `tile` and `point` kernels 26, 98 and 287 ms.)

Measured with the GPU otherwise idle (52 C at the start, 82 C at the end). The denoisers take
turns, one frame each per round. This is a laptop GPU that slows down as it heats, which is why
1080p costs more than its pixel count suggests for every model. Treat the columns as a
comparison, not as what a desktop card does.

Reading:

- **Quality:** about the same as OIDN 2. A little better on the smooth scene (up to 0.9 dB over
  small), a little worse on the detailed one (0.1 dB).
- **Speed:** the port takes half to three quarters of the time of OIDN 2 base on this GPU, and
  about the time of OIDN 2 small. The two base models do about the same number of multiply-adds
  per pixel; OIDN 3's are int8, and the packed integer dot product does them faster. See below.
- No Apple or mobile numbers yet.

An earlier run while another job was heating the GPU had OIDN 3 ahead of OIDN 2 base. That
result did not survive a quiet rerun, so do not time this on a busy machine.

### Temporal

"Run temporal benchmark" on the same page, or `node examples/oidn3/run.mjs bench=temporal`. The
sequence is the synthetic capture from `tools/rt-capture/gen-synthetic.mjs`: a textured ground
plane under a moving camera, 16 frames, with exact depth and motion. The single-frame denoisers
get color, diffuse albedo and normal.

Two references, because they disagree. The capture's own reference is one sample at each pixel
centre, so it has hard, aliased edges. The temporal filter anti-aliases, and that counts as error
against it. The anti-aliased reference is the same scene at twice the resolution, 2x2 averaged.
Flicker is the mean change of the error image between frames (lower is steadier).

512x512, mean of frames 5 to 16:

| | point-sampled ref (dB) | anti-aliased ref (dB) | flicker x1000 |
|---|---:|---:|---:|
| noisy | 19.07 | 18.98 | 114.07 |
| OIDN 3 temporal | 34.66 | **36.80** | **8.56** |
| OIDN 3 spatial | 40.74 | 35.81 | 9.53 |
| OIDN 2 small | 41.77 | 35.64 | 9.90 |
| OIDN 2 | 41.80 | 35.47 | 9.76 |
| OIDN 2 large | **44.27** | 35.07 | 9.23 |

2x upscale, 256x256 (jittered) to 512x512. The single-frame denoisers run at 256x256 and are
upscaled bilinearly:

| | point-sampled ref (dB) | anti-aliased ref (dB) | flicker x1000 |
|---|---:|---:|---:|
| OIDN 3 temporal, 2x | **32.67** | **34.77** | **10.92** |
| OIDN 3 spatial + bilinear | 30.38 | 32.00 | 15.83 |
| OIDN 2 small + bilinear | 30.36 | 31.97 | 15.82 |
| OIDN 2 + bilinear | 30.37 | 32.00 | 15.51 |
| OIDN 2 large + bilinear | 30.37 | 31.99 | 14.91 |

On its first frame the temporal filter has no history and is up to 0.8 dB behind the single-frame
denoisers against the anti-aliased reference (34.80 dB). It is ahead from the second frame on.

| ms per frame at the output size (median of 10) | OIDN 3 temporal | OIDN 3 temporal, 2x upscale | OIDN 3 spatial | OIDN 2 small | OIDN 2 | OIDN 2 large |
|---|---:|---:|---:|---:|---:|---:|
| 512x512 | 16.7 | 14.5 | 14.0 | **11.9** | 19.2 | 46.8 |
| 1280x720 | 47.0 | 43.8 | 41.1 | **37.3** | 76.5 | 188.3 |
| 1920x1080 | 128.9 | 120.5 | **117.5** | 124.4 | 248.2 | 593.9 |

Same machine and method as above (52 C at the start, 82 C at the end; the 1080p row is the most
affected by heat).

Reading:

- **Quality:** against a reference without aliasing, the temporal filter is about 1 dB ahead of
  every single-frame denoiser at 1x and 2.8 dB ahead when upscaling 2x, and it flickers less.
  Against the aliased reference it is behind at 1x, because it smooths the edges.
- **Speed:** the same as the spatial filter. "Temporal" does not make the denoiser cheaper: it is
  the same network with a few more inputs, run once per frame at the output size. So upscaling
  does not make it cheaper either: 540p to 1080p costs what 1080p costs. What it saves is in the
  renderer, which can trace a quarter of the pixels at one sample each.
- This is one synthetic scene with artificial noise. The path-traced comparison is next.

### Against our real-time filters, on path-traced sequences

[SHOOTOUT-OIDN3-2026-12-25.md](../research/rt-denoiser/results/SHOOTOUT-OIDN3-2026-12-25.md):
seven captures of the pathtracer (1 sample per pixel), final colour, scored with the scorecard.
In short:

- OIDN 3 temporal has the best FLIP on five of seven captures and the best PSNR on six, ahead of
  our A-SVGF by 0.3 to 4 dB on the jittered ones, and is as steady as our filters.
- It follows a light switch in the same frame.
- It loses on the clean Cornell box, whose reference is aliased (it smooths edges).
- At 1080p it takes about 130 ms where our SVGF takes 7.7 ms.

## What is left

- **Moving objects and upscaling on path-traced input.** The shoot-out captures have a moving
  camera and a light switch, at 1x. No moving objects yet, and the 2x numbers are synthetic only.
- **The `TemporalDenoiser` interface** in `denoiser-core`. The temporal filter has its own
  `denoise()` for now; the shared interface needs specular albedo and an output size added.
- **Apple and mobile timings.**
- **Speed.** Spatial at 1080p, GPU time in dawn: 198 ms with the FP32 kernels, 82 ms with the
  integer ones (3x3 convolutions 120 to 40 ms, 1x1 49 to 22 ms, feature heads 16 to 8 ms). The
  3x3 kernel now does about 4.5 trillion multiply-adds per second (TMAC/s), the 1x1 about 2.
  The input embedding (7 ms) is a small float network with FP16 rounding and stays as it is.
  Tried and of no use here: turning off Dawn's bounds checks, bigger tiles and more pixels per
  thread (slower past the shapes above), Vulkan instead of D3D12 (79 against 82 ms). The GPU
  was at full clock and power. Not tried: fusing the expansion and projection so the wide
  tensor is never stored. FP16 sums (2x on Apple GPUs for OIDN 2) are not exact here. The
  shapes are tuned on one NVIDIA GPU only; whether the integer dot product is as fast on Apple,
  AMD, Intel and mobile GPUs is unknown.
- **Subgroup matrices, experimental: `tuning.matrix`.** `mma.ts` runs every convolution
  (3x3, 1x1 and the feature heads) as small matrix products on
  `chromium-experimental-subgroup-matrix`. Two flavours, both bit-identical to the reference:
  - **int8** (`i8 -> i32`, 16x16x32: NVIDIA through Vulkan). int8 matrices load from packed
    bytes, which is how the activations are stored, so pixels load straight from the tensor.
  - **float** (f32 or f16 operands, FP32 sums) for devices that list float matrices only
    (Apple: f32 8x8x8). The workgroup first copies its input patch to workgroup memory as
    floats. f32 cannot run on the RTX 3060; the kernel is checked there with f16 -> f32 at
    16x16x16 and at 16x8x8, which uses the block sizes of Apple's 8x8x8.

  | spatial, GPU time in dawn.node, RTX 3060 | D3D12, integer | Vulkan, int8 matrix | Vulkan, f16 matrix 16x16x16 |
  |---|---:|---:|---:|
  | 512x512 | 14 ms | 7.6 ms | 9.4 ms |
  | 1280x720 | 42 ms | 24.5 ms | 28 ms |
  | 1920x1080 | 81 ms | 47 ms | 53 ms |

  At 1080p the int8 flavour takes 16 ms for the 3x3 convolutions (integer kernels: 38), 9 ms
  for the 1x1 (18) and 4 ms for the heads (7.5). What is left is spread out: the two largest
  convolutions 8 and 6 ms, the embedding 8 ms. With Dawn's bounds checks off
  (`toggles=disable_robustness`, not something a browser allows) the frame is 33 ms, so a
  third of the remaining time is bounds checks on the matrix loads.
  Limits: Chrome on Windows runs on D3D12, which has no subgroup matrices with any flag, so
  on NVIDIA this reaches dawn.node and Vulkan browsers only. On a Mac it needs Chrome's
  unsafe-WebGPU flag. See [oidn3-mac.md](oidn3-mac.md).
- **Rounding.** `round(a * scale + bias)` is fused into one operation on Vulkan, which moved a
  few values by one to three codes. The kernels now round the product on its own (`prod` in
  shaders.ts), and D3D12 and Vulkan are both bit-identical to the reference. Metal is unchecked.
  On 2026-12-28 the checks also passed on a software Vulkan driver (Mesa 25.2.8 lavapipe, dawn.node,
  Linux): spatial at 512x512, 500x300 and 1280x720 with both kernels, temporal at 1x, 1.5x and 2x
  over 8 frames, every integer tensor identical. 1080p did not run there: the driver's storage
  buffer limit is 128 MB. This is a check of the arithmetic, not a stand-in for real GPUs.
- **Memory.** No tiling, about 500 MB at 1080p. Upstream's alpha does not tile either.
- **Hosting the weights.** The default URL is the `models-v4` tag of `pmndrs/denoiser-weights`; its
  status is in [the release plan](../status/v3-release-plan.md). A copy is in
  `packages/denoiser-oidn3/tzas`.
- **A check against native OIDN 3** on an Intel Arc GPU.
