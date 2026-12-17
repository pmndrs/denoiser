// f16 store rounding for the FFX ports (option `f16Rounding`; the same rewrite as denoiser-realtime's src/f16.ts, copied because the
// packages do not depend on each other).
//
// WebGPU leaves the rounding of a float written to an f16 storage texture (rgba16float) to the implementation. Chrome on Metal (M5 Pro, Chrome 159)
// truncates toward zero, SwiftShader rounds to nearest; Chrome on D3D12 (RTX 3060, Intel UHD) truncates both the store and `pack2x16float`
// (pmndrs/pathtracer#27), which is why the rounding below is integer arithmetic. A history that is re-stored every frame (the reflection
// denoiser's radiance history, the shadow denoiser's moments) then loses about half an f16 ulp per store, and an exponential history of weight alpha
// carries roughly that loss / alpha as a steady bias (alpha 1/16: -0.5 %). AMD's own implementation runs on hardware that rounds to nearest, so
// 'nearest' is the FFX behaviour; 'store' is kept to reproduce the old output.
//
// 'nearest' rewrites every textureStore into an f16 storage texture to store rn16_4(v) (the nearest f16 value, ties to even, computed on the f32
// bits): an exactly representable value can't round again, whatever the platform does, so on a platform that already rounds the output is
// bit-identical.

const F16_FORMATS = ['rgba16float', 'rg16float', 'r16float'];

/**
 * WGSL helper appended to rewritten passes (values clamped to the finite f16 range first, as before).
 *
 * `rn16f` rounds an f32 to the nearest f16 value (ties to even) in integer arithmetic on the f32 bits; it does not use
 * `pack2x16float`, whose rounding is platform-defined too: it rounds to nearest on Metal and SwiftShader but truncates
 * toward zero on Chrome / D3D12 (NVIDIA and Intel, pmndrs/pathtracer#27), so the old unpack(pack(v)) form rounded on
 * Metal and did nothing on Windows. For finite inputs both forms are IEEE round-to-nearest-even f32 -> f16, so where
 * pack already rounded (Metal, SwiftShader) the stored values are the same as before.
 *  - |x| >= 2^-14 (f16 normal): add 0xfff + the lowest kept mantissa bit, clear the 13 dropped bits (a carry into the
 *    exponent is the correct result); a result past the largest f16 (65504, rounding boundary 65520) is infinity.
 *  - |x| < 2^-14 (f16 subnormal, steps of 2^-24): the 24-bit significand shifted right by 126 - exponent, ties to even;
 *    below 2^-25 the result is +-0.
 *  - NaN and infinity come back unchanged.
 * `roundHalf` below is its TypeScript twin (test/f16-rounding.test.ts).
 */
export const RN16_WGSL = /* wgsl */ `
fn rn16f(x: f32) -> f32 {
  let b = bitcast<u32>(x);
  let s = b & 0x80000000u;
  let a = b & 0x7fffffffu;
  if (a >= 0x7f800000u) { return x; }
  if (a >= 0x38800000u) {
    let r = (a + 0xfffu + ((a >> 13u) & 1u)) & 0xffffe000u;
    if (r >= 0x47800000u) { return bitcast<f32>(s | 0x7f800000u); }
    return bitcast<f32>(s | r);
  }
  let e = a >> 23u;
  if (e < 102u) { return bitcast<f32>(s); }
  let m = (a & 0x7fffffu) | 0x800000u;
  let sh = 126u - e;
  let hw = 1u << (sh - 1u);
  let lo = m & ((hw << 1u) - 1u);
  var q = m >> sh;
  if (lo > hw || (lo == hw && (q & 1u) == 1u)) { q = q + 1u; }
  return bitcast<f32>(s | bitcast<u32>(ldexp(f32(q), -24)));
}
fn rn16_4(v: vec4f) -> vec4f {
  let c = clamp(v, vec4f(-65504.0), vec4f(65504.0));
  return vec4f(rn16f(c.x), rn16f(c.y), rn16f(c.z), rn16f(c.w));
}
`;

const rnF = new Float32Array(1);
const rnU = new Uint32Array(rnF.buffer);

/** TypeScript twin of the WGSL `rn16f` (same integer steps): the f16 value nearest to Math.fround(x), ties to even. */
export function roundHalf(x: number): number {
  rnF[0] = x;
  const b = rnU[0];
  const s = (b & 0x80000000) >>> 0;
  const a = (b & 0x7fffffff) >>> 0;
  if (a >= 0x7f800000) return rnF[0];
  if (a >= 0x38800000) {
    const r = ((a + 0xfff + ((a >>> 13) & 1)) & 0xffffe000) >>> 0;
    rnU[0] = (r >= 0x47800000 ? s | 0x7f800000 : s | r) >>> 0;
    return rnF[0];
  }
  const e = a >>> 23;
  if (e < 102) { rnU[0] = s; return rnF[0]; }
  const m = (a & 0x7fffff) | 0x800000;
  const sh = 126 - e;
  const hw = 1 << (sh - 1);
  const lo = m & ((hw << 1) - 1);
  let q = m >>> sh;
  if (lo > hw || (lo === hw && (q & 1) === 1)) q += 1;
  rnF[0] = q * 2 ** -24;
  rnU[0] = (s | rnU[0]) >>> 0;
  return rnF[0];
}

/** Index of the parenthesis closing the one opened just before `from` (skips nested () / []). */
function closeParen(code: string, from: number): number {
  let depth = 1;
  for (let i = from; i < code.length; i++) {
    const c = code[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** Top-level comma positions inside code[a, b). */
function topCommas(code: string, a: number, b: number): number[] {
  const out: number[] = [];
  let depth = 0;
  for (let i = a; i < b; i++) {
    const c = code[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) out.push(i);
  }
  return out;
}

/** Names of the f16 storage textures a WGSL module declares. */
export function f16StorageNames(code: string): string[] {
  const re = new RegExp(`var\\s+(\\w+)\\s*:\\s*texture_storage_2d<\\s*(${F16_FORMATS.join('|')})\\s*,`, 'g');
  return [...code.matchAll(re)].map((m) => m[1]);
}

/**
 * Rewrites every `textureStore(t, coord, value)` with t an f16 storage texture into
 * `textureStore(t, coord, rn16_4(value))` and appends the helper. Code without f16 storage
 * textures comes back unchanged.
 */
export function roundF16Stores(code: string): string {
  const names = new Set(f16StorageNames(code));
  if (!names.size) return code;
  const re = /textureStore\s*\(\s*(\w+)\s*,/g;
  let out = '';
  let last = 0;
  let n = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    if (!names.has(m[1])) continue;
    const open = code.indexOf('(', m.index);
    const close = closeParen(code, open + 1);
    if (close < 0) throw new Error(`roundF16Stores: unbalanced textureStore(${m[1]}, ...)`);
    const commas = topCommas(code, open + 1, close);
    if (commas.length !== 2) throw new Error(`roundF16Stores: textureStore(${m[1]}, ...) with ${commas.length + 1} arguments`);
    const value = code.slice(commas[1] + 1, close);
    out += code.slice(last, commas[1] + 1) + ` rn16_4(${value.trim()})`;
    last = close;
    re.lastIndex = close;
    n++;
  }
  if (!n) return code;
  return out + code.slice(last) + RN16_WGSL;
}

export type F16Rounding = 'store' | 'nearest';

/** The pass code for a rounding mode ('store' = unchanged). */
export const withF16Rounding = (code: string, mode: F16Rounding | undefined) => (mode === 'nearest' ? roundF16Stores(code) : code);
