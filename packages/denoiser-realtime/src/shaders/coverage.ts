// Coverage input front end (`input: 'coverage'`, issue #23): three small passes that run before a signal's
// own filter (SVGF or recurrent, unchanged).
//
//   C1 cov_fill      radiance (hits only) + coverage (+ hit distance) -> radiance with the misses filled from
//                    nearby hits, coverage kept in alpha (+ hit distance filled the same way)
//   C2 cov_temporal  this frame's coverage + reprojected coverage history -> accumulated coverage
//   C3 cov_blur      accumulated coverage -> output coverage (also next frame's history)
//
// The contract (three.js PR #35228's description, our own code): radiance is averaged over hit support only,
// so a miss never darkens it; coverage is filtered with geometry weights only (a hit-distance weight on
// coverage would keep hits and misses apart and leave it noisy and biased); the fallback is composited after
// denoising, `L·C + (1 − C)·fallback`.
//
// Our design: the radiance filter is not touched. A miss gets the hit-weighted mean of the nearest hits on the
// same surface (3x3 first, then rings of 8 taps at growing radii, rotated per pixel and frame), which is the
// hit-support average at that pixel; the filter then sees a sample everywhere. Coverage is a scalar with its
// own small recurrent filter: a 3x3 mean of this frame, a history shortened where a wider mean of this frame
// disagrees with it, and a roughness-scaled disk blur fed back as history.
//
// Sources: Knutsson & Westin, "Normalized and Differential Convolution", CVPR 1993 (a signal with a certainty
// channel: filter signal x certainty and certainty, divide); recurrent blur whose radius shrinks with the
// history length and whose output is the next history: Zhdan, "ReBLUR", Ray Tracing Gems II ch. 49 (prose);
// plane-distance and normal tests as in ./common.ts.
import { Bindings, type PassDef } from './bindings';
import { FRAME_WGSL, REPROJECT_WGSL } from './common';

/** CovParams.flags */
export const CV_ALPHA = 1;     // coverage is the radiance texture's alpha (else covTex.r)
export const CV_HAS_HIT = 2;   // a hit-distance texture is bound
export const CV_DIFFUSE = 4;   // diffuse signal: the coverage blur ignores roughness

/** Size of the CovParams uniform in bytes. */
export const CV_SIZE = 8 * 4;

const CSTRUCT = /* wgsl */ `
struct CovParams {
  flags: u32,
  frames: f32,     // coverage history cap (frames - 1)
  radius: f32,     // coverage blur radius in pixels at roughness 1, young history
  rot: f32,        // per-frame rotation offset in [0, 1)
  res: f32,        // height / 1080
  pad0: f32, pad1: f32, pad2: f32,
}
const CV_ALPHA = ${CV_ALPHA}u;
const CV_HAS_HIT = ${CV_HAS_HIT}u;
const CV_DIFFUSE = ${CV_DIFFUSE}u;
`;

// Needs F, CP, geoCur in scope.
const CCOMMON = /* wgsl */ `
// View position of a pixel at linear depth z, affine in the pixel for a fixed depth and linear in z along the
// pixel ray: two unprojected planes (z = 1, z = 2) per thread instead of an unprojection per tap.
struct Rays { o1: vec3f, x1: vec3f, y1: vec3f, o2: vec3f, x2: vec3f, y2: vec3f }
fn makeRays() -> Rays {
  var r: Rays;
  r.o1 = unprojectZ(F.projInv, vec2f(0.0), -1.0);
  r.x1 = unprojectZ(F.projInv, vec2f(1.0, 0.0), -1.0) - r.o1;
  r.y1 = unprojectZ(F.projInv, vec2f(0.0, 1.0), -1.0) - r.o1;
  r.o2 = unprojectZ(F.projInv, vec2f(0.0), -2.0);
  r.x2 = unprojectZ(F.projInv, vec2f(1.0, 0.0), -2.0) - r.o2;
  r.y2 = unprojectZ(F.projInv, vec2f(0.0, 1.0), -2.0) - r.o2;
  return r;
}
fn viewAt(r: Rays, q: vec2i, z: f32) -> vec3f {
  let ndc = ndcOf(uvOf(q));
  let a = r.o1 + ndc.x * r.x1 + ndc.y * r.y1;
  let b = r.o2 + ndc.x * r.x2 + ndc.y * r.y2;
  return a + (b - a) * (z - 1.0);
}
// Same surface as the centre: distance to the centre's plane (2 % of the view distance), normal, roughness.
struct Centre { V: vec3f, nV: vec3f, n: vec3f, invTol: f32, rough: f32, invRoughTol: f32 }
fn makeCentre(r: Rays, p: vec2i, g: Geo) -> Centre {
  var c: Centre;
  c.V = viewAt(r, p, g.z);
  c.nV = normalize((F.view * vec4f(g.n, 0.0)).xyz);
  c.n = g.n;
  c.invTol = 1.0 / (0.02 * length(c.V));
  c.rough = g.rough;
  c.invRoughTol = 1.0 / (0.05 + 0.25 * g.rough);
  return c;
}
fn geoW(r: Rays, c: Centre, q: vec2i, gq: Geo) -> f32 {
  if (gq.z <= 0.0) { return 0.0; }
  let Q = viewAt(r, q, gq.z);
  let wp = clamp(1.0 - abs(dot(c.nV, Q - c.V)) * c.invTol, 0.0, 1.0);
  let wn = clamp((dot(c.n, gq.n) - 0.8) * 5.0, 0.0, 1.0);
  var wr = 1.0;
  if (hasFlag(FRAME_HAS_ROUGHNESS)) { wr = clamp(1.0 - abs(gq.rough - c.rough) * c.invRoughTol, 0.0, 1.0); }
  return wp * wn * wr;
}
// Interleaved gradient noise (Jimenez 2014), offset per frame: a rotation in [0, 1).
fn rotOf(p: vec2i) -> f32 {
  return fract(52.9829189 * fract(dot(vec2f(p), vec2f(0.06711056, 0.00583715))) + CP.rot);
}
const DIR8 = array<vec2f, 8>(
  vec2f(1.0, 0.0), vec2f(0.7071, 0.7071), vec2f(0.0, 1.0), vec2f(-0.7071, 0.7071),
  vec2f(-1.0, 0.0), vec2f(-0.7071, -0.7071), vec2f(0.0, -1.0), vec2f(0.7071, -0.7071));
`;

const head = (b: Bindings, extra = '') => /* wgsl */ `
${FRAME_WGSL}
${CSTRUCT}
${b.wgsl}
${extra}
${CCOMMON}
`;

/** C1: misses filled from nearby hits. Output alpha = this frame's coverage. */
export function covFillPass(): PassDef {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  b.uniform('CP', 'CovParams');
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('radTex', 'texture_2d<f32>', 'f');
  b.add('covTex', 'texture_2d<f32>', 'f');
  b.add('hitTex', 'texture_2d<f32>', 'f');
  b.add('covPrev', 'texture_2d<f32>', 'f');    // last frame's denoised coverage (same pixel, not reprojected)
  b.add('outRad', 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  b.add('outHit', 'texture_storage_2d<r32float, write>', 'r32float');
  const code = /* wgsl */ `
${head(b)}
fn fin3(c: vec3f) -> vec3f {
  let e = bitcast<vec3u>(c) & vec3u(0x7f800000u);
  return min(max(select(c, vec3f(0.0), e == vec3u(0x7f800000u)), vec3f(0.0)), vec3f(60000.0));
}
// Coverage in [0, 1]; NaN and negative -> 0.
fn covAt(q: vec2i) -> f32 {
  var c: f32;
  if ((CP.flags & CV_ALPHA) != 0u) { c = textureLoad(radTex, q, 0).a; } else { c = textureLoad(covTex, q, 0).r; }
  return select(0.0, min(c, 1.0), c > 0.0);
}
// Hit distance; 0 = none.
fn hitAt(q: vec2i) -> f32 {
  if ((CP.flags & CV_HAS_HIT) == 0u) { return 0.0; }
  let h = textureLoad(hitTex, q, 0).r;
  return select(0.0, h, h > 0.0 && h < 1e30);
}
// Ring radii in pixels at 1080p after the 3x3.
const RINGS = array<f32, 4>(3.0, 6.0, 12.0, 24.0);

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  if (g.z <= 0.0) {
    textureStore(outRad, p, vec4f(0.0));
    textureStore(outHit, p, vec4f(0.0));
    return;
  }
  let c = covAt(p);
  if (c > 0.0) {
    textureStore(outRad, p, vec4f(fin3(textureLoad(radTex, p, 0).rgb), c));
    textureStore(outHit, p, vec4f(hitAt(p), 0.0, 0.0, 0.0));
    return;
  }
  let rays = makeRays();
  let cen = makeCentre(rays, p, g);
  var sum = vec3f(0.0);
  var sw = 0.0;
  var sh = 0.0;
  var shw = 0.0;
  // 3x3 first: the nearest hits, edge neighbours before corners
  for (var k = 0; k < 8; k++) {
    let d = vec2i(round(DIR8[k] * 1.4142));
    let q = p + d;
    if (!inside(q)) { continue; }
    let cq = covAt(q);
    if (cq <= 0.0) { continue; }
    let w = cq * geoW(rays, cen, q, geoTap(geoCur, q)) * select(1.0, 0.5, (k & 1) == 1);
    let h = hitAt(q);
    sum += fin3(textureLoad(radTex, q, 0).rgb) * w;
    sw += w;
    sh += h * w;
    shw += select(0.0, w, h > 0.0);
  }
  // then rings, stopping at the first one that finds a hit
  let phi = 6.2831853 * rotOf(p);
  let cs = vec2f(cos(phi), sin(phi));
  let R = mat2x2f(cs.x, cs.y, -cs.y, cs.x);
  let scale = max(CP.res, 0.5);
  // Far from any hit the search finds nothing, and the composite gives this radiance no weight (coverage 0):
  // where last frame's denoised coverage is ~0, only the first ring is tried.
  var rings = 4;
  if (!hasFlag(FRAME_RESET) && textureLoad(covPrev, p, 0).r < 0.02) { rings = 1; }
  for (var ring = 0; ring < rings && sw <= 0.0; ring++) {
    let rad = RINGS[ring] * scale;
    for (var k = 0; k < 8; k++) {
      let q = p + vec2i(round(R * DIR8[k] * rad));
      if (!inside(q)) { continue; }
      let cq = covAt(q);
      if (cq <= 0.0) { continue; }
      let w = cq * geoW(rays, cen, q, geoTap(geoCur, q));
      let h = hitAt(q);
      sum += fin3(textureLoad(radTex, q, 0).rgb) * w;
      sw += w;
      sh += h * w;
      shw += select(0.0, w, h > 0.0);
    }
  }
  let rad = select(vec3f(0.0), sum / max(sw, 1e-6), sw > 0.0);
  let hit = select(0.0, sh / max(shw, 1e-6), shw > 0.0);
  textureStore(outRad, p, vec4f(rad, 0.0));
  textureStore(outHit, p, vec4f(hit, 0.0, 0.0, 0.0));
}
`;
  return { code, entries: b.entries };
}

/** C2: coverage accumulation. Output r = coverage, g = history length. */
export function covTemporalPass(): PassDef {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  b.uniform('CP', 'CovParams');
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('geoPrev', 'texture_2d<u32>', 'i');
  b.add('motionTex', 'texture_2d<f32>', 'f');
  b.add('motionZTex', 'texture_2d<f32>', 'f');
  b.add('src', 'texture_2d<f32>', 'f');        // C1's output: coverage in alpha
  b.add('histPrev', 'texture_2d<f32>', 'f');
  b.add('outAcc', 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  const code = /* wgsl */ `
${head(b, REPROJECT_WGSL)}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  if (g.z <= 0.0) {
    textureStore(outAcc, p, vec4f(0.0));
    return;
  }
  let rays = makeRays();
  let cen = makeCentre(rays, p, g);
  // this frame: a tight 3x3 mean (what is accumulated) and a wider mean (the anti-lag reference: the 3x3
  // plus the corners and edge centres of the 5x5, 17 samples), geometry weights only
  let c0 = textureLoad(src, p, 0).a;
  var s3 = c0;
  var w3 = 1.0;
  var s5 = c0;
  var w5 = 1.0;
  for (var k = 0; k < 16; k++) {
    let d = vec2i(round(DIR8[k & 7] * 1.4142)) * select(1, 2, k >= 8);
    let q = p + d;
    if (!inside(q)) { continue; }
    let w = geoW(rays, cen, q, geoTap(geoCur, q));
    let cq = textureLoad(src, q, 0).a;
    s5 += cq * w;
    w5 += w;
    if (max(abs(d.x), abs(d.y)) == 1) {
      let wt = w * select(0.5, 0.25, abs(d.x) + abs(d.y) == 2);
      s3 += cq * wt;
      w3 += wt;
    }
  }
  let pre = s3 / w3;
  let wide = s5 / w5;

  var acc = pre;
  var n = 0.0;
  if (!hasFlag(FRAME_RESET)) {
    let r = reproject(p, g, 0.01, 0.9);
    if (r.sumW > 0.01) {
      var h = vec2f(0.0);
      for (var i = 0; i < 4; i++) {
        h += textureLoad(histPrev, clampPix(r.base + TAP_OFFS[i]), 0).rg * r.w[i];
      }
      h /= r.sumW;
      // history shortened where this frame's wide mean disagrees with it (a mean of 17 one-bit samples is
      // within 0.25 of the truth: 2 standard errors at coverage 0.5)
      let lag = smoothstep(0.3, 0.55, abs(h.x - wide));
      n = min(h.y + 1.0, CP.frames) * (1.0 - lag);
      acc = mix(h.x, pre, 1.0 / (1.0 + n));
    }
  }
  textureStore(outAcc, p, vec4f(acc, n, 0.0, 0.0));
}
`;
  return { code, entries: b.entries };
}

/** C3: roughness-scaled disk blur of the accumulated coverage, geometry weights only. */
export function covBlurPass(): PassDef {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  b.uniform('CP', 'CovParams');
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('acc', 'texture_2d<f32>', 'f');
  b.add('outCov', 'texture_storage_2d<rgba16float, write>', 'rgba16float');
  const code = /* wgsl */ `
${head(b)}
// 8 taps in 4 antipodal pairs on a golden-angle spiral (Vogel 1979), radii sqrt((i + 0.5) / 4).
const DISK = array<vec2f, 8>(
  vec2f(0.3536, 0.0), vec2f(-0.4515, 0.4137), vec2f(0.0691, -0.7875), vec2f(0.5691, 0.7423),
  vec2f(-0.3536, 0.0), vec2f(0.4515, -0.4137), vec2f(-0.0691, 0.7875), vec2f(-0.5691, -0.7423));

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  if (g.z <= 0.0) {
    textureStore(outCov, p, vec4f(0.0));
    return;
  }
  let a = textureLoad(acc, p, 0).rg;
  var rough = 1.0;
  if ((CP.flags & CV_DIFFUSE) == 0u && hasFlag(FRAME_HAS_ROUGHNESS)) { rough = g.rough; }
  // radius: wide while the history is young, a third of it once settled (the blur is fed back, so the
  // settled footprint keeps growing with the history length)
  let rad = (1.5 + CP.radius * CP.res * sqrt(rough)) * max(0.35, 2.0 / (2.0 + a.y));
  var sum = a.x;
  var sw = 1.0;
  if (rad > 0.75) {
    let rays = makeRays();
    let cen = makeCentre(rays, p, g);
    let phi = 6.2831853 * rotOf(p);
    let cs = vec2f(cos(phi), sin(phi));
    let R = mat2x2f(cs.x, cs.y, -cs.y, cs.x);
    for (var k = 0; k < 8; k++) {
      let q = vec2i(floor(vec2f(p) + 0.5 + R * DISK[k] * rad));
      if (all(q == p) || !inside(q)) { continue; }
      let w = geoW(rays, cen, q, geoTap(geoCur, q));
      sum += textureLoad(acc, q, 0).r * w;
      sw += w;
    }
  }
  textureStore(outCov, p, vec4f(sum / sw, a.y, 0.0, 0.0));
}
`;
  return { code, entries: b.entries };
}
