// f16Rounding 'nearest' (src/f16.ts): the WGSL helper rounds in integer arithmetic on the f32 bits, because `pack2x16float`
// truncates on Chrome / D3D12 (pmndrs/pathtracer#27). Its TypeScript twin `roundHalf` (the same integer steps) must equal
// IEEE round-to-nearest-even f32 -> f16 (`Math.f16round` of the f32 value) everywhere: every f16 value, both sides of every
// rounding boundary in both ranges (normal and subnormal), the overflow boundary, two whole f32 binades and random bits.
// The FFX package carries a copy of the module (the packages do not depend on each other): it must stay the same text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RN16_WGSL, roundHalf, roundF16Stores } from '../src/f16';
import { RN16_WGSL as FFX_RN16_WGSL, roundHalf as ffxRoundHalf } from '../../denoiser-ffx/src/f16';

const f = new Float32Array(1);
const u = new Uint32Array(f.buffer);
const fromBits = (b: number) => { u[0] = b >>> 0; return f[0]; };
const toBits = (x: number) => { f[0] = x; return u[0]; };

/**
 * f16 nearest to the double x, ties to even, in exact double arithmetic: the f16 grid step at x is a power of two, so
 * x / step is exact and only the integer rounding is left. Used where `Math.f16round` is missing (Node < 24, CI runs 20).
 */
function f16roundExact(x: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  const a = Math.abs(x);
  if (a >= 65520) return Math.sign(x) * Infinity;   // 65504 + half a step rounds to infinity
  const e = Math.max(Math.floor(Math.log2(a)), -14);
  let step = 2 ** (e - 10);
  if (a / step >= 2048) step *= 2;                    // log2 rounding at a binade edge
  if (a / step < 1024 && e > -14) step /= 2;
  const q = a / step, r = Math.floor(q), d = q - r;
  const n = d > 0.5 || (d === 0.5 && r % 2 === 1) ? r + 1 : r;
  const y = n * step;
  return x < 0 ? -y : y === 0 && x < 0 ? -0 : y;
}
const f16round: (x: number) => number = (Math as unknown as { f16round?: (x: number) => number }).f16round ?? f16roundExact;

/** Reference: f16 nearest to the f32 x, ties to even (rounding the double, which is exactly x). */
const reference = (x: number) => f16round(Math.fround(x));

test('the exact-arithmetic reference equals Math.f16round where the runtime has it', () => {
  const native = (Math as unknown as { f16round?: (x: number) => number }).f16round;
  if (!native) return;
  for (let i = 0; i < 1 << 20; i++) {
    const x = fromBits(Math.floor(Math.random() * 2 ** 32));
    const a: number = native(x), b: number = f16roundExact(x);
    if (!(Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)))) assert.fail(`${x}: native ${a}, exact ${b}`);
  }
});

/** Compares as bit patterns of the f32 result (so +0 / -0 and NaN are checked too). */
function check(bits: number, rh = roundHalf) {
  const x = fromBits(bits);
  const want = reference(x);
  const got = rh(x);
  if (Number.isNaN(want)) { assert.ok(Number.isNaN(got), `NaN for ${bits.toString(16)}`); return; }
  if (toBits(got) !== toBits(want)) assert.fail(`0x${(bits >>> 0).toString(16)} (${x}): got ${got}, want ${want}`);
}

/** f32 bits of the f16 value with bit pattern h (finite h only). */
const halfBits = (h: number) => {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  return toBits(s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24));
};

test('roundHalf: every finite f16 value comes back unchanged', () => {
  for (let h = 0; h < 0x10000; h++) {
    if (((h >> 10) & 0x1f) === 0x1f) continue;
    const b = halfBits(h);
    check(b);
    assert.equal(toBits(roundHalf(fromBits(b))), b);
  }
});

test('roundHalf: +-64 f32 ulps around every midpoint between neighbouring f16 values (ties to even)', () => {
  for (let h = 0; h < 0x7bff; h++) {              // positive finite f16 values and their successor
    const lo = fromBits(halfBits(h));
    const hi = fromBits(halfBits(h + 1));
    const mid = toBits((lo + hi) / 2);           // exact in f32 (one more significant bit than f16)
    for (let d = -64; d <= 64; d++) { check(mid + d); check((mid + d) | 0x80000000); }
  }
});

test('roundHalf: overflow boundary (65504 is the largest f16, 65520 rounds to infinity)', () => {
  assert.equal(roundHalf(65504), 65504);
  assert.equal(roundHalf(65519.99), 65504);
  assert.equal(roundHalf(65520), Infinity);
  assert.equal(roundHalf(-65520), -Infinity);
  assert.equal(roundHalf(1e30), Infinity);
  const b = toBits(65520);
  for (let d = -4096; d <= 4096; d++) { check(b + d); check((b + d) | 0x80000000); }
});

test('roundHalf: NaN, infinities, zeros, f32 subnormals and the bottom of the f16 subnormal range', () => {
  assert.ok(Number.isNaN(roundHalf(NaN)));
  assert.equal(roundHalf(Infinity), Infinity);
  assert.equal(roundHalf(-Infinity), -Infinity);
  assert.equal(toBits(roundHalf(0)), 0);
  assert.equal(toBits(roundHalf(-0)), 0x80000000);
  assert.equal(roundHalf(2 ** -25), 0);                    // tie between 0 and 2^-24: to 0 (even)
  assert.equal(roundHalf(Math.fround(2 ** -25 * (1 + 2 ** -23))), 2 ** -24);
  assert.equal(roundHalf(3 * 2 ** -25), 2 * 2 ** -24);    // tie between 1 and 2 steps: to 2 (even)
  assert.equal(roundHalf(2 ** -14 - 2 ** -26), 2 ** -14); // rounds up into the normal range
  for (let b = 0; b < 0x800000; b += 997) { check(b); check(b | 0x80000000); }
  for (let e = 95; e <= 114; e++) for (let m = 0; m < 0x800000; m += 101) { check((e << 23) | m); check(((e << 23) | m) | 0x80000000); }
});

test('roundHalf: every f32 in [1, 2) and in [2^-20, 2^-19) (f16 subnormal range)', () => {
  for (const e of [127, 107]) for (let m = 0; m < 0x800000; m++) check((e << 23) | m);
});

test('roundHalf: 2^22 random f32 bit patterns', () => {
  let s = 0x9e3779b9;
  for (let i = 0; i < 1 << 22; i++) {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    check(s);
  }
});

test('the FFX copy has the same helper text and twin', () => {
  assert.equal(FFX_RN16_WGSL, RN16_WGSL);
  let s = 12345;
  for (let i = 0; i < 1 << 18; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; check(s, ffxRoundHalf); }
});

test('the helper does not use pack2x16float, and the rewrite still wraps every f16 store', () => {
  assert.doesNotMatch(RN16_WGSL, /pack2x16float/);
  const code = `@group(0) @binding(0) var o: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var k: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  textureStore(o, vec2i(id.xy), vec4f(f32(id.x), 0.0, 0.0, 1.0));
  textureStore(k, vec2i(id.xy), vec4f(1.0));
}`;
  const out = roundF16Stores(code);
  assert.match(out, /textureStore\(o, vec2i\(id\.xy\), rn16_4\(vec4f\(f32\(id\.x\), 0\.0, 0\.0, 1\.0\)\)\)/);
  assert.match(out, /textureStore\(k, vec2i\(id\.xy\), vec4f\(1\.0\)\)/);
  assert.ok(out.endsWith(RN16_WGSL));
});
