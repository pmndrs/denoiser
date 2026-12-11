# Jittered input, second look (issue #51)

_2026-11-29, agent J of the overnight sprint (spec author / implementer; RULES.md §8: no NRD / NRD-Sample code, README,
fork or port opened, no DLSS Ray Reconstruction internals). One time-boxed session: 6 of 8 allowed GPU runs (2–4.5 min each), about one hour of work.
Follows [JITTER-EDGE-HISTORY.md](https://github.com/pmndrs/denoiser/blob/fix/jitter-edge-history/docs/research/rt-denoiser/results/JITTER-EDGE-HISTORY.md)
(parked branch `fix/jitter-edge-history`, Classroom on an M5 Pro). Nothing from that branch was merged or ported._

## Issue-ready summary (for #51)

> Second look on grey Sponza (640×360 → 1280×720, plain 1-spp path tracing, upscaler jitter, still camera + a strafe; RTX 3060, deterministic runs):
> - 18.7 % of hit pixels change surface under the jitter. The history test alone (anti-lag off) leaves only 2.9 % of hit pixels below the
>   64-frame cap (flipped pixels: median 64 frames). With today's default anti-lag, 39 % of hit pixels sit at ≤ 8 frames, and 69 % of those
>   have stable guides: on a still jittered view the short histories are mostly anti-lag noise, not the normal test.
> - q3 (à-trous at flipped pixels): they get weight from their own surface (geometric weight 1.8 at stride 1 vs 4.1 inside surfaces), almost
>   none from the other one (1.5 % of the weight), and 8–11 % are isolated. The filter is not what keeps edges noisy.
> - Error at flipped pixels does not depend on history length: 0.153–0.155 (vs 0.112 elsewhere) in all five arms, from 6-frame to 64-frame
>   histories. Their final-image flicker (3.5–4× the rest) is the per-frame surface switch itself.
> - Built `antiLagSurfaceTest` (gradient only over pixels whose sample passes their own history test): no gain (λ at edges did not drop,
>   ≤ 8 frames 38.8 → 41.4 %). Not landed; patch kept.
> - The existing pair `antiLagRadius: 0` + `antiLagHistoryScale: true` recovers almost all of what anti-lag off gives here: ≤ 8 frames
>   38.8 → 1.9 %, still final flicker −14 % (edges −7 %), strafe final flicker −15 %, ghosting −7 %. Needs a light-change check before a default.
> - q1: with exact (retraced) gradients λ is 0 on a static scene, identical to anti-lag off, and it ghosts 10 % LESS than 'auto' here. The
>   Classroom result (+30–60 %) is not reproduced; what differs (NRC drift, textures, upscaler settings) is open.
> - Recommendation: stop chasing per-surface history inside SVGF; rule-9 the anti-lag pair; the edge flicker left is for the upscaler or a
>   combined denoise + upscale pass.

## 1. Setup

- **Scene**: `sponza-white` (Sponza geometry, grey materials, no textures, so no texture aliasing in the albedo factor). Classroom is not
  prepared on this machine; of the scenes whose assets exist, Sponza has the most silhouettes and thin parts (columns, arches, balcony
  rails, drapery ropes, the lion head). Default camera of the scene. Render 640×360, display 1280×720 (temporal upscaler, page defaults:
  sharpness 0.8, history 24), plain path tracing (no NRC), 1 spp, `jitter: 'upscaler'` (per-frame sequence of `@pmndrs/upscaler/core`).
- **Denoiser**: SVGF from den `sprint/realtime` at 3eb8ed9 (phase 3 defaults; the chain sets `remodulate: true`, so `stabilize` is off),
  through the bench chain (`bench/realtime/chain.ts`, unchanged).
- **Machine**: RTX 3060 Laptop, D3D12, headless Chrome 157, runner `--gpu nvidia`. No timing is claimed (the runner flagged thermal
  throttling; it does not affect these numbers).
- **Determinism**: the headless driver pauses the page before the first frame, so every run renders the same frames with the same jitter
  phases. Runs 1 and 2 (same arm, one with an extra probe) agree to every printed digit.
- **Command** (pt `sprint/shootout`, page changes in this session; each run under den's lock and a 10-minute cap):

```sh
tools/gpu-lock.sh "J ..." timeout 600 node bench/runner/run.ts --page chain-debug --gpu nvidia --no-lock --load-wait 0 \
  --timeout 560000 --no-csv --json <out> --args scene=sponza-white res=640x360 arm=plain jitter=upscaler run=all \
  [svgf={"antiLag":"off"}] [antiLag=gradient]
```

  `run=all`: 200 frames to settle; `edgeHistory` (24 frames: which pixels change surface, history length); `atrousProbe` (8 frames, §3);
  `edgeQuality` with classes **flip** (guides changed surface at least once in the 24 frames: the same pixels in every arm) and **rest**
  (reference: mean raw beauty over 64 frames × 16 spp with the same jitter sequence = the pixel-area average; then 64 denoised and 32
  final frames); then a strafe (0.15 m, period 120 frames): reprojected flicker over 60 frames and the ghosting part of `measureLag`
  (final image at poses 8 / 20 / 40 / 59 against the settled image at the same pose, 96 frames each). All numbers:
  [data/j/runs.json](data/j/runs.json).

## 2. Numbers

Error = mean |L(mean denoised) − L(reference)| / mean L(reference) per class; flicker = mean |ΔL| / mean L per frame (still: not
reprojected; strafe: reprojected); ghost = relMSE of the final image while moving against the settled image at the same pose, and the share
of pixels off by more than 20 %.

| | base (defaults) | `antiLagSurfaceTest` (built, §4) | anti-lag off | `antiLagRadius: 0` + `antiLagHistoryScale` | anti-lag `'gradient'` (retraced) |
|---|---|---|---|---|---|
| hit pixels below the 64 cap / at ≤ 8 frames | 99.95 % / 38.8 % | 99.86 % / 41.4 % | 2.9 % / 1.9 % | 38.9 % / 1.9 % | = off |
| ≤ 8 frames that are flipped pixels | 31 % | 32 % | 100 % | 99 % | = off |
| flipped pixels' history p10 / p50 | 2.7 / 6.3 | 2.6 / 5.5 | 8.6 / 64 | 7.7 / 62.9 | = off |
| λ mean: flipped / within 4 px of one / far | 0.040 / 0.027 / 0.013 | 0.049 / 0.029 / 0.012 | 0 | 0.010 / 0.008 / 0.005 | 0 / 0 / 0 |
| error flip / rest / all | 0.154 / 0.113 / 0.123 | 0.153 / 0.112 / 0.123 | 0.155 / 0.112 / 0.123 | 0.155 / 0.112 / 0.123 | = off |
| bias flip / rest | −0.2 % / −2.3 % | −0.4 % / −2.3 % | +0.4 % / −1.5 % | +0.1 % / −1.8 % | = off |
| still flicker, denoised: flip / rest | 0.394 / 0.0445 | 0.397 / 0.0448 | 0.368 / 0.0367 | 0.373 / 0.0380 | = off |
| still flicker, final: flip / rest / all | 0.0102 / 0.00291 / 0.00466 | 0.0104 / 0.00291 / 0.00469 | 0.0093 / 0.00242 / 0.00408 | 0.0095 / 0.00250 / 0.00418 | = off |
| strafe flicker, denoised / final | 0.123 / 0.0240 | 0.124 / 0.0243 | 0.103 / 0.0197 | 0.107 / 0.0205 | = off |
| strafe ghost relMSE / off by 20 % | 0.00774 / 3.9 % | 0.00769 / 3.9 % | 0.00696 / 3.3 % | 0.00723 / 3.4 % | 0.00696 / 3.3 % |

18.7 % of the hit pixels are "flip" (Classroom: 24.6 %). The `'gradient'` arm equals anti-lag off to four digits everywhere: with plain
path tracing the retraced previous frame is bit-exact, so λ = 0.

## 3. q3: what the à-trous does at flipped pixels

`atrousProbe` (pt `bench/pages/chain-debug.ts`): over 8 still frames, at every pixel whose guides changed surface since the last frame
(9.3 % of hit pixel-frames), the geometric part of the diffuse à-trous weight of its 8 taps at strides 1–16, recomputed on the CPU from
the frame's guides with the package's formulas (depth weight on 1/z against the one-sided slope, normal cos^p with the young-pixel ramp
16 → 128). Taps are "same surface" when they pass the history's test against the pixel (cos ≥ 0.95, depth within 2 %), else "other". The
luminance weight is left out (it can only lower these numbers) and each stride is scored alone (the real filter cascades). Base arm:

| stride | 1 | 2 | 4 | 8 | 16 |
|---|---|---|---|---|---|
| same-surface weight (centre = 1) | 1.82 | 1.26 | 0.83 | 0.52 | 0.28 |
| other-surface weight | 0.047 | 0.072 | 0.11 | 0.14 | 0.14 |

Pixels inside a surface have 4.07 at stride 1. Other-surface weight is 1.5 % of the stride-1 sum; 0.5 % of flipped pixels get weight only
from the other surface; 11.1 % are isolated at stride 1 (same-surface weight < 0.25), 8.3 % at every stride. Same-surface neighbours of a
flipped pixel are young too with today's anti-lag (history mean 7.5 frames, 63 % ≤ 8) and settled without it (58.7, 11 %).

**Answer**: the à-trous isolates flipped pixels from the OTHER surface, as designed, and gives them about half a surface interior's
support from their own one; it does not take weight from the wrong side, and only ~10 % are left alone (sub-pixel features). So a fix in
the spatial filter has little to win, and a per-surface history would only matter for the isolated 10 %.

## 4. What was built: `antiLagSurfaceTest` (not landed)

Hypothesis from the base numbers: λ is 2–3× higher near edges (0.040 / 0.027 / 0.013), and 'auto' compares the mean of a 3×3 stratum's
current samples with the history around the stratum centre, so a silhouette whose coverage of the stratum changes under the jitter could
read as a shading change, which the 3×3-strata max then spreads ~4 px around every edge.

Option (den, `GradientVariant.surface`): each of the stratum's 9 pixels is reprojected through its own motion and tested against the
previous texel it lands in (`tapValid`, the history's plane / normal test); the current and history means are taken over the pixels that
pass (history read point-wise), the noise floor keeps the 9-sample variance divided by the passing count; with robust / chroma the same
per pixel. Default off; WGSL unchanged when off (runs 1 and 2, before and after the den build with the option compiled in, agree to every
digit).

Result (table, second column): λ near edges did not drop (flipped 0.040 → 0.049, band 0.027 → 0.029; only far pixels 0.013 → 0.012), the
≤ 8-frame share rose (38.8 → 41.4 %), error, flicker and ghosting moved by under 1.5 %. The hypothesis is false: the original pass already
gives no gradient to strata whose centre fails the test, and the extra λ near edges is not a coverage effect; most likely the light near
geometric edges (contact shadows, corners) is noisier, so the noise floor is crossed more often. **Not landed** (an option that does
nothing is not worth its code); the patch (package, replay registry row, review-bench row) is
[data/j/antiLagSurfaceTest.patch](data/j/antiLagSurfaceTest.patch), the provenance row is in PROVENANCE.md.

## 5. q1: why did exact gradients ghost more on Classroom?

Measured here with history correctness under motion separated from lighting change: a strafe at constant lighting, so any λ is a false
positive and ghosting measures only reprojection quality. Result: exact gradients have λ = 0 and ghost exactly like anti-lag off, and both
ghost 10 % less than 'auto' (0.00696 vs 0.00774 relMSE, 3.3 % vs 3.9 % of pixels off by 20 %). So on this scene 'auto' does not catch
wrongly reprojected history; it only adds resets. The earlier Classroom finding (exact +30–60 % ghost against 'auto') is not reproduced.
What Classroom had and this run lacks: the neural radiance cache (its training drift was the only λ the gradient arm saw, λ mean 0.0009),
textured albedo (demodulation), denser thin geometry, and upscaler settings sharpness 0 / history 64 (here 0.8 / 24). The lighting-change
half could not be measured on `sponza-white` (the page's light step only exists for interiors). Open; the cheapest next step is the same
five arms on Classroom once it is prepared, or on `sponza-white` with a sun step added to `measureLag`.

## 6. Recommendation

1. **The SVGF-side lever is anti-lag, not the edge test.** On a still jittered view the history is short almost everywhere because of
   'auto' anti-lag (99.95 % below the cap, 39 % at ≤ 8 frames); the normal test alone leaves 2.9 %. The existing pair
   `antiLagRadius: 0` + `antiLagHistoryScale: true` (the showcase already runs it) gets 1.9 % at ≤ 8 frames, still final flicker −14 %
   (flipped pixels −7 %), strafe final flicker −15 %, ghosting −7 %, error unchanged. Next session: a rule-9 run of that pair on the
   golden captures (G3 hold / orbit, G4 light switch for lag) and, if it passes, the default for jittered input (or for everyone).
2. **Stop chasing per-surface history inside SVGF for this issue.** The error at flipped pixels is the same with 6-frame and 64-frame
   histories (0.153–0.155 in all five arms), the à-trous already treats them right (§3), and their remaining flicker in the final image
   (3.5–4× the rest) is the sample switching surfaces frame to frame, which is what the jitter is for. `secondHistory`-type storage can
   only help the ~10 % isolated sub-pixel features (and on Classroom it bought −6–8 % error for +112 B/px).
3. **Is it solvable inside SVGF?** Not beyond (1), in my view. What is left needs the display-resolution side: either the upscaler
   integrates edge samples without clamping them away (its reactive / clamp handling of flipped pixels; the bench's reactive mask from the
   SVGF history is an existing knob, off here), or a combined denoise + upscale temporal pass that keeps one history per display pixel,
   where the two surfaces of a render pixel have their own pixels.
4. **Measurement debt.** The flip / rest error (0.155 / 0.112) is not explained: part is the reference's own noise (64 × 16 spp; not
   measured, needs two independent references) and part spatial blur of each surface's estimate at its edge. Measure the reference floor
   before anyone tunes on those numbers. Repeat on a textured scene (`hero-sponza` or Classroom) before generalising: grey Sponza has no
   albedo edges, so the remodulation covariance of the earlier report cannot show here.

## 7. Files

- pt (`sprint/shootout`): `bench/pages/chain-debug.ts`: headless driver (`run=still|motion|all`, `svgf=<json>`, `antiLag=`), `atrousProbe`
  (with λ statistics), `edgeQuality({ flipOnly })` and an `all` class. Default page behaviour unchanged; the chain is untouched.
- den: this file, [data/j/runs.json](data/j/runs.json), [data/j/antiLagSurfaceTest.patch](data/j/antiLagSurfaceTest.patch), a PROVENANCE.md
  row. No package change. Note: den's built `dist` was rebuilt during the session with the (inert, default-off) option compiled in and was
  not rebuilt after the revert, because other agents had uncommitted package edits on disk; the next `yarn build:lib` restores HEAD.

## 8. Tune list (not swept)

- `antiLagRadius` 0 vs 1 and `antiLagHistoryScale` separately (only the pair was run).
- `antiLagNoiseFloor` for diffuse (2) on jittered input: λ far from edges 0.013 still caps histories near 9 frames.
- The probe's thresholds (cos 0.95, depth 2 %, isolation < 0.25).
