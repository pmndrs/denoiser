// SVGF passes with a directional payload (`payload: 'sh'`, SPEC v0.3 §8.5, M7-5..M7-9):
// the plain passes of shaders/svgf.ts with six channels (L1 luma + L0 chroma, one
// rgba32uint per buffer) filtered with the plain weights. Every scalar the filter uses
// (moments, variance, luminance edge-stop, anti-lag) is the Rec. 709 luminance of the
// payload evaluated at the filter's normal (M7-5), so the tuned SVGF constants carry
// over; all six channels share one weight per tap (M7-6). In the a-trous luminance weight every
// tap's payload is evaluated at the CENTRE's direction (normal / dominant direction), not its own:
// like is compared with like, no per-tap dominant-direction ALU, and it measured equal or slightly
// better than per-tap directions (dev page: +0.01..+0.02 dB). The plain passes are kept
// separate and untouched, so `payload: 'radiance'` stays bit-identical.
//
// Sources: as shaders/svgf.ts (Schied et al. 2017 / 2018 and the A-SVGF BSD-3 code),
// plus shaders/sh.ts for the payload. Per-pass changes: SPEC M7-7 (our design).
import { Bindings, type PassDef } from './bindings';
import { FRAME_WGSL, REPROJECT_WGSL } from './common';
import { SH_CORE_WGSL, SH_PACK64_WGSL, SH_RESOLVE_CORE_WGSL, shEncodeWgsl } from './sh';
import {
  antilagWgsl, B3, baseBindings, capWgsl, DESPIKE_MAX_CUT, f32s, header, PARAMS_STRUCT, weightsWgsl, type AtrousVariant, type SignalKind,
} from './svgf';

/** How a signal's sample arrives: 'raw' = radiance + direction (encoded on load), 'enc' = an encoded payload texture. */
export type ShInputForm = 'raw' | 'enc';
/** What the last a-trous iteration writes per signal: the resolve-ready payload, or the resolved rgb. */
export type ShResolve = 'none' | 'fused';

/**
 * SH-mode fields of the 256-byte Params buffer, after the plain struct's fields (the
 * plain passes never read past `varRadius`; the three pads become SH fields here).
 */
export const PARAMS_STRUCT_SH = PARAMS_STRUCT.replace(
  'varRadius: i32, lumFloor: f32, pad1: i32, pad2: i32,',
  'varRadius: i32, shGuard: f32, shSharpen: f32, shFlags: u32,\n  shLightSharp: f32, shRhoMax: f32, shFadeR: f32, shPad: f32,',
);
/** Float index of `shGuard` in the Params buffer (then shSharpen, shFlags, shLightSharp, shRhoMax, shFadeR). */
export const P_SH_OFFSET = 21;

const headerSh = (b: Bindings) => header(b).replace(PARAMS_STRUCT, PARAMS_STRUCT_SH) + SH_CORE_WGSL;

/**
 * Review target 5 options (results/T5-normal-detail.md; our design), compiled in only when on, per signal:
 * `youngN` = `youngNormalPower` (target 1's young-pixel normal exponent, its value in Params.shPad) in the SH passes;
 * `detail` = `shDetailNormalPower`: every spatial tap is also weighted by max(0, n_d . n_d')^p with the DETAIL normals
 * (guides.detailNormal), so a pixel's payload is averaged mostly with payloads sampled around similar hemispheres.
 */
export interface ShVariant { youngN?: boolean[]; detail?: boolean[] }
/** Params with the T5 field (shDetailPow, float index 28) after shPad; used only by passes with `detail` on. */
const PARAMS_STRUCT_SH_X = PARAMS_STRUCT_SH.replace('shPad: f32,', 'shPad: f32,\n  shDetailPow: f32, shX1: f32, shX2: f32, shX3: f32,');
const headerShX = (b: Bindings, x?: ShVariant) => (x?.detail?.some(Boolean)
  ? header(b).replace(PARAMS_STRUCT, PARAMS_STRUCT_SH_X) + SH_CORE_WGSL : headerSh(b));
/**
 * Detail-normal tap weight of signal i (centre normal ndC, tap normal ndq), applied in passes / iterations whose
 * stride is at least shX1 (`shDetailNormalStride`; the variance pass counts as stride 1).
 */
const detailW = (x: ShVariant | undefined, i: number, stride = '1') => (x?.detail?.[i]
  ? ` * select(1.0, pow(max(dot(ndC, ndq), 0.0), P${i}.shDetailPow), f32(${stride}) >= P${i}.shX1)` : '');
const DETAIL_C = 'let ndC = normalize(textureLoad(detailN, p, 0).xyz + vec3f(0.0, 0.0, 1e-6));';
const DETAIL_Q = 'let ndq = normalize(textureLoad(detailN, q, 0).xyz + vec3f(0.0, 0.0, 1e-6));';
/**
 * With the f16 ping-pong the variance pass writes the detail normal, octahedral 8:8, into the unused upper half of each
 * texel's last word (beside sigma), and the a-trous passes carry it along: their taps read it from the payload they load
 * anyway instead of a second texture (cost, results/T5-normal-detail.md §6).
 */
const OCT8_WGSL = /* wgsl */ `
fn octEnc8(n: vec3f) -> u32 {
  var e = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-6);
  if (n.z < 0.0) { e = (1.0 - abs(e.yx)) * select(vec2f(-1.0), vec2f(1.0), e >= vec2f(0.0)); }
  let q = vec2u(clamp(round(e * 127.5 + 127.5), vec2f(0.0), vec2f(255.0)));
  return q.x | (q.y << 8u);
}
fn octDec8(u: u32) -> vec3f {
  let e = vec2f(f32(u & 255u), f32((u >> 8u) & 255u)) / 127.5 - 1.0;
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) { n = vec3f((1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z); }
  return normalize(n);
}
fn withOct(u: vec4u, o: u32) -> vec4u { return vec4u(u.xyz, (u.w & 0xffffu) | (o << 16u)); }`;

/**
 * Per-signal evaluation direction `shDir{i}(n, v, rough)`: diffuse evaluates the payload at the
 * normal; specular at the lobe's dominant direction (SPEC M7-10: the payload is encoded around
 * the sampling lobe's dominant direction and its plain value is read at the guide normal's).
 */
export function shDirWgsl(kind: SignalKind, i: number): string {
  return kind === 'diffuse'
    ? `fn shDir${i}(n: vec3f, v: vec3f, rough: f32) -> vec3f { return n; }`
    : /* wgsl */ `fn shDir${i}(n: vec3f, v: vec3f, rough: f32) -> vec3f {
  let a = rough * rough;
  return normalize(mix(n, reflect(-v, n), (1.0 - a) * (sqrt(1.0 - a) + a)));
}`;
}
/** Unit vector from the surface at pixel p (linear depth z) toward the camera. */
export const VIEW_DIR_WGSL = /* wgsl */ `
fn viewDirAt(p: vec2i, z: f32) -> vec3f {
  let vp = unprojectZ(F.projInv, ndcOf(uvOf(p)), -z);
  return normalize(F.camPos - (F.viewInv * vec4f(vp, 1.0)).xyz);
}`;
const hasSpec = (kinds: SignalKind[]) => kinds.includes('specular');
/** A-trous ping-pong format: 8 x f16 (rgba32uint) or the 64-bit packing (rg32uint, SH_PACK64_WGSL). */
const pingFmt = (p64: boolean) => (p64 ? 'rg32uint' : 'rgba32uint') as GPUTextureFormat;
const pingStore = (p64: boolean, x: string) => (p64 ? `vec4u(shPack64(${x}), 0u, 0u)` : `shPack(${x})`);
const pingLoad = (p64: boolean, tex: string, q: string) => (p64 ? `shUnpack64(textureLoad(${tex}, ${q}, 0).xy)` : `shUnpack(textureLoad(${tex}, ${q}, 0))`);

/**
 * Sample loader for signal i: `loadCur{i}(p, ng) -> SH`. 'raw' encodes the plain sample
 * with the ray direction around the detail normal (`detailN`, or the caller's normal
 * when there is none; SPEC M7-4); 'enc' reads an encoded rgba32uint payload. Both
 * sanitize (finite, f16 range).
 */
export function shLoaderBindings(b: Bindings, form: ShInputForm, i: number, needDetail: boolean) {
  if (form === 'raw') {
    b.add(`input${i}`, 'texture_2d<f32>', 'f');
    b.add(`dir${i}`, 'texture_2d<f32>', 'f');
    if (needDetail) b.add('detailN', 'texture_2d<f32>', 'f');
  } else {
    b.add(`shIn${i}`, 'texture_2d<u32>', 'i');
  }
}
export function shLoaderWgsl(form: ShInputForm, i: number): string {
  if (form === 'raw') {
    return /* wgsl */ `
fn loadCur${i}(p: vec2i, v: vec3f, rough: f32) -> SH {
  let rgb = max(shFinite4(vec4f(textureLoad(input${i}, p, 0).rgb, 0.0)).rgb, vec3f(0.0));
  let dir = shFinite4(vec4f(textureLoad(dir${i}, p, 0).xyz, 0.0)).xyz;
  let nd = textureLoad(detailN, p, 0).xyz;
  let ns = shDir${i}(nd / max(length(nd), 1e-6), v, rough);
  var s = shEncode(rgb, dir, ns);
  s.y = shClampH(s.y); s.c = shClampH(s.c);
  return s;
}`;
  }
  return /* wgsl */ `
fn loadCur${i}(p: vec2i, v: vec3f, rough: f32) -> SH {
  var s = shUnpack(textureLoad(shIn${i}, p, 0));
  s.y = shFinite4(s.y); s.c = vec4f(shFinite4(s.c).xy, 0.0, 0.0);
  return s;
}`;
}

// ---- temporal accumulation ------------------------------------------------------

export function temporalPassSh(kinds: SignalKind[], forms: ShInputForm[]): PassDef {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  kinds.forEach((_, i) => b.uniform(`P${i}`, 'Params'));
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('geoPrev', 'texture_2d<u32>', 'i');
  b.add('motionTex', 'texture_2d<f32>', 'f');
  b.add('motionZTex', 'texture_2d<f32>', 'f');
  b.add('smp', 'sampler', 's');
  let detailBound = false;
  kinds.forEach((_, i) => {
    shLoaderBindings(b, forms[i], i, forms[i] === 'raw' && !detailBound);
    if (forms[i] === 'raw') detailBound = true;
    b.add(`colorHist${i}`, 'texture_2d<u32>', 'i');
    b.add(`momentsPrev${i}`, 'texture_2d<f32>', 'f');
    b.add(`grad${i}`, 'texture_2d<f32>', 'f');
    b.add(`outAccum${i}`, 'texture_storage_2d<rgba32uint, write>', 'rgba32uint');
    b.add(`outMoments${i}`, 'texture_storage_2d<rg32float, write>', 'rg32float');
  });
  const perSignal = (i: number) => {
    const P = `P${i}`;
    return /* wgsl */ `
  {
    let cur = loadCur${i}(p, vC, g.rough);
    let l = shLum(cur, shDir${i}(g.n, vC, g.rough));
    let mCur = vec2f(l, l * l);
    var n = 1.0;
    var y = cur.y;
    var cc = cur.c.xy;
    var mom = mCur;
    if (!reset) {
      var hy = vec4f(0.0);
      var hc = vec2f(0.0);
      var mHist = vec2f(0.0);
      var nPrev = 0.0;
      var sumW = 0.0;
      if (r.sumW > 0.01) {
        // unrolled, clamped coordinates, weight 0 for rejected taps (no branch per tap)
        ${[0, 1, 2, 3].map((k) => `{
          let q = clampPix(r.base + TAP_OFFS[${k}]);
          let w = r.w[${k}];
          let h = shUnpack(textureLoad(colorHist${i}, q, 0));
          hy += h.y * w;
          hc += h.c.xy * w;
          nPrev += h.c.z * w;
          mHist += textureLoad(momentsPrev${i}, q, 0).rg * w;
        }`).join('\n        ')}
        sumW = r.sumW;
      } else if (fbMask != 0u) {
        for (var k = 0u; k < 9u; k++) {
          if ((fbMask & (1u << k)) == 0u) { continue; }
          let q = fb0 + vec2i(i32(k % 3u) - 1, i32(k / 3u) - 1);
          let h = shUnpack(textureLoad(colorHist${i}, q, 0));
          hy += h.y;
          hc += h.c.xy;
          nPrev += h.c.z;
          mHist += textureLoad(momentsPrev${i}, q, 0).rg;
          sumW += 1.0;
        }
      }
      if (sumW > 0.0) {
        hy /= sumW;
        hc /= sumW;
        nPrev /= sumW;
        mHist /= sumW;
        n = min(nPrev + 1.0, historyCap${i}(g, r.world, r.expPrev));
        var a = max(${P}.alpha, 1.0 / n);
        var am = max(${P}.momentsAlpha, 1.0 / n);
        if ((${P}.flags & P_ANTILAG) != 0u) {
          let lam = antilagLambda${i}(p);
          a = mix(a, 1.0, lam);
          am = mix(am, 1.0, lam);
          n = min(n, 1.0 / mix(1.0 / n, 1.0, lam));
        }
        y = mix(hy, cur.y, a);
        cc = mix(hc, cur.c.xy, a);
        mom = mix(mHist, mCur, am);
      }
    }
    textureStore(outAccum${i}, p, shPack(SH(y, vec4f(cc, n, 0.0))));
    textureStore(outMoments${i}, p, vec4f(mom, 0.0, 0.0));
  }`;
  };
  const code = /* wgsl */ `
${FRAME_WGSL}
${PARAMS_STRUCT_SH}
${b.wgsl}
${REPROJECT_WGSL}
${SH_CORE_WGSL}
${shEncodeWgsl()}
${VIEW_DIR_WGSL}
${kinds.map((k, i) => capWgsl(k, i) + antilagWgsl(i) + shDirWgsl(k, i) + shLoaderWgsl(forms[i], i)).join('\n')}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  if (g.z <= 0.0) {
    ${kinds.map((_, i) => `textureStore(outAccum${i}, p, shPack(SH(vec4f(0.0), vec4f(0.0, 0.0, 1.0, 0.0))));
    textureStore(outMoments${i}, p, vec4f(0.0));`).join('\n    ')}
    return;
  }
  let vC = ${hasSpec(kinds) ? 'viewDirAt(p, g.z)' : 'vec3f(0.0, 0.0, 1.0)'};
  let reset = hasFlag(FRAME_RESET);
  var r: Reproj;
  var fbMask = 0u;
  var fb0 = vec2i(0);
  if (!reset) {
    r = reproject(p, g, P0.planeTol, P0.normalTol);
    if (r.sumW <= 0.01) {
      fb0 = vec2i(floor(r.prevUV * F.dims));
      for (var k = 0u; k < 9u; k++) {
        if (tapValid(fb0 + vec2i(i32(k % 3u) - 1, i32(k / 3u) - 1), g, r.expPrev, P0.planeTol, P0.normalTol)) {
          fbMask |= 1u << k;
        }
      }
    }
  }
${kinds.map((_, i) => perSignal(i)).join('\n')}
}
`;
  return { code, entries: b.entries };
}

// ---- input spike clamp (option `fireflyClamp`) -----------------------------------

/**
 * The spike clamp of shaders/svgf.ts `despikePass` for the directional payload (issue #54; our design). Same limit:
 * mean + k[i] standard deviations, the larger of the temporal estimate (accumulated moments at the reprojected position)
 * and the spatial one (this frame's 5x5 without the centre). The scalar is the one every SH pass uses (SPEC M7-5): the
 * luminance of the payload evaluated at the filter's direction of the CENTRE pixel, which is what the moments hold.
 * A sample over the limit has all six coefficients scaled by limit / luminance, so its direction and colour are kept.
 * Output: the clamped sample as an encoded payload (rgba32uint), whatever the input form; the gradient and temporal
 * passes then read it as form 'enc' (a 'raw' input is encoded once here instead of once in each of them).
 * Not covered: a sample that is dark at the filter's direction but bright elsewhere passes unclamped.
 */
export function despikePassSh(kinds: SignalKind[], k: number[], forms: ShInputForm[]): PassDef {
  const b = new Bindings();
  b.uniform('F', 'Frame');
  b.add('geoCur', 'texture_2d<u32>', 'i');
  b.add('motionTex', 'texture_2d<f32>', 'f');
  const I = kinds.map((_, i) => i).filter((i) => (k[i] ?? 0) > 0);
  let detailBound = false;
  I.forEach((i) => {
    shLoaderBindings(b, forms[i], i, forms[i] === 'raw' && !detailBound);
    if (forms[i] === 'raw') detailBound = true;
    b.add(`accumPrev${i}`, 'texture_2d<u32>', 'i');
    b.add(`momentsPrev${i}`, 'texture_2d<f32>', 'f');
    b.add(`dst${i}`, 'texture_storage_2d<rgba32uint, write>', 'rgba32uint');
  });
  const code = /* wgsl */ `
${FRAME_WGSL}
${b.wgsl}
${SH_CORE_WGSL}
${shEncodeWgsl()}
${VIEW_DIR_WGSL}
${I.map((i) => shDirWgsl(kinds[i], i) + shLoaderWgsl(forms[i], i)).join('\n')}
fn lumOk(l: f32) -> f32 { return select(0.0, l, l == l && l < 3.0e38); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoTap(geoCur, p);
  let sky = g.z <= 0.0;
  let vC = ${hasSpec(I.map((i) => kinds[i])) ? 'viewDirAt(p, max(g.z, 1e-3))' : 'vec3f(0.0, 0.0, 1.0)'};
  let mv = textureLoad(motionTex, p, 0).xy;   // NDC delta, current - previous, +y up
  let q = vec2i(floor((uvOf(p) - vec2f(mv.x, -mv.y) * 0.5) * F.dims));
  let useHist = !hasFlag(FRAME_RESET) && inside(q);
  ${I.map((i) => /* wgsl */ `
  {
    let cur = loadCur${i}(p, vC, g.rough);
    if (sky) {
      textureStore(dst${i}, p, shPack(SH(cur.y, vec4f(cur.c.xy, 0.0, 0.0))));
    } else {
      let dC = shDir${i}(g.n, vC, g.rough);
      let l = lumOk(shLum(cur, dC));
      var lim = 0.0;
      if (useHist) {
        var m = vec2f(0.0);
        var hn = 0.0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            let t = clampPix(q + vec2i(dx, dy));
            if (shUnpack(textureLoad(accumPrev${i}, t, 0)).c.z >= 4.0) { m += textureLoad(momentsPrev${i}, t, 0).rg; hn += 1.0; }
          }
        }
        if (hn > 0.0) {
          m /= hn;
          lim = max(lim, m.x + ${k[i]!.toFixed(6)} * sqrt(max(m.y - m.x * m.x, 0.0)));
        }
      }
      if (l > lim) {   // as in despikePass: no second look for a sample under the first limit
        var s1 = 0.0;
        var s2 = 0.0;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            if (dx == 0 && dy == 0) { continue; }
            let v = lumOk(shLum(loadCur${i}(clampPix(p + vec2i(dx, dy)), vC, g.rough), dC));
            s1 += v;
            s2 += v * v;
          }
        }
        s1 /= 24.0;
        lim = max(lim, s1 + ${k[i]!.toFixed(6)} * sqrt(max(s2 / 24.0 - s1 * s1, 0.0)));
      }
      lim = max(lim, l / ${DESPIKE_MAX_CUT.toFixed(1)});
      let sc = select(1.0, lim / l, l > lim);
      textureStore(dst${i}, p, shPack(SH(cur.y * sc, vec4f(cur.c.xy * sc, 0.0, 0.0))));
    }
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}

// ---- variance estimation --------------------------------------------------------

export function variancePassSh(kinds: SignalKind[], p64 = false, x?: ShVariant): PassDef {
  const b = baseBindings(kinds);
  const anyDetail = !!x?.detail?.some(Boolean);
  const pk = anyDetail && !p64;   // detail normal packed into the ping-pong (OCT8_WGSL)
  if (anyDetail) b.add('detailN', 'texture_2d<f32>', 'f');
  const vStore = (e: string) => (pk ? `withOct(${pingStore(p64, e)}, octEnc8(ndC))` : pingStore(p64, e));
  kinds.forEach((_, i) => {
    b.add(`accumCur${i}`, 'texture_2d<u32>', 'i');
    b.add(`momentsCur${i}`, 'texture_2d<f32>', 'f');
    b.add(`outPing${i}`, `texture_storage_2d<${pingFmt(p64)}, write>`, pingFmt(p64));
  });
  const I = kinds.map((_, i) => i);
  const code = /* wgsl */ `
${headerShX(b, x)}
${p64 ? SH_PACK64_WGSL : ''}${pk ? OCT8_WGSL : ''}
${kinds.map((k, i) => weightsWgsl(k, i)).join('\n')}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoCenter(p);
  if (g.z <= 0.0) {
    ${I.map((i) => `textureStore(outPing${i}, p, vec4u(0u));`).join(' ')}
    return;
  }${anyDetail ? `
  ${DETAIL_C}` : ''}
  ${I.map((i) => /* wgsl */ `
  setCenter${i}(g);
  let a${i} = shUnpack(textureLoad(accumCur${i}, p, 0));
  let n${i} = a${i}.c.z;
  let m${i} = textureLoad(momentsCur${i}, p, 0).rg;
  var varT${i} = max(0.0, m${i}.y - m${i}.x * m${i}.x);
  if ((P${i}.flags & P_VAR_OF_MEAN) != 0u) { varT${i} *= max(P${i}.alpha / (2.0 - P${i}.alpha), 1.0 / max(n${i}, 1.0)); }
  let t${i} = clamp((n${i} - 1.0) / max(P${i}.rampFrames - 1.0, 1e-3), 0.0, 1.0);
  let rad${i} = min(select(select(2, 3, n${i} < 2.0), 0, t${i} >= 1.0), P${i}.varRadius);
  var sy${i} = a${i}.y;
  var sc${i} = a${i}.c.xy;
  var sm${i} = m${i};
  var sw${i} = 1.0;`).join('')}
  let r = max(${I.map((i) => `rad${i}`).join(', ')}${kinds.length === 1 ? ', 0' : ''});
  for (var dy = -r; dy <= r; dy++) {
    for (var dx = -r; dx <= r; dx++) {
      if (dx == 0 && dy == 0) { continue; }
      let q = p + vec2i(dx, dy);
      if (!inside(q)) { continue; }
      let gq = geoTap(geoCur, q);
      if (gq.z <= 0.0) { continue; }
      let off = vec2f(f32(dx), f32(dy));
      let ring = max(abs(dx), abs(dy));${anyDetail ? `
      ${DETAIL_Q}` : ''}
      ${I.map((i) => /* wgsl */ `
      if (ring <= rad${i}) {
        let w = wGeo${i}(g, gq, off)${detailW(x, i)};
        let s = shUnpack(textureLoad(accumCur${i}, q, 0));
        sy${i} += s.y * w;
        sc${i} += s.c.xy * w;
        sm${i} += textureLoad(momentsCur${i}, q, 0).rg * w;
        sw${i} += w;
      }`).join('')}
    }
  }
  ${I.map((i) => /* wgsl */ `
  {
    if (t${i} >= 1.0) {
      textureStore(outPing${i}, p, ${vStore(`SH(a${i}.y, vec4f(a${i}.c.xy, sqrt(varT${i}), 0.0))`)});
    } else {
      let m = sm${i} / sw${i};
      let varS = (1.0 + P${i}.varBoost * max(0.0, 1.0 - n${i} / P${i}.rampFrames)) * max(0.0, m.y - m.x * m.x);
      textureStore(outPing${i}, p, ${vStore(`SH(mix(sy${i} / sw${i}, a${i}.y, t${i}),
        vec4f(mix(sc${i} / sw${i}, a${i}.c.xy, t${i}), sqrt(mix(varS, varT${i}, t${i})), 0.0))`)});
    }
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}

// ---- a-trous ----------------------------------------------------------------------

/**
 * SH a-trous. Non-last iterations write (payload, sigma). The last writes per signal
 * either the resolve-ready output payload (M7-8, rgba32uint) or, with resolve 'fused',
 * the rgb resolved at the detail normal (M7-9, rgba16float; remodulated if asked).
 */
export function atrousPassSh(kinds: SignalKind[], v: AtrousVariant, resolve: ShResolve[], p64 = false, xv?: ShVariant): PassDef {
  const b = baseBindings(kinds);
  b.uniform('I', 'Iter');
  const fused = v.last && resolve.some((r) => r === 'fused');
  const anyDetail = !!xv?.detail?.some(Boolean);
  const pk = anyDetail && !p64;   // detail normal carried in the ping-pong (OCT8_WGSL)
  if (fused || (anyDetail && !pk)) b.add('detailN', 'texture_2d<f32>', 'f');
  kinds.forEach((_, i) => {
    b.add(`src${i}`, 'texture_2d<u32>', 'i');
    if (xv?.youngN?.[i]) b.add(`accumCur${i}`, 'texture_2d<u32>', 'i');
    const outRgb = v.last && resolve[i] === 'fused';
    if (outRgb) b.add(`demod${i}`, 'texture_2d<f32>', 'f');
    const fmt: GPUTextureFormat = outRgb ? 'rgba16float' : v.last ? 'rgba32uint' : pingFmt(p64);
    b.add(`dst${i}`, `texture_storage_2d<${fmt}, write>`, fmt);
  });
  const I = kinds.map((_, i) => i);
  const inner: [number, number][] = [];
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) inner.push([x, y]);
  const outer: [number, number][] = [];
  if (!v.box) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.abs(x) > 1 || Math.abs(y) > 1) outer.push([x, y]);
  const h = (x: number, y: number) => (v.box ? 1 : B3[x + 2] * B3[y + 2]);
  // y, c: payload (vec4f, vec2f); sd: standard deviation
  const store = (i: number, y: string, c: string, sd: string) => {
    if (!v.last) return `textureStore(dst${i}, p, ${pk ? `withOct(${pingStore(p64, `SH(${y}, vec4f(${c}, ${sd}, 0.0))`)}, ndOct)` : pingStore(p64, `SH(${y}, vec4f(${c}, ${sd}, 0.0))`)});`;
    if (resolve[i] === 'fused') {
      const resolveCall = kinds[i] === 'diffuse'
        ? `shResolveDiffuse(op, nDet, P${i}.shSharpen, g.n)`
        : `shResolveSpecular(op, nDet, g.n, vC, g.rough, P${i}.shLightSharp, P${i}.shRhoMax, P${i}.shFadeR)`;
      return /* wgsl */ `{
      let op = shOutputPayload(SH(${y}, vec4f(${c}, 0.0, 0.0)), ev${i}, P${i}.shGuard);
      let ndr = textureLoad(detailN, p, 0).xyz;
      let nDet = ndr / max(length(ndr), 1e-6);
      let rgb = ${resolveCall};
      textureStore(dst${i}, p, vec4f(rgb * select(vec3f(1.0), textureLoad(demod${i}, p, 0).rgb, (P${i}.flags & P_REMODULATE) != 0u), 1.0));
    }`;
    }
    return `textureStore(dst${i}, p, shPack(shOutputPayload(SH(${y}, vec4f(${c}, 0.0, 0.0)), ev${i}, P${i}.shGuard)));`;
  };
  // ndqOf: the statement defining the tap's detail normal ndq (packed: from signal 0's raw texel)
  const tap = (x: number, y: number, sample: (i: number) => string, ndqOf = DETAIL_Q) => /* wgsl */ `
  {
    let off = vec2i(${x}, ${y}) * I.stride;
    let q = p + off;
    if (inside(q)) {
      let gq = geoTap(geoCur, q);
      if (gq.z > 0.0) {${anyDetail ? `
        ${ndqOf}` : ''}
        ${I.map((i) => /* wgsl */ `{
          let s = ${sample(i)};
          let w = ${f32s(h(x, y))} * wGeo${i}(g, gq, vec2f(off))${detailW(xv, i, 'I.stride')} * max(exp(-abs(shLum(s, ev${i}) - lc${i}) / lumDenom${i}), P${i}.lumFloor);
          sumY${i} += s.y * w;
          sumC${i} += s.c.xy * w;
          sumV${i} += s.c.z * s.c.z * w * w;
          sumW${i} += w;
        }`).join('\n        ')}
      }
    }
  }`;
  const code = /* wgsl */ `
${headerShX(b, xv)}
${p64 ? SH_PACK64_WGSL : ''}${pk ? OCT8_WGSL : ''}
${v.last ? SH_RESOLVE_CORE_WGSL : ''}
struct Iter { stride: i32, iteration: i32, pad0: i32, pad1: i32 }
${kinds.map((k, i) => weightsWgsl(k, i, !!xv?.youngN?.[i]) + shDirWgsl(k, i)).join('\n')}
${hasSpec(kinds) ? VIEW_DIR_WGSL : ''}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (!inside(p)) { return; }
  let g = geoCenter(p);
  ${I.map((i) => `let c${i} = ${pingLoad(p64, `src${i}`, 'p')};`).join('\n  ')}
  if (g.z <= 0.0) {
    ${I.map((i) => (v.last
      ? (resolve[i] === 'fused' ? `textureStore(dst${i}, p, vec4f(0.0, 0.0, 0.0, 1.0));` : `textureStore(dst${i}, p, vec4u(0u));`)
      : `textureStore(dst${i}, p, ${pingStore(p64, `c${i}`)});`)).join('\n    ')}
    return;
  }
  let vC = ${hasSpec(kinds) ? 'viewDirAt(p, g.z)' : 'vec3f(0.0, 0.0, 1.0)'};${pk ? `
  let ndOct = textureLoad(src0, p, 0).w >> 16u;
  let ndC = octDec8(ndOct);` : anyDetail ? `
  ${DETAIL_C}` : ''}
  ${I.map((i) => /* wgsl */ `
  setCenter${i}(g);${xv?.youngN?.[i] ? `
  let tY${i} = clamp((shUnpack(textureLoad(accumCur${i}, p, 0)).c.z - 1.0) / max(P${i}.rampFrames - 1.0, 1e-3), 0.0, 1.0);
  sigmaNEff${i} = exp2(mix(log2(max(P${i}.shPad, 1e-3)), log2(P${i}.sigmaN), tY${i}));` : ''}
  ${inner.map(([x, y], k) => (x === 0 && y === 0 ? `let s${i}_${k} = c${i};`
    : pk && i === 0 ? `let r0_${k} = textureLoad(src0, clampPix(p + vec2i(${x}, ${y}) * I.stride), 0);\n  let s0_${k} = shUnpack(r0_${k});`
      : `let s${i}_${k} = ${pingLoad(p64, `src${i}`, `clampPix(p + vec2i(${x}, ${y}) * I.stride)`)};`)).join('\n  ')}
  let gVar${i} = (${inner.map(([x, y], k) => `${(2 - Math.abs(x)) * (2 - Math.abs(y))}.0 * s${i}_${k}.c.z * s${i}_${k}.c.z`).join(' + ')}) / 16.0;
  let ev${i} = shDir${i}(g.n, vC, g.rough);
  let lc${i} = shLum(c${i}, ev${i});
  let lumDenom${i} = P${i}.sigmaL * sqrt(max(gVar${i}, 0.0)) + 1e-10;
  let hc${i} = ${f32s(h(0, 0))};
  var sumY${i} = c${i}.y * hc${i};
  var sumC${i} = c${i}.c.xy * hc${i};
  var sumV${i} = c${i}.c.z * c${i}.c.z * hc${i} * hc${i};
  var sumW${i} = hc${i};`).join('')}
  ${inner.map(([x, y], k) => (x === 0 && y === 0 ? '' : tap(x, y, (i) => `s${i}_${k}`, pk ? `let ndq = octDec8(r0_${k}.w >> 16u);` : DETAIL_Q))).join('')}
  ${outer.map(([x, y]) => tap(x, y, (i) => (pk && i === 0 ? 'shUnpack(r0q)' : pingLoad(p64, `src${i}`, 'q')),
    pk ? 'let r0q = textureLoad(src0, q, 0);\n        let ndq = octDec8(r0q.w >> 16u);' : DETAIL_Q)).join('')}
  ${I.map((i) => /* wgsl */ `
  {
    let outY = sumY${i} / sumW${i};
    let outC = sumC${i} / sumW${i};
    let outS = sqrt(sumV${i}) / sumW${i};
    ${store(i, 'outY', 'outC', 'outS')}
  }`).join('')}
}
`;
  return { code, entries: b.entries };
}
