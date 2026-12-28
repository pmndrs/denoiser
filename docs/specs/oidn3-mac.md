# OIDN 3 on a Mac: what to test

The port (`packages/denoiser-oidn3`, branch `v3`) has only run on an RTX 3060 on Windows.
This is the list for the first session on a Mac: check it is still exact, time it, and try the
matrix kernel. Background: [oidn3.md](oidn3.md).

## Setup

```sh
git checkout v3 && git pull && git lfs pull --include 'packages/denoiser-oidn3/tzas/*' && yarn
yarn build:lib && yarn workspace @pmndrs/denoiser-oidn3 build
mkdir -p ~/dawn && (cd ~/dawn && npm i webgpu)      # dawn.node
export DAWN_NODE=~/dawn/node_modules/webgpu/index.js
python3 -m pip install numpy                         # for the reference
```

The reference outputs ("taps") are not in git. Make them (a minute or two each):

```sh
SP=packages/denoiser-oidn3/tzas/rtvsd_col_alb_nrm_i8.tza
TP=packages/denoiser-oidn3/tzas/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza
N=tools/oidn-native-compare
for s in 512x512 500x300 1280x720 1920x1080; do
  python3 tools/oidn3-reference/dump_taps.py $SP $N/color.pfm $N/albedo.pfm $N/normal.pfm /tmp/taps$s --size $s
done
node tools/rt-capture/gen-synthetic.mjs --frames 12 --size 256
C=tools/rt-capture/captures/synthetic-plane
python3 tools/oidn3-reference/dump_temporal.py $TP $C /tmp/ttaps1x --frames 8
python3 tools/oidn3-reference/dump_temporal.py $TP $C /tmp/ttaps2x --frames 8 --scale 2
python3 tools/oidn3-reference/dump_temporal.py $TP $C /tmp/ttapsodd --frames 8 --crop 250x190
```

## 1. Is it still exact?

```sh
for s in 512x512 500x300 1280x720 1920x1080; do
  node tools/oidn3-reference/verify.mjs $SP /tmp/taps$s backend=metal runs=4
  node tools/oidn3-reference/verify.mjs $SP /tmp/taps$s backend=metal runs=4 kernel=float
done
for t in ttaps1x ttaps2x ttapsodd; do node tools/oidn3-reference/verify-temporal.mjs $TP /tmp/$t backend=metal; done
```

Expected: `PASS`, and every `skip*` and `features*` line reads `0 of ... differ`.

If those tensors differ by one to three codes, the compiler is fusing a multiply and an add in
the rounding step. That happened on Vulkan and is fixed by `prod` in `shaders.ts`, which Metal
has not been checked against. If `prod` does not hold on Metal, that is the first thing to fix.

## 2. Time it

In Chrome (starts headless Chrome itself; the page is `examples/oidn3`):

```sh
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-1024 --size 1024 --frames 16
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-512 --size 512 --frames 16
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-256 --size 256 --frames 16
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-256-jitter --size 256 --frames 16 --jitter
node examples/oidn3/run.mjs bench=temporal
```

Per layer, in dawn.node:

```sh
node tools/oidn3-reference/verify.mjs $SP /tmp/taps1920x1080 backend=metal runs=6 profile=1 top=20
```

The numbers to beat, RTX 3060 laptop, Chrome, ms per frame:

| | OIDN 3 temporal | temporal, 2x | OIDN 3 spatial | OIDN 2 |
|---|---:|---:|---:|---:|
| 512x512 | 16.3 | 14.9 | 13.9 | 19.2 |
| 1280x720 | 48.7 | 42.5 | 41.2 | 74.6 |
| 1920x1080 | 116.1 | 106.2 | 101.0 | 213.3 |

## 3. Tune the integer kernels

The workgroup shapes were tuned on NVIDIA. Each is `pixels wide . pixels high . output words`:

```sh
V="node tools/oidn3-reference/verify.mjs $SP /tmp/taps1920x1080 backend=metal runs=6 profile=1 top=6"
for t in 2.2.8 4.2.4 4.2.6 2.2.4 4.4.2; do $V tileShape=$t; done      # 3x3, default 2.2.8
for t in 2.1.16 2.2.8 2.1.8 4.1.8; do $V pointShape=$t; done           # 1x1, default 2.1.16
for t in 2.1.8 2.2.4 2.1.4; do $V feShape=$t; done                     # heads, default 2.1.8
$V kernel=float                                                         # FP32 kernels instead
```

Sums to watch in the profile: the `*.spat_conv` lines (3x3), `expd`/`proj` (1x1), `fe_conv`
(heads), `embed`. If a different shape wins by more than a few percent, make it the default for
Apple in `denoiser.ts`.

## 4. The matrix kernel

Chrome needs `--enable-unsafe-webgpu` (the runner passes it). In dawn.node, `matrix=1` turns the
feature on.

First, what does the Mac list? In Chrome's console:

```js
(await (await navigator.gpu.requestAdapter()).requestDevice({ requiredFeatures: ['chromium-experimental-subgroup-matrix'] })).adapterInfo.subgroupMatrixConfigs
```

- If there is an `i8 -> i32` entry: unexpected and good. `matrix=1` picks it by itself.
- If there are only float entries (what we saw last time: f32 8x8x8), use the float flavour:

```sh
M="node tools/oidn3-reference/verify.mjs $SP /tmp/taps1920x1080 backend=metal runs=6 profile=1 top=6 matrix=1 matrixConfig=f32.8.8.8"
$M                                                   # must PASS with 0 differing
for t in 4.2 4.4 2.4 8.2 8.4; do $M matrixTile=$t; done     # 3x3: rows . blocks of 8 channels
for t in 2.4 2.8 4.4 4.8; do $M matrixPoint=$t; done        # 1x1
for t in 2.8 2.16 4.8; do $M matrixHead=$t; done            # heads
node examples/oidn3/run.mjs bench=temporal matrix=1         # the same in Chrome
```

What is known going in:

- The float flavour has never run with f32. It is checked on NVIDIA with f16 operands at
  16x16x16 and 16x8x8, bit-identical.
- Do not use f16 on Apple: its f16 matrices sum in f16, which is not exact for these sums. f32 is.
- The float flavour copies each input patch to workgroup memory first, so it is not obviously
  faster than the integer kernels. On NVIDIA f16 matrices gave 53 ms against 81 ms at 1080p. For
  OIDN 2 on an M5 Pro, matrices were about 25% faster than plain WGSL.
- Blocks are 8 channels on Apple and 16 on NVIDIA, so the defaults (tuned for 16) are probably too
  small. Start the sweeps above at twice the block counts.

## 5. Phones

The integer kernels need the WGSL feature `packed_4x8_integer_dot_product`; without it the port
falls back to the FP32 kernels. Open `examples/oidn3` on a phone, run the benchmark at 512x512
and 1280x720, and note which kernel it used (`denoiser.kernel`).

## What to bring back

- PASS or FAIL for step 1, on which backend and chip.
- The Chrome table of step 2.
- The best shapes of steps 3 and 4 and their times, and whether matrices beat the integer kernels.
- The matrix configurations the Mac lists.
