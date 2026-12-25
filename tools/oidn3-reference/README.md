# OIDN 3 reference

Native OIDN 3 (alpha) only runs on Intel Arc GPUs. This folder is what we check the WebGPU port
against instead: the same math in NumPy, written from the `oidn3` branch's device code.

- `oidn3_ref.py`: both viewport filters (`denoise` and `TemporalDenoiser`). Also a CLI for the
  spatial one: `python oidn3_ref.py <weights.tza> color.pfm albedo.pfm normal.pfm -o out.pfm`
- `dump_taps.py`: runs it and writes the intermediate tensors and the output as raw files.
- `verify.mjs`: runs `packages/denoiser-oidn3` in dawn.node on the same inputs and compares.
- `dump_temporal.py` and `verify-temporal.mjs`: the same for the temporal filter, over the frames
  of a capture (`tools/rt-capture`).

```sh
yarn workspace @pmndrs/denoiser-oidn3 build
W=packages/denoiser-oidn3/tzas/rtvsd_col_alb_nrm_i8.tza
N=tools/oidn-native-compare
python tools/oidn3-reference/dump_taps.py $W $N/color.pfm $N/albedo.pfm $N/normal.pfm /tmp/taps [--size 1920x1080]
DAWN_NODE=/path/to/node_modules/webgpu/index.js node tools/oidn3-reference/verify.mjs $W /tmp/taps
```

Needs Python with NumPy, and `npm i webgpu` somewhere for dawn.node.

`verify.mjs` prints `PASS` when:

- with the reference's own input embedding, every activation and feature tensor is identical, and
- the end-to-end output is within 50 dB PSNR of the reference (it is about 68 dB; the difference is
  FP16 rounding in the input embedding and the filters).

Options: `backend=d3d12|vulkan|metal`, `kernel=dot|float`, `runs=10`, `tune=16.4.16.4`.

## Temporal

```sh
node tools/rt-capture/gen-synthetic.mjs --frames 12 --size 256
W=packages/denoiser-oidn3/tzas/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza
C=tools/rt-capture/captures/synthetic-plane
python tools/oidn3-reference/dump_temporal.py $W $C /tmp/ttaps --frames 8 [--scale 2] [--crop 250x190] [--test-jitter]
DAWN_NODE=... node tools/oidn3-reference/verify-temporal.mjs $W /tmp/ttaps
```

`dump_temporal.py` turns the capture's buffers into OIDN 3's inputs (color = diffuse x albedo +
specular x f0, depth = -viewz, motion scaled from NDC to pixels) and prints PSNR against the
capture's reference. `--scale` upscales, `--crop` uses a corner of the capture to get an odd
size, `--test-jitter` applies a jitter the capture was not rendered with (it tests the math, not
the quality).

`verify-temporal.mjs` prints `PASS` when every frame's output is within 40 dB of the reference
(it is about 60 dB) and, on the first frame with the reference's embedding, the features are
identical. Later frames cannot be compared that strictly: each one starts from the previous
output, so rounding differences carry over.

The reference has not been compared with native OIDN 3 output. That needs an Intel Arc GPU.

## Subgroup matrices

`matrix=1` on `verify.mjs` and `verify-temporal.mjs` runs the subgroup-matrix kernel
(`backend=vulkan` on NVIDIA, `backend=metal` on a Mac; on Windows copy
`C:\Windows\System32\vulkan-1.dll` next to `webgpu/dist/win32-x64/dawn.node`).
`matrixConfig=T.M.N.K` picks the matrix configuration, for example `i8.16.16.32` or `f32.8.8.8`;
`matrixTile`, `matrixPoint` and `matrixHead` (`rows.blocks`) shape the workgroups of the 3x3
convolutions, the 1x1 convolutions and the feature heads. `mma-i8.mjs` measures the matrix
units' peak rate.
