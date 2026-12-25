# OIDN 3 on WebGPU: where it stands, 2026-12-25

Intel released the OIDN 3 alpha with weights and no documentation. Native, it runs on Intel Arc
only. We ported both of its filters to WebGPU (`packages/denoiser-oidn3`, branch `feat/oidn3`),
with Intel's weights unchanged, and measured it against OIDN 2 and our real-time filters.

Details: [the spec](../../../specs/oidn3.md), [the shoot-out](SHOOTOUT-OIDN3-2026-12-25.md),
[the Mac plan](../../../specs/oidn3-mac.md).

## Summary

- **It works and it is exact.** Every layer's output is bit-identical to a NumPy reference
  written from Intel's code, on D3D12 and on Vulkan, for both filters, at odd sizes and at 2x
  upscale. The reference itself has not been compared with native OIDN 3: that needs an Arc GPU.
- **Quality: the temporal filter is the reason to use it.** On path-traced sequences at 1 sample
  per pixel it has the best FLIP on 5 of 7 captures and the best PSNR on 6, is as steady as our
  filters, and follows a light switch in the same frame. The spatial filter is OIDN 2 quality.
- **Speed: twice OIDN 2, not real time at 1080p.** In Chrome on an RTX 3060 laptop the temporal
  filter takes 116 ms at 1080p (OIDN 2: 213 ms). It started at 593 ms.
- **There is another 1.7x behind a flag.** On the GPU's matrix units 1080p takes 47 ms of GPU
  time against 81. Chrome on Windows cannot reach them. A Mac with the unsafe-WebGPU flag can, and
  that kernel is written but not yet timed there.

## Speed

Chrome 159, RTX 3060 Laptop (D3D12), milliseconds per frame, output size:

| | OIDN 3 temporal | OIDN 3 temporal, 2x upscale | OIDN 3 spatial | OIDN 2 small | OIDN 2 | OIDN 2 large |
|---|---:|---:|---:|---:|---:|---:|
| 512x512 | 16.3 | 14.9 | 13.9 | 11.3 | 19.2 | 47.7 |
| 1280x720 | 48.7 | 42.5 | 41.2 | 37.6 | 74.6 | 177.9 |
| 1920x1080 | 116.1 | 106.2 | 101.0 | 108.4 | 213.3 | 521.1 |

This laptop GPU slows as it heats, so 1080p costs more than its pixel count suggests. Our SVGF
takes 7.7 ms at 1080p on the same machine: OIDN 3 is 15 times that.

How the 1080p temporal time came down:

| step | ms |
|---|---:|
| first port | 593 |
| 3x3 convolutions: tiles staged in workgroup memory, FP32 matrix products | 334 |
| 1x1 convolutions on the same idea | 296 |
| integer kernels (`dot4I8Packed`) | 134 |
| feature heads on the 1x1 kernel, cheaper skip connections | 116 |

With subgroup matrices (dawn.node on Vulkan, spatial filter, GPU time):

| | integer kernels | int8 matrices | f16 matrices |
|---|---:|---:|---:|
| 512x512 | 14 ms | 7.6 ms | 9.4 ms |
| 1280x720 | 42 ms | 24.5 ms | 28 ms |
| 1920x1080 | 81 ms | 47 ms | 53 ms |

What limits it now:

- **In the browser**, the integer dot product. The kernels run at about 4.5 trillion
  multiply-adds per second against a measured peak of 7.6 for that instruction. There is no big
  step left on this path.
- **On the matrix path**, memory traffic and bounds checks. The matrix units peak at 43.7
  trillion; the kernel reaches about 12. With Dawn's bounds checks off the 1080p frame drops from
  47 to 33 ms, which a browser does not allow.
- **We have no native number to compare with.** Native OIDN 3 runs on Intel Arc only, and we have
  not run native OIDN 2 on this GPU.

## Quality

From the shoot-out, 1 sample per pixel, against many-sample references:

- OIDN 3 temporal against our A-SVGF on the jittered captures: 0.013 to 0.036 better FLIP,
  0.3 to 4.0 dB better PSNR.
- The single-frame denoisers (OIDN 2, OIDN 3 spatial) flicker 6 to 27 times more than it in still
  regions.
- It needs a few frames: the first frame is about 1 dB behind OIDN 3 spatial.
- It smooths edges, so it scores badly against an aliased reference (the clean Cornell box).
- 2x upscale on the synthetic sequence: 34.8 dB against 32.0 dB for denoising at half size and
  scaling up. Not yet measured on path-traced captures: those were rendered at one size.

Nothing in the network can be tuned by us: the weights are Intel's and the arithmetic is exact.
Quality work from here is about what we feed it (jitter, motion vectors, albedo and roughness
conventions), which is checked for our captures and written down in the spec.

## Where it is usable

| output size | Chrome, 3060 laptop | frames per second |
|---|---:|---:|
| 512x512, temporal | 16 ms | 60 |
| 1280x720 from 640x360, temporal 2x | 43 ms | 23 |
| 1920x1080 from 960x540, temporal 2x | 106 ms | 9 |

So: not a drop-in for the real-time filters at full resolution. It fits where a tenth of a second
is acceptable, or where the output is small.

## Demo ideas

In order of how well they suit what we have:

1. **Path tracer preview that cleans up as you stop.** Move the camera with our fast filter, and
   run OIDN 3 when the camera rests or every few frames. A tenth of a second is invisible there,
   and this is how OIDN is used in most tools. Works on the web today.
2. **Compare slider on recorded sequences.** The shoot-out captures played back with a slider
   between noisy, SVGF, OIDN 2 and OIDN 3 temporal. Shows the steadiness, which stills cannot.
   It is a video, so the frame time does not matter.
3. **Small live viewport.** 640x360 rendered, 1280x720 shown, about 23 frames per second on this
   laptop and more on a desktop card. Honest about the cost, and it shows the upscaler.
4. **Light-switch clip.** The one place it clearly beats our filters: lamps off, and the image
   is right in the same frame. A short side-by-side.

**Built: `examples/oidn3-live`**, a mix of ideas 1 and 3. A small path tracer at one sample per
pixel with an orbiting camera, denoised every frame, switchable between noisy, spatial, temporal,
temporal with 2x upscale and a converged reference. With the temporal filter it runs at 65 frames
per second at 640x360 and 27 at 960x540 in Chrome on this laptop. At these sizes the network is
fast enough to run every frame, so it needs no second filter for when the camera moves.

**Built: `examples/oidn3-compare`**, idea 2. A compare slider over the seven recorded shoot-out
sequences: any two of noisy, reference, OIDN 3 temporal and spatial, OIDN 2, A-SVGF, SVGF,
recurrent and accumulate, frame by frame. It plays recorded video, so it needs no WebGPU and runs
anywhere. The videos (265 MB) are made by `export.mjs` and are not in git; putting the page on the
web means hosting them somewhere.

## Open

- Mac and mobile timings, and the matrix kernel on Apple: [the Mac plan](../../../specs/oidn3-mac.md).
- Weights hosting: the two files (1.8 MB each, Apache 2.0) are in the package folder; users serve
  them themselves for now.
- A native baseline: OIDN 2 on CUDA would tell us what the same GPU does natively. It needs
  Intel's binary downloaded.
- The reference against native OIDN 3: needs an Arc GPU.
- 2x upscale on path-traced captures: needs captures rendered at half size with jitter.
