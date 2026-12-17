# @pmndrs/denoiser-ffx

Real-time `TemporalDenoiser`s for WebGPU — a WGSL port of AMD's
**FidelityFX Denoiser** from FidelityFX SDK **v1.1.4** (MIT, see `NOTICE`).
Exposed to users as `denoiser/ffx`.

| class | signal | FFX passes |
|---|---|---|
| `FfxShadowDenoiser` | 1-spp ray-traced shadow visibility | prepare, tile classification, 3x a-trous filter |
| `FfxReflectionDenoiser` | 1-spp glossy reflections | reproject, prefilter, resolve temporal |
| `Gi1Denoiser` | diffuse GI irradiance (AMD GI-1.0's screen probes, or any per-pixel irradiance) | ReprojectGI, FilterGI x2 (from AMD Capsaicin v1.3, not the FidelityFX SDK) |

```ts
import { FfxShadowDenoiser } from 'denoiser/ffx';

const shadows = new FfxShadowDenoiser(device);
shadows.configure({ width, height });
// every frame, after the frame's inputs are submitted:
if (cameraCut) shadows.resetHistory();
const mask = shadows.dispatch(
  { visibility },                        // r32float / r16float / r8unorm, 1 = lit
  { depth, normal, motion },             // FrameGuides (motion = NDC current - previous)
  { view, projection, prevView, prevProjection, near, far },
);
// `mask` (rgba16float, .r = denoised visibility) is valid until the next dispatch.
```

`Gi1Denoiser` is AMD GI-1.0's image-space GI denoiser, ported from AMD Capsaicin v1.3
(MIT, see `NOTICE`): a temporal accumulation with an adaptive history length (up to 64
frames) and a separable blur where the history is short (disocclusions). It takes
`DiffuseInputs.radiance` and the usual guides; `encode(encoder, ...)` records into the
caller's encoder; `hintInAlpha` reads GI-1.0's keep/discard hint from `radiance.a`; the
optional `guides.previousDepth` / `previousNormal` save its own history copy.
Two port additions, on by default: `historyClamp: 'neighbourhood'` keeps a short history
(about 4 samples) and clips the long one to it within two standard errors, so lighting
changes are followed in a few frames (`'none'` is Capsaicin's history, which lags 45-160
frames), and `changeReset` keeps the history short for 8 frames inside
`inputs.changedRegions` (world boxes where the scene changed, or `'everything'`).

For moving emitters, try `adaptiveHistory: 1` with local `changedRegions`. The
default is zero. Inside a local box, GI-1 checks whether the current luminance
change agrees with the previous smoothed residual relative to recent noise.
Strong agreement lets the incoming sample take up to about 71% of the blend.
Global events keep the original soft reset. Values between zero and one reduce
the effect. This trades temporal stability for a faster response.

For diagnostics, `historyInAlpha: true` writes the effective sample count into
output alpha. Values at or below zero indicate no reusable history. The normal
output uses alpha one. This option is independent of `hintInAlpha` on the input.
The example page's `?checks=receiver-response` tests both toggles on a step
with local and distant change boxes.

See `docs/specs/temporal.md` (FidelityFX port and GI-1.0 port sections) for conventions,
deviations from AMD's source and measured quality / cost, and
`examples/ffx-denoiser` for the test bed (`gi1.html` for the GI-1.0 checks).
