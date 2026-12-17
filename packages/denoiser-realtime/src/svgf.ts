// SvgfPipeline: SVGF / A-SVGF for one or two signals (resources, pipelines and
// the per-frame pass sequence). The public classes in denoisers.ts wrap it
// behind a shared GuidePass. With two signals each pass handles both.
//
//   [gradient_create, gradient_atrous_0..G-1]   (antiLag only, 1/3 resolution)
//   temporal      input + history -> accum[cur] (rgb, n), moments[cur]
//   variance      accum, moments -> ping (rgb, standard deviation)
//   atrous_0..K-1 ping <-> pong;
//                 the last writes the output (optionally remodulated)
import type { PassTimer } from './common';
import { beginSharedPass, endSharedPass, makeBindGroup, makeLayout, makePipeline, runPass, storageTex, type Res } from './gpu';
import type { GuidePass } from './guides';
import type { PassDef } from './shaders/bindings';
import {
  GRADIENT_DOWNSAMPLE, GRADIENT_ITERATIONS, gradientAtrousLambdaPassV2, gradientAtrousPairPassV2, gradientAtrousPassV2,
  gradientCreatePassV2, gradientLambdaPassV2, type GradientVariant,
} from './shaders/gradient';
import { gradientCreatePassSh } from './shaders/sh-gradient';
import { withF16Rounding, type F16Rounding } from './f16';
import { atrousPassSh, despikePassSh, P_SH_OFFSET, temporalPassSh, variancePassSh, type ShInputForm, type ShResolve } from './shaders/svgf-sh';
import {
  atrousPass, P_ANTILAG, P_CATMULL, P_GRADIENT_INPUT, P_KERNEL_BOX3, P_REMODULATE, P_VAR_OF_MEAN,
  PARAMS_SIZE, despikePass, guideSpreadPass, stabilizePass, temporalPass, variancePass, geoNormalPackPass, type HistoryFallback, type NormalTest, type ReflectionReprojection, type SignalKind,
} from './shaders/svgf';
import type { GuidesVariant } from './shaders/svgf';

/** SVGF / A-SVGF settings shared by every signal. All optional. */
export interface SvgfOptions {
  /** Algorithm: 'svgf' (default) here; `filter: 'recurrent'` takes RecurrentOptions instead. */
  filter?: 'svgf';
  /**
   * Minimum blend weight of the new frame (SVGF's alpha). Default 0.2 (SVGF
   * paper), 0.1 when `antiLag` is on (A-SVGF paper).
   */
  temporalAlpha?: number;
  /** History length cap in frames, incl. the current one. Default 64 (A-SVGF code). */
  maxHistory?: number;
  /** History resampling when the 2x2 footprint is valid. Default 'bilinear' (SPEC C-8 for svgf: its history is already the smooth a-trous output; Catmull-Rom measured +0.03-0.07 dB, slightly more flicker). */
  historyFilter?: 'catmull-rom' | 'bilinear';
  /** Plane-distance disocclusion threshold, relative to camera distance. Default 0.01. */
  planeDistance?: number;
  /** Minimum cosine between current and previous normals to reuse history. Default 0.95 (A-SVGF code). */
  normalThreshold?: number;
  /** A-trous iterations (strides 1, 2, 4, ...). Default 5 (SVGF paper). */
  atrousIterations?: number;
  /** A-trous kernel: SVGF's 5x5 B3 spline or A-SVGF's 3x3 box (sec. 4: negligible loss, much cheaper; on our dev scene equal or better). Default '3x3'. */
  kernel?: '5x5' | '3x3';
  /** Edge-stopping parameters (SVGF eq. 3-5). Defaults 1, 128, 4. */
  sigmaDepth?: number;
  sigmaNormal?: number;
  sigmaLuminance?: number;
  /**
   * Variance that drives the luminance edge-stopping weight: 'sample' (SVGF
   * paper: per-sample luminance variance from the moments) or 'mean' (our
   * variant: variance of the temporally accumulated mean, i.e. the noise that is
   * actually left in what the a-trous filters; sharper edges). Default 'sample'.
   */
  luminanceVariance?: 'sample' | 'mean';
  /**
   * Lower bound of the a-trous luminance edge-stopping weight (our variant): the weight of a tap is
   * max(exp(-|dL| / (sigmaLuminance sqrt(var))), luminanceWeightFloor), so a luminance difference can
   * down-weight a neighbour but never cut it off. The hard cut-off biases a plane whose bright
   * samples are rare (multiple scattering through media reads -1..-3 % low: the filter rejects exactly
   * the bright taps). 0 = SVGF's weight, bit for bit. Range [0, 1]. Default 0.
   */
  luminanceWeightFloor?: number;
  /** Frames over which variance ramps from the spatial to the temporal estimate. Default 4. */
  varianceRampFrames?: number;
  /**
   * Largest radius of the young-history spatial variance estimate (SVGF: 3 = 7x7 when
   * n < 2, else 5x5). Default (-1): 3, but 1 (3x3) for specular with anti-lag v2, whose
   * anti-lag keeps many specular histories below 4 frames under camera motion: 3x3 was
   * +0.07 dB pooled and cheaper there (results/M1.md §12).
   */
  spatialVarianceRadius?: number;
  /**
   * Target 1 (results/T1-recovery.md, E1b; our design): exponent of the normal
   * edge-stopping weight (the power form, diffuse-kind signals) for a pixel's first frame,
   * ramping geometrically to sigmaNormal over varianceRampFrames frames. A low value (e.g. 8-16) lets young
   * pixels on curved surfaces average over the full a-trous footprint (with 128 a sphere stops it within a few
   * pixels), while creases (n.n' <= 0) still stop. Removes the post-reset blotches. Default 16 for the radiance
   * payload (Dennis q18 (a), 2026-10-26: rule 9 passed at 256 and 4096 spp, +0.31 ms native-GPU cost at 1080p) and,
   * since review target 5, for payload 'sh' too (results/T5-normal-detail.md); 0 = the previous behaviour (sigmaNormal
   * from the first frame), still the default for OcclusionDenoiser (unmeasured there).
   */
  youngNormalPower?: number;
  /**
   * A-SVGF anti-lag (gradient-driven alpha). 'auto' estimates the temporal
   * gradient from the signal itself; 'gradient' uses renderer-supplied gradient
   * samples (`inputs.gradient`, see README). Default 'auto' (v2; Dennis, SPEC §12 item 2, 2026-10-25);
   * 'off' (the previous default) is unchanged when passed explicitly.
   */
  antiLag?: 'off' | 'auto' | 'gradient';
  /**
   * 'auto' anti-lag: gradient noise floor in standard deviations. Default (-1 = per signal):
   * 8 for diffuse with payload 'radiance' (since 2026-12-01, Dennis; results/JITTER-NATIVE-BENCH.md "Smaller flashes":
   * at 2 a single bright sample of a path-traced input read as a light change and a patch flashed; a lamp switch is
   * not slower at 8, a 16-frame fade lags half a frame more), 2 for diffuse with payload 'sh' and for
   * OcclusionDenoiser's AO (unmeasured there), 1 for specular (stays sensitive to view-dependent drift: +0.11 dB pooled
   * on the test bed).
   */
  antiLagNoiseFloor?: number;
  /** Anti-lag: neighbourhood (in strata) for the max over lambda. Default 1 (3x3, A-SVGF). */
  antiLagRadius?: number;
  /**
   * 'auto' anti-lag (v2) also detects colour changes (review target 3, results/T3-light-changes.md): the stratum's YCoCg
   * chroma change goes through the same reconstruction, and lambda takes the larger of the luminance and chroma terms.
   * A-SVGF (Schied et al. 2018, sec. 3.1) works with the luminance only, so a light that changes colour at constant
   * luminance never shortens the history. Default true with antiLag 'auto' (v2) on payload 'radiance' since Dennis q26 (a),
   * 2026-10-27 (rule 9 passed, results/T3-light-changes.md §6: a colour change clears in 8 / 4 frames instead of 21 / 17,
   * level elsewhere, +0.06…0.11 ms per signal); false otherwise (it needs 'auto' v2 and payload 'radiance';
   * OcclusionDenoiser pins false: AO / SO are grey, unmeasured). false = luminance only (A-SVGF). +16 B per 3x3 stratum
   * (≈ 1.8 B / px) per signal.
   */
  antiLagChroma?: boolean;
  /**
   * 'auto' anti-lag (v2): lambda = min(1, antiLagGain x |delta| / Delta) (after the noise floor). Default 1 (A-SVGF
   * Eq. 14): a 20 % change only drops ~30 % of the history per frame; 2 drops it at a 50 % change. Per signal: a joint
   * pipeline can run specular at 2 and diffuse at 1 (review target 3: faster specular under camera motion, but more
   * boil on still views; results/T3-light-changes.md).
   */
  antiLagGain?: number;
  /**
   * Noise-robust anti-lag (track D phase 2, item D2; our design, tracks/d.md §5.2 and "Phase 2 build"). On still views of
   * heavy-tailed GI (sun through gaps: single samples many times the mean) 'auto' anti-lag fires on noise on 40-70 % of
   * pixel-frames and keeps histories short. With this on, two per-signal parts (antiLagTemporalNoise, antiLagPersistence)
   * make the gradient ignore noise spikes. Default per signal (robustOnOf): on for specular where it can run (antiLag
   * 'auto' v2, payload 'radiance'; persistence 0.15, 3-5 % calmer under a moving occluder and a pan for -0.08 dB pooled,
   * phase 3), off for diffuse (phase 3 turned it on, 2026-11-29 turned it off again: its temporal noise 0.25 kept the
   * old light for one more frame after a lamp switch on a 1-spp path-traced capture, lag 10 -> 19 frames; tracks/d.md
   * "Phase 3 correction"). `true` turns it on for every signal with the phase-3 values below (diffuse: the history's
   * noise at 0.25, a few % calmer on still and orbiting Sponza). OcclusionDenoiser keeps it off unless asked. Per
   * signal: in a joint pipeline a signal without it runs the plain anti-lag. +8 B per 3x3 stratum per signal with
   * persistence.
   */
  antiLagRobust?: boolean;
  /**
   * antiLagRobust: noise floor from the pixel's temporal luminance variance (its history moments) as well as from this
   * frame's 9 samples: per-sample variance = max(spatial, this x temporal). 0 = spatial only. Per signal. Default (-1)
   * since phase 3: 0.25 for diffuse and AO (a few % calmer on G3, nothing elsewhere), 0 for specular and SO (0.5 moved
   * nothing measurable); was 1 (tracks/d.md "Phase 3").
   */
  antiLagTemporalNoise?: number;
  /**
   * antiLagRobust: how much a stratum's change must persist: its term becomes min(t, max(t_prev, (1 - this) t)), t_prev
   * the same stratum's term last frame. 1 = a change counts only from its second frame (one frame later reaction to
   * real changes), 0 = off. Per signal. Default (-1) since phase 3: 0 for diffuse and AO (0.5 cost 0.6 dB on the G4
   * light switch), 0.15 for specular and SO (0.25 / 0.5 cost 0.13 / 0.28 dB pooled); was 1 / 0.5 (tracks/d.md "Phase 3").
   */
  antiLagPersistence?: number;
  /**
   * Multiply the result by the demodulation factor (`inputs.demodulation`, or
   * `guides.albedo` for diffuse). Default false: output stays demodulated,
   * like the input (CAPTURE-FORMAT). With it set, diffuse `stabilize` is off by default, and asking for both throws.
   */
  remodulate?: boolean;
  /**
   * Per-pass GPU timestamps into `gpuTimings` when supported (a profiling aid). Default false since track D's D5
   * (tracks/d.md, Phase 2): without them all of a frame's dispatches share one compute pass, which saves host and
   * driver work per frame; the output is the same either way. Set true to read per-pass GPU times.
   */
  timestamps?: boolean;
  /**
   * What is filtered (SPEC v0.3 §8.5, M7). 'radiance' (default): one rgb value per pixel.
   * 'sh': a directional payload, L1 SH of the luma + chroma (YCoCg, 6 channels in one
   * rgba32uint), filtered with the smooth `guides.normal` and resolved afterwards at
   * the detail normal (`guides.detailNormal`), so normal-map detail survives the
   * filter. Needs `inputs.direction` (with `radiance`) or an encoded `inputs.sh` each
   * frame. Structural (pipelines differ).
   */
  payload?: 'radiance' | 'sh';
  /**
   * SH payload only: 'none' (diffuse default) returns the resolve-ready payload
   * (rgba32uint; resolve with `ShResolver`, `SH_RESOLVE_WGSL` or the three.js node);
   * 'fused' (specular default) resolves in the last a-trous pass at `guides.detailNormal`
   * and returns rgba16float rgb (remodulated if asked).
   */
  resolve?: 'none' | 'fused';
  /**
   * SH (review target 5, results/T5-normal-detail.md; our design): exponent p of an extra spatial weight
   * max(0, n_d . n_d')^p on the DETAIL normals (`guides.detailNormal`) in the variance and a-trous passes, so a pixel's
   * payload is averaged mostly with payloads sampled around similar hemispheres (the L1 extrapolation of a payload
   * to a far-off normal is what flattens the bumps). 0 (default) = off, today's filter (WGSL unchanged).
   */
  shDetailNormalPower?: number;
  /**
   * SH: sharpening s in [0, 1] of the fused diffuse resolve (SPEC M7-9). Default 1 since review target 5 (bump
   * contrast +0.06…+0.08, FLIP −0.1…−1.9 %, rule 9 passed; results/T5-normal-detail.md); was 0.75 (results/M7.md).
   */
  shSharpen?: number;
  /**
   * SH: format of the a-trous ping-pong (SPEC M7-3 tune). 'f16' (8 x f16, 16 B/px per buffer) or 'u8'
   * (6 x 8-bit of a shared exponent + an 8-bit log sigma, 8 B/px per buffer: -16 B/px per signal).
   * Default 'f16'. Structural.
   */
  shPingPacking?: 'f16' | 'u8';
  /**
   * Rounding of values written to the rgba16float textures (history, à-trous ping-pong, output): 'nearest' rounds to
   * nearest-even before every store (src/f16.ts), 'store' leaves it to the platform (Metal truncates toward zero: every
   * history sits 0.2–0.7 % dark). Default 'nearest' for payload 'radiance' since Dennis q25 (a), 2026-10-27 (rule 9
   * passed, results/DISTANCE-LONG.md §6; a no-op where f16 stores already round to nearest); 'store' for payload 'sh'
   * (unmeasured).
   */
  f16Rounding?: F16Rounding;
  /**
   * Review target 6 (results/T6-boundaries.md): history when no tap of the 2x2 footprint passes the plane / normal tests.
   * '3x3' (default, today's behaviour): SVGF's 3x3 fallback (Schied et al. 2017 sec. 4.1, "for thin geometry"), equal
   * weights; 'off': no fallback, the pixel restarts (its history came from texels up to 1.5 px away, and as "settled"
   * history it skipped the young-pixel variance and kernel treatment); 'strict': no fallback, and the pixel also
   * restarts when less than half of the bilinear weight is valid (our design). Payload 'radiance' only. Geometry
   * tolerances are shared, so the first signal's value applies to a joint pipeline.
   */
  historyFallback?: HistoryFallback;
  /**
   * Review target 6 (results/T6-boundaries.md): the history normal test (normalThreshold). 'center' (default, today's
   * test): each tap's normal against this pixel's; 'relative' (our design): the threshold relaxes to the lowest normal
   * cosine between this pixel and its 3x3 neighbours on the same surface (minus 0.02), so detailed geometry (dense
   * tessellation, normal maps) doesn't fail its own sub-pixel resampling while smooth surfaces keep the full test.
   * Payload 'radiance' only; shared geometry test (first signal's value).
   * 'soft' (our design, results/SVGF-FOLLOWUPS.md): the full test as 'center', but where it would reset the pixel (no
   * footprint tap and no 3x3 fallback texel passes), the 2x2 footprint is retried at `normalSoftThreshold`, and the taps
   * that pass give a short history: its length is capped at 1 + (normalSoftHistory - 1) x their mean normal agreement
   * (0 at normalSoftThreshold, 1 at normalThreshold). Aimed at normal-mapped / densely tessellated surfaces, whose
   * sub-pixel resampling fails the full test and restarts as noise every few frames.
   * Default 'soft' since Dennis q31 (a), 2026-10-27 (rule 9 passed, results/SVGF-FOLLOWUPS.md §3.3: less boil on moving
   * views of dense geometry, specular / SO unchanged at normalSoftHistory 1); 'center' is the hard test (payload 'sh'
   * keeps 'center', the only test it supports).
   */
  normalTest?: NormalTest;
  /** normalTest 'soft': the looser normal cosine of the retried footprint. Default 0.5. */
  normalSoftThreshold?: number;
  /**
   * normalTest 'soft': history-length cap (frames) of a footprint at full normal agreement, per signal (1 keeps that
   * signal's reset exactly). Default (-1 = per kind): 3 for diffuse-kind signals (diffuse, AO), 1 for specular-kind ones
   * (specular, SO), the configuration measured in results/SVGF-FOLLOWUPS.md §3.
   */
  normalSoftHistory?: number;
  /**
   * The normal of the history's geometry test (normal agreement, backface, plane distance). 'normal' (default): the
   * filter normal `guides.normal`; 'geometric' (results/SVGF-FOLLOWUPS.md): `guides.geometricNormal`, the renderer's
   * interpolated vertex normal without the normal map, so normal-map detail doesn't fail its own sub-pixel resampling;
   * the edge-stopping weights keep `guides.normal`. +8 B / px (two r32uint), one small pass. Payload 'radiance' only;
   * shared geometry test (first signal's value).
   */
  historyNormal?: 'normal' | 'geometric';
  /**
   * 'auto' / 'gradient' anti-lag: after the alpha boost, the history length becomes max(1, (1 - lambda) n) instead of
   * A-SVGF's n = 1 / alpha (our design, results/SVGF-FOLLOWUPS.md). Per signal; default false.
   */
  antiLagHistoryScale?: boolean;
  /**
   * Candidate for issue #51 (jitter edges; results/JITTER-NATIVE-BENCH.md): young pixels read a spatially filtered
   * history. A-trous iteration 0 also writes next frame's colour history: its own output for a pixel with history
   * length 1, blended linearly to the unfiltered accumulation at this many frames. Settled pixels keep the unfiltered
   * history (the paper's full feedback compounds blur: results/M1.md section 4). The anti-lag still compares against
   * the unfiltered accumulation. Per signal, payload 'radiance' only; costs one rgba16float texture. Default 0 (off).
   */
  youngHistoryFeedback?: number;
  /**
   * Candidate for issue #51 (jitter edges; our design, results/JITTER-NATIVE-BENCH.md): the history test knows about
   * sub-pixel jitter. A history tap that is not on this pixel's surface is kept when a 3x3 neighbour of the pixel shows
   * that surface this frame, so an edge pixel whose sample moved to the other surface keeps its history (a blend of
   * both surfaces, as the pixel area holds) instead of restarting. Under motion edges can bleed by up to a pixel.
   * Payload 'radiance' only. Default false.
   */
  jitterHistory?: boolean;
  /**
   * Limit on single-sample spikes of the input (our design; results/JITTER-NATIVE-BENCH.md, "Flashes"): a sample whose
   * luminance exceeds the local mean by more than this many standard deviations is scaled down to that limit before the
   * anti-lag gradient and the temporal pass read it. Mean and deviation are the larger of what the history has seen at that
   * spot and this frame's 5x5 neighbourhood. Without it one rare bright path at 1 spp flashes a whole surface for a frame
   * or two. Lower = calmer, and darker where light arrives in rare bright samples. Try 8. Per signal; one pass and one
   * texture per clamped signal (+0.3 ms at 1080p on an RTX 3060 Laptop). With payload 'sh' all six coefficients of the
   * sample are scaled (issue #54). Default (-1 = per signal): 64 for diffuse with payload 'radiance' (clampOf; since
   * 2026-12-18, was 16 from 2026-12-01: pmndrs/pathtracer#193 / #198 measured 16 cutting rare lamp light, -9.3 % of the
   * final image on a Sponza lit by small lamps against -0.9 % at 64, at equal error and no extra single-frame flashes;
   * the cost is about +20 % still-camera flicker where it fires), 0 (off) for the rest. Measured for issue #54 (results/JITTER-NATIVE-BENCH.md, "Spike clamp on
   * specular, SH and occlusion"): on specular it removes 35 to 50 % of the light at every value, so leave it off there;
   * on the SH payload it is harmless but its gain is not measured; occlusion does not need it. 0 = off.
   */
  fireflyClamp?: number;
  /**
   * Second look for `fireflyClamp` (issues #57 and #54, our design): a sample over the limit is also compared with the
   * pixels up to this far away before it is cut. Where light arrives in rare bright samples the 5x5 is often all dark and
   * real light is taken for a spike: those places start dark and brighten over about 40 frames. Only samples about to be
   * cut pay for it. Payload 'radiance' only. 0 = off. Default 8 (since 2026-12-17, issue #69; was 0).
   */
  fireflyClampWide?: number;
  /** `fireflyClampWide` applies only where the history is shorter than this many frames. 0 = at any age, so lights that
   * come on later are not cut either. Default 0 (since 2026-12-17, issue #69; was 16). */
  fireflyClampWideAge?: number;
  /**
   * For input traced with a per-frame camera jitter (issue #51, our design; results/JITTER-NATIVE-BENCH.md). Where the
   * guides disagree inside a pixel's 3x3 neighbourhood (a silhouette, or geometry finer than a pixel) they change surface
   * every frame under jitter, the history test restarts the pixel every frame and the output boils over whole regions of
   * detailed geometry. With this on, such pixels keep their history without the plane / normal test, the anti-lag
   * response is scaled down there (a jitter switch is not a lighting change) and the blend floors (temporalAlpha,
   * stabilizeAlpha) are scaled by `jitterGuidesAlpha`, so they average over the jitter cycle. Pixels on one surface are
   * untouched. Cost: under slow motion history can bleed across a silhouette by about a pixel (it fades out by
   * `jitterGuidesMotion` pixels per frame), and a slow lighting change arrives later on detailed geometry (a fast one
   * does not: `jitterGuidesAntiLag`). 'auto' (issue #58): on in a frame whose `camera.jitter`, or the one before it, is
   * not zero; on other frames no extra pass runs and the output is the one `false` gives, byte for byte. Measured in
   * results/JITTER-NATIVE-BENCH.md, "jitterGuides: what a default needs". Payload 'radiance' only. Default (since
   * 2026-12-17, Dennis, issue #69; was false): 'auto' for diffuse, off for specular, the SH payload and OcclusionDenoiser
   * (jitterGuidesOf). On specular it makes flashes more frequent; AO / SO are not measured. A value given here applies to
   * every signal.
   */
  jitterGuides?: boolean | 'auto';
  /**
   * jitterGuides: where the guides disagree the anti-lag is scaled down, so a light change arrives late there. With this
   * above 0 it is scaled down only as far as its surroundings allow: the smallest anti-lag response on a ring of 8
   * gradient cells (3x3 pixels each), this many cells away. A light change raises the response over an area, a jitter
   * switch only next to the silhouette (issue #58, our design). A lamp switch then arrives as fast as without
   * jitterGuides; a slow fade does not trip it. Not measured: a light change under jitter (no such capture). 0 = off.
   * Default 2.
   */
  jitterGuidesAntiLag?: number;
  /** jitterGuides: factor on the blend floors where the guides disagree (1 = unchanged). Default 0.3. */
  jitterGuidesAlpha?: number;
  /**
   * jitterGuides: image motion (pixels per frame) at which the history and blend changes are fully off again; they fade
   * from a third of it. A moving silhouette's disocclusion cannot be told from a jitter switch at the pixels next to it,
   * so under faster motion the plain test is the safer one. Default 1.
   */
  jitterGuidesMotion?: number;
  /** jitterGuides: the a-trous normal exponent (sigmaNormal) where the guides disagree, diffuse signals; 0 leaves it. Default 32. */
  jitterGuidesNormal?: number;
  /**
   * Output stabilization (track D, items D1 / D6; our design after Karis 2014 and Salvi 2016, tracks/d.md §5.1): one more
   * pass after the a-trous filter re-accumulates the filtered output over time. The previous stabilized output is
   * reprojected (same plane / normal test as the history), clipped to this frame's 3x3 neighbourhood (mean +-
   * stabilizeClip standard deviations, YCoCg) and blended with weight max(stabilizeAlpha, 1 / n), raised toward 1 by
   * the anti-lag lambda. The filter's own history never sees the stabilized image (no feedback loop).
   * Default (phase 3, tracks/d.md "Phase 3"): on for diffuse with payload 'radiance' and without remodulate (calmer still
   * and moving views, better FLIP / PSNR on the golden G3 captures, light-switch lag 6 -> 4 frames on G4); off for
   * specular and for OcclusionDenoiser (AO / SO), where it cost 0.6-1.5 dB of detail at every value tried. Per signal:
   * a joint diffuse + specular pipeline stabilizes only the signals that have it on. Needs payload 'radiance' without
   * remodulate. +16 B/px per stabilized signal.
   */
  stabilize?: boolean;
  /** stabilize: blend floor of the current filtered frame (1 / the longest window). Default 0.15 (phase 3; was 0.1). Per signal. */
  stabilizeAlpha?: number;
  /** stabilize: clip half-width in standard deviations of the 3x3 neighbourhood (YCoCg). Default 0.75 (phase 3; was 1). Per signal. */
  stabilizeClip?: number;
  /**
   * stabilize with anti-lag: the stabilizer's blend uses min(1, this x lambda) instead of lambda, so a small light change
   * (lambda 0.1-0.3) flushes the stabilized history faster. Default 1 (as phase 1 measured). Per signal.
   */
  stabilizeAntiLagGain?: number;
}

/** Specular SH resolve settings (SPEC M7-10, all tune guesses). */
export interface SpecularShOptions {
  // the detail / guide ratio is SPEC M7-10's 'sg' form (ambient + one SG light of sharpness 2 from the payload); the
  // 'l1' form and the sharpness were options until phase 3 (results/M7.md §5: 'sg' at 2 best of 2 / 8 / 32, 'l1' lower)
  /** Clamp of the detail / guide lobe-response ratio. Default 4. */
  shMaxRatio?: number;
  /** Roughness below which the ratio fades to 1 (fully faded at half of it). Default 0.2. */
  shFadeRoughness?: number;
}

/** Specular-only settings. */
export interface SpecularSvgfOptions extends SvgfOptions, SpecularShOptions {
  /**
   * Surface-motion history cap for specular (SPEC R-8, our design):
   * A_spec = scale * theta_L(alpha) * NoV^curve / parallax. Defaults 1 and 0.5.
   */
  specularHistoryScale?: number;
  specularHistoryCurve?: number;
  /** Energy fraction E defining the GGX lobe half-angle theta_L (SPEC R-1). Default 0.75. */
  lobeFraction?: number;
  /** Scales the roughness-dependent kernel radius (RTG ch. 32 eq. 15); 0 disables it. Default 1. */
  radiusScale?: number;
  /**
   * Which point the specular history follows (review target 2, results/REFLECTION-MOTION.md; candidate, our
   * design from public sources): 'surface' (default, today's behaviour, bit-identical) reprojects with the surface's
   * motion; 'virtual' fetches the history where the reflected image was, X + v h F_dom / (1 + 2 kappa h) (hit
   * distance from `inputs.hitDistance`, its 3x3 mean; curvature kappa from neighbouring normals; Stachowiak 2015,
   * SPEC R-9), and falls back to the surface history where that footprint fails the plane test or the image is
   * real (past a concave mirror's focus); 'dual' takes both and blends them by their luminance distance to this
   * frame's 3x3 input mean (Eto et al. 2023 §2.4.2 after Stachowiak 2018), faded out between roughness 0.1 and 0.2.
   * Needs `inputs.hitDistance` (0 = miss).
   */
  reflectionReprojection?: ReflectionReprojection;
  /**
   * Reflected-world disocclusion test (review target 2 candidate, our design): drop specular history taps whose
   * stored hit distance (this frame's 3x3 mean of `inputs.hitDistance`, misses = far) differs from this frame's by
   * more than (0.1 + 0.4 r) of the larger plus max(this frame's 3x3 spread of hit distances, half the tap's stored
   * spread): the reflection analogue of the depth test, tolerant where the reflected depth itself is unstable (edges,
   * grazing floors, glossy lobes whose 9 samples happen to cluster). The virtual candidate of
   * `reflectionReprojection` always has it; this switches it on for the surface history too (trails of moving
   * reflected objects, reflector motion). Default false (bit-identical). Needs `inputs.hitDistance`; +8 B/px (the
   * specular moments become rgba32float: hit distance and spread in .b / .a).
   */
  reflectionHitTest?: boolean;
  /**
   * Smallest GGX alpha (= roughness squared) the specular history cap assumes (track R, F2). three's GGX sampler never
   * traces a perfect mirror (alpha >= 0.001), but the roughness guide still says 0, and at 0 the cap keeps 1 frame of
   * history: mirrors are not denoised at all. 0.001 matches three. Default 0 (unchanged). Radiance payload only.
   */
  specularMinAlpha?: number;
  /**
   * Minimum specular history in frames where the motion cap is shorter (track R, F2; e.g. 8). The extra history is
   * clipped to this frame's 3x3 neighbourhood, so a slid reflection or an SSR hit / miss flip doesn't linger.
   * Default 1 (off). Radiance payload only.
   */
  specularMirrorHistory?: number;
}

export type ResolvedOptions = Omit<Required<Omit<SpecularSvgfOptions, 'filter'>>, 'resolve' | 'stabilize' | 'antiLagRobust' | 'jitterGuides'> & {
  /** 'signal' = the signal's default (jitterGuidesOf). */
  jitterGuides: boolean | 'auto' | 'signal';
  /** 'auto' = the signal's default (shResolveOf). */
  resolve: 'none' | 'fused' | 'auto';
  /** 'auto' = the signal's default (stabilizeOf). */
  stabilize: boolean | 'auto';
  /** 'auto' = the signal's default (robustOnOf). */
  antiLagRobust: boolean | 'auto';
  /**
   * @internal SPEC §12 item 4 (c) / §10.2: the last à-trous iteration writes into the ping-pong texture it would otherwise
   * hand on, and that texture is the output (-8 B/px per signal; same values and cost, results/SVGF-COST.md). On for the
   * radiance payload ('sh' can't alias); OcclusionDenoiser keeps it off. Was the public option `outputAliasing` until
   * phase 3. Structural.
   */
  outputAliasing: boolean;
};

/** @internal resolveOptions' input: the public options plus the internal output aliasing switch (OcclusionDenoiser). */
export type SvgfOptionsInternal = SpecularSvgfOptions & { outputAliasing?: boolean };

/**
 * Largest a-trous stride with a workgroup-shared tile (AtrousVariant.tile; results/SVGF-COST.md): (8 + 2 stride)^2
 * texels fit the 16 KB default workgroup storage up to stride 4 (9.2 KB joint); at 8 the tile would load as many
 * texels as the taps do.
 */
const ATROUS_TILE_MAX_STRIDE = 4;
/**
 * stabilize: history length cap in frames. The blend weight is max(stabilizeAlpha, 1 / n), so the cap binds only when
 * stabilizeAlpha < 1/32 (the option stabilizeMaxHistory was removed in phase 3: at the default 0.15 it never acted).
 */
const STABILIZE_MAX_HISTORY = 32;
/** Tile stride of a-trous iteration `it` (0: no tile). */
const atrousTile = (o: ResolvedOptions, it: number) => (o.kernel === '3x3' && 1 << it <= ATROUS_TILE_MAX_STRIDE ? 1 << it : 0);

export function resolveOptions(o: SvgfOptionsInternal = {}): ResolvedOptions {
  if (o.filter && o.filter !== 'svgf') throw new Error(`denoiser-realtime: unknown filter '${o.filter}'`);
  const antiLag = o.antiLag ?? 'auto';
  const temporalAlpha = o.temporalAlpha ?? (antiLag === 'off' ? 0.2 : 0.1);
  return {
    temporalAlpha,
    maxHistory: o.maxHistory ?? 64,
    historyFilter: o.historyFilter ?? 'bilinear',
    planeDistance: o.planeDistance ?? 0.01,
    normalThreshold: o.normalThreshold ?? 0.95,
    atrousIterations: Math.max(1, Math.round(o.atrousIterations ?? 5)),
    kernel: o.kernel ?? '3x3',
    sigmaDepth: o.sigmaDepth ?? 1,
    sigmaNormal: o.sigmaNormal ?? 128,
    sigmaLuminance: o.sigmaLuminance ?? 4,
    luminanceVariance: o.luminanceVariance ?? 'sample',
    luminanceWeightFloor: Math.min(1, Math.max(0, o.luminanceWeightFloor ?? 0)),
    varianceRampFrames: o.varianceRampFrames ?? 4,
    spatialVarianceRadius: o.spatialVarianceRadius === undefined ? -1 : Math.max(0, Math.round(o.spatialVarianceRadius)),
    youngNormalPower: Math.max(0, o.youngNormalPower ?? 16), // 16: Dennis q18 (a) (radiance), T5 (SH payload); OcclusionDenoiser pins 0
    antiLag,
    antiLagNoiseFloor: o.antiLagNoiseFloor ?? -1,
    antiLagRadius: o.antiLagRadius ?? 1,
    // q26 (a): on where it can run ('auto' v2, radiance payload; it throws elsewhere)
    antiLagChroma: o.antiLagChroma ?? (antiLag === 'auto' && o.payload !== 'sh'),
    antiLagGain: Math.max(0, o.antiLagGain ?? 1),
    antiLagRobust: o.antiLagRobust ?? 'auto',   // per signal (robustOnOf), values per signal (robustOf)
    antiLagTemporalNoise: o.antiLagTemporalNoise === undefined || o.antiLagTemporalNoise < 0 ? -1 : o.antiLagTemporalNoise,
    antiLagPersistence: o.antiLagPersistence === undefined || o.antiLagPersistence < 0 ? -1 : Math.min(1, o.antiLagPersistence),
    remodulate: o.remodulate ?? false,
    timestamps: o.timestamps ?? false,   // D5: opt-in (was true)
    outputAliasing: o.outputAliasing ?? o.payload !== 'sh', // since SVGF-COST (Dennis §12 item 4 (c): "if it measures clean")
    payload: o.payload ?? 'radiance',
    resolve: o.resolve ?? 'auto',
    shMaxRatio: o.shMaxRatio ?? 4,
    shFadeRoughness: o.shFadeRoughness ?? 0.2,
    shDetailNormalPower: Math.max(0, o.shDetailNormalPower ?? 0),
    shSharpen: o.shSharpen ?? 1, // T5 (results/T5-normal-detail.md): 1 passed rule 9 (was 0.75)
    f16Rounding: o.f16Rounding ?? (o.payload === 'sh' ? 'store' : 'nearest'), // q25 (a); SH unmeasured
    shPingPacking: o.shPingPacking ?? 'f16',
    specularHistoryScale: o.specularHistoryScale ?? 1,
    specularHistoryCurve: o.specularHistoryCurve ?? 0.5,
    lobeFraction: o.lobeFraction ?? 0.75,
    radiusScale: o.radiusScale ?? 1,
    reflectionReprojection: o.reflectionReprojection ?? 'surface',
    reflectionHitTest: o.reflectionHitTest ?? false,
    specularMinAlpha: Math.max(0, o.specularMinAlpha ?? 0),
    specularMirrorHistory: Math.max(1, o.specularMirrorHistory ?? 1),
    historyFallback: o.historyFallback ?? '3x3',
    normalTest: o.normalTest ?? (o.payload === 'sh' ? 'center' : 'soft'), // q31 (a); SH supports 'center' only
    normalSoftThreshold: o.normalSoftThreshold ?? 0.5,
    normalSoftHistory: o.normalSoftHistory === undefined || o.normalSoftHistory < 0 ? -1 : Math.max(1, o.normalSoftHistory),
    historyNormal: o.historyNormal ?? 'normal',
    antiLagHistoryScale: o.antiLagHistoryScale ?? false,
    youngHistoryFeedback: Math.max(0, o.youngHistoryFeedback ?? 0),
    fireflyClamp: o.fireflyClamp ?? -1,   // -1 = per signal (clampOf)
    fireflyClampWide: Math.min(16, Math.max(0, Math.round(o.fireflyClampWide ?? 8))),
    fireflyClampWideAge: Math.max(0, o.fireflyClampWideAge ?? 0),
    jitterHistory: o.jitterHistory ?? false,
    jitterGuides: o.jitterGuides ?? 'signal',   // per signal (jitterGuidesOf)
    jitterGuidesAlpha: Math.min(1, Math.max(0.01, o.jitterGuidesAlpha ?? 0.3)),
    jitterGuidesNormal: Math.max(0, o.jitterGuidesNormal ?? 32),
    jitterGuidesMotion: Math.max(0.01, o.jitterGuidesMotion ?? 1),
    jitterGuidesAntiLag: Math.max(0, Math.round(o.jitterGuidesAntiLag ?? 2)),
    stabilize: o.stabilize ?? 'auto',
    stabilizeAlpha: o.stabilizeAlpha ?? 0.15,
    stabilizeClip: o.stabilizeClip ?? 0.75,
    stabilizeAntiLagGain: Math.max(0, o.stabilizeAntiLagGain ?? 1),
  };
}

/** The specular reflection-tracking variant of the temporal pass is on (reflectionReprojection / reflectionHitTest). */
/**
 * antiLagRobust per-signal values (-1 = the kind's default), phase 3 (tracks/d.md "Phase 3"): diffuse-kind signals
 * (diffuse, AO) temporal 0.25 (G3 orbit / hold a few % calmer, G4 / G5 unchanged) and persistence 0 (0.5 cost 0.6 dB
 * on the G4 light switch); specular-kind ones (specular, SO) temporal 0 (0.5 moved nothing) and persistence 0.15 (a
 * moving highlight enters new strata every frame, so only a light persistence: calmer under a moving occluder and a pan
 * for -0.08 dB pooled; 0.25 / 0.5 cost 0.13 / 0.28 dB). Phase 2's starting values were 1 / 1 (diffuse) and 1 / 0.5
 * (specular). A signal with both at 0 runs the plain anti-lag (no robust code at all when every signal is at 0 / 0).
 * Used only where antiLagRobust is on for that signal (robustOnOf).
 */
/**
 * Effective `fireflyClamp` of a signal: the option, else 64 for diffuse with payload 'radiance', 0 (off) otherwise
 * (specular: measured, it dims; SH: no capture with spikes to measure the gain on; issue #54).
 */
export const clampOf = (kind: SignalKind, o: ResolvedOptions) => (o.fireflyClamp >= 0 ? o.fireflyClamp : kind === 'diffuse' && o.payload !== 'sh' ? 64 : 0);
export const robustOf = (kind: SignalKind, o: ResolvedOptions) => ({
  temporal: o.antiLagTemporalNoise >= 0 ? o.antiLagTemporalNoise : kind === 'specular' ? 0 : 0.25,
  persist: o.antiLagPersistence >= 0 ? o.antiLagPersistence : kind === 'specular' ? 0.15 : 0,
});

/**
 * Effective `antiLagRobust` of a signal: the option, else on for specular where it can run (antiLag 'auto', payload
 * 'radiance'; phase 3) and off for diffuse (on in phase 3, off again since 2026-11-29: lag after a lamp switch on the
 * path-traced Sponza capture 10 -> 19 frames; tracks/d.md "Phase 3 correction"). OcclusionDenoiser passes false
 * unless asked.
 */
export function robustOnOf(kind: SignalKind, o: ResolvedOptions): boolean {
  return o.antiLagRobust === 'auto' ? kind === 'specular' && o.antiLag === 'auto' && o.payload !== 'sh' : o.antiLagRobust;
}

/** Track R F2: the mirror variant of the temporal pass is on (specularMinAlpha / specularMirrorHistory). */
export const mirrorOn = (kind: SignalKind, o: ResolvedOptions) => kind === 'specular' && (o.specularMinAlpha > 0 || o.specularMirrorHistory > 1);

export const reflVariant = (kind: SignalKind, o: ResolvedOptions) => kind === 'specular' && (o.reflectionReprojection !== 'surface' || o.reflectionHitTest);

/**
 * Effective `stabilize` of a signal: the option, else (phase 3 default) on for diffuse with payload 'radiance' and
 * without remodulate, off for specular. OcclusionDenoiser passes false for AO / SO unless asked.
 */
export function stabilizeOf(kind: SignalKind, o: ResolvedOptions): boolean {
  return o.stabilize === 'auto' ? kind === 'diffuse' && o.payload === 'radiance' && !o.remodulate : o.stabilize;
}

/** Effective `jitterGuides` of a signal: the option, else 'auto' for diffuse with payload 'radiance', off for the rest. */
export function jitterGuidesOf(kind: SignalKind, o: ResolvedOptions): boolean | 'auto' {
  return o.jitterGuides !== 'signal' ? o.jitterGuides : kind === 'diffuse' && o.payload === 'radiance' ? 'auto' : false;
}

/** jitterGuides: the variant of the temporal and stabilize passes; on: the signals it applies to. */
function guidesOf(o: ResolvedOptions, on: boolean[]): GuidesVariant {
  return { alphaScale: o.jitterGuidesAlpha, motion: o.jitterGuidesMotion, ...(on.every(Boolean) ? {} : { on }), ...(o.jitterGuidesAntiLag > 0 && o.antiLag !== 'off' ? { far: o.jitterGuidesAntiLag } : {}) };
}

/** Effective SH resolve of a signal: the option, else 'none' for diffuse and 'fused' for specular (SPEC M7-11). */
export function shResolveOf(kind: SignalKind, o: ResolvedOptions): ShResolve {
  return o.resolve === 'auto' ? (kind === 'specular' ? 'fused' : 'none') : o.resolve;
}

/** Per-frame inputs of one signal. */
export interface SignalFrame {
  radiance: GPUTexture;
  /** Ray hit distance (world units, 0 = miss); read by `reflectionReprojection` 'virtual' / 'dual' only. */
  hitDistance?: GPUTexture;
  /** Factor the radiance was divided by (for `remodulate`). */
  demodulation?: GPUTexture;
  /** Renderer gradient samples for antiLag 'gradient' (rgba32float/rgba16float at ceil(W/3) x ceil(H/3)). */
  gradient?: GPUTexture;
  /** SH payload: world direction of each sample's ray (with `radiance`), or ... */
  direction?: GPUTexture;
  /** ... an encoded payload (rgba32uint, 8 x f16: a, b.xyz, Co, Cg, -, -; SPEC M7-2). */
  sh?: GPUTexture;
}

/** Guide textures the SH passes read besides the packed geometry. */
export interface ShGuides {
  /** The caller's filter normal (`guides.normal`): stands in for the detail normal when there is none. */
  normal: GPUTexture;
  detailNormal?: GPUTexture;
  /** historyNormal 'geometric' (radiance payload): the renderer's geometric normal, world space. */
  geometricNormal?: GPUTexture;
}

/** Per-signal GPU state. */
class SignalState {
  params: GPUBuffer;
  accum: GPUTexture[] = [];
  moments: GPUTexture[] = [];
  ping: GPUTexture[] = [];
  grad: GPUTexture[] = [];   // ga, gb, lambda[, ca, cb]
  /** antiLagRobust persistence: per-stratum raw terms, ping-pong (this frame writes robT[cur]) */
  robT: GPUTexture[] = [];
  out?: GPUTexture;
  /** youngHistoryFeedback: next frame's colour history (written by a-trous iteration 0, read by temporal) */
  feed?: GPUTexture;
  /** fireflyClamp: this frame's input with its spikes clamped (read by the gradient and temporal passes instead of the input) */
  spike?: GPUTexture;
  /** stabilize: stabilized output ping-pong (current = stab[cur]) */
  stab: GPUTexture[] = [];
  /** the texture returned for the last frame (out, or stab[cur] with stabilize) */
  final?: GPUTexture;

  constructor(device: GPUDevice, readonly kind: SignalKind, readonly opts: ResolvedOptions, readonly label: string) {
    this.params = device.createBuffer({ label: `${label} params`, size: PARAMS_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  destroyTargets() {
    for (const t of [...this.accum, ...this.moments, ...this.ping, ...this.grad, ...this.stab, ...this.robT]) t.destroy();
    this.robT = [];
    this.feed?.destroy(); this.feed = undefined;
    this.spike?.destroy(); this.spike = undefined;
    this.stab = []; this.final = undefined;
    if (!this.ping.includes(this.out!)) this.out?.destroy();   // outputAliasing: out is a ping-pong texture
    this.accum = []; this.moments = []; this.ping = []; this.grad = [];
    this.out = undefined;
  }
}

/** Options that change the pass structure: signals in one pipeline must agree on these. */
export function structuralKey(o: ResolvedOptions) {
  const k: (string | number | boolean)[] = [o.atrousIterations, o.kernel, o.antiLag];
  if (o.payload !== 'radiance') k.push(o.payload, o.shPingPacking);
  if (o.f16Rounding !== 'store') k.push(o.f16Rounding);
  if (o.historyFallback !== '3x3') k.push(`fb-${o.historyFallback}`);
  if (o.antiLagChroma) k.push('alc');
  if (o.outputAliasing) k.push('alias');
  if (o.normalTest !== 'center') k.push(`nt-${o.normalTest}`);
  if (o.normalTest === 'soft') k.push(o.normalSoftThreshold);
  if (o.historyNormal !== 'normal') k.push(`hn-${o.historyNormal}`);
  if (o.jitterHistory) k.push('jh');
  if (o.jitterGuides) k.push('jg', o.jitterGuidesAlpha, o.jitterGuidesNormal, o.jitterGuidesMotion, o.jitterGuidesAntiLag);
  // antiLagRobust is per signal (not structural since 2026-11-29): a signal without it runs the plain anti-lag code
  // inside the robust variant, so the default joint pipeline (diffuse off, specular on) stays one pipeline
  return k.join('|');
}

/**
 * SVGF / A-SVGF for one or two signals. With two signals every pass handles both
 * per thread (SPEC §4.1): geometry, reprojection and taps are loaded once.
 * Structural options (iterations, kernel, antiLag mode) come from the
 * first signal; numeric ones are per signal. Geometry tolerances (plane
 * distance, normal threshold) of the first signal are shared.
 */
export class SvgfPipeline {
  private sigs: SignalState[];
  private iterParams: GPUBuffer[] = [];
  private layouts: Record<string, GPUBindGroupLayout> = {};
  private pipes: Record<string, GPUComputePipeline> = {};
  private defs: Record<string, PassDef> = {};
  private cur = 0;
  private width = 0;
  private height = 0;
  private gw = 0;
  private gh = 0;
  private opts: ResolvedOptions;
  private make: (name: string, def: PassDef) => void;
  private kinds: SignalKind[];
  private sh: boolean;
  /** Per-8x8-tile young flags (variance pass -> young a-trous variants), r32uint at 1/8 resolution. */
  private youngTiles = false;
  /** youngHistoryFeedback is on for some signal (a-trous iteration 0 runs its 'f' variant) */
  private feeds = false;
  private youngTex?: GPUTexture;
  /** review target 3 'auto' anti-lag variant (antiLagChroma / antiLagGain), undefined at the defaults */
  private gradVariant?: GradientVariant;
  /** historyNormal 'geometric': packed geometric normals, ping-pong (current = gn[cur]) */
  private gn: GPUTexture[] = [];
  /** jitterGuides in effect: the value of the signals that use it, false when none does */
  private guided: boolean | 'auto' = false;
  /** jitterGuides: this frame's guide spread (guideSpreadPass) */
  private spread?: GPUTexture;
  /** D4: the anti-lag reconstruction's iterations 0 + 1 run as one pass ('gatrous2') */
  private fusePair = false;
  /** D4: its last iteration and the lambda max run as one pass ('gatrouslam') */
  private fuseLambda = false;
  /** stabilize per signal (stabilizeOf); the pass runs when any is on */
  private stab: boolean[];
  /** antiLagRobust with persistence on some signal: the lambda pass reads / writes SignalState.robT */
  private persist = false;

  constructor(private device: GPUDevice, signals: { kind: SignalKind; opts: ResolvedOptions }[], private label: string) {
    const d = device;
    this.sigs = signals.map((s) => new SignalState(d, s.kind, s.opts, signals.length > 1 ? `${label} ${s.kind}` : label));
    this.stab = signals.map((s) => stabilizeOf(s.kind, s.opts));
    this.opts = signals[0].opts;
    const o = this.opts;
    const kinds = signals.map((s) => s.kind);
    const jgOn = signals.map((s) => !!jitterGuidesOf(s.kind, s.opts));
    this.guided = signals.map((s) => jitterGuidesOf(s.kind, s.opts)).find(Boolean) ?? false;
    for (let i = 0; i < Math.max(o.atrousIterations, GRADIENT_ITERATIONS); i++) {
      const b = d.createBuffer({ label: `${label} iter ${i}`, size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(b, 0, new Int32Array([1 << i, i, 0, 0]));
      this.iterParams.push(b);
    }
    const make = (name: string, def0: PassDef) => {
      const def = o.f16Rounding !== 'store' ? { ...def0, code: withF16Rounding(def0.code, o.f16Rounding) } : def0;
      this.defs[name] = def;
      this.layouts[name] = makeLayout(d, `${label} ${name}`, def.entries.map((e) => e.kind));
      this.pipes[name] = makePipeline(d, `${label} ${name}`, def.code, this.layouts[name]);
    };
    this.make = make;
    this.kinds = kinds;
    this.sh = o.payload === 'sh';
    // antiLagGain is per signal (not structural): each signal's value is baked into the shared lambda pass
    const robOn = signals.map((s) => robustOnOf(s.kind, s.opts));
    const rob0 = robOn.some(Boolean) ? signals.map((s, i) => (robOn[i] ? robustOf(s.kind, s.opts) : { temporal: 0, persist: 0 })) : undefined;
    const rob = rob0?.some((r) => r.temporal > 0 || r.persist > 0) ? rob0 : undefined;   // all 0 / 0: the plain anti-lag
    this.gradVariant = o.antiLagChroma || signals.some((s) => s.opts.antiLagGain !== 1) || rob
      ? { chroma: o.antiLagChroma, gain: signals.map((s) => s.opts.antiLagGain),
        ...(rob ? { robust: { temporal: rob.map((r) => r.temporal), persist: rob.map((r) => r.persist) } } : {}) } : undefined;
    this.persist = !!rob?.some((r) => r.persist > 0);
    if (robOn.some(Boolean) && o.antiLag !== 'auto') throw new Error(`${label}: antiLagRobust needs antiLag 'auto'`);
    if (this.gradVariant && this.sh) throw new Error(`${label}: antiLagChroma / antiLagGain need payload 'radiance'`);
    if (o.outputAliasing && this.sh) throw new Error(`${label}: outputAliasing needs payload 'radiance'`);
    const box = o.kernel === '3x3';
    if (this.sh) {
      if (signals.some((s) => reflVariant(s.kind, s.opts))) throw new Error(`${label}: reflectionReprojection / reflectionHitTest need payload 'radiance'`);
      if (signals.some((s) => mirrorOn(s.kind, s.opts))) throw new Error(`${label}: specularMinAlpha / specularMirrorHistory need payload 'radiance'`);
      if (o.historyFallback !== '3x3' || o.normalTest !== 'center') throw new Error(`${label}: historyFallback / normalTest need payload 'radiance'`);
      if (o.historyNormal !== 'normal' || signals.some((s) => s.opts.antiLagHistoryScale)) throw new Error(`${label}: historyNormal / antiLagHistoryScale need payload 'radiance'`);
      if (o.jitterHistory) throw new Error(`${label}: jitterHistory needs payload 'radiance'`);
      if (this.guided) throw new Error(`${label}: jitterGuides needs payload 'radiance'`);
      if (signals.some((s) => s.opts.youngHistoryFeedback > 0)) throw new Error(`${label}: youngHistoryFeedback needs payload 'radiance'`);
      for (const s of signals) {
        if (s.opts.remodulate && shResolveOf(s.kind, s.opts) !== 'fused') throw new Error(`${label}: remodulate with payload 'sh' needs resolve 'fused' (otherwise remodulate after your resolve)`);
      }
      // temporal and gradient_create are built per input form on first use (encode)
      const p64 = o.shPingPacking === 'u8';
      // review target 5 variants (compiled in only when on)
      const yn = signals.map((s) => s.opts.youngNormalPower > 0), dn = signals.map((s) => s.opts.shDetailNormalPower > 0);
      const xv = yn.some(Boolean) || dn.some(Boolean) ? { ...(yn.some(Boolean) ? { youngN: yn } : {}), ...(dn.some(Boolean) ? { detail: dn } : {}) } : undefined;
      make('variance', dn.some(Boolean) ? variancePassSh(kinds, p64, { detail: dn }) : variancePassSh(kinds, p64));
      const res = signals.map((s) => shResolveOf(s.kind, s.opts));
      for (const last of [false, true]) {
        make(`atrous_${+last}`, xv ? atrousPassSh(kinds, { last, box }, res, p64, xv) : atrousPassSh(kinds, { last, box }, res, p64));
      }
    } else {
      const rr = signals.map((s) => (s.kind === 'specular' ? s.opts.reflectionReprojection : 'surface'));
      const ht = signals.map((s) => s.kind === 'specular' && s.opts.reflectionHitTest);
      // T6 variants (compiled in only when not default)
      const fb = { ...(o.historyFallback !== '3x3' ? { fallback: o.historyFallback } : {}), ...(o.normalTest !== 'center' ? { normalTest: o.normalTest } : {}),
        ...(o.normalTest === 'soft' ? { soft: { tol: o.normalSoftThreshold, frames: signals.map((s) => (s.opts.normalSoftHistory >= 1 ? s.opts.normalSoftHistory : s.kind === 'specular' ? 1 : 3)) } } : {}),
        ...(o.historyNormal === 'geometric' ? { geoNormal: true } : {}),
        ...(o.jitterHistory ? { jitter: true } : {}),
        ...(this.guided ? { guides: guidesOf(o, jgOn) } : {}),
        ...(signals.some((s) => s.opts.antiLagHistoryScale) ? { lamScale: signals.map((s) => s.opts.antiLagHistoryScale) } : {}),
        // track R F2 (specularMinAlpha / specularMirrorHistory), specular signals only
        ...(signals.some((s) => mirrorOn(s.kind, s.opts)) ? { mirror: {
          minAlpha: signals.map((s) => (s.kind === 'specular' ? s.opts.specularMinAlpha : 0)),
          minHistory: signals.map((s) => (s.kind === 'specular' ? s.opts.specularMirrorHistory : 1)) } } : {}) };
      if (o.historyNormal === 'geometric') make('gnpack', geoNormalPackPass());
      if (this.guided) make('gspread', guideSpreadPass(kinds));
      if (signals.some((s) => clampOf(s.kind, s.opts) > 0)) make('despike', despikePass(kinds, signals.map((s) => clampOf(s.kind, s.opts)), { radius: signals[0].opts.fireflyClampWide, age: signals[0].opts.fireflyClampWideAge }));
      make('temporal', signals.some((s) => reflVariant(s.kind, s.opts)) ? temporalPass(kinds, { reflection: rr, hitTest: ht, ...fb })
        : Object.keys(fb).length ? temporalPass(kinds, fb) : temporalPass(kinds));
      // young-pixel variants only where they can change the result (the specular lobe cutoff ignores youngNormalPower)
      const yn = signals.map((s) => s.opts.youngNormalPower > 0 && s.kind === 'diffuse');
      const yf = yn;
      // the tiled variance pass flags 8x8 tiles holding a young pixel; the a-trous variants skip the history load elsewhere
      this.youngTiles = yf.some(Boolean);
      make('variance', variancePass(kinds, { tile: true, ...(this.youngTiles ? { youngFlag: yf } : {}) }));
      this.feeds = signals.some((s) => s.opts.youngHistoryFeedback > 0);
      const av = { ...(yn.some(Boolean) ? { youngNormal: yn } : {}),
        ...(this.youngTiles ? { youngTile: true } : {}),
        ...(this.guided && o.jitterGuidesNormal > 0 ? { guides: signals.map((s, i) => (jgOn[i] && s.kind === 'diffuse' ? o.jitterGuidesNormal : 0)) } : {}),
        // joint: one depth weight per tap when the signals share sigmaDepth (results/SVGF-COST.md)
        ...(signals.length > 1 && signals.every((s) => s.opts.sigmaDepth === signals[0].opts.sigmaDepth) ? { sharedDepth: true } : {}) };
      for (let it = 0; it < o.atrousIterations; it++) {
        const last = it === o.atrousIterations - 1, t = atrousTile(o, it);
        const feed = it === 0 && this.feeds;
        const key = `atrous_${+last}${t ? `t${t}` : ''}${feed ? 'f' : ''}`;
        if (!this.pipes[key]) make(key, atrousPass(kinds, { last, box, ...av, ...(t ? { tile: t } : {}), ...(feed ? { feed: signals.map((s) => s.opts.youngHistoryFeedback) } : {}) }));
      }
    }
    if (o.antiLag !== 'off' && !this.sh) {
      if (this.gradVariant) {
        // review target 3 options (antiLagChroma / antiLagGain): 'auto' only
        if (o.antiLag !== 'auto') throw new Error(`${label}: antiLagChroma / antiLagGain / antiLagRobust need antiLag 'auto'`);
        make('gcreate', gradientCreatePassV2(kinds.length, false, this.gradVariant));
        make('gatrous', gradientAtrousPassV2(kinds.length, this.gradVariant));
        make('glambda', gradientLambdaPassV2(kinds.length, this.gradVariant));
      } else {
        make('gcreate', gradientCreatePassV2(kinds.length, o.antiLag === 'gradient'));
        make('gatrous', gradientAtrousPassV2(kinds.length));
        make('glambda', gradientLambdaPassV2(kinds.length));
      }
      // D4 fusions: iterations 0 + 1 when at least one iteration is left for the lambda fusion; the last
      // iteration + lambda when every signal's lambda max has radius 1 (the fused tile holds one stratum of border)
      {
        const G = GRADIENT_ITERATIONS;
        // (antiLagRobust persistence keeps the separate lambda pass, which carries it)
        this.fuseLambda = G >= 1 && signals.every((s) => s.opts.antiLagRadius === 1) && !this.persist;
        this.fusePair = G >= (this.fuseLambda ? 3 : 2);
        if (this.fusePair) make('gatrous2', gradientAtrousPairPassV2(kinds.length, this.gradVariant));
        if (this.fuseLambda) make('gatrouslam', gradientAtrousLambdaPassV2(kinds.length, this.gradVariant));
      }
    }
    if (this.stabilizes) {
      if (this.sh || signals.some((s, i) => this.stab[i] && s.opts.remodulate)) throw new Error(`${label}: stabilize needs payload 'radiance' without remodulate`);
      make('stabilize', stabilizePass(kinds, { alpha: signals.map((s) => s.opts.stabilizeAlpha), clip: signals.map((s) => s.opts.stabilizeClip),
        maxHistory: signals.map(() => STABILIZE_MAX_HISTORY), lambdaGain: signals.map((s) => s.opts.stabilizeAntiLagGain),
        ...(this.stab.every(Boolean) ? {} : { on: this.stab }), ...(this.guided ? { guides: guidesOf(o, jgOn) } : {}) }));
    }
    if (o.antiLag !== 'off' && this.sh) {
      make('gatrous', gradientAtrousPassV2(kinds.length));
      make('glambda', gradientLambdaPassV2(kinds.length));
    }
  }

  /** SH: pipelines that depend on the per-frame input form, built on first use. */
  private shPipe(base: 'temporal' | 'gcreate' | 'despike', forms: ShInputForm[]): string {
    const key = `${base}_${forms.join('_')}`;
    if (!this.pipes[key]) {
      const o = this.opts;
      this.make(key, base === 'temporal' ? temporalPassSh(this.kinds, forms)
        : base === 'despike' ? despikePassSh(this.kinds, this.sigs.map((s) => clampOf(s.kind, s.opts)), forms)
          : gradientCreatePassSh(this.kinds, o.antiLag === 'gradient', forms));
    }
    return key;
  }

  configure(width: number, height: number) {
    this.width = width;
    this.height = height;
    const d = this.device;
    this.gw = Math.ceil(width / GRADIENT_DOWNSAMPLE);
    this.gh = Math.ceil(height / GRADIENT_DOWNSAMPLE);
    for (const t of this.gn) t.destroy();
    this.gn = this.opts.historyNormal === 'geometric' && !this.sh ? [0, 1].map((k) => d.createTexture({
      label: `${this.label} geometric normal ${k}`, size: [width, height], format: 'r32uint', usage: storageTex(),
    })) : [];
    this.spread?.destroy();
    this.spread = this.guided && !this.sh ? d.createTexture({
      label: `${this.label} guide spread`, size: [width, height], format: 'r32float', usage: storageTex(),
    }) : undefined;
    this.youngTex?.destroy();
    this.youngTex = this.youngTiles ? d.createTexture({
      label: `${this.label} young tiles`, size: [Math.ceil(width / 8), Math.ceil(height / 8)], format: 'r32uint', usage: storageTex(),
    }) : undefined;
    for (const s of this.sigs) {
      s.destroyTargets();
      const tex = (name: string, format: GPUTextureFormat, w = width, h = height, extra = 0) => d.createTexture({
        label: `${s.label} ${name}`, size: [w, h], format, usage: storageTex() | extra,
      });
      // SH: 8 x f16 in one rgba32uint (SPEC M7-3); the output is the payload unless fused
      const cf: GPUTextureFormat = this.sh ? 'rgba32uint' : 'rgba16float';
      s.accum = [tex('accum0', cf), tex('accum1', cf)];
      // reflectionReprojection: the moments also carry the frame's hit distance (.b) for the virtual tap test
      const mf: GPUTextureFormat = reflVariant(s.kind, s.opts) && !this.sh ? 'rgba32float' : 'rg32float';
      s.moments = [tex('moments0', mf), tex('moments1', mf)];
      const pf: GPUTextureFormat = this.sh && this.opts.shPingPacking === 'u8' ? 'rg32uint' : cf;
      if (this.opts.outputAliasing) {
        // the last of K iterations writes ping[K % 2] (iteration it reads ping[it % 2])
        s.ping = [tex('ping', pf, width, height, GPUTextureUsage.COPY_SRC), tex('pong', pf, width, height, GPUTextureUsage.COPY_SRC)];
        s.out = s.ping[this.opts.atrousIterations % 2];
      } else {
        s.ping = [tex('ping', pf), tex('pong', pf)];
        s.out = tex('output', this.sh && shResolveOf(s.kind, s.opts) !== 'fused' ? 'rgba32uint' : 'rgba16float', width, height, GPUTextureUsage.COPY_SRC);
      }
      if (this.opts.antiLag !== 'off') {
        // one packed rgba32uint ping-pong
        s.grad = ['ga', 'gb'].map((n) => tex(n, 'rgba32uint', this.gw, this.gh));
        s.grad.push(tex('lambda', 'r32float', this.gw, this.gh));
        // antiLagChroma: chroma gradients, rg32uint ping-pong after lambda (grad[3], grad[4])
        if (this.gradVariant?.chroma) s.grad.push(tex('ca', 'rg32uint', this.gw, this.gh), tex('cb', 'rg32uint', this.gw, this.gh));
        if (this.persist) s.robT = [tex('robust t0', 'r32float', this.gw, this.gh), tex('robust t1', 'r32float', this.gw, this.gh)];
      }
      if (s.opts.youngHistoryFeedback > 0 && !this.sh) s.feed = tex('feed', 'rgba16float');
      if (clampOf(s.kind, s.opts) > 0) s.spike = tex('despiked input', this.sh ? 'rgba32uint' : 'rgba16float');
      if (this.stab[this.sigs.indexOf(s)]) s.stab = [tex('stab0', 'rgba16float', width, height, GPUTextureUsage.COPY_SRC), tex('stab1', 'rgba16float', width, height, GPUTextureUsage.COPY_SRC)];
      this.writeParams(s);
    }
    this.cur = 0;
  }

  private writeParams(s: SignalState) {
    const o = s.opts;
    const f = new Float32Array(PARAMS_SIZE / 4);
    const u = new Uint32Array(f.buffer);
    const i32 = new Int32Array(f.buffer);
    f[0] = o.temporalAlpha; f[1] = o.temporalAlpha;   // moments alpha = temporalAlpha (the option momentsAlpha was removed in phase 3)
    f[2] = o.maxHistory; f[3] = o.planeDistance;
    f[4] = o.normalThreshold; f[5] = o.sigmaDepth; f[6] = o.sigmaNormal; f[7] = o.sigmaLuminance;
    f[8] = o.varianceRampFrames; f[9] = 3;   // young-history variance boost (A-SVGF code; the option spatialVarianceBoost was removed in phase 3)
    f[10] = o.specularHistoryScale; f[11] = o.specularHistoryCurve;
    f[12] = o.lobeFraction; f[14] = o.radiusScale;
    f[13] = o.antiLagNoiseFloor >= 0 ? o.antiLagNoiseFloor : s.kind === 'diffuse' ? (o.payload === 'sh' ? 2 : 8) : 1;
    u[15] = (o.historyFilter === 'catmull-rom' ? P_CATMULL : 0) | (this.opts.antiLag !== 'off' ? P_ANTILAG : 0)
      | (o.remodulate ? P_REMODULATE : 0) | (this.opts.antiLag === 'gradient' ? P_GRADIENT_INPUT : 0)
      | (this.opts.kernel === '3x3' ? P_KERNEL_BOX3 : 0) | (o.luminanceVariance === 'mean' ? P_VAR_OF_MEAN : 0);
    f[21] = o.luminanceWeightFloor;   // Params.lumFloor (was pad0)
    i32[16] = o.antiLagRadius; i32[17] = GRADIENT_DOWNSAMPLE; i32[18] = this.gw; i32[19] = this.gh;
    if (o.youngNormalPower > 0) f[23] = o.youngNormalPower;   // pad2 (a-trous)
    i32[20] = o.spatialVarianceRadius >= 0 ? o.spatialVarianceRadius
      : this.opts.antiLag !== 'off' && s.kind === 'specular' ? 1 : 3;
    if (this.sh) {
      f[P_SH_OFFSET] = 1;   // ringing guard k (SPEC M7-8; the option shGuard was removed in phase 3: k >= 1 identical, 0.5 lost)
      f[P_SH_OFFSET + 1] = o.shSharpen;
      f[P_SH_OFFSET + 3] = 2;   // SG light sharpness ('sg' ratio; shSpecularRatio / shLightSharpness removed in phase 3: 2 best of 2 / 8 / 32, 'l1' lost)
      f[P_SH_OFFSET + 4] = o.shMaxRatio; f[P_SH_OFFSET + 5] = o.shFadeRoughness;
      // review target 5: youngNormalPower (Params.shPad) and shDetailNormalPower (shDetailPow), read only by the variants
      f[P_SH_OFFSET + 6] = o.youngNormalPower; f[P_SH_OFFSET + 7] = o.shDetailNormalPower; f[P_SH_OFFSET + 8] = 1;   // detail weight in every iteration (shDetailNormalStride removed in phase 3)
      f[P_SH_OFFSET + 9] = o.luminanceWeightFloor;   // Params.lumFloor of the SH struct (its plain slot holds the ringing guard)
    }
    this.device.queue.writeBuffer(s.params, 0, f);
  }

  /** The stabilize pass runs (some signal has `stabilize` on). */
  get stabilizes(): boolean { return this.stab.some(Boolean); }

  /** Outputs of the last frame, one per signal. */
  get outputs(): (GPUTexture | undefined)[] { return this.sigs.map((s) => s.final ?? s.out); }

  /** @internal Debug access (signal 0): 'accum' (rgb, history length) of the last frame, 'gradient' (lambda). */
  debugTexture(name: 'accum' | 'gradient', signal = 0): GPUTexture | undefined {
    const s = this.sigs[signal];
    if (name === 'accum') return s.accum[this.cur ^ 1];
    // lambda: grad[2] (ga, gb, lambda[, ca, cb with antiLagChroma])
    return s.grad[2];
  }

  private group(name: string, res: Record<string, Res>): GPUBindGroup {
    return makeBindGroup(this.device, this.layouts[name], this.defs[name].entries.map((e) => {
      const r = res[e.name];
      if (!r) throw new Error(`${this.label}: no resource for binding '${e.name}' of ${name}`);
      return r;
    }));
  }

  /** Records the passes for all signals (frames in signal order). */
  encode(enc: GPUCommandEncoder, timer: PassTimer | undefined, gp: GuidePass, frames: SignalFrame[],
    motion: GPUTexture, motionZ: GPUTexture | undefined, prefix: string, shGuides?: ShGuides) {
    this.sigs.forEach((s, i) => {
      if (s.opts.remodulate && !frames[i].demodulation) {
        throw new Error(`${s.label}: remodulate needs inputs.demodulation${s.kind === 'diffuse' ? ' (or guides.albedo)' : ''}`);
      }
    });
    // D5: without timestamps every dispatch of this pipeline joins one compute pass (unless the caller has one open)
    const own = beginSharedPass(enc, !!timer, this.label);
    try {
      if (this.sh) this.encodeSh(enc, timer, gp, frames, motion, motionZ, prefix, shGuides);
      else this.encodeRadiance(enc, timer, gp, frames, motion, motionZ, prefix, shGuides);
    } finally {
      if (own) endSharedPass(enc);
    }
  }

  private encodeRadiance(enc: GPUCommandEncoder, timer: PassTimer | undefined, gp: GuidePass, frames: SignalFrame[],
    motion: GPUTexture, motionZ: GPUTexture | undefined, prefix: string, shGuides?: ShGuides) {
    const o = this.opts;
    const W = this.width, H = this.height;
    const gx = Math.ceil(W / 8), gy = Math.ceil(H / 8);
    const name = (n: string) => prefix + n;
    const c = this.cur;
    const needHit = (s: SignalState, f: SignalFrame) => {
      if (!f.hitDistance) throw new Error(`${s.label}: reflectionReprojection / reflectionHitTest need inputs.hitDistance`);
      return f.hitDistance;
    };
    const shared: Record<string, Res> = {
      F: gp.frame, geoCur: gp.geoCur, geoPrev: gp.geoPrev, geoGrad: gp.geoGrad,
      motionTex: motion, motionZTex: motionZ ?? gp.dummy, smp: gp.sampler,
    };
    if (this.youngTex) Object.assign(shared, { youngOut: this.youngTex, youngTile: this.youngTex });
    const per = (fn: (s: SignalState, f: SignalFrame, i: number) => Record<string, Res>) => {
      const r: Record<string, Res> = { ...shared };
      this.sigs.forEach((s, i) => {
        r[`P${i}`] = s.params;
        for (const [k, v] of Object.entries(fn(s, frames[i], i))) r[`${k}${i}`] = v;
      });
      return r;
    };

    const gradResult: GPUTexture[] = this.sigs.map(() => gp.dummy32);
    // fireflyClamp: the clamped copy of the input, read by everything below in place of the input
    if (this.pipes.despike) {
      runPass(enc, timer, name('despike'), this.pipes.despike, this.group('despike', per((s, f): Record<string, Res> => (s.spike ? { input: f.radiance, accumPrev: s.accum[c ^ 1], momentsPrev: s.moments[c ^ 1], dst: s.spike } : {}))), gx, gy);
    }
    if (o.antiLag !== 'off') {
      // thread per stratum, packed rgba32uint ping-pong (grad[0], grad[1]), lambda grad[2]
      const ch = !!this.gradVariant?.chroma;
      runPass(enc, timer, name('gradient_create'), this.pipes.gcreate, this.group('gcreate', per((s, f) => ({
        input: s.spike ?? f.radiance, accumPrev: s.accum[c ^ 1], gradInput: f.gradient ?? gp.dummy32, outG: s.grad[0],
        ...(ch ? { outC: s.grad[3] } : {}), ...(this.gradVariant?.robust ? { momentsPrev: s.moments[c ^ 1] } : {}),
      }))), Math.ceil(this.gw / 8), Math.ceil(this.gh / 8));
      let a = 0;
      const G = GRADIENT_ITERATIONS;
      const sx = Math.ceil(this.gw / 8), sy = Math.ceil(this.gh / 8);
      for (let it = 0; it < (this.fuseLambda ? G - 1 : G); it++) {
        // D4: iterations 0 and 1 in one pass (gatrous2 reads iteration 0's stride and doubles it)
        const pair = it === 0 && this.fusePair;
        const res = per((s) => ({ inG: s.grad[a], outG: s.grad[a ^ 1], ...(ch ? { inC: s.grad[3 + a], outC: s.grad[3 + (a ^ 1)] } : {}) }));
        res.It = this.iterParams[it];
        const key = pair ? 'gatrous2' : 'gatrous';
        runPass(enc, timer, name(pair ? 'gradient_atrous_0_1' : `gradient_atrous_${it}`), this.pipes[key], this.group(key, res), sx, sy);
        a ^= 1;
        if (pair) it++;
      }
      if (this.fuseLambda) {
        const res = per((s) => ({ inG: s.grad[a], outL: s.grad[2], ...(ch ? { inC: s.grad[3 + a] } : {}) }));
        res.It = this.iterParams[G - 1];
        runPass(enc, timer, name(`gradient_atrous_${G - 1}_lambda`), this.pipes.gatrouslam, this.group('gatrouslam', res), sx, sy);
      } else {
        runPass(enc, timer, name('gradient_lambda'), this.pipes.glambda, this.group('glambda', per((s) => ({
          inG: s.grad[a], outL: s.grad[2], ...(ch ? { inC: s.grad[3 + a] } : {}),
          ...(s.robT.length ? { prevT: s.robT[c ^ 1], outT: s.robT[c] } : {}),
        }))), sx, sy);
      }
      this.sigs.forEach((s, i) => { gradResult[i] = s.grad[2]; });
    }

    // jitterGuides: the guide spread once, for the temporal, a-trous and stabilize passes
    if (this.spread) {
      if (this.guided === 'auto' && !gp.jittered) {
        // 'auto' on input without jitter: no pass, and a 1x1 texture of zeros for the readers (a load outside a texture
        // gives a texel inside it or zero: zero either way), so the frame is the one jitterGuides: false makes
        shared.spreadTex = gp.dummy32;
      } else {
        runPass(enc, timer, name('guide_spread'), this.pipes.gspread, this.group('gspread', { ...per(() => ({})), spreadOut: this.spread }), gx, gy);
        shared.spreadTex = this.spread;
      }
    }
    if (this.gn.length) {
      if (!shGuides?.geometricNormal) throw new Error(`${this.label}: historyNormal 'geometric' needs guides.geometricNormal`);
      runPass(enc, timer, name('geometric_normal'), this.pipes.gnpack, this.group('gnpack', { F: gp.frame, gnIn: shGuides.geometricNormal, gnOut: this.gn[c] }), gx, gy);
      Object.assign(shared, { gnCur: this.gn[c], gnPrev: this.gn[c ^ 1] });
    }
    runPass(enc, timer, name('temporal'), this.pipes.temporal, this.group('temporal', per((s, f, i) => ({
      input: s.spike ?? f.radiance, colorHist: s.feed ?? s.accum[c ^ 1],
      momentsPrev: s.moments[c ^ 1], grad: gradResult[i], outAccum: s.accum[c], outMoments: s.moments[c],
      ...(reflVariant(s.kind, s.opts) ? { hit: needHit(s, f) } : {}),
    }))), gx, gy);
    runPass(enc, timer, name('variance'), this.pipes.variance, this.group('variance', per((s) => ({
      accumCur: s.accum[c], momentsCur: s.moments[c], outPing: s.ping[0],
    }))), gx, gy);

    const K = o.atrousIterations;
    let src = 0;
    for (let it = 0; it < K; it++) {
      const last = it === K - 1;
      const t = atrousTile(o, it);
      const feed = it === 0 && this.feeds;
      const key = `atrous_${+last}${t ? `t${t}` : ''}${feed ? 'f' : ''}`;
      const res = per((s, f) => ({
        src: s.ping[src], accumCur: s.accum[c], demod: f.demodulation ?? gp.dummy,
        dst: last ? s.out! : s.ping[src ^ 1],
        ...(feed && s.feed ? { feed: s.feed } : {}),
      }));
      res.I = this.iterParams[it];
      runPass(enc, timer, name(`atrous_${it}`), this.pipes[key], this.group(key, res), gx, gy);
      src ^= 1;
    }
    if (this.stabilizes) {
      runPass(enc, timer, name('stabilize'), this.pipes.stabilize, this.group('stabilize', per((s, _f, i) => (this.stab[i] ? {
        cur: s.out!, hist: s.stab[c ^ 1], grad: gradResult[i], dst: s.stab[c],
      } : {}) as Record<string, Res>)), gx, gy);
      this.sigs.forEach((s, i) => { if (this.stab[i]) s.final = s.stab[c]; });
    }
  }

  /** SH payload pass sequence (same structure as the plain one; SPEC M7-7). */
  private encodeSh(enc: GPUCommandEncoder, timer: PassTimer | undefined, gp: GuidePass, frames: SignalFrame[],
    motion: GPUTexture, motionZ: GPUTexture | undefined, prefix: string, shGuides?: ShGuides) {
    const o = this.opts;
    if (!shGuides) throw new Error(`${this.label}: payload 'sh' needs the guides`);
    const formsIn: ShInputForm[] = frames.map((f, i) => {
      if (f.sh) return 'enc';
      if (f.direction) return 'raw';
      throw new Error(`${this.sigs[i].label}: payload 'sh' needs inputs.direction (with radiance) or inputs.sh`);
    });
    // fireflyClamp: the clamped sample is an encoded payload, read by everything below in place of the input
    const forms: ShInputForm[] = formsIn.map((f, i) => (this.sigs[i].spike ? 'enc' : f));
    const detail = shGuides.detailNormal ?? shGuides.normal;
    const W = this.width, H = this.height;
    const gx = Math.ceil(W / 8), gy = Math.ceil(H / 8);
    const name = (n: string) => prefix + n;
    const c = this.cur;
    const shared: Record<string, Res> = {
      F: gp.frame, geoCur: gp.geoCur, geoPrev: gp.geoPrev, geoGrad: gp.geoGrad,
      motionTex: motion, motionZTex: motionZ ?? gp.dummy, smp: gp.sampler, detailN: detail,
    };
    const per = (fn: (s: SignalState, f: SignalFrame, i: number) => Record<string, Res>) => {
      const r: Record<string, Res> = { ...shared };
      this.sigs.forEach((s, i) => {
        r[`P${i}`] = s.params;
        for (const [k, v] of Object.entries(fn(s, frames[i], i))) r[`${k}${i}`] = v;
      });
      return r;
    };
    const loadIn = (f: SignalFrame): Record<string, Res> => (f.sh ? { shIn: f.sh } : { input: f.radiance, dir: f.direction! });
    const load = (f: SignalFrame, s: SignalState): Record<string, Res> => (s.spike ? { shIn: s.spike } : loadIn(f));

    const gradResult: GPUTexture[] = this.sigs.map(() => gp.dummy32);
    if (this.sigs.some((s) => s.spike)) {
      const key = this.shPipe('despike', formsIn);
      runPass(enc, timer, name('despike'), this.pipes[key], this.group(key, per((s, f): Record<string, Res> => (
        s.spike ? { ...loadIn(f), accumPrev: s.accum[c ^ 1], momentsPrev: s.moments[c ^ 1], dst: s.spike } : {}))), gx, gy);
    }
    if (o.antiLag !== 'off') {
      const key = this.shPipe('gcreate', forms);
      runPass(enc, timer, name('gradient_create'), this.pipes[key], this.group(key, per((s, f) => ({
        ...load(f, s), accumPrev: s.accum[c ^ 1], gradInput: f.gradient ?? gp.dummy32, outG: s.grad[0],
      }))), Math.ceil(this.gw / 8), Math.ceil(this.gh / 8));
      let a = 0;
      for (let it = 0; it < GRADIENT_ITERATIONS; it++) {
        const res = per((s) => ({ inG: s.grad[a], outG: s.grad[a ^ 1] }));
        res.It = this.iterParams[it];
        runPass(enc, timer, name(`gradient_atrous_${it}`), this.pipes.gatrous, this.group('gatrous', res),
          Math.ceil(this.gw / 8), Math.ceil(this.gh / 8));
        a ^= 1;
      }
      runPass(enc, timer, name('gradient_lambda'), this.pipes.glambda, this.group('glambda', per((s) => ({
        inG: s.grad[a], outL: s.grad[2],
      }))), Math.ceil(this.gw / 8), Math.ceil(this.gh / 8));
      this.sigs.forEach((s, i) => { gradResult[i] = s.grad[2]; });
    }

    const tkey = this.shPipe('temporal', forms);
    runPass(enc, timer, name('temporal'), this.pipes[tkey], this.group(tkey, per((s, f, i) => ({
      ...load(f, s), colorHist: s.accum[c ^ 1],
      momentsPrev: s.moments[c ^ 1], grad: gradResult[i], outAccum: s.accum[c], outMoments: s.moments[c],
    }))), gx, gy);
    runPass(enc, timer, name('variance'), this.pipes.variance, this.group('variance', per((s) => ({
      accumCur: s.accum[c], momentsCur: s.moments[c], outPing: s.ping[0],
    }))), gx, gy);

    const K = o.atrousIterations;
    let src = 0;
    for (let it = 0; it < K; it++) {
      const last = it === K - 1;
      const key = `atrous_${+last}`;
      const res = per((s, f) => ({
        src: s.ping[src], accumCur: s.accum[c], demod: f.demodulation ?? gp.dummy,
        dst: last ? s.out! : s.ping[src ^ 1],
      }));
      res.I = this.iterParams[it];
      runPass(enc, timer, name(`atrous_${it}`), this.pipes[key], this.group(key, res), gx, gy);
      src ^= 1;
    }
  }

  /** Call once per frame after encode(). */
  endFrame() { this.cur ^= 1; }

  dispose() {
    for (const s of this.sigs) { s.destroyTargets(); s.params.destroy(); }
    for (const b of this.iterParams) b.destroy();
    this.youngTex?.destroy();
    for (const t of this.gn) t.destroy();
    this.spread?.destroy();
  }
}
