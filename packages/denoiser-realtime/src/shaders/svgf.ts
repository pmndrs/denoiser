// SVGF passes (temporal accumulation, variance estimation, edge-avoiding
// a-trous) for one or two signals per dispatch (SPEC §4.1: diffuse + specular
// share dispatches, so geometry loads and the reprojection are done once).
// Ported from Dennis Smolek's own SVGF in the ssgiDev bench (demo 14, written
// from the SVGF paper; see docs/research/rt-denoiser/sources/ssgi-svgf-review.md)
// with the review's upgrades. Sources (public; full table in
// docs/research/rt-denoiser/PROVENANCE.md):
//
// - Schied et al. 2017, "Spatiotemporal Variance-Guided Filtering", HPG:
//   sec. 4.1 temporal accumulation (2x2 per-tap validity, 3x3 fallback, EMA
//   alpha = 0.2), sec. 4.2 moments + variance (spatial 7x7 bilateral estimate
//   while history < 4 frames), sec. 4.3 a-trous with B3 5x5 kernel, feedback of
//   iteration 0 as color history, variance propagated as sum(w^2 var)/sum(w)^2,
//   sec. 4.4 edge-stopping functions eq. 3-5 (sigma_z = 1, sigma_n = 128,
//   sigma_l = 4, 3x3 Gaussian variance prefilter).
// - Schied et al. 2018, A-SVGF (PACMCGIT 1(2) art. 24) and its BSD-3 reference
//   code (a_svgf.zip, Copyright (c) 2018 Christoph Schied, see NOTICE):
//   alpha = max(alpha, 1/(n+1)) start-up, history cap 64, 3x3 box kernel
//   (sec. 4), spatial-variance boost 1 + 3 (1 - n/4) and filtered color for
//   young history, 5x5 footprint once n > 1.
// - SPEC v0 (docs/research/rt-denoiser/SPEC.md): S-2a (standard deviation
//   stored instead of variance), S-3 (depth weight on q = 1/d), R-1 (GGX lobe
//   half-angle theta_L, our derivation), R-7/R-8 (specular surface-motion
//   history cap from lobe angle, N.V and parallax: our design from RTG II
//   sec. 49.8.1 prose; the chapter's listings are not used).
// - Specular weights: Ray Tracing Gems ch. 32 (Hirvonen et al. 2019) sec.
//   32.4.1 eq. 14 (roughness similarity) and eq. 15 (roughness radius); normal
//   cutoff at theta_L with a linear falloff (shape: Zhdan, GTC 2020, slide 46).
// - Our design: smooth temporal->spatial variance ramp (ssgiDev demo 14);
//   variance prefilter from the inner taps at stride > 1; depth slope from the
//   prepass; per-tap angle ratio in cosine space.
import { Bindings, type PassDef } from './bindings';
import { FRAME_WGSL, GUIDE_SPREAD_WGSL, REL_NORMAL_WGSL, REPROJECT_WGSL } from './common';

export type SignalKind = 'diffuse' | 'specular';

/** Params.flags */
export const P_CATMULL = 1;
export const P_ANTILAG = 2;
export const P_REMODULATE = 4;
export const P_GRADIENT_INPUT = 8;
export const P_KERNEL_BOX3 = 16;
export const P_VAR_OF_MEAN = 32;

export const PARAMS_SIZE = 256;

export const PARAMS_STRUCT = /* wgsl */ `
struct Params {
  alpha: f32, momentsAlpha: f32, maxHistory: f32, planeTol: f32,
  normalTol: f32, sigmaZ: f32, sigmaN: f32, sigmaL: f32,
  rampFrames: f32, varBoost: f32, specScale: f32, specKappa: f32,
  lobeFraction: f32, gradNoiseK: f32, radiusScale: f32, flags: u32,
  gradRadius: i32, gradDown: i32, gradDims: vec2i,
  varRadius: i32, lumFloor: f32, pad1: i32, pad2: i32,
}
const P_CATMULL = ${P_CATMULL}u;
const P_ANTILAG = ${P_ANTILAG}u;
const P_REMODULATE = ${P_REMODULATE}u;
const P_GRADIENT_INPUT = ${P_GRADIENT_INPUT}u;
const P_KERNEL_BOX3 = ${P_KERNEL_BOX3}u;
const P_VAR_OF_MEAN = ${P_VAR_OF_MEAN}u;
fn finite3(c: vec3f) -> vec3f {
  let b = bitcast<vec3u>(c) & vec3u(0x7f800000u);
  return select(c, vec3f(0.0), b == vec3u(0x7f800000u));
}
`;

/** Per-signal edge-stopping functions, suffixed with the signal index. */
export function weightsWgsl(kind: SignalKind, i: number, youngRelax = false): string {
  const P = `P${i}`;
  // youngRelax (target 1 candidate youngNormalPower): the power form's exponent is a per-centre private
  const sN = youngRelax ? `sigmaNEff${i}` : `${P}.sigmaN`;
  const decl = youngRelax ? `var<private> sigmaNEff${i}: f32 = 128.0;\n` : '';
  const normal = kind === 'diffuse'
    ? /* wgsl */ `
${decl}fn setCenter${i}(g: Geo) { }
fn wNormal${i}(g: Geo, gq: Geo) -> f32 { return pow(max(0.0, dot(g.n, gq.n)), ${sN}); }`
    : /* wgsl */ `
// Specular normal edge-stop: cutoff at the GGX lobe half-angle theta_L + 1 deg,
// linear in the angle; per tap the angle ratio is sqrt((1 - cos)/(1 - cos0)),
// = theta/theta0 to second order (no acos per tap).
var<private> cosLimit${i}: f32 = 0.0;
${decl}fn setCenter${i}(g: Geo) {
  let a = g.rough * g.rough;
  cosLimit${i} = cos(atan(a * sqrt(${P}.lobeFraction / (1.0 - ${P}.lobeFraction))) + 0.0174533);
}
fn wNormal${i}(g: Geo, gq: Geo) -> f32 {
  let d = dot(g.n, gq.n);
  return clamp(1.0 - sqrt(max(0.0, 1.0 - d) / max(1.0 - cosLimit${i}, 1e-7)), 0.0, 1.0);
}
// RTG ch. 32 eq. 14-15: f_w(a, b, x) = 1 - smoothstep(a, b, x)
fn wSpec${i}(g: Geo, gq: Geo, dist: f32) -> f32 {
  var w = 1.0 - smoothstep(0.01, 0.1, abs(g.rough - gq.rough));
  if (${P}.radiusScale > 0.0) {
    let r = max(g.rough, 1e-3) * ${P}.radiusScale;
    w *= 1.0 - smoothstep(10.0 * r, 70.0 * r, dist);
  }
  return w;
}`;
  return /* wgsl */ `
// SVGF eq. 3 on q = 1/d (affine in screen space on planes, like the paper's
// clip depth): difference relative to the local plane (SPEC S-3).
fn wDepth${i}(g: Geo, gq: Geo, off: vec2f) -> f32 {
  let q = 1.0 / g.z;
  let s = ${P}.sigmaZ * abs(dot(-g.grad * (q * q), off)) + 1e-3 * q;
  return exp(-abs(1.0 / gq.z - q) / s);
}
${normal}
fn wGeo${i}(g: Geo, gq: Geo, off: vec2f) -> f32 {
  return wDepth${i}(g, gq, off) * wNormal${i}(g, gq)${kind === 'specular' ? ` * wSpec${i}(g, gq, length(off))` : ''};
}
// wGeo with the depth weight given (signals that share sigmaZ compute it once per tap)
fn wGeoZ${i}(g: Geo, gq: Geo, off: vec2f, wz: f32) -> f32 {
  return wz * wNormal${i}(g, gq)${kind === 'specular' ? ` * wSpec${i}(g, gq, length(off))` : ''};
}
`;
}

export const header = (b: Bindings) => /* wgsl */ `
${FRAME_WGSL}
${PARAMS_STRUCT}
${b.wgsl}
fn geoCenter(p: vec2i) -> Geo {
  var g = geoTap(geoCur, p);
  g.grad = unpack2x16float(textureLoad(geoGrad, p, 0).r);
  return g;
}
`;

export function baseBindings(kinds: SignalKind[]) {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  kinds.forEach((_, i) => b.uniform(`P${i}`, 'Params'));
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('geoGrad', 'texture_2d<u32>', 'i');
  return b;
}

// ---- temporal accumulation ------------------------------------------------------

/**
 * `minAlpha` (option specularMinAlpha, track R F2, our design): the cap's GGX alpha is max(r^2, minAlpha). three's GGX
 * sampler never traces a perfect mirror (it clamps alpha to 0.001), so a guide roughness of 0 is a small lobe; at 0
 * the cap is 1 frame whatever the motion. 0 = today's text.
 */
export function capWgsl(kind: SignalKind, i: number, minAlpha = 0): string {
  const P = `P${i}`;
  if (kind === 'diffuse') return `fn historyCap${i}(g: Geo, world: vec3f, expPrev: vec3f) -> f32 { return ${P}.maxHistory; }`;
  return /* wgsl */ `
// Surface-motion history cap for specular (SPEC R-7/R-8, our design): the
// reflection slides by about the parallax angle per frame; history stays sharp
// while the accumulated slide stays inside the lobe half-angle theta_L.
// Returns frames incl. the current one.
fn historyCap${i}(g: Geo, world: vec3f, expPrev: vec3f) -> f32 {
  let vCur = normalize(world - F.camPos);
  let prevWorld = (F.prevViewInv * vec4f(expPrev, 1.0)).xyz;
  let vPrev = normalize(prevWorld - F.prevCamPos);
  let c = clamp(dot(vCur, vPrev), -1.0, 1.0);
  let parallax = sqrt(max(0.0, 1.0 - c * c)) / max(c, 1e-4);
  let NoV = max(dot(g.n, -vCur), 1e-4);
  let a = ${minAlpha > 0 ? `max(g.rough * g.rough, ${minAlpha.toFixed(6)});   // specularMinAlpha` : 'g.rough * g.rough;'}
  let thetaL = atan(a * sqrt(${P}.lobeFraction / (1.0 - ${P}.lobeFraction)));
  let aSpec = ${P}.specScale * thetaL * pow(NoV, ${P}.specKappa) / max(parallax, 1e-4);
  return clamp(aSpec + 1.0, 1.0, ${P}.maxHistory);
}`;
}

export function antilagWgsl(i: number): string {
  // lambda per stratum, already max-filtered (gradient.ts gradientLambdaPass)
  return `fn antilagLambda${i}(p: vec2i) -> f32 {
  return textureLoad(grad${i}, min(p / P${i}.gradDown, P${i}.gradDims - 1), 0).r;
}`;
}

/**
 * Option `jitterGuidesAntiLag` (issue #58, our design): the smallest lambda on a ring of 8 strata, `far` strata away
 * from pixel p's stratum. A light change raises lambda over a whole area, so the ring reads it too; a jitter switch at a
 * silhouette raises it only near that silhouette, so at least one ring stratum stays low.
 */
export function antilagFarWgsl(i: number, far: number): string {
  const R = Math.max(1, Math.round(far));
  return `fn antilagFar${i}(p: vec2i) -> f32 {
  let s = min(p / P${i}.gradDown, P${i}.gradDims - 1);
  var m = 1.0;
  for (var k = 0; k < 9; k++) {
    if (k == 4) { continue; }
    let q = clamp(s + vec2i(k % 3 - 1, k / 3 - 1) * ${R}, vec2i(0), P${i}.gradDims - 1);
    m = min(m, textureLoad(grad${i}, q, 0).r);
  }
  return m;
}`;
}

/** jitterGuides: the anti-lag lambda at a pixel of guide spread js (TemporalVariant.guides); empty text when off. */
function guideLambdaWgsl(i: number, g: { far?: number } | undefined): string {
  if (!g) return '';
  return g.far ? `
          if (js > 0.0) { lam = max(lam * (1.0 - js), min(lam, antilagFar${i}(p))); }   // jitterGuidesAntiLag` : `
          lam *= 1.0 - js;`;
}

/** Clip width of the mirror-history guard, in standard deviations of this frame's 3x3 input (tune list). */
export const MIRROR_CLIP_GAMMA = 1;

/**
 * Clamp guard of the minimum mirror history (option specularMirrorHistory, track R F2, our design after the TAA
 * literature: Karis 2014, "High-Quality Temporal Supersampling", SIGGRAPH Advances, clamp the reprojected history to the
 * current neighbourhood; Salvi 2016, "An Excursion in Temporal Supersampling", GDC, clip to mean +- gamma sigma). Used only
 * where the floor keeps more history than the R-8 cap would: there the history may hold a slid reflection or an SSR hit /
 * miss flip, and the clip pulls it back to what this frame's 3x3 shows.
 */
export function mirrorClipWgsl(i: number): string {
  return /* wgsl */ `
fn mirrorClip${i}(p: vec2i, h: vec3f) -> vec3f {
  var s1 = vec3f(0.0);
  var s2 = vec3f(0.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let c = finite3(max(textureLoad(input${i}, clampPix(p + vec2i(dx, dy)), 0).rgb, vec3f(0.0)));
      s1 += c;
      s2 += c * c;
    }
  }
  let mu = s1 / 9.0;
  let sd = sqrt(max(s2 / 9.0 - mu * mu, vec3f(0.0)));
  return clamp(h, mu - ${MIRROR_CLIP_GAMMA.toFixed(6)} * sd, mu + ${MIRROR_CLIP_GAMMA.toFixed(6)} * sd);
}`;
}

/**
 * Reflection reprojection of a specular signal's history (option `reflectionReprojection`, review target 2,
 * docs/research/rt-denoiser/results/REFLECTION-MOTION.md). 'virtual': fetch the history where the reflected image was
 * (X + v d_v F_dom, d_v = h / (1 + 2 kappa h)): Stachowiak 2015 (SIGGRAPH Advances, "Stochastic Screen-Space
 * Reflections": reproject reflections with the depth of the reflected objects, not the surface's), curvature from the
 * neighbouring normals and F_dom as SPEC R-9 / R-2; the surface history where the virtual footprint fails (our design).
 * 'dual': both candidates, weighted by how far each one's luminance is from this frame's 3x3 input mean (Eto et al.
 * 2023, SIGGRAPH Asia Tech. Comm., §2.4.2, after Stachowiak 2018: two reprojection points, blended by brightness
 * difference to the current colour). Compiled in only when on (default path unchanged).
 */
export type ReflectionReprojection = 'surface' | 'virtual' | 'dual';
/**
 * Per signal: `reflection` = reprojection mode; `hitTest` = also drop surface-history taps whose stored hit distance
 * disagrees with this frame's (option `reflectionHitTest`; the virtual candidate always has the test). Our design:
 * a reflected-world disocclusion test, the reflection analogue of SVGF's depth test (S1 sec. 4.1).
 */
/**
 * `fallback` (option `historyFallback`, review target 6, results/T6-boundaries.md): what the shared reprojection does when
 * the 2x2 footprint fails. '3x3' (default): SVGF's 3x3 fallback (S1 sec. 4.1, "for thin geometry"), equal weights;
 * 'off': no fallback, the pixel restarts; 'strict': no fallback, and the pixel also restarts when less than half of
 * the bilinear weight is valid (resets the silhouette band; our design). Compiled in only when not '3x3'.
 */
export type HistoryFallback = '3x3' | 'off' | 'strict';
/**
 * `normalTest` (option normalTest): 'relative' (T6) relaxes the normal threshold to the pixel's neighbourhood (common.ts
 * REL_NORMAL_WGSL); 'soft' (results/SVGF-FOLLOWUPS.md) keeps a short history where the full test would reset the pixel.
 */
export type NormalTest = 'center' | 'relative' | 'soft';
/**
 * `soft` (normalTest 'soft', our design, results/SVGF-FOLLOWUPS.md): where neither the 2x2 footprint nor the 3x3 fallback
 * passes the full normal test (today a reset), retry the 2x2 footprint with the normal threshold `tol`; the taps that pass
 * it give the history, with the history length capped at 1 + (frames[i] - 1) s, s = the bilinear-weighted mean over those
 * taps of clamp((n . n_q - tol) / (normalTol - tol), 0, 1). So history shaded at a nearby normal counts for a few frames
 * (s -> 1 near the full threshold), and one shaded far away counts for almost nothing (s -> 0 = the reset). frames[i] = 1
 * keeps signal i's reset exactly (n = 1 takes this frame's sample and moments). Constants baked into the code; `tol` is
 * the shared geometry test's (first signal's), `frames` per signal.
 */
export interface TemporalVariant {
  reflection?: ReflectionReprojection[]; hitTest?: boolean[]; fallback?: HistoryFallback; normalTest?: NormalTest;
  soft?: { tol: number; frames: number[] };
  /**
   * Option `historyNormal: 'geometric'` (results/SVGF-FOLLOWUPS.md): the history's geometry test (normal agreement,
   * backface and the plane distance) uses the renderer's geometric normal (`gnCur` / `gnPrev`, octahedral 16 + 16 bits,
   * GEO_NORMAL_PACK_WGSL) instead of the shading normal, so normal-map detail doesn't fail its own resampling. The
   * edge-stopping weights keep the shading normal.
   */
  geoNormal?: boolean;
  /**
   * Per signal (option `antiLagHistoryScale`, our design; results/SVGF-FOLLOWUPS.md): after the anti-lag boost, the history
   * length becomes max(1, (1 - lambda) n) instead of A-SVGF's n = 1 / alpha (min(n, 1 / mix(1 / n, 1, lambda))). The boost
   * of this frame is the same; a small lambda no longer leaves the pixel with a short history (and a raised alpha) for the
   * next frames.
   */
  lamScale?: boolean[];
  /**
   * Per signal, specular only (track R F2, our design; options specularMinAlpha / specularMirrorHistory): minAlpha floors
   * the R-8 cap's GGX alpha (capWgsl); minHistory > 1 lets the history reach at least that many frames where the cap is
   * shorter, the history then clipped to this frame's 3x3 (mirrorClipWgsl). Compiled in only when set.
   */
  mirror?: { minAlpha: number[]; minHistory: number[] };
  /**
   * Option `jitterHistory` (issue #51 candidate, our design; results/JITTER-NATIVE-BENCH.md): a footprint tap that fails
   * the history test against this pixel's surface is accepted when its previous-frame surface is the one a 3x3
   * neighbour of this pixel shows this frame (same plane / normal test, the neighbour's point taken to the previous
   * view with the camera matrices). A sub-pixel jitter then no longer restarts an edge pixel; a disocclusion that moved
   * more than a pixel still does.
   */
  jitter?: boolean;
  /**
   * Option `jitterGuides` (issue #51, our design): where the guides disagree inside the pixel's 3x3 neighbourhood
   * (GUIDE_SPREAD_WGSL, js in 0..1) the history is fetched without the plane / normal test, the anti-lag lambda is scaled
   * by 1 - js and the blend floors alpha / momentsAlpha by 1 - (1 - alphaScale) js. js fades to 0 between motion / 3 and
   * `motion` pixels of image motion per frame. Elsewhere the text is today's. far > 0 (option `jitterGuidesAntiLag`):
   * lambda is scaled down only as far as the ring `far` strata away allows (antilagFarWgsl). on: which signals it applies
   * to (default all); the others keep the tested footprint, so their output is the one without the option.
   */
  guides?: GuidesVariant;
}

/** Option `jitterGuides` in the temporal and stabilize passes. */
export interface GuidesVariant { alphaScale: number; motion: number; far?: number; on?: boolean[] }

/** `jitterHistory`: needs F, geoCur, geoPrev. */
const JITTER_TAP_WGSL = /* wgsl */ `
fn jitterTapValid(q: vec2i, p: vec2i, planeTol: f32, normalTol: f32) -> bool {
  if (!inside(q)) { return false; }
  let gq = geoTap(geoPrev, q);
  if (gq.z <= 0.0) { return false; }
  let Q = unprojectZ(F.prevProjInv, ndcOf(uvOf(q)), -gq.z);
  for (var k = 0; k < 9; k++) {
    if (k == 4) { continue; }
    let c = p + vec2i(k % 3 - 1, k / 3 - 1);
    if (!inside(c)) { continue; }
    let gc = geoTap(geoCur, c);
    if (gc.z <= 0.0) { continue; }
    let ndn = dot(gc.n, gq.n);
    if (ndn <= 0.0 || ndn < normalTol) { continue; }
    let X = (F.prevView * (F.viewInv * vec4f(unprojectZ(F.projInv, ndcOf(uvOf(c)), -gc.z), 1.0))).xyz;
    let nAvg = normalize((F.prevView * vec4f(gc.n + gq.n, 0.0)).xyz);
    if (abs(dot(nAvg, Q - X)) <= planeTol * length(X)) { return true; }
  }
  return false;
}
`;

/** Octahedral 16 + 16-bit packing of the geometric normal (historyNormal 'geometric'); (0, 0) = no surface. */
export const GEO_NORMAL_PACK_WGSL = /* wgsl */ `
fn packGN(n: vec3f) -> u32 {
  let e = vec2u(round(clamp(octEncode(n) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 65535.0));
  return e.x | (e.y << 16u);
}
fn unpackGN(v: u32) -> vec3f { return octDecode(vec2f(f32(v & 65535u), f32(v >> 16u)) / 65535.0 * 2.0 - 1.0); }
`;

/** historyNormal 'geometric': packs the renderer's geometric normal (world space, like `guides.normal`) for the temporal pass. */
export function geoNormalPackPass(): PassDef {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  b.add('gnIn', 'texture_2d<f32>', 'f');
  b.add('gnOut', 'texture_storage_2d<r32uint, write>', 'r32uint');
  const code = /* wgsl */ `
${FRAME_WGSL}
${b.wgsl}
${GEO_NORMAL_PACK_WGSL}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let n = textureLoad(gnIn, p, 0).xyz;
  textureStore(gnOut, p, vec4u(select(0u, packGN(normalize(n)), dot(n, n) >= 0.01), 0u, 0u, 0u));
}
`;
  return { code, entries: b.entries };
}

/** Geometry test and reprojection on the geometric normal (TemporalVariant.geoNormal); needs gnCur / gnPrev. */
const GEO_NORMAL_REPROJECT_WGSL = /* wgsl */ `
fn tapValidG(q: vec2i, nC: vec3f, expPrev: vec3f, planeTol: f32, normalTol: f32) -> bool {
  if (!inside(q)) { return false; }
  let zq = bitcast<f32>(textureLoad(geoPrev, q, 0).x);
  if (zq <= 0.0) { return false; }
  let nq = unpackGN(textureLoad(gnPrev, q, 0).x);
  let ndn = dot(nC, nq);
  if (ndn <= 0.0 || ndn < normalTol) { return false; }
  let Q = unprojectZ(F.prevProjInv, ndcOf(uvOf(q)), -zq);
  let nAvg = normalize((F.prevView * vec4f(nC + nq, 0.0)).xyz);
  return abs(dot(nAvg, Q - expPrev)) <= planeTol * length(expPrev);
}
fn reprojectG(p: vec2i, g: Geo, nC: vec3f, planeTol: f32, normalTol: f32) -> Reproj {
  var r: Reproj;
  let uv = uvOf(p);
  let mv = textureLoad(motionTex, p, 0).xy;
  r.prevUV = uv - vec2f(mv.x, -mv.y) * 0.5;
  let viewPos = unprojectZ(F.projInv, ndcOf(uv), -g.z);
  r.world = (F.viewInv * vec4f(viewPos, 1.0)).xyz;
  r.expPrev = expectedPrev(p, g, r.prevUV, r.world);
  let pp = r.prevUV * F.dims - 0.5;
  r.base = vec2i(floor(pp));
  let f = pp - floor(pp);
  let bil = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  var valid = vec4f(0.0);
  if (tapValidG(r.base, nC, r.expPrev, planeTol, normalTol)) { valid.x = 1.0; }
  if (tapValidG(r.base + vec2i(1, 0), nC, r.expPrev, planeTol, normalTol)) { valid.y = 1.0; }
  if (tapValidG(r.base + vec2i(0, 1), nC, r.expPrev, planeTol, normalTol)) { valid.z = 1.0; }
  if (tapValidG(r.base + vec2i(1, 1), nC, r.expPrev, planeTol, normalTol)) { valid.w = 1.0; }
  r.w = bil * valid;
  r.bil = bil;
  r.valid = valid;
  r.sumW = r.w.x + r.w.y + r.w.z + r.w.w;
  r.allValid = all(valid > vec4f(0.5));
  return r;
}
`;

/** WGSL shared by every signal with a reflection reprojection variant (needs F, geoCur, geoPrev, REPROJECT_WGSL). */
const VIRTUAL_WGSL = /* wgsl */ `
// previous-frame uv of a world point (affine inversion of prevProjInv at the point's view depth; any projection
// the unprojectZ() pair handles); (-1, -1) behind the previous camera
fn prevUVOfWorld(w: vec3f) -> vec2f {
  let pv = (F.prevView * vec4f(w, 1.0)).xyz;
  if (!(pv.z < -1e-5)) { return vec2f(-1.0); }
  let a = unprojectZ(F.prevProjInv, vec2f(0.0), pv.z);
  let bx = unprojectZ(F.prevProjInv, vec2f(1.0, 0.0), pv.z) - a;
  let by = unprojectZ(F.prevProjInv, vec2f(0.0, 1.0), pv.z) - a;
  let d = pv - a;
  let det = bx.x * by.y - by.x * bx.y;
  if (abs(det) < 1e-20) { return vec2f(-1.0); }
  let ndc = vec2f(d.x * by.y - by.x * d.y, bx.x * d.y - d.x * bx.y) / det;
  return vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
}
// the shared reprojection's footprint tests at another previous uv (the virtual image's), against the surface's
// expected previous position: on a flat reflector the previous texels there lie on the same plane (SPEC R-10)
fn reprojectAtUV(prevUV: vec2f, g: Geo, expPrev: vec3f, planeTol: f32, normalTol: f32) -> Reproj {
  var r: Reproj;
  r.prevUV = prevUV;
  r.expPrev = expPrev;
  let pp = prevUV * F.dims - 0.5;
  r.base = vec2i(floor(pp));
  let f = pp - floor(pp);
  let bil = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  var valid = vec4f(0.0);
  if (tapValid(r.base, g, expPrev, planeTol, normalTol)) { valid.x = 1.0; }
  if (tapValid(r.base + vec2i(1, 0), g, expPrev, planeTol, normalTol)) { valid.y = 1.0; }
  if (tapValid(r.base + vec2i(0, 1), g, expPrev, planeTol, normalTol)) { valid.z = 1.0; }
  if (tapValid(r.base + vec2i(1, 1), g, expPrev, planeTol, normalTol)) { valid.w = 1.0; }
  r.w = bil * valid;
  r.bil = bil;
  r.valid = valid;
  r.sumW = r.w.x + r.w.y + r.w.z + r.w.w;
  r.allValid = all(valid > vec4f(0.5));
  return r;
}
fn worldAt(q: vec2i, z: f32) -> vec3f { return (F.viewInv * vec4f(unprojectZ(F.projInv, ndcOf(uvOf(q)), -z), 1.0)).xyz; }
fn geoWorld(p: vec2i, g: Geo) -> vec3f { return worldAt(p, g.z); }
// mean curvature along the 4 axis neighbours on the same surface: dot(n_q - n, X_q - X) / |X_q - X|^2 (convex > 0)
fn surfaceCurvature(p: vec2i, g: Geo, X: vec3f) -> f32 {
  var s = 0.0;
  var c = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = p + select(select(vec2i(0, 1), vec2i(0, -1), k == 2), select(vec2i(1, 0), vec2i(-1, 0), k == 0), k < 2);
    if (!inside(q)) { continue; }
    let gq = geoTap(geoCur, q);
    if (gq.z <= 0.0 || abs(gq.z - g.z) > 0.05 * g.z || dot(gq.n, g.n) < 0.5) { continue; }
    let dX = worldAt(q, gq.z) - X;
    s += dot(gq.n - g.n, dX) / max(dot(dX, dX), 1e-12);
    c += 1.0;
  }
  return s / max(c, 1.0);
}
`;

/**
 * per-signal virtual uv (xy; (-1, -1) = none) and this frame's 3x3 mean hit distance (z; hits only, mostly misses =
 * F.far), SPEC R-9 distance with curvature
 */
function virtualUvWgsl(i: number, needUV = true): string {
  return /* wgsl */ `
fn virtualUV${i}(p: vec2i, g: Geo, X: vec3f) -> vec4f {
  var hs = 0.0;
  var nh = 0.0;
  var nv = 0.0;
  var lo = 1e30;
  var hi = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let q = p + vec2i(dx, dy);
      if (!inside(q)) { continue; }
      let gq = geoTap(geoCur, q);
      if (gq.z <= 0.0 || abs(gq.z - g.z) > 0.05 * g.z) { continue; }
      nv += 1.0;
      let h = textureLoad(hit${i}, q, 0).r;
      let ok = h > 0.0 && h < 1e30;
      if (ok) { hs += h; nh += 1.0; }
      let hq = select(F.far, h, ok);
      lo = min(lo, hq);
      hi = max(hi, hq);
    }
  }
  let h = select(F.far, hs / max(nh, 1.0), 2.0 * nh >= nv);
  // the hit-distance test's tolerance: (0.1 + 0.4 r) of the larger distance plus max(this frame's 3x3 spread, half the
  // tap's stored spread): a reflected edge, a grazing floor or a glossy lobe makes the per-frame 3x3 mean itself
  // unstable there; this frame's spread alone rejected static glossy pixels whenever their 9 samples clustered
  // (test bed light path, mirror bin -0.5 dB); the full stored spread kept trail pixels at a moving object's old edge
  let spread = max(hi - lo, 0.0);${needUV ? `
  let k = surfaceCurvature(p, g, X);
  let den = 1.0 + 2.0 * k * h;
  // past a concave mirror's focal point the image is real (inverted, in front): no virtual candidate there
  if (den < 0.05) { return vec4f(-1.0, -1.0, h, spread); }
  let a = g.rough * g.rough;
  let fdom = (1.0 - a) * (sqrt(1.0 - a) + a);
  let uv = prevUVOfWorld(X + normalize(X - F.camPos) * (h / den * fdom));
  return vec4f(select(vec2f(-1.0), uv, all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))), h, spread);` : `
  return vec4f(-1.0, -1.0, h, spread);   // reflectionHitTest alone: no virtual candidate, only the statistics`}
}`;
}

export function temporalPass(kinds: SignalKind[], tv: TemporalVariant = {}): PassDef {
  const refl = (i: number) => (kinds[i] === 'specular' ? tv.reflection?.[i] ?? 'surface' : 'surface');
  const hitT = (i: number) => kinds[i] === 'specular' && !!tv.hitTest?.[i];
  /** this signal runs the reflection variant body (reads the hit distance, rgba32float moments) */
  const rv = (i: number) => refl(i) !== 'surface' || hitT(i);
  const anyVirt = kinds.some((_, i) => rv(i));
  const fallback = tv.fallback ?? '3x3';
  const rel = tv.normalTest === 'relative';
  const NT = rel ? 'nTol' : 'P0.normalTol';
  const soft = tv.normalTest === 'soft' ? tv.soft ?? { tol: 0.5, frames: kinds.map((k) => (k === 'specular' ? 1 : 3)) } : undefined;
  const geoN = !!tv.geoNormal;
  if (geoN && (rel || kinds.some((_, i) => refl(i) !== 'surface'))) throw new Error("temporalPass: historyNormal 'geometric' doesn't combine with normalTest 'relative' or reflectionReprojection");
  // reprojection / tap test calls of the shared geometry test (geometric-normal variant: the G forms)
  const RP = (tol: string) => (geoN ? `reprojectG(p, g, gnC, P0.planeTol, ${tol})` : `reproject(p, g, P0.planeTol, ${tol})`);
  const TV = (q: string, tol: string) => (geoN ? `tapValidG(${q}, gnC, r.expPrev, P0.planeTol, ${tol})` : `tapValid(${q}, g, r.expPrev, P0.planeTol, ${tol})`);
  // jitterGuides: blend floor and anti-lag lambda scaled where the guides disagree (empty text when off)
  const gOn = (i: number) => !!tv.guides && (tv.guides.on?.[i] ?? true);
  const GA = (i: number) => (gOn(i) ? ` * (1.0 - ${(1 - tv.guides!.alphaScale).toFixed(6)} * js)` : '');
  // on for some signals only: `r` stays the tested footprint and the guided signals read their own (rG, sG)
  const gMixed = !!tv.guides && !kinds.every((_, i) => gOn(i));
  const softN = (i: number) => (soft ? `
        if (sAgree <= 1.0) { n = min(n, 1.0 + ${((soft.frames[i] ?? 1) - 1).toFixed(6)} * sAgree); }   // normalTest 'soft'` : '');
  // track R F2 (specularMinAlpha / specularMirrorHistory): per specular signal, compiled in only when set
  const mA = (i: number) => (kinds[i] === 'specular' ? tv.mirror?.minAlpha[i] ?? 0 : 0);
  const mH = (i: number) => (kinds[i] === 'specular' ? tv.mirror?.minHistory[i] ?? 1 : 1);
  const mClip = (i: number) => (mH(i) > 1 ? `
        if (n > capR) { hist = mirrorClip${i}(p, hist); }   // specularMirrorHistory: the floor's extra history, clipped` : '');
  const b = new Bindings();
  b.uniform('F', 'Frame');
  kinds.forEach((_, i) => b.uniform(`P${i}`, 'Params'));
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('geoPrev', 'texture_2d<u32>', 'i');
  b.add('motionTex', 'texture_2d<f32>', 'f');
  b.add('motionZTex', 'texture_2d<f32>', 'f');
  b.add('smp', 'sampler', 's');
  if (geoN) { b.add('gnCur', 'texture_2d<u32>', 'i'); b.add('gnPrev', 'texture_2d<u32>', 'i'); }
  if (tv.guides) b.add('spreadTex', 'texture_2d<f32>', 'f');   // guideSpreadPass
  kinds.forEach((_, i) => {
    b.add(`input${i}`, 'texture_2d<f32>', 'f');
    b.add(`colorHist${i}`, 'texture_2d<f32>', 'F');
    b.add(`momentsPrev${i}`, 'texture_2d<f32>', 'f');
    b.add(`grad${i}`, 'texture_2d<f32>', 'f');
    b.add(`outAccum${i}`, 'texture_storage_2d<rgba16float, write>', 'rgba16float');
    // reflection variant: moments carry this frame's hit distance and its 3x3 spread in .b / .a (rgba32float) for the tap test
    if (rv(i)) b.add(`outMoments${i}`, 'texture_storage_2d<rgba32float, write>', 'rgba32float');
    else b.add(`outMoments${i}`, 'texture_storage_2d<rg32float, write>', 'rg32float');
    if (rv(i)) b.add(`hit${i}`, 'texture_2d<f32>', 'f');
  });
  // reflection reprojection variant of one signal (TemporalVariant): surface candidate as today (incl. the
  // 3x3 fallback and the R-8 cap), virtual candidate at virtualUV, then 'virtual' takes the virtual one where
  // its footprint is valid and 'dual' blends both by luminance distance to this frame's 3x3 input mean
  const perSignalVirt = (i: number, mode: ReflectionReprojection, hitTest: boolean) => {
    const P = `P${i}`;
    // surface taps: optional hit-distance agreement (same tolerance as the virtual taps)
    const hitOk = (m: string) => (hitTest ? `abs(${m}.b - hitCur) <= (0.1 + 0.4 * g.rough) * max(${m}.b, hitCur) + max(vv.w, 0.5 * ${m}.a)` : 'true');
    return /* wgsl */ `
  {
    let cur = finite3(max(textureLoad(input${i}, p, 0).rgb, vec3f(0.0)));
    let l = luma(cur);
    let mCur = vec2f(l, l * l);
    var n = 1.0;
    var col = cur;
    var mom = mCur;
    let vv = virtualUV${i}(p, g, geoWorld(p, g));
    let hitCur = vv.z;
    if (!reset) {
      var hist = vec3f(0.0);
      var mHist = vec2f(0.0);
      var nPrev = 0.0;
      var sumW = 0.0;
      if (r.sumW > 0.01) {
        for (var k = 0; k < 4; k++) {
          let w = r.w[k];
          if (w <= 0.0) { continue; }
          let q = r.base + TAP_OFFS[k];
          let m4 = textureLoad(momentsPrev${i}, q, 0);
          if (!(${hitOk('m4')})) { continue; }
          let c4 = textureLoad(colorHist${i}, q, 0);
          hist += c4.rgb * w;
          nPrev += c4.a * w;
          mHist += m4.rg * w;
          sumW += w;
        }
        if (sumW > 0.0) { hist /= sumW; }
      } else if (fbMask != 0u) {
        for (var k = 0u; k < 9u; k++) {
          if ((fbMask & (1u << k)) == 0u) { continue; }
          let q = fb0 + vec2i(i32(k % 3u) - 1, i32(k / 3u) - 1);
          let m4 = textureLoad(momentsPrev${i}, q, 0);
          if (!(${hitOk('m4')})) { continue; }
          let c4 = textureLoad(colorHist${i}, q, 0);
          hist += c4.rgb;
          nPrev += c4.a;
          mHist += m4.rg;
          sumW += 1.0;
        }
        if (sumW > 0.0) { hist /= sumW; }
      }
      ${mH(i) > 1 ? `let capR = historyCap${i}(g, r.world, r.expPrev);
      let cap = max(capR, ${mH(i).toFixed(6)});   // specularMirrorHistory` : `let cap = historyCap${i}(g, r.world, r.expPrev);`}
      var nS = 0.0;
      if (sumW > 0.0) {
        nPrev /= sumW;
        mHist /= sumW;
        nS = min(nPrev + 1.0, cap);
      }
      // virtual candidate: footprint taps on the same surface plane whose stored hit distance agrees with this
      // frame's (a reflected-world disocclusion, e.g. sky uncovered behind a reflected object, fails it)
      var histV = vec3f(0.0);
      var mV = vec2f(0.0);
      var nV = 0.0;
      var okV = false;
      if (${mode === 'surface' ? 'false' : 'vv.x >= 0.0'}) {
        let rv = reprojectAtUV(vv.xy, g, r.expPrev, P0.planeTol, P0.normalTol);
        var sw = 0.0;
        for (var k = 0; k < 4; k++) {
          var w = rv.w[k];
          if (w <= 0.0) { continue; }
          let q = rv.base + TAP_OFFS[k];
          let m4 = textureLoad(momentsPrev${i}, q, 0);
          if (abs(m4.b - vv.z) > (0.1 + 0.4 * g.rough) * max(m4.b, vv.z) + max(vv.w, 0.5 * m4.a)) { continue; }
          let c4 = textureLoad(colorHist${i}, q, 0);
          histV += c4.rgb * w;
          nV += c4.a * w;
          mV += m4.rg * w;
          sw += w;
        }
        if (sw > 0.01) {
          okV = true;
          histV /= sw;
          mV /= sw;
          nV = min(nV / sw + 1.0, cap);
        }
      }
      ${mode !== 'dual' ? /* wgsl */ `
      if (okV) {
        hist = histV;
        mHist = mV;
        n = nV;
      } else if (sumW > 0.0) {
        n = nS;
      }` : /* wgsl */ `
      if (okV && sumW > 0.0) {
        // brightness distance of each candidate to this frame's 3x3 input mean, in units of its spread
        var s1 = 0.0;
        var s2 = 0.0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            let lq = luma(finite3(max(textureLoad(input${i}, clampPix(p + vec2i(dx, dy)), 0).rgb, vec3f(0.0))));
            s1 += lq;
            s2 += lq * lq;
          }
        }
        let mu = s1 / 9.0;
        let sd = sqrt(max(s2 / 9.0 - mu * mu, 0.0)) + 0.05 * mu + 1e-4;
        let dS = (luma(hist) - mu) / sd;
        let dV = (luma(histV) - mu) / sd;
        let wS = 1.0 / (1.0 + dS * dS);
        let wV = 1.0 / (1.0 + dV * dV);
        // glossy and rough surfaces: the noisy 3x3 mean cannot tell the candidates apart, and a blend of two
        // histories blurs (measured: rm-cam-plane-r20..r50 and the r 0.9 floor lost up to 5 dB): fade out by r 0.2
        let t = wV / (wS + wV) * (1.0 - smoothstep(0.1, 0.2, g.rough));
        hist = mix(hist, histV, t);
        mHist = mix(mHist, mV, t);
        n = mix(nS, nV, t);
      } else if (okV) {
        hist = histV;
        mHist = mV;
        n = nV;
      } else if (sumW > 0.0) {
        n = nS;
      }`}
      if (sumW > 0.0 || okV) {${softN(i)}${mClip(i)}
        var a = max(${P}.alpha, 1.0 / n);
        var am = max(${P}.momentsAlpha, 1.0 / n);
        if ((${P}.flags & P_ANTILAG) != 0u) {
          let lam = antilagLambda${i}(p);
          a = mix(a, 1.0, lam);
          am = mix(am, 1.0, lam);
          ${tv.lamScale?.[i] ? `n = max(1.0, n * (1.0 - lam));   // antiLagHistoryScale` : 'n = min(n, 1.0 / mix(1.0 / n, 1.0, lam));'}
        }
        col = mix(finite3(hist), cur, a);
        mom = mix(mHist, mCur, am);
      }
    }
    textureStore(outAccum${i}, p, vec4f(col, n));
    textureStore(outMoments${i}, p, vec4f(mom, hitCur, vv.w));
  }`;
  };
  const perSignal = (i: number) => {
    const P = `P${i}`;
    return /* wgsl */ `
  {
    let cur = finite3(max(textureLoad(input${i}, p, 0).rgb, vec3f(0.0)));
    let l = luma(cur);
    let mCur = vec2f(l, l * l);
    var n = 1.0;
    var col = cur;
    var mom = mCur;
    if (!reset) {
      var hist = vec3f(0.0);
      var mHist = vec2f(0.0);
      var nPrev = 0.0;
      var sumW = 0.0;
      if (r.sumW > 0.01) {
        var lo = vec3f(1e30);
        var hi = vec3f(-1e30);
        for (var k = 0; k < 4; k++) {
          let w = r.w[k];
          if (w <= 0.0) { continue; }
          let q = r.base + TAP_OFFS[k];
          // alpha = history length n in both history layouts (accum, and the
          // feedback history that a-trous iteration 0 writes)
          let c4 = textureLoad(colorHist${i}, q, 0);
          let c = c4.rgb;
          lo = min(lo, c);
          hi = max(hi, c);
          hist += c * w;
          nPrev += c4.a * w;
          mHist += textureLoad(momentsPrev${i}, q, 0).rg * w;
        }
        sumW = r.sumW;
        hist /= sumW;
        if ((${P}.flags & P_CATMULL) != 0u && r.allValid) {
          hist = clamp(sampleCatmullRom(colorHist${i}, smp, r.prevUV).rgb, lo, hi);
        }
      } else if (fbMask != 0u) {
        for (var k = 0u; k < 9u; k++) {
          if ((fbMask & (1u << k)) == 0u) { continue; }
          let q = fb0 + vec2i(i32(k % 3u) - 1, i32(k / 3u) - 1);
          let c4 = textureLoad(colorHist${i}, q, 0);
          hist += c4.rgb;
          nPrev += c4.a;
          mHist += textureLoad(momentsPrev${i}, q, 0).rg;
          sumW += 1.0;
        }
        hist /= sumW;
      }
      if (sumW > 0.0) {
        nPrev /= sumW;
        mHist /= sumW;
        ${mH(i) > 1 ? `let capR = historyCap${i}(g, r.world, r.expPrev);
        n = min(nPrev + 1.0, max(capR, ${mH(i).toFixed(6)}));   // specularMirrorHistory` : `n = min(nPrev + 1.0, historyCap${i}(g, r.world, r.expPrev));`}${softN(i)}${mClip(i)}
        var a = max(${P}.alpha${GA(i)}, 1.0 / n);
        var am = max(${P}.momentsAlpha${GA(i)}, 1.0 / n);
        if ((${P}.flags & P_ANTILAG) != 0u) {
          ${gOn(i) ? 'var' : 'let'} lam = antilagLambda${i}(p);${guideLambdaWgsl(i, gOn(i) ? tv.guides : undefined)}
          a = mix(a, 1.0, lam);
          am = mix(am, 1.0, lam);
          // A-SVGF code: n = 1/alpha. Compounded every frame, a persistent lambda settles at
          // n ~ 1/sqrt(lambda), so it only stays long where lambda is exactly 0 (v2's noise
          // floor); a residual lambda of a real drift (view-dependent specular) keeps
          // shortening it, which the test bed rewards (results/M1.md §12).
          ${tv.lamScale?.[i] ? `n = max(1.0, n * (1.0 - lam));   // antiLagHistoryScale` : 'n = min(n, 1.0 / mix(1.0 / n, 1.0, lam));'}
        }
        col = mix(finite3(hist), cur, a);
        mom = mix(mHist, mCur, am);
      }
    }
    textureStore(outAccum${i}, p, vec4f(col, n));
    textureStore(outMoments${i}, p, vec4f(mom, 0.0, 0.0));
  }`;
  };
  const code = /* wgsl */ `
${FRAME_WGSL}
${PARAMS_STRUCT}
${b.wgsl}
${REPROJECT_WGSL}${rel ? REL_NORMAL_WGSL : ''}${geoN ? GEO_NORMAL_PACK_WGSL + GEO_NORMAL_REPROJECT_WGSL : ''}${tv.jitter ? JITTER_TAP_WGSL : ''}
${kinds.map((k, i) => capWgsl(k, i, mA(i)) + antilagWgsl(i) + (gOn(i) && tv.guides!.far ? antilagFarWgsl(i, tv.guides!.far) : '') + (mH(i) > 1 ? mirrorClipWgsl(i) : '')).join('\n')}${anyVirt ? '\n' + VIRTUAL_WGSL + kinds.map((_, i) => (rv(i) ? virtualUvWgsl(i, refl(i) !== 'surface') : '')).join('\n') : ''}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  if (g.z <= 0.0) {   // sky / no surface: output 0 (SPEC 1.1)
    ${kinds.map((_, i) => `textureStore(outAccum${i}, p, vec4f(0.0, 0.0, 0.0, 1.0));
    textureStore(outMoments${i}, p, vec4f(0.0));`).join('\n    ')}
    return;
  }
  // Shared reprojection (geometry tolerances of the first signal).
  let reset = hasFlag(FRAME_RESET);
  var r: Reproj;
  var fbMask = 0u;
  var fb0 = vec2i(0);${tv.guides ? `
  var js = 0.0;   // jitterGuides: guide spread of this pixel` : ''}${soft ? `
  var sAgree = 2.0;   // normalTest 'soft': normal agreement of a soft-accepted footprint (2: not soft)` : ''}${gMixed ? `
  var rG: Reproj;     // jitterGuides: the guided signals' footprint${soft ? `
  var sG = 2.0;` : ''}` : ''}
  if (!reset) {${geoN ? `
    let gnC = unpackGN(textureLoad(gnCur, p, 0).x);   // historyNormal 'geometric'` : ''}
    r = ${RP('P0.normalTol')};${rel ? `
    // normalTest 'relative' (T6): the normal threshold relaxed to this pixel's own neighbourhood, computed only where a
    // tap failed (a relaxed threshold keeps every tap the full one passed, so this equals testing with it everywhere)
    var nTol = P0.normalTol;
    if (!r.allValid) {
      nTol = relNormalTol(p, g, P0.normalTol);
      if (nTol < P0.normalTol) { r = reproject(p, g, P0.planeTol, nTol); }
    }` : ''}${tv.jitter ? `
    // jitterHistory: taps on a surface that a neighbour of p shows this frame
    if (!r.allValid) {
      for (var k = 0; k < 4; k++) {
        if (r.valid[k] < 0.5 && r.bil[k] > 0.0 && jitterTapValid(r.base + TAP_OFFS[k], p, P0.planeTol, ${NT})) { r.valid[k] = 1.0; }
      }
      r.w = r.bil * r.valid;
      r.sumW = r.w.x + r.w.y + r.w.z + r.w.w;
      r.allValid = all(r.valid > vec4f(0.5));
    }` : ''}${tv.guides ? `
    // jitterGuides: several surfaces inside this pixel's neighbourhood: the test cannot tell a jitter switch from a
    // disocclusion here, so the footprint is taken as it is (a blend of those surfaces, as the pixel area holds)
    // (faded out as the image moves: a moving silhouette's disocclusion looks the same and would bleed)
    js = textureLoad(spreadTex, p, 0).r * (1.0 - smoothstep(${(tv.guides.motion / 3).toFixed(6)}, ${tv.guides.motion.toFixed(6)}, length((uvOf(p) - r.prevUV) * F.dims)));${gMixed ? `
    let untested = !r.allValid && js > 0.5;` : `
    if (!r.allValid && js > 0.5) { r = reproject(p, g, 1e6, -2.0); }`}` : ''}${fallback === '3x3' ? `
    if (r.sumW <= 0.01) {
      // SVGF sec. 4.1: 3x3 fallback (thin geometry), equal weights.
      fb0 = vec2i(floor(r.prevUV * F.dims));
      for (var k = 0u; k < 9u; k++) {
        if (${TV('fb0 + vec2i(i32(k % 3u) - 1, i32(k / 3u) - 1)', NT)}) {
          fbMask |= 1u << k;
        }
      }
    }` : fallback === 'strict' ? `
    // historyFallback 'strict' (T6): no 3x3 fallback; restart unless at least half the bilinear weight is valid
    if (r.sumW < 0.5) { r.sumW = 0.0; }` : `
    // historyFallback 'off' (T6): no 3x3 fallback, a failed footprint restarts the pixel`}${soft ? /* wgsl */ `
    // normalTest 'soft' (results/SVGF-FOLLOWUPS.md): where the full test resets the pixel, the footprint retried at a
    // looser normal threshold gives a short history, its length capped by the taps' normal agreement
    if (r.sumW <= 0.01 && fbMask == 0u) {
      let rs = ${RP(soft.tol.toFixed(6))};
      if (rs.sumW > 0.01) {
        var sa = 0.0;
        for (var k = 0; k < 4; k++) {
          if (rs.w[k] <= 0.0) { continue; }
          let c = ${geoN ? 'dot(gnC, unpackGN(textureLoad(gnPrev, rs.base + TAP_OFFS[k], 0).x))' : 'dot(g.n, geoTap(geoPrev, rs.base + TAP_OFFS[k]).n)'};
          sa += rs.w[k] * clamp((c - ${soft.tol.toFixed(6)}) / max(P0.normalTol - ${soft.tol.toFixed(6)}, 1e-4), 0.0, 1.0);
        }
        r = rs;
        sAgree = sa / rs.sumW;
      }
    }` : ''}${gMixed ? `
    rG = r;${soft ? `
    sG = sAgree;` : ''}
    if (untested) { rG = reproject(p, g, 1e6, -2.0);${soft ? ' sG = 2.0;' : ''} }` : ''}
  }
${kinds.map((_, i) => (rv(i) ? perSignalVirt(i, refl(i), hitT(i)) : gMixed && gOn(i) ? `  {
  let r = rG;${soft ? `
  let sAgree = sG;` : ''}${perSignal(i)}
  }` : perSignal(i))).join('\n')}
}
`;
  return { code, entries: b.entries };
}

// ---- input spike clamp (option `fireflyClamp`) -------------------------------------------------------

/**
 * `wide` (options `fireflyClampWide`, `fireflyClampWideAge`; issues #57 and #54): where light arrives in rare bright samples
 * the 5x5 is often all dark, so its limit is near zero and real light is cut. A sample that is over the limit is then
 * compared with the (2 radius + 1)^2 around it as well. Only samples about to be cut pay for that.
 */
export interface DespikeWide { radius: number; age: number }

/**
 * Option `fireflyClamp` (our design; results/JITTER-NATIVE-BENCH.md, "Flashes"): a pre-pass that limits how far one input
 * sample may stand out before anything else reads it (the anti-lag gradient and the temporal pass both take the clamped
 * copy, so a spike can neither enter the history nor be read as a lighting change). At 1 spp a rare path returns a sample
 * hundreds of times the local mean; the history takes a tenth of it and the a-trous filter spreads that over the surface: a
 * flash of one or two frames.
 * The limit is mean + k[i] standard deviations of the luminance the spot normally sees, the larger of two estimates:
 *   - temporal: the accumulated first and second moments at the pixel's reprojected position (3x3, where there is history);
 *   - spatial: this frame's input around the pixel (5x5 without the centre).
 * A spread, not a multiple of the mean: where light normally arrives in a few bright samples (small lamps, a sky opening)
 * the spread is large and those samples pass, which a mean-based limit would cut (it cost a third of the light on the lamp
 * scenes). A sample is never cut below 1 / DESPIKE_MAX_CUT of itself, so new light in a dark, history-less spot still
 * raises the statistics and passes after a few samples. The sample keeps its colour and is scaled down. k[i] = 0: that
 * signal is passed through untouched and gets no bindings.
 */
export const DESPIKE_MAX_CUT = 64;
export function despikePass(kinds: SignalKind[], k: number[], wide: DespikeWide = { radius: 0, age: 0 }): PassDef {
  const R = Math.round(wide.radius);
  const W = R > 2;
  const b = new Bindings();
  b.uniform('F', 'Frame');
  b.add('motionTex', 'texture_2d<f32>', 'f');
  const I = kinds.map((_, i) => i).filter((i) => (k[i] ?? 0) > 0);
  I.forEach((i) => {
    b.add(`input${i}`, 'texture_2d<f32>', 'f');
    b.add(`accumPrev${i}`, 'texture_2d<f32>', 'F');
    b.add(`momentsPrev${i}`, 'texture_2d<f32>', 'f');
    b.add(`dst${i}`, 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  });
  const code = /* wgsl */ `
${FRAME_WGSL}
${b.wgsl}
fn lumIn(c: vec3f) -> f32 {
  let l = luma(max(c, vec3f(0.0)));
  return select(0.0, l, l == l && l < 3.0e38);
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let mv = textureLoad(motionTex, p, 0).xy;   // NDC delta, current - previous, +y up
  let q = vec2i(floor((uvOf(p) - vec2f(mv.x, -mv.y) * 0.5) * F.dims));
  let useHist = !hasFlag(FRAME_RESET) && inside(q);
  ${I.map((i) => /* wgsl */ `
  {
    let c = textureLoad(input${i}, p, 0);
    let l = lumIn(c.rgb);
    var lim = 0.0;
${W && wide.age > 0 ? '    var age = 0.0;\n' : ''}    if (useHist) {
      var m = vec2f(0.0);
      var hn = 0.0;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          let t = clampPix(q + vec2i(dx, dy));${W && wide.age > 0 ? `
          age = max(age, textureLoad(accumPrev${i}, t, 0).a);` : ''}
          if (textureLoad(accumPrev${i}, t, 0).a >= 4.0) { m += textureLoad(momentsPrev${i}, t, 0).rg; hn += 1.0; }
        }
      }
      if (hn > 0.0) {
        m /= hn;
        lim = max(lim, m.x + ${k[i]!.toFixed(6)} * sqrt(max(m.y - m.x * m.x, 0.0)));
      }
    }
    // the limit is the larger of the two estimates, so a sample under the first needs no second look (24 taps)
    if (l > lim) {
      var s1 = 0.0;
      var s2 = 0.0;
      for (var dy = -2; dy <= 2; dy++) {
        for (var dx = -2; dx <= 2; dx++) {
          if (dx == 0 && dy == 0) { continue; }
          let v = lumIn(textureLoad(input${i}, clampPix(p + vec2i(dx, dy)), 0).rgb);
          s1 += v;
          s2 += v * v;
        }
      }
      s1 /= 24.0;
      lim = max(lim, s1 + ${k[i]!.toFixed(6)} * sqrt(max(s2 / 24.0 - s1 * s1, 0.0)));
    }
${W ? `    if (l > lim${wide.age > 0 ? ` && age < ${wide.age.toFixed(1)}` : ''}) {
      var w1 = 0.0;
      var w2 = 0.0;
      for (var dy = -${R}; dy <= ${R}; dy++) {
        for (var dx = -${R}; dx <= ${R}; dx++) {
          if (dx == 0 && dy == 0) { continue; }
          let v = lumIn(textureLoad(input${i}, clampPix(p + vec2i(dx, dy)), 0).rgb);
          w1 += v;
          w2 += v * v;
        }
      }
      w1 /= ${((2 * R + 1) ** 2 - 1).toFixed(1)};
      lim = max(lim, w1 + ${k[i]!.toFixed(6)} * sqrt(max(w2 / ${((2 * R + 1) ** 2 - 1).toFixed(1)} - w1 * w1, 0.0)));
    }
` : ''}    lim = max(lim, l / ${DESPIKE_MAX_CUT.toFixed(1)});
    textureStore(dst${i}, p, vec4f(c.rgb * select(1.0, lim / l, l > lim), c.a));
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}

// ---- guide spread (option `jitterGuides`) ----------------------------------------------------------------

/**
 * Option `jitterGuides`: GUIDE_SPREAD_WGSL once per frame into an r32float texture (`spreadTex` of the temporal, a-trous
 * and stabilize passes). Each of those seven passes computed it per pixel before (9 guide taps): +2.5 ms at 1080p for
 * one signal (results/JITTER-NATIVE-BENCH.md). Sky pixels store 0 (no pass reads them). +4 B / px.
 */
export function guideSpreadPass(kinds: SignalKind[]): PassDef {
  const b = baseBindings(kinds);
  b.add('spreadOut', 'texture_storage_2d<r32float, write>', 'r32float');
  const code = /* wgsl */ `
${header(b)}
${GUIDE_SPREAD_WGSL}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  var s = 0.0;
  if (g.z > 0.0) { s = guideSpread(p, g, P0.planeTol, P0.normalTol); }
  textureStore(spreadOut, p, vec4f(s, 0.0, 0.0, 0.0));
}
`;
  return { code, entries: b.entries };
}

// ---- output stabilization (track D, option `stabilize`: D1 / D6) ----------------------------------

/**
 * Per signal: blend floor (stabilizeAlpha), clip width in standard deviations (stabilizeClip), history cap
 * (STABILIZE_MAX_HISTORY in svgf.ts) and the anti-lag lambda's gain (stabilizeAntiLagGain; 1 or absent = lambda as is).
 */
export interface StabilizeVariant {
  alpha: number[]; clip: number[]; maxHistory: number[]; lambdaGain?: number[];
  /** Per signal: stabilize this one (default all). A signal that is off gets no bindings and no code in the pass. */
  on?: boolean[];
  /** Option `jitterGuides`: as in the temporal pass (TemporalVariant.guides): untested footprint, lambda and blend floor scaled, where the guides disagree. */
  guides?: GuidesVariant;
}

/**
 * Temporal stabilization of the filtered output (track D experiment, tracks/d.md; our design after the TAA literature:
 * Karis 2014, "High-Quality Temporal Supersampling", SIGGRAPH Advances: reproject the previous output and clamp it to the
 * current neighbourhood; Salvi 2016, "An Excursion in Temporal Supersampling", GDC: clip to the neighbourhood mean +-
 * gamma sigma instead of the min / max box). The previous stabilized output is fetched through the same 2x2 plane / normal
 * test as the temporal pass (bilinear over valid taps), clipped in YCoCg to the 3x3 mean +- clip x sigma of this frame's
 * filtered output, and blended with weight max(alpha, 1 / n) (n its own history length, capped), raised to 1 by the
 * anti-lag lambda. A-SVGF's own history is untouched (the stabilized image is never fed back into the filter).
 */
export function stabilizePass(kinds: SignalKind[], sv: StabilizeVariant): PassDef {
  const b = baseBindings(kinds);
  b.add('geoPrev', 'texture_2d<u32>', 'i');
  b.add('motionTex', 'texture_2d<f32>', 'f');
  b.add('motionZTex', 'texture_2d<f32>', 'f');
  if (sv.guides) b.add('spreadTex', 'texture_2d<f32>', 'f');   // guideSpreadPass
  const on = (i: number) => sv.on?.[i] ?? true;
  kinds.forEach((_, i) => {
    if (!on(i)) return;
    b.add(`cur${i}`, 'texture_2d<f32>', 'f');
    b.add(`hist${i}`, 'texture_2d<f32>', 'f');
    b.add(`grad${i}`, 'texture_2d<f32>', 'f');
    b.add(`dst${i}`, 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  });
  const I = kinds.map((_, i) => i).filter(on);
  const gOn = (i: number) => !!sv.guides && (sv.guides.on?.[i] ?? true);
  const gMixed = !!sv.guides && !I.every(gOn);
  const k6 = (x: number) => x.toFixed(6);
  const code = /* wgsl */ `
${header(b)}
${REPROJECT_WGSL}
${I.map((i) => antilagWgsl(i) + (gOn(i) && sv.guides!.far ? antilagFarWgsl(i, sv.guides!.far) : '')).join('\n')}
fn toYCoCg(c: vec3f) -> vec3f { return vec3f(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
fn fromYCoCg(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoCenter(p);
  ${I.map((i) => `let c${i} = finite3(max(textureLoad(cur${i}, p, 0).rgb, vec3f(0.0)));`).join('\n  ')}
  if (g.z <= 0.0 || hasFlag(FRAME_RESET)) {
    ${I.map((i) => `textureStore(dst${i}, p, vec4f(c${i}, 1.0));`).join('\n    ')}
    return;
  }
  ${sv.guides ? `var r = reproject(p, g, P0.planeTol, P0.normalTol);
  let js = textureLoad(spreadTex, p, 0).r * (1.0 - smoothstep(${k6(sv.guides.motion / 3)}, ${k6(sv.guides.motion)}, length((uvOf(p) - r.prevUV) * F.dims)));
  ${gMixed ? `let rT = r;
  ` : ''}if (!r.allValid && js > 0.5) { r = reproject(p, g, 1e6, -2.0); }` : 'let r = reproject(p, g, P0.planeTol, P0.normalTol);'}
  ${I.map((i) => /* wgsl */ `
  {${gMixed && !gOn(i) ? `
    let r = rT;` : ''}
    var m1 = vec3f(0.0);
    var m2 = vec3f(0.0);
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        let y = toYCoCg(finite3(max(textureLoad(cur${i}, clampPix(p + vec2i(dx, dy)), 0).rgb, vec3f(0.0))));
        m1 += y;
        m2 += y * y;
      }
    }
    m1 /= 9.0;
    let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0)));
    var col = c${i};
    var n = 1.0;
    if (r.sumW > 0.01) {
      var h = vec3f(0.0);
      var hn = 0.0;
      for (var k = 0; k < 4; k++) {
        let w = r.w[k];
        let t = textureLoad(hist${i}, clampPix(r.base + TAP_OFFS[k]), 0);
        h += t.rgb * w;
        hn += t.a * w;
      }
      h /= r.sumW;
      hn /= r.sumW;
      // variance clipping toward the mean (Salvi 2016)
      let yh = toYCoCg(h);
      let ext = ${k6(sv.clip[i])} * sd + vec3f(1e-6);
      let d = yh - m1;
      let s = max(max(abs(d.x) / ext.x, abs(d.y) / ext.y), abs(d.z) / ext.z);
      let hc = fromYCoCg(select(yh, m1 + d / s, s > 1.0));
      n = min(hn + 1.0, ${k6(sv.maxHistory[i])});
      var a = max(${k6(sv.alpha[i])}${gOn(i) ? ` * (1.0 - ${k6(1 - sv.guides!.alphaScale)} * js)` : ''}, 1.0 / n);
      if ((P${i}.flags & P_ANTILAG) != 0u) {
        ${gOn(i) ? 'var' : 'let'} lam = ${(sv.lambdaGain?.[i] ?? 1) !== 1 ? `min(1.0, ${k6(sv.lambdaGain![i])} * antilagLambda${i}(p))` : `antilagLambda${i}(p)`};${guideLambdaWgsl(i, gOn(i) ? sv.guides : undefined)}
        a = mix(a, 1.0, lam);
        n = min(n, 1.0 / a);
      }
      col = mix(max(hc, vec3f(0.0)), c${i}, a);
    }
    textureStore(dst${i}, p, vec4f(col, n));
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}

// ---- variance estimation --------------------------------------------------------

/** Options of the variance pass. */
export interface VarianceVariant {
  /**
   * Workgroup-shared tile for the young-history spatial estimate (results/SVGF-COST.md): the workgroup's largest
   * radius R (0-3) is found with a workgroup max; when R > 0 the (8 + 2R)^2 neighbourhood is loaded and decoded
   * once into workgroup memory and the loop reads it from there. Same arithmetic per pixel.
   */
  tile?: boolean;
  /**
   * With `tile`: per 8x8 workgroup, write 1 to `youngOut` if any of its pixels has history t < 1 in a signal flagged
   * here (the young-pixel a-trous variants read it to skip the history-length load on settled tiles).
   */
  youngFlag?: boolean[];
}

export function variancePass(kinds: SignalKind[], vv: VarianceVariant = {}): PassDef {
  const b = baseBindings(kinds);
  kinds.forEach((_, i) => {
    b.add(`accumCur${i}`, 'texture_2d<f32>', 'f');
    b.add(`momentsCur${i}`, 'texture_2d<f32>', 'f');
    b.add(`outPing${i}`, 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  });
  const I = kinds.map((_, i) => i);
  const tile = !!vv.tile;
  const yf = tile && !!vv.youngFlag?.some(Boolean);
  if (yf) b.add('youngOut', 'texture_storage_2d<r32uint, write>', 'r32uint');
  const anySpec = kinds.includes('specular');
  // 14 x 14 = the 8 x 8 pixels plus the largest radius (3) on each side; texel (x, y) of the window at origin p0 - 3
  const tileWgsl = !tile ? '' : /* wgsl */ `
var<workgroup> vZ: array<f32, 196>;
var<workgroup> vN: array<vec3f, 196>;
${anySpec ? 'var<workgroup> vR: array<u32, 196>;   // roughness byte, decoded at use as geoTap does' : ''}
${I.map((i) => `var<workgroup> vA${i}: array<vec2u, 196>;   // accum rgb, 2 x pack2x16float (exact for rgba16float)
var<workgroup> vM${i}: array<vec2f, 196>;`).join('\n')}
var<workgroup> vMaxR: atomic<u32>;${yf ? `
var<workgroup> vYoung: atomic<u32>;` : ''}
var<workgroup> vR0: u32;
fn tileGeo(k: i32) -> Geo {
  var g: Geo;
  g.z = vZ[k];
  g.n = vN[k];
  g.rough = ${anySpec ? 'f32(vR[k]) / 255.0' : '0.0'};
  g.grad = vec2f(0.0);
  return g;
}`;
  const centre = (pp: string) => I.map((i) => /* wgsl */ `
  setCenter${i}(g);
  let a${i} = textureLoad(accumCur${i}, ${pp}, 0);
  let m${i} = textureLoad(momentsCur${i}, ${pp}, 0).rg;
  var varT${i} = max(0.0, m${i}.y - m${i}.x * m${i}.x);
  // Optional (our variant): variance of the accumulated mean.
  if ((P${i}.flags & P_VAR_OF_MEAN) != 0u) { varT${i} *= max(P${i}.alpha / (2.0 - P${i}.alpha), 1.0 / max(a${i}.a, 1.0)); }
  let t${i} = clamp((a${i}.a - 1.0) / max(P${i}.rampFrames - 1.0, 1e-3), 0.0, 1.0);
  let rad${i} = min(select(select(2, 3, a${i}.a < 2.0), 0, t${i} >= 1.0), P${i}.varRadius);
  var sc${i} = a${i}.rgb;
  var sm${i} = m${i};
  var sw${i} = 1.0;`).join('');
  const prologue = tile ? /* wgsl */ `
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) li: u32) {
  let p = vec2i(gid.xy);
  let ok = inside(p);
  let g = geoCenter(clampPix(p));
  ${centre('clampPix(p)')}
  let r = select(0, max(${I.map((i) => `rad${i}`).join(', ')}${kinds.length === 1 ? ', 0' : ''}), ok && g.z > 0.0);
  atomicMax(&vMaxR, u32(r));${yf ? `
  if (ok && g.z > 0.0 && (${I.filter((i) => vv.youngFlag?.[i]).map((i) => `t${i} < 1.0`).join(' || ')})) { atomicOr(&vYoung, 1u); }` : ''}
  workgroupBarrier();
  if (li == 0u) {
    vR0 = atomicLoad(&vMaxR);${yf ? `
    textureStore(youngOut, vec2i(wid.xy), vec4u(atomicLoad(&vYoung)));` : ''}
  }
  let R = i32(workgroupUniformLoad(&vR0));
  if (R > 0) {
    let side = 8 + 2 * R;
    let origin = vec2i(wid.xy) * 8 - R;
    for (var k = i32(li); k < side * side; k += 64) {
      let l = vec2i(k % side, k / side);
      let q = clampPix(origin + l);
      let t = (l.y + 3 - R) * 14 + l.x + 3 - R;
      let gq = geoTap(geoCur, q);
      vZ[t] = gq.z;
      vN[t] = gq.n;${anySpec ? `
      vR[t] = textureLoad(geoCur, q, 0).y >> 24u;` : ''}
      ${I.map((i) => `{ let a = textureLoad(accumCur${i}, q, 0); vA${i}[t] = vec2u(pack2x16float(a.rg), pack2x16float(vec2f(a.b, 0.0))); }
      vM${i}[t] = textureLoad(momentsCur${i}, q, 0).rg;`).join('\n      ')}
    }
    workgroupBarrier();
  }
  if (!ok) { return; }
  if (g.z <= 0.0) {
    ${I.map((i) => `textureStore(outPing${i}, p, vec4f(0.0));`).join(' ')}
    return;
  }
  let c0i = i32(lid.y + 3u) * 14 + i32(lid.x + 3u);` : /* wgsl */ `
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoCenter(p);
  if (g.z <= 0.0) {
    ${I.map((i) => `textureStore(outPing${i}, p, vec4f(0.0));`).join(' ')}
    return;
  }
  ${centre('p')}
  let r = max(${I.map((i) => `rad${i}`).join(', ')}${kinds.length === 1 ? ', 0' : ''});`;
  const code = /* wgsl */ `
${header(b)}
${kinds.map((k, i) => weightsWgsl(k, i)).join('\n')}
${tileWgsl}
${prologue}
  // Young history: bilateral spatial estimate of color and moments (SVGF sec.
  // 4.2: 7x7; A-SVGF code: 5x5 once n > 1), blended in smoothly. One loop for
  // all signals, each masked to its own radius.
  for (var dy = -r; dy <= r; dy++) {
    for (var dx = -r; dx <= r; dx++) {
      if (dx == 0 && dy == 0) { continue; }
      let q = p + vec2i(dx, dy);
      if (!inside(q)) { continue; }${tile ? `
      let tq = c0i + dy * 14 + dx;
      let gq = tileGeo(tq);` : `
      let gq = geoTap(geoCur, q);`}
      if (gq.z <= 0.0) { continue; }
      let off = vec2f(f32(dx), f32(dy));
      let ring = max(abs(dx), abs(dy));
      ${I.map((i) => /* wgsl */ `
      if (ring <= rad${i}) {${tile ? `
        let w = wGeo${i}(g, gq, off);
        let aq = vA${i}[tq];
        sc${i} += vec3f(unpack2x16float(aq.x), unpack2x16float(aq.y).x) * w;
        sm${i} += vM${i}[tq] * w;` : `
        let w = wGeo${i}(g, gq, off);
        sc${i} += textureLoad(accumCur${i}, q, 0).rgb * w;`}${tile ? '' : `
        sm${i} += textureLoad(momentsCur${i}, q, 0).rg * w;`}
        sw${i} += w;
      }`).join('')}
    }
  }
  ${I.map((i) => /* wgsl */ `
  {
    // alpha holds the standard deviation (SPEC S-2a: sigma^2 overflows fp16 on HDR).
    if (t${i} >= 1.0) {
      textureStore(outPing${i}, p, vec4f(a${i}.rgb, sqrt(varT${i})));
    } else {
      let c = sc${i} / sw${i};
      let m = sm${i} / sw${i};
      let varS = (1.0 + P${i}.varBoost * max(0.0, 1.0 - a${i}.a / P${i}.rampFrames)) * max(0.0, m.y - m.x * m.x);
      textureStore(outPing${i}, p, vec4f(mix(c, a${i}.rgb, t${i}), sqrt(mix(varS, varT${i}, t${i}))));
    }
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}

// ---- a-trous ----------------------------------------------------------------------

export interface AtrousVariant {
  /** Last iteration: write the output texture (optionally remodulated). */
  last: boolean;
  /** 3x3 box (A-SVGF) instead of the 5x5 B3 spline. */
  box: boolean;
  /**
   * Per signal (`youngNormalPower`, same t): the normal power form's exponent is exp2(mix(log2 s, log2 sigmaN, t)),
   * s = bitcast<f32>(pad2) when > 0. Compiled in only where the power form runs (diffuse-kind signals); the specular
   * lobe cutoff never reads it.
   */
  youngNormal?: boolean[];
  /**
   * Option `jitterGuides`: per signal, the normal power form's exponent where the guides disagree inside the centre's 3x3
   * neighbourhood (GUIDE_SPREAD_WGSL): exponent = mix(e, min(e, this), js). 0 = off. Diffuse-kind signals only. The normals of
   * such a pixel are one sample of several surfaces, so a sharp normal stop only keeps noise.
   */
  guides?: number[];
  /** The young variants read the history length only in 8x8 tiles that the variance pass flagged (`youngTile`). */
  youngTile?: boolean;
  /**
   * Workgroup-shared tile for this stride (box kernel only; results/SVGF-COST.md): the 8x8 workgroup loads and
   * decodes the (8 + 2 stride)^2 texels its 3x3 taps touch once into workgroup memory and reads the taps from there.
   * Same arithmetic per pixel. 0 / undefined: every tap loads from the textures. The pass must run at this stride.
   */
  tile?: number;
  /** The signals share sigmaZ: compute the depth weight once per tap (signal 0's) for all of them. */
  sharedDepth?: boolean;
  /**
   * `youngHistoryFeedback` (iteration 0 only; issue #51 candidate): per signal, the ramp length in frames (0 = off).
   * The pass also writes next frame's colour history `feed`: this iteration's output for a pixel with history length 1,
   * blended linearly to the unfiltered accumulation at `frames`; alpha = the history length, as in `accum`.
   */
  feed?: number[];
}

export const B3 = [0.0625, 0.25, 0.375, 0.25, 0.0625];
export const f32s = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

export function atrousPass(kinds: SignalKind[], v: AtrousVariant): PassDef {
  const b = baseBindings(kinds);
  b.uniform('I', 'Iter');
  kinds.forEach((_, i) => {
    b.add(`src${i}`, 'texture_2d<f32>', 'f');
    b.add(`accumCur${i}`, 'texture_2d<f32>', 'f');
    b.add(`demod${i}`, 'texture_2d<f32>', 'f');
    b.add(`dst${i}`, 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  });
  const I = kinds.map((_, i) => i);
  const fd = (i: number) => v.feed?.[i] ?? 0;
  I.forEach((i) => { if (fd(i) > 0) b.add(`feed${i}`, 'texture_storage_2d<rgba16float, write>', 'rgba16float'); });
  const sd = !!v.sharedDepth && kinds.length > 1;
  const ts = v.tile ?? 0;   // tile stride
  const tile = ts > 0;
  if (tile && !v.box) throw new Error('atrousPass: tile needs the 3x3 box kernel');
  const TW = 8 + 2 * ts, TN = TW * TW;   // tile side and texel count
  const yN = (i: number) => !!v.youngNormal?.[i];
  const gN = (i: number) => (kinds[i] === 'diffuse' ? v.guides?.[i] ?? 0 : 0);
  const anyG = I.some((i) => gN(i) > 0);
  if (anyG) b.add('spreadTex', 'texture_2d<f32>', 'f');   // guideSpreadPass
  const young = yN;
  const yTile = !!v.youngTile && I.some(young);
  if (yTile) b.add('youngTile', 'texture_2d<u32>', 'i');
  const inner: [number, number][] = [];
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) inner.push([x, y]);
  const outer: [number, number][] = [];
  if (!v.box) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.abs(x) > 1 || Math.abs(y) > 1) outer.push([x, y]);
  const h = (x: number, y: number) => (v.box ? 1 : B3[x + 2] * B3[y + 2]);
  const store = (i: number, c: string, sd: string) => v.last
    ? `textureStore(dst${i}, p, vec4f(${c} * select(vec3f(1.0), textureLoad(demod${i}, p, 0).rgb, (P${i}.flags & P_REMODULATE) != 0u), 1.0));`
    : `textureStore(dst${i}, p, vec4f(${c}, ${sd}));`;
  // tile index of the tap at (x, y) (in units of the stride) relative to the centre texel ci
  const ti = (x: number, y: number) => (x === 0 && y === 0 ? 'ci' : `ci + ${(y * TW + x) * ts}`);
  // one tap: geometry once, then per signal
  const tap = (x: number, y: number, sample: (i: number) => string) => /* wgsl */ `
  {
    let off = vec2i(${x}, ${y}) * I.stride;
    let q = p + off;
    if (inside(q)) {
      let gq = ${tile ? `tileGeo(${ti(x, y)})` : 'geoTap(geoCur, q)'};
      if (gq.z > 0.0) {${sd ? `
        let wz = wDepth0(g, gq, vec2f(off));` : ''}
        ${I.map((i) => /* wgsl */ `{
          let s = ${sample(i)};
          let w = ${f32s(h(x, y))} * ${sd ? `wGeoZ${i}(g, gq, vec2f(off), wz)` : `wGeo${i}(g, gq, vec2f(off))`} * max(exp(-abs(luma(s.rgb) - lc${i}) / lumDenom${i}), P${i}.lumFloor);
          sumC${i} += s.rgb * w;
          sumV${i} += s.a * s.a * w * w;
          sumW${i} += w;
        }`).join('\n        ')}
      }
    }
  }`;
  const anySpec = kinds.includes('specular');
  // Tile storage: f32 depth, decoded normal, the roughness byte (decoded at use as geoTap does, so the arithmetic
  // matches the untiled pass bit for bit) and each colour as 2 x pack2x16float (exact for the rgba16float ping-pong;
  // half the bytes of vec4f, which measured faster than f32 colours: results/SVGF-COST.md).
  const tileWgsl = !tile ? '' : /* wgsl */ `
// (8 + 2 stride)^2 tap tile: the 8x8 pixels of this workgroup plus a border of one stride, loaded once.
var<workgroup> tZ: array<f32, ${TN}>;
var<workgroup> tN: array<vec3f, ${TN}>;
${anySpec ? `var<workgroup> tR: array<u32, ${TN}>;` : ''}
${I.map((i) => `var<workgroup> tC${i}: array<vec2u, ${TN}>;`).join('\n')}
fn tileLoad(k: u32, origin: vec2i) {
  let q = clampPix(origin + vec2i(i32(k % ${TW}u), i32(k / ${TW}u)));
  let gq = geoTap(geoCur, q);
  tZ[k] = gq.z;
  tN[k] = gq.n;${anySpec ? `
  tR[k] = textureLoad(geoCur, q, 0).y >> 24u;` : ''}
  ${I.map((i) => `{ let c = textureLoad(src${i}, q, 0); tC${i}[k] = vec2u(pack2x16float(c.rg), pack2x16float(c.ba)); }`).join('\n  ')}
}
${I.map((i) => `fn tileC${i}(k: i32) -> vec4f { let c = tC${i}[k]; return vec4f(unpack2x16float(c.x), unpack2x16float(c.y)); }`).join('\n')}
fn tileGeo(k: i32) -> Geo {
  var g: Geo;
  g.z = tZ[k];
  g.n = tN[k];
  g.rough = ${anySpec ? 'f32(tR[k]) / 255.0' : '0.0'};
  g.grad = vec2f(0.0);
  return g;
}`;
  const loads: string[] = [];
  for (let k0 = 0; k0 < TN; k0 += 64) loads.push(k0 + 64 <= TN ? `tileLoad(li + ${k0}u, origin);` : `if (li < ${TN - k0}u) { tileLoad(li + ${k0}u, origin); }`);
  const prologue = tile ? /* wgsl */ `
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) li: u32) {
  let p = vec2i(gid.xy);
  let origin = vec2i(wid.xy) * 8 - ${ts};
  ${loads.join('\n  ')}
  workgroupBarrier();
  if (!inside(p)) { return; }
  let ci = i32(lid.y + ${ts}u) * ${TW} + i32(lid.x + ${ts}u);
  var g = tileGeo(ci);
  g.grad = unpack2x16float(textureLoad(geoGrad, p, 0).r);
  ${I.map((i) => `let c${i} = tileC${i}(ci);`).join('\n  ')}` : /* wgsl */ `
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoCenter(p);
  ${I.map((i) => `let c${i} = textureLoad(src${i}, p, 0);`).join('\n  ')}`;
  const innerSample = (i: number, x: number, y: number) => (x === 0 && y === 0 ? `c${i}`
    : tile ? `tileC${i}(${ti(x, y)})` : `textureLoad(src${i}, clampPix(p + vec2i(${x}, ${y}) * I.stride), 0)`);
  const code = /* wgsl */ `
${header(b)}
struct Iter { stride: i32, iteration: i32, pad0: i32, pad1: i32 }
${kinds.map((k, i) => weightsWgsl(k, i, yN(i) || gN(i) > 0)).join('\n')}
${tileWgsl}
${prologue}
  if (g.z <= 0.0) {
    ${I.map((i) => `${store(i, `c${i}.rgb`, `c${i}.a`)}${fd(i) > 0 ? `
    textureStore(feed${i}, p, textureLoad(accumCur${i}, p, 0));` : ''}`).join('\n    ')}
    return;
  }
${yTile ? `  let youngHere = textureLoad(youngTile, p / 8, 0).r != 0u;
` : ''}${anyG ? `  let jsA = textureLoad(spreadTex, p, 0).r;   // jitterGuides
` : ''}  // SVGF sec. 4.4: a 3x3 Gaussian of the variance drives the luminance weight
  // only. The 3x3 taps are the inner taps of this iteration's kernel, loaded once
  // and reused (exactly the paper's prefilter at stride 1; wider at larger
  // strides: our approximation).
  ${I.map((i) => /* wgsl */ `
  setCenter${i}(g);
  ${inner.map(([x, y], k) => `let s${i}_${k} = ${innerSample(i, x, y)};`).join('\n  ')}
  let gVar${i} = (${inner.map(([x, y], k) => `${(2 - Math.abs(x)) * (2 - Math.abs(y))}.0 * s${i}_${k}.a * s${i}_${k}.a`).join(' + ')}) / 16.0;
  let lc${i} = luma(c${i}.rgb);
  let lumDenom${i} = P${i}.sigmaL * sqrt(max(gVar${i}, 0.0)) + 1e-10;${young(i) ? `
  ${yTile ? `var tY${i} = 1.0;   // settled tile: every pixel's t is 1
  if (youngHere) { tY${i} = clamp((textureLoad(accumCur${i}, p, 0).a - 1.0) / max(P${i}.rampFrames - 1.0, 1e-3), 0.0, 1.0); }`
    : `let tY${i} = clamp((textureLoad(accumCur${i}, p, 0).a - 1.0) / max(P${i}.rampFrames - 1.0, 1e-3), 0.0, 1.0);`}` : ''}${yN(i) ? `
  let sY${i} = bitcast<f32>(P${i}.pad2);
  sigmaNEff${i} = select(P${i}.sigmaN, exp2(mix(log2(max(sY${i}, 1e-3)), log2(P${i}.sigmaN), tY${i})), sY${i} > 0.0);` : ''}${gN(i) > 0 ? `${yN(i) ? '' : `
  sigmaNEff${i} = P${i}.sigmaN;`}
  sigmaNEff${i} = mix(sigmaNEff${i}, min(sigmaNEff${i}, ${f32s(gN(i))}), jsA);   // jitterGuides` : ''}
  let hc${i} = ${f32s(h(0, 0))};
  var sumC${i} = c${i}.rgb * hc${i};
  var sumV${i} = c${i}.a * c${i}.a * hc${i} * hc${i};
  var sumW${i} = hc${i};`).join('')}
  ${inner.map(([x, y], k) => (x === 0 && y === 0 ? '' : tap(x, y, (i) => `s${i}_${k}`))).join('')}
  ${outer.map(([x, y]) => tap(x, y, (i) => `textureLoad(src${i}, q, 0)`)).join('')}
  ${I.map((i) => /* wgsl */ `
  {
    let outC = sumC${i} / sumW${i};
    let outS = sqrt(sumV${i}) / sumW${i};   // standard deviation
    ${store(i, 'outC', 'outS')}${fd(i) > 0 ? `
    let aF = textureLoad(accumCur${i}, p, 0);   // youngHistoryFeedback
    textureStore(feed${i}, p, vec4f(mix(outC, aF.rgb, clamp((aF.a - 1.0) / ${f32s(Math.max(fd(i) - 1, 1e-3))}, 0.0, 1.0)), aF.a));` : ''}
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}
