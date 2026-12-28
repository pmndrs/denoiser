// The 3x3 convolutions as Winograd F(2x2, 3x3) in exact arithmetic: 16 products per 2x2 output pixels
// and channel pair instead of 36. For GPUs whose FP32 units are the limit (Apple).
//
// Per axis, with d the four input and g the three weight values (y are the two outputs):
//   m0 = (d0 - d2) g0            m1 = (d1 + d2)(g0 + g1 + g2)
//   m3 = (d1 - d3) g2            m2 = (d2 - d1)(g0 - g1 + g2)
//   2 y0 = 2 m0 + m1 + m2        2 y1 = m1 - m2 - 2 m3
// The textbook halves the weights of m1 and m2; here they stay whole and the output is halved, so
// everything is an integer: u8 inputs give |d| <= 1020 in 2D, s8 weights |g| <= 1152. The 16 sums over
// the input channels are FP32 (exact below 2^24, which `winogradSplits` checks for every order of
// summation, and splits where needed), the way back is i32, and the division by 4 has no remainder.
//
// A workgroup owns `tx` x `ty` tiles of 2x2 output pixels and og * oc4 groups of four output channels.
// Staged values and weights are integers below 2^11, so half floats hold them exactly: half the memory
// traffic, and the sums stay FP32.
// For each input word it stages the pixels, transforms them, and then every thread multiplies one of
// the 16 positions of `tt` tiles with the weights of `oc4` output groups.
import { HALF, HEADER } from './shaders';
import { toHalf } from './tile';

export interface WinogradSpec {
    cin: number;
    /** output channels, a multiple of 4 * og * oc4 */
    cout: number;
    /** tiles of 2x2 output pixels per workgroup */
    tx: number;
    ty: number;
    /** tiles per thread, a divisor of tx * ty */
    tt: number;
    /** thread groups along the output channels, and groups of four output channels per thread */
    og: number;
    oc4: number;
    /** input words staged at a time */
    kb: number;
    /** parts of the input channels summed apart to stay exact */
    splits: number;
}

export const winogradThreads = (s: WinogradSpec): number => (16 * s.og * s.tx * s.ty) / s.tt;

export const winogradDispatch = (s: WinogradSpec, w: number, h: number): [number, number, number] => [
    Math.ceil(w / (2 * s.tx)),
    Math.ceil(h / (2 * s.ty)),
    s.cout / (4 * s.og * s.oc4),
];

const G = [[1, 0, 0], [1, 1, 1], [1, -1, 1], [0, 0, 1]];
const B = [[1, 0, -1, 0], [0, 1, 1, 0], [0, -1, 1, 0], [0, 1, 0, -1]];

/** The weights [O][I][3][3] in the Winograd domain, [O][I][16]. */
function transform(w: Int8Array, O: number, I: number): Int16Array {
    const out = new Int16Array(O * I * 16);
    for (let n = 0; n < O * I; n++)
        for (let a = 0; a < 4; a++)
            for (let b = 0; b < 4; b++) {
                let v = 0;
                for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) v += G[a][y] * G[b][x] * w[n * 9 + y * 3 + x];
                out[n * 16 + a * 4 + b] = v;
            }
    return out;
}

/**
 * Into how many equal parts of the input words the sums must be split so that no partial sum, in
 * any order and for any u8 input, leaves the integers FP32 represents. 0: too many.
 */
export function winogradSplits(w: Int8Array, O: number, I: number): number {
    const g = transform(w, O, I);
    const CW = I / 4;
    const range = [...Array(16).keys()].map((p) => {
        let hi = 0;
        let lo = 0;
        for (const y of B[p >> 2]) for (const x of B[p & 3]) {
            hi += 255 * Math.max(y * x, 0);
            lo += 255 * Math.min(y * x, 0);
        }
        return [lo, hi];
    });
    for (const splits of [1, 2, 4]) {
        const words = Math.ceil(CW / splits);
        let ok = true;
        for (let o = 0; ok && o < O; o++)
            for (let k = 0; ok && k < CW; k += words)
                for (let p = 0; p < 16; p++) {
                    let hi = 0;
                    let lo = 0;
                    for (let i = 4 * k; i < Math.min(I, 4 * (k + words)); i++) {
                        const v = g[(o * I + i) * 16 + p];
                        hi += v * range[p][v > 0 ? 1 : 0];
                        lo += v * range[p][v > 0 ? 0 : 1];
                    }
                    if (Math.max(hi, -lo) >= 2 ** 24) ok = false;
                }
        if (ok) return splits;
    }
    return 0;
}

/** A half float 4x4 per (output group of 4, position, input word): column = input channel, row = output channel. */
export function packWinogradWeights(w: Int8Array, O: number, I: number, cout: number): Uint32Array {
    const g = transform(w, O, I);
    const CW = I / 4;
    const out = new Float32Array((cout / 4) * CW * 256);
    for (let o = 0; o < O; o++)
        for (let i = 0; i < I; i++)
            for (let p = 0; p < 16; p++) out[((((o >> 2) * 16 + p) * CW + (i >> 2)) * 4 + (i & 3)) * 4 + (o & 3)] = g[(o * I + i) * 16 + p];
    return toHalf(out);
}

/**
 * 3x3 convolution, u8 in and out, the same result as `tileConvShader`. u.dims = (W, H).
 * Dispatch `winogradDispatch`.
 */
export function winogradShader(s: WinogradSpec): string {
    const { tx, ty, tt, og, oc4, kb, splits } = s;
    const CW = s.cin / 4;
    const COW = s.cout / 4;
    const tiles = tx * ty;
    if (s.cin % 4 || s.cout % 4 || COW % (og * oc4) || tiles % tt) throw new Error('winogradShader: bad shape');
    const threads = winogradThreads(s);
    const rw = 2 * tx + 2;
    const rn = rw * (2 * ty + 2);
    const dn = 16 * tiles;
    const tg = tiles / tt; // thread groups along the tiles
    const T = [...Array(tt).keys()];
    const O = [...Array(oc4).keys()];
    // threads that write: one output pixel and output group each per round
    const units = tg * og * 4;
    const words = Math.ceil(CW / splits);
    const KB = [...Array(kb).keys()];
    if (CW % kb || words % kb) throw new Error('winogradShader: bad input block');
    const px = (at: string, b: number) => `unpackHalf(raw[at + ${at} + ${b * rn}u])`;
    const mulAdd = KB.map(
        (b) => `{ ${O.map((o) => `let w${o} = half4x4(wt[wb${o} + k + ${b}u]);`).join(' ')}
      ${T.map((t) => `{ let x = unpackHalf(d[(tg0 + ${t}u) * 16u + pos${b ? ` + ${b * dn}u` : ''}]); ${O.map((o) => `a${t}_${o} += w${o} * x;`).join(' ')} }`).join('\n      ')} }`,
    ).join('\n    ');
    const each = (f: (t: number, o: number) => string) => T.flatMap((t) => O.map((o) => f(t, o))).join(' ');
    return (
        HEADER +
        HALF +
        /* wgsl */ `
fn packHalf(v: vec4<f32>) -> vec2<u32> { return vec2<u32>(pack2x16float(v.xy), pack2x16float(v.zw)); }
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<Half4x4>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
var<workgroup> raw: array<vec2<u32>, ${rn * kb}>;
var<workgroup> d: array<vec2<u32>, ${dn * kb}>;
var<workgroup> m: array<vec4<i32>, ${16 * tg * og}>;

// the two rows (or columns) a position combines, and the sign of the second
fn first(p: u32) -> u32 { return select(select(1u, 2u, p == 2u), 0u, p == 0u); }
fn second(p: u32) -> u32 { return select(select(2u, 1u, p == 2u), 3u, p == 3u); }
fn sign2(p: u32) -> f32 { return select(-1.0, 1.0, p == 1u); }

@compute @workgroup_size(${threads}, 1, 1)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let ty0 = wg.y * ${2 * ty}u; let tx0 = wg.x * ${2 * tx}u;
  let pos = li & 15u;
  let ogi = (li >> 4u) % ${og}u;
  let tgi = (li >> 4u) / ${og}u;
  let tg0 = tgi * ${tt}u;
  let out0 = (wg.z * ${og}u + ogi) * ${oc4}u;
  ${O.map((o) => `let wb${o} = ((out0 + ${o}u) * 16u + pos) * ${CW}u;`).join('\n  ')}
  ${each((t, o) => `var a${t}_${o} = vec4<f32>(0.0);`)}
  ${splits > 1 ? each((t, o) => `var i${t}_${o} = vec4<i32>(0);`) : ''}
  // the four staged pixels this thread's position combines, relative to the tile's corner
  let r0 = first(pos >> 2u) * ${rw}u; let r1 = second(pos >> 2u) * ${rw}u;
  let c0 = first(pos & 3u); let c1 = second(pos & 3u);
  let sa = sign2(pos >> 2u); let sb = sign2(pos & 3u);
  for (var k = 0u; k < ${CW}u; k += ${kb}u) {
    for (var i = li; i < ${rn}u; i += ${threads}u) {
      let gy = ty0 + i / ${rw}u; let gx = tx0 + i % ${rw}u;
      let inside = gy < H + 2u && gx < W2; let at = (gy * W2 + gx) * ${CW}u + k;
      ${KB.map((b) => `raw[i + ${b * rn}u] = packHalf(select(vec4<f32>(0.0), vec4<f32>(unpackU8(src[at + ${b}u])), inside));`).join('\n      ')}
    }
    workgroupBarrier();
    for (var i = li; i < ${dn}u; i += ${threads}u) {
      let q = i >> 4u;
      let at = (q / ${tx}u) * ${2 * rw}u + (q % ${tx}u) * 2u;
      ${KB.map((b) => `d[i + ${b * dn}u] = packHalf((${px('r0 + c0', b)} + sb * ${px('r0 + c1', b)}) + sa * (${px('r1 + c0', b)} + sb * ${px('r1 + c1', b)}));`).join('\n      ')}
    }
    workgroupBarrier();
    ${mulAdd}
    ${splits > 1 ? `if (k % ${words}u == ${words - kb}u) { ${each((t, o) => `i${t}_${o} += vec4<i32>(a${t}_${o}); a${t}_${o} = vec4<f32>(0.0);`)} }` : ''}
    workgroupBarrier();
  }
  ${T.flatMap((t) =>
      O.map(
          (o) => `
  m[li] = ${splits > 1 ? `i${t}_${o} + ` : ''}vec4<i32>(a${t}_${o});
  workgroupBarrier();
  if (li < ${units}u) {
    let j = (li >> 2u) * 16u; // the 16 positions of one tile and output group
    let uo = (li >> 2u) % ${og}u; let tile = ((li >> 2u) / ${og}u) * ${tt}u + ${t}u;
    let py = (li >> 1u) & 1u; let px = li & 1u;
    let x = tx0 + (tile % ${tx}u) * 2u + px; let y = ty0 + (tile / ${tx}u) * 2u + py;
    if (x < W && y < H) {
      var c: array<vec4<i32>, 4>;
      for (var a = 0u; a < 4u; a++) {
        let e = j + a * 4u;
        c[a] = select(2 * m[e] + m[e + 1u] + m[e + 2u], m[e + 1u] - m[e + 2u] - 2 * m[e + 3u], px == 1u);
      }
      let sum = select(2 * c[0] + c[1] + c[2], c[1] - c[2] - 2 * c[3], py == 1u) >> vec4<u32>(2u);
      let g = (wg.z * ${og}u + uo) * ${oc4}u + ${o}u;
      dst[((y + 1u) * W2 + x + 1u) * ${COW}u + g] = packU8(vec4<u32>(clamp(round(prod(vec4<f32>(sum), pr[g].s) + pr[g].b), vec4<f32>(0.0), vec4<f32>(255.0))));
    }
  }
  workgroupBarrier();`,
      ),
  ).join('')}
}`
    );
}
