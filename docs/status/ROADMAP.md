# Roadmap & positioning

_Next steps, open decisions and watching: updated 2026-12-25 against `main` at `8b690da` (npm 2.3.0). The
comparison tables above them are from 2026-10-08. [STATUS.md](STATUS.md) is July history. This doc is the strategic view: where we stand vs v1 and native
OIDN, what the library is for, what is shipped, and what is next._

Numbers below come from [eval-2026-10-07](eval-2026-10-07.md) and
[eval-2026-10-08-quiet](eval-2026-10-08-quiet.md) (the authoritative runs, Apple
M5 Pro, Chrome 154) and from [runtimes.md](../specs/runtimes.md) /
[temporal.md](../specs/temporal.md). [eval-2026-10-08-webnn](eval-2026-10-08-webnn.md)
was measured on a contended GPU; its absolute timings are superseded.

## Where we stand

### The product, now

One `denoiser` package with subpath entries. The facade (`Denoiser.create` /
`denoise` / `denoiseTextures`) owns tiling, color transfer, autoexposure, aux
encoding and texture IO, and delegates only the U-Net to a pluggable
**`NetworkRuntime`**. The same OIDN weights run on:

| runtime | entry | state |
|---|---|---|
| automatic | `denoiser` (default), `denoiser/auto` | `AutoRuntime`: WebNN fp16 for base/large when available (not on NVIDIA, from 2.4.0), WGSL otherwise; never ORT |
| onnxruntime-web (WebGPU EP) | `denoiser/ort` | opt-in (optional peer dependency); known-wrong on some models (below) |
| HF kernels | `denoiser/kernels` | experimental; needs a device-sharing shim |
| hand-written WGSL | `denoiser/wgsl` | experimental; fastest runtime that needs no flags |
| WebNN | `denoiser/webnn` | experimental; Chrome flag; fastest on base/large on Apple, slower than WGSL on an RTX 3060 |

Plus the real-time side: the **`TemporalDenoiser`** API (`denoiser/core`) and its
first implementation, the FidelityFX shadow + reflection denoisers ported to WGSL
(`denoiser/ffx`), and a three.js entry (`denoiser/three`: the shared
`WebGPURenderer` helpers plus the `denoise()`, `ffxShadows()` and `ffxReflections()`
TSL nodes). Workspaces other than `denoiser`
are internal (private) and ship as its subpath entries.

### vs v1 (0.0.x, TensorFlow.js)

| | v1 (TFJS) | v2 (the figures below are from the ORT runtime, the default when they were measured) |
|---|---|---|
| Engine | TFJS WebGL/WebGPU, runtime graph build from TZA | ONNX on WebGPU EP, offline-converted models |
| 512² warm | 37.6 ms (9 tiles)* | **13.7 ms** (whole-frame, fp16) — 2.7× |
| 1080p warm | 188 ms (45 tiles)* | **104 ms** (whole-frame) — 1.8× |
| Precision | fp32 only usable | fp16 end-to-end (53.5 dB vs fp32) |
| GPU interop | WebGLTexture marshaling, copies | zero-copy texture in/out on a shared `GPUDevice` |
| API | stateful (set inputs, execute) | stateless per-call `create`/`denoise`/`denoiseTextures` |
| Browser coverage | WebGL fallback = near-universal | **WebGPU only** — v1 remains the answer for old browsers |
| Maintenance | TFJS is abandoned | onnxruntime-web actively developed |

\* the "v1" timing columns are the pre-optimization tiled fp32 baseline of the
NEW engine (perf-plan Phase 0) — v1 TFJS itself was never benchmarked on this
harness; treat the speedups as engine-optimization gains, not a measured
TFJS-vs-ORT comparison. The ORT numbers are from the July measurements; the
current multi-runtime numbers are in the next section.

The one true regression is coverage: no WebGL fallback by design. WebGPU is
Chrome/Edge stable, Safari 26+, Firefox (win stable/others in progress).

### vs native OIDN (OIDN 2.5.1, same weights)

**Speed, 1080p, mean over models, idle GPU (× slower than native Metal):**

| 1080p | small | base | large |
|---|---|---|---|
| native Metal | 14.3 ms | 24.8 ms | 54.2 ms |
| native CPU | 189 ms | 331 ms | 739 ms |
| ORT fp16 | 101 ms (7.1×) | 210 ms (8.5×) | runs base (see below) |
| kernels fp16 | 79 ms (5.5×) | 163 ms (6.5×) | 440 ms (8.1×) |
| **WGSL fp16** (no flags) | 33.6 ms (2.4×) | 67.0 ms (2.7×) | 167 ms (3.1×) |
| **WebNN fp16, gpu** (Chrome flag) | 31.5 ms (2.2×) | **40.1 ms (1.6×)** | **65.4 ms (1.2×)** |

At 512²: WGSL fp16 is fastest on small (4.6 ms vs WebNN 6.4, native 2.7); WebNN
is fastest on base/large (7.3 / 10.8 ms vs WGSL 8.7 / 21.0, native 4.0 / 7.8).
Every GPU web runtime beats native **CPU**.

- **The July "~4× off native Metal, unreachable from WGSL" conclusion is
  superseded.** The 2026-07 spike (kernel-spike, NO-GO at ≤1.32×) benchmarked
  generic tiled conv kernels against ORT. The shipped WGSL runtime fuses the
  whole U-Net into one encoder, runs the conv with runtime-looped taps and f16
  partial sums, and gets to 2.4–3.1× of native Metal (and ~3× faster than ORT);
  the experimental subgroup-matrix kernel helps fp32 (39.5 / 76.3 / 186 ms) but
  not fp16. WebNN (CoreML) gets within 1.2–1.6× on base/large.
- **Quality: parity on kernels, WGSL and WebNN.** fp32 70–84 dB, within 1 LSB of
  native CPU on every model; fp16 within 1–2 LSB (WebNN on the Neural Engine ≤2).
  One open case: `eiffel/rt_ldr_calb_cnrm` is 5 LSB off on *all* runtimes
  identically. Cause: the runtimes use ReLU6 where OIDN uses plain ReLU. The fix is PR 103.
- **ORT is wrong on some models.** The 6-channel (`*_alb`) and 9-channel
  `*_alb_nrm` models come out at 32–40 dB (up to 120 LSB; up to 4.8 dB lost vs
  the converged reference). `splitAux` only fixes the clean-aux (`*_calb_cnrm`)
  models. The large topology is also wrong on ORT-WebGPU; the ORT runtime now
  falls back to the base model for `*_large` with a console warning. The upstream
  cause is the onnxruntime WebGPU Conv (issue filed, microsoft/onnxruntime#29651).
- **Features: subset.** RT (interactive/final-frame) models; native OIDN also has
  RTLightmap models (not converted yet) and temporal models (OIDN 3.x, upstream
  not released).
- **Validation scope.** Everything above is from one M5 Pro, where the WGSL kernels
  were tuned. An RTX 3060 has since been measured: same quality, other speed order
  ([eval-2026-12-25-nvidia](eval-2026-12-25-nvidia.md)). AMD, Intel and phones are
  untested.

### Real-time (temporal)

`TemporalDenoiser` is a synchronous encode-and-submit per-frame API with
`@pmndrs/upscaler` conventions (NDC-delta motion, unjittered projection + jitter,
`resetHistory()`). `denoiser/ffx` implements it for shadows and reflections (AMD
FidelityFX SDK v1.1.4, MIT). At 1080p on an idle GPU: **shadows 0.49 ms,
reflections 1.66 ms**. Quality on the test bed: shadows 34.24 dB (25.06 dB in
penumbrae) vs 17.63 dB noisy with half the flicker of spatial-only; reflections
23.46 dB vs 18.05 dB noisy, flicker halved vs spatial-only at about 1 dB PSNR cost
under fast motion and a dark bias of ~0.04 (inherited from FFX). The OIDN RT
weights remain single-frame; a neural temporal mode waits for OIDN 3.x.

## Use cases (and whether we serve them today)

| Use case | Works? | Example today | Gap |
|---|---|---|---|
| three.js WebGPU path tracing (progressive) | ✅ flagship; zero-copy, shared device | `three-pathtracer-webgpu`, `ldraw-eiffel` | pathtracer dep is early-stage upstream (npm 0.0.28, three r187) |
| Real-time shadows / reflections in a raster or hybrid renderer | ✅ `denoiser/ffx` (raw WebGPU) | `examples/ffx-denoiser`, `examples/three-temporal` (TSL nodes; against three's `recurrentDenoise()`) | — |
| Denoise a static render (image/canvas → image) | ✅ simplest API path | Phase B hello-world / gallery | — |
| In-pipeline for ANY WebGPU renderer (Babylon, wgpu/WASM, custom) | ✅ engine-agnostic | raw-WebGPU demo | — |
| Offline-render preview in the browser (Blender/Cycles low-spp + AOVs) | ✅ works via aux inputs | gallery | EXR/HDR loading recipe |
| Lightmap baking denoise | ⚠️ model not converted yet | none | nobody has asked; OIDN 3 will replace this filter (see Watching) |
| Photo/sensor noise | ❌ off-label — weights trained on Monte-Carlo render noise | n/a | non-goal |
| Non-WebGPU browsers | ❌ by design | n/a | point to v1 / document requirement |

## Done since the last roadmap (2026-07)

- **Phase A/B (launch work):** site + 10 demos live, docs site in the pmndrs
  layout, ONNX issue filed (microsoft/onnxruntime#29651), `@pmndrs/upscaler`
  0.1.0 released. See [phase-b-plan.md](phase-b-plan.md) and STATUS. `denoiser` 2.0.0 to 2.3.0
  are on npm (issue #12 closed).
- **Runtime seam** (`NetworkRuntime` / `NetworkSession` / `NetworkBinding`) with
  byte-identical output (16 regression hashes) and a runtime-parametric bench and
  regression suite.
- **Package split** into internal workspaces shipped as subpath entries of the one
  `denoiser` package.
- **HF kernels runtime** (experimental, zero-copy IO via kernels-allocated
  tensors) — ~1.2–1.35× faster than ORT, correct on all aux models.
- **Hand-written WGSL runtime** (experimental) — fused U-Net in one command encoder per run;
  2.5–3× faster than ORT through the facade, correct on every model, 10–90 ms model
  load.
- **WebNN runtime** (experimental) — `MLGraphBuilder` graph from the `.tza`
  weights, CoreML backend, WebNN↔WebGPU tensor export for fp16.
- **Eval harness** (`tools/eval`, `examples/eval`): 25 scene/model cases × every
  runtime × fp32/fp16 against native OIDN (CPU = ground truth, Metal = ceiling).
  This is how the parity and speed claims above are made.
- **Temporal API + FidelityFX shadow/reflection denoisers** (WGSL) with a test bed
  and measured quality/cost.
- **Docs:** [Choosing a runtime](../site/guides/choosing-a-runtime.mdx) and
  [Real-time (temporal) denoising](../site/guides/realtime-temporal-denoising.mdx)
  guides, API reference updates, and outreach write-ups for the WebNN and HF
  kernels teams (`docs/outreach/`).

## Next steps

### Open

1. **Merge PR 103 (the 5-LSB case).** Plain ReLU like OIDN, instead of ReLU6. It changes the output, so it waits for the
   OIDN eval on the M5.
2. **OIDN 3 alpha port: on `v3`, waiting for the Mac run.** Entry `denoiser/oidn3`, experimental. Both alpha
   filters (spatial and temporal) run on WebGPU with Intel's weights. The temporal one takes 116 ms at 1080p in Chrome on
   an RTX 3060 laptop. The version, the docs site and the default weights URL are prepared; exactness on Metal is not checked. It ships as 3.0.0 after the Mac run: see `docs/status/v3-release-plan.md`. Upstream is still an alpha, so its API can change.
3. **Release 2.4.0** with the defaults merged since 2.3.0 (`clampSmallSample: 'mixed'`, `ignoreLoneOccluder`, FFX
   `temporalStabilityFactor` 0.3), after they have run on Metal (issues #45, #69).

### Parked (no one is working on it)

- WGSL performance ideas: "Still on the table" in [runtimes.md](../specs/runtimes.md).
- Boil of coloured shadows, which keeps `stepTest` and `edgeBox` off with `translucency: true`.
- Tuning of the recurrent filter. It stays opt-in (#52).
- Outreach write-ups for the WebNN and HF kernels teams ([docs/outreach](../outreach/)): written, not sent.
- HF kernels as a product: waits for an injected device and external buffers. WebNN stays experimental until Chrome ships
  it without a flag. In UIs that resize often, `webnn: false` avoids its compile time per size (0.4 to 2.7 s).
- The OIDN runtimes on AMD, Intel, Qualcomm and phones: no machine here.
- ORT's wrong results on `*_alb` and `*_alb_nrm`: still there in onnxruntime-web 1.31.1. The upstream issue
  (microsoft/onnxruntime#29651) was closed for inactivity, not fixed. We warn once and name `denoiser/wgsl`.
- FFX subgroup paths: measured on the 3060, no gain, not built
  ([eval-2026-12-25-nvidia](eval-2026-12-25-nvidia.md)).
- Lightmap models, our own web-first model, a study of OIDN 2.x's engine.

### Done since 2026-10-08

- `AutoRuntime` is the default; ORT, kernels, WGSL and WebNN are public subpaths, the unfinished ones labelled experimental.
- TSL nodes: `denoise()`, `ffx*()` and `realtime*()` in `denoiser/three`.
- Diffuse, specular, shadow and occlusion denoisers (`denoiser/realtime`, experimental) and a GI-1.0 port.
- Comparisons with three's `recurrentDenoise()`: `three-temporal` (against FFX), `realtime-compare` (against OIDN).
- Denoiser into upscaler: `three-temporal/chain.html` and Pipeline Lab.
- Optional tile list for the FFX reflections (PR #26).
- OIDN runtimes measured on an RTX 3060. `AutoRuntime` picks WGSL there instead of WebNN.
- npm 2.0.0 to 2.3.0 with provenance, docs redirect, public FFX test bed.

## Watching (not open issues)

Things that wait on someone else, or that nobody has asked for. They were issues until 2026-12-06; the closed
issues keep the detail. Reopen one, or open a new issue, when its trigger happens.

| What | Trigger | When it happens | Detail |
|---|---|---|---|
| OIDN 3 | **Partly happened:** the upstream branch `oidn3` became 3.0.0-alpha on 2026-12-24 (no tag, no release). It has a spatial filter and a temporal denoise-and-upscale filter with int8 weights. Upstream says the API is not stable. Milestones on 2026-12-25: beta 2027-02-01, release 2027-03-31. | The alpha is ported and waits for the Mac run (Next steps, 2). At the beta and the release, take the new weights and check the network again. | #18, #16, `docs/research/nppd-fssa.md` |
| FSSA | Weights, training data and script are published. | Scope FSSA Mini if adaptive sampling is wanted in the path tracer. | #18 |
| Weights over about 20 MB | A non-OIDN or large model is about to ship. | Pick the host (leaning Hugging Face Hub), publish fp16 inference weights only, clear the license chain first. | #19 |
| Learned filter weights for one realtime signal | OIDN 3's real-time model is measured, and the hand-tuned shadow filter still boils. | Run the bounded experiment on shadows. | #46, `docs/research/learned-filter-weights.md` |
| RTLightmap models | Someone needs lightmap denoising. OIDN 3 replaces this filter with `RTLightmapDenoise`, not in the alpha yet. | Convert both with `tools/onnx-convert`, check parity, push a new weights tag. | #6 |
| 27 transitive audit advisories | One of them reaches a runtime dependency of the published package. | Pin with `resolutions`. Today all are dev-only. | #4 |
| Gain of the spike clamp on SH diffuse | A path-traced capture with ray directions (`diffuse_dir`) exists. | Replay it with `fireflyClamp` 0 and 16, `payload: 'sh'`. The clamp is written and off by default. | #54 |
| Coverage input: the hallway in motion, diffuse with a smooth sky fallback | Someone wants `input: 'coverage'` for a moving camera or for diffuse. | Measure both. The hallway has no reference, so only flicker can be scored there. | #23, `docs/research/rt-denoiser/results/COVERAGE-INPUT.md` |

## Non-goals (documented so we stop re-litigating)
- Photo denoising (wrong training domain).
- WebGL fallback (v1 exists; WebGPU-only is the point of v2).
- Reusing the single-frame RT weights per frame as a "temporal" mode (it would
  flicker); real-time goes through `TemporalDenoiser` filters and, later, OIDN 3.x.
- ~~Custom WGSL conv engine~~ — **no longer a non-goal; shipped** as
  `denoiser/wgsl` (the July NO-GO was for generic conv kernels benchmarked against
  ORT, not for a fused whole-network runtime).
