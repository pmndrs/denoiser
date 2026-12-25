# Eval 2026-12-25: NVIDIA (RTX 3060 Laptop, Windows)

The same 25 cases as [eval-2026-10-08-quiet](eval-2026-10-08-quiet.md), for the first time on NVIDIA. Chrome on
Windows (D3D12), and dawn.node (npm `webgpu` 0.6.2, Vulkan) for the subgroup-matrix kernel, which Chrome on Windows
cannot use. The reference is native OIDN 2.5.1 on the CPU, with the same weights.

## Quality

All 25 cases, with the two fixes below. Difference from native OIDN on the CPU:

| runtime | PSNR | largest 8-bit difference |
|---|---|---|
| WGSL fp16 (what users get) | 66–70 dB | 1, and 2 in one case |
| WGSL fp32, portable kernel | 72–84 dB | 1 |
| WGSL fp16, matrix kernel (dawn.node) | 74–78 dB | 1 |
| WebNN fp16 | 69–76 dB | 1 |
| WebNN fp32 | 72–84 dB | 1 |
| HF kernels fp16 | 74–78 dB | 1 |
| HF kernels fp32 | 72–84 dB | 1 |

ORT is not in the table: it computes several models wrong on any GPU (`tools/ort-webgpu-aux-repro`).

**Two fixes came out of this run**

- **The 5-LSB case** (`eiffel/rt_ldr_calb_cnrm`, on every runtime, on Apple and NVIDIA). Our networks capped
  activations at 6 (ReLU6). OIDN uses plain ReLU. In this image two layers reach 6.92 and 6.71 at the left edge. A
  numpy version of the network matches native OIDN with plain ReLU, and matches our old output with the cap. Without
  the cap the case is 1 LSB (fp32) or 1 to 2 LSB (fp16). PR 103.
- **`denoiser/kernels` did not load.** The Hub kernels moved to a manifest our pinned loader cannot read. PR 102.

## Speed

1080p, `denoiseTextures`, warm median in ms, two rounds. Every run started at 64 °C or below. A laptop GPU still slows
down under load, so read these as ranges, not as exact numbers.

| runtime | `rt_ldr_small` | `rt_ldr_calb_cnrm` | `rt_hdr_calb_cnrm_large` | GPU clock |
|---|---|---|---|---|
| native OIDN, CUDA | 32 | 50 | 81–83 | 1.4–1.7 GHz (large) |
| **Chrome** | | | | |
| WGSL fp16 | 86–106 | 175–194 | 614 | 0.9–1.4 GHz |
| WGSL fp32, portable | 92–99 | 181–206 | 644–646 | 0.9–1.4 GHz |
| WebNN fp16 (needs a flag) | 140–153 | 351–368 | 773–792 | 1.1–1.6 GHz |
| WebNN fp32 (needs a flag) | 239–278 | 540–738 | 3665–3719 | 1.4–2.0 GHz |
| **dawn.node, Vulkan** | | | | |
| WGSL fp16, portable | 47–49 | 99–101 | 261–383 | 0.9–1.6 GHz |
| WGSL fp16, matrix kernel | 24–28 | 43–44 | 102–103 | 1.5–1.8 GHz |

- **In Chrome, WGSL is about 3x (small) to 7x (large) slower than native CUDA.** Part of that is heat: Chrome's runs had
  the lowest clocks.
- **WebNN is slower than WGSL on all three models.** On the M5 it is the other way round for base and large. `AutoRuntime`
  picked WebNN for those up to 2.3.0. From 2.4.0 it picks WGSL on NVIDIA GPUs (PR 106). Few users were affected, because
  WebNN still needs a Chrome flag.
- **The matrix kernel is 1.7 to 2.6x faster than the portable one, and about as fast as native CUDA.** Browsers on
  Windows cannot use it: Chrome runs on D3D12, which has no subgroup matrices. It is also off by default for fp16 models
  (`subgroupMatrix: 'auto'`), because it was slower there on Apple.
- The same portable kernel is about twice as fast on Vulkan as in Chrome on D3D12. We have not looked into why.
- The `16x8x16` matrix shape was a little faster than the default `16x16x16` in the network-only bench at 720p (12.0–12.8
  against 12.8–13.9 ms), and unclear at 1080p. The default stays.

## FidelityFX: subgroups are not worth it here

GPU time at 1080p in Chrome, median of 100 frames: shadows 0.83 ms, reflections 2.4 to 2.5 ms.

FFX uses wave operations in a few places where we use workgroup memory. We tried two of them with WGSL subgroups, and
also removed that step completely to see the most it could save:

| pass | now | with subgroups | step removed |
|---|---|---|---|
| shadows `prepare` (the 8x4 mask) | 0.158 ms | 0.156–0.157 | 0.155 |
| reflections `reproject` (the 8x8 average) | 0.94–0.95 ms | 1.07–1.11 | 0.88–0.89 |

So there is almost nothing to win, and the reflections version is slower. The output stays the same (shadows: same
scores; reflections: PSNR equal to 7 digits). FFX's wave path for tile classification needs 64-wide waves, and NVIDIA
has 32. Not built. AMD could differ.

## Not tested

AMD, Intel and mobile GPUs. The two fixes have not run on Apple yet.
