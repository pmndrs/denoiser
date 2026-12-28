// The 3x3 convolutions as FP32 matrix products on a tile staged in workgroup memory: the kernel
// of the OIDN 2 WGSL runtime (packages/denoiser-wgsl/src/conv.ts), on u8 activations.
//
// A workgroup owns a (wgx * pw) x (wgy * ph) tile of output pixels and `oc4` groups of four
// output channels. For each group of four input channels (one packed word per pixel) it unpacks
// the tile and its one pixel rim into workgroup memory once, as vec4<f32>. Every thread then does
// mat4x4 * vec4 per tap for its pw x ph pixels x oc4 groups, in vec4<f32> accumulators. That is
// one unpack per pixel and input word per workgroup, instead of one per thread and output group,
// and float multiply-adds instead of integer ones.
//
// Exact as long as no partial sum leaves the integers FP32 represents (|x| < 2^24): the products
// are integers, so every order of summation gives the same result. The caller checks that bound
// on the weights of each layer (255 * the larger of the sums of its positive and negative weights
// per output channel) and keeps the integer kernel for a layer that fails it.
import { HALF, HEADER } from './shaders';

export interface TileSpec {
    cin: number;
    /** output channels, a multiple of 4 * oc4 */
    cout: number;
    /** output pixels per thread */
    pw: number;
    ph: number;
    /** groups of four output channels per thread */
    oc4: number;
    /** threads per workgroup */
    wgx: number;
    wgy: number;
}

export const tileDispatch = (s: TileSpec, w: number, h: number): [number, number, number] => [
    Math.ceil(w / (s.wgx * s.pw)),
    Math.ceil(h / (s.wgy * s.ph)),
    s.cout / (4 * s.oc4),
];

/**
 * 3x3 convolution, u8 in and out. u.dims = (W, H). Weights: mat4x4<f32> per (output group of 4,
 * input word, tap), column = input channel, row = output channel. Dispatch `tileDispatch`.
 */
export function tileConvShader(s: TileSpec, int = false): string {
    const { pw, ph, oc4, wgx, wgy } = s;
    const CW = s.cin / 4;
    const COW = s.cout / 4;
    if (s.cin % 4 || COW % oc4 || s.cout % 4) throw new Error('tileConvShader: bad channel counts');
    const tileW = wgx * pw;
    const tileH = wgy * ph;
    const ttw = tileW + 2;
    const tn = ttw * (tileH + 2);
    // thread (lx, ly) owns columns lx + px * wgx (so a store writes neighbouring pixels across the
    // workgroup) and rows ly * ph + py
    const col = (px: number) => px * wgx;
    const acc = (py: number, px: number, o: number) => `a${py}_${px}_${o}`;
    const O = [...Array(oc4).keys()];
    const pixels: [number, number][] = [];
    for (let py = 0; py < ph; py++) for (let px = 0; px < pw; px++) pixels.push([py, px]);

    const body: string[] = [];
    for (let kx = 0; kx < 3; kx++) {
        for (const o of O) {
            if (int) for (let c = 0; c < 4; c++) body.push(`let m${o}_${kx}_${c} = wt[(wb${o} + ky * 3u + ${kx}u) * 4u + ${c}u];`);
            else body.push(`let m${o}_${kx} = wt[wb${o} + ky * 3u + ${kx}u];`);
        }
        for (const [py, px] of pixels) {
            body.push(`{ let x = tile[base + ky * ${ttw}u + ${py * ttw + col(px) + kx}u];`);
            for (const o of O)
                body.push(
                    int
                        ? `  ${acc(py, px, o)} += vec4<i32>(${[0, 1, 2, 3].map((c) => `dot4I8Packed(x, m${o}_${kx}_${c})`).join(', ')});`
                        : `  ${acc(py, px, o)} += m${o}_${kx} * x;`,
                );
            body.push('}');
        }
    }
    const store: string[] = [];
    for (const o of O) {
        store.push(`{ let q = pr[og * ${oc4}u + ${o}u];`);
        for (const [py, px] of pixels) {
            store.push(
                `  { let y = oy + ${py}u; let x = ox + ${col(px)}u; if (y < H && x < W) {`,
                `    dst[((y + 1u) * W2 + x + 1u) * ${COW}u + og * ${oc4}u + ${o}u] = packU8(vec4<u32>(clamp(round(prod(${int ? `vec4<f32>(${acc(py, px, o)})` : acc(py, px, o)}, q.s) + q.b), vec4<f32>(0.0), vec4<f32>(255.0)))); } }`,
            );
        }
        store.push('}');
    }

    return (
        (int ? 'requires packed_4x8_integer_dot_product;\n' : '') +
        HEADER +
        /* wgsl */ `
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${int ? 'u32' : 'mat4x4<f32>'}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
var<workgroup> tile: array<${int ? 'u32' : 'vec4<f32>'}, ${tn}>;

@compute @workgroup_size(${wgx}, ${wgy}, 1)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let og = wg.z;
  // the tile with its rim, in the coordinates of the bordered source (pixel (x, y) is at (x + 1, y + 1))
  let ty0 = wg.y * ${tileH}u;
  let tx0 = wg.x * ${tileW}u;
  let oy = ty0 + l.y * ${ph}u;
  let ox = tx0 + l.x;
  let base = l.y * ${ph * ttw}u + l.x;
  ${O.flatMap((o) => pixels.map(([py, px]) => `var ${acc(py, px, o)} = ${int ? `pr[og * ${oc4}u + ${o}u].k` : 'vec4<f32>(0.0)'};`)).join('\n  ')}
  for (var k = 0u; k < ${CW}u; k++) {
    for (var i = li; i < ${tn}u; i += ${wgx * wgy}u) {
      let gy = ty0 + i / ${ttw}u;
      let gx = tx0 + i % ${ttw}u;
      var v = ${int ? '0x80808080u' : 'vec4<f32>(0.0)'};
      if (gy < H + 2u && gx < W2) { v = ${int ? `src[(gy * W2 + gx) * ${CW}u + k]` : `vec4<f32>(unpackU8(src[(gy * W2 + gx) * ${CW}u + k]))`}; }
      tile[i] = v;
    }
    workgroupBarrier();
    ${O.map((o) => `let wb${o} = ((og * ${oc4}u + ${o}u) * ${CW}u + k) * 9u;`).join('\n    ')}
    // a runtime loop over the rows of the kernel keeps the compiler from loading all nine taps' weights at once
    for (var ky = 0u; ky < 3u; ky++) {
      ${body.join('\n      ')}
    }
    workgroupBarrier();
  }
  ${store.join('\n  ')}
}`
    );
}

/**
 * The weights of a convolution [O][I][K][K] (s8) as mat4x4<f32> per (output group of 4, input
 * word, tap): the layout `tileConvShader` (K = 3) and `pointConvShader` (K = 1) read.
 */
export function packTileWeights(w: Int8Array, O: number, I: number, cout: number): Float32Array {
    const CW = I / 4;
    const T = w.length / (O * I);
    const out = new Float32Array((cout / 4) * CW * T * 16);
    for (let o = 0; o < O; o++)
        for (let i = 0; i < I; i++)
            for (let t = 0; t < T; t++) out[((((o >> 2) * CW + (i >> 2)) * T + t) * 4 + (i & 3)) * 4 + (o & 3)] = w[(o * I + i) * T + t];
    return out;
}

export interface PointSpec extends TileSpec {
    /** unpack the tile into workgroup memory once per input word, as the 3x3 kernel does; else each thread reads the source */
    stage: boolean;
    /** the weights are half floats (`toHalf`); not for the integer kernel */
    half?: boolean;
    /** add the scaled `res` tensor (same shape as the output) before rounding */
    residual?: boolean;
    /** 2x2 max pool the output (pw and ph must be even) */
    pool?: boolean;
    /** write E3M4 features, 2x2 pixel shuffled (HWC, no border), instead of activations; oc4 a multiple of 4 */
    fe?: boolean;
}

/** Floats that a half float holds exactly (integers up to 2048, FP16 weights), two to a word: what `half4x4` reads. */
export function toHalf(v: Float32Array): Uint32Array {
    const half = new Uint16Array(v.length);
    const bits = new Uint32Array(v.buffer, v.byteOffset, v.length);
    for (let i = 0; i < v.length; i++) {
        const sign = (bits[i] >>> 16) & 0x8000;
        const e = (bits[i] >>> 23) & 255;
        // below 2^-14 the half is subnormal: a multiple of 2^-24
        half[i] = sign | (e < 113 ? Math.abs(v[i]) * 2 ** 24 : ((e - 112) << 10) | ((bits[i] >>> 13) & 1023));
    }
    return new Uint32Array(half.buffer);
}

/**
 * 1x1 convolution on the same plan as `tileConvShader`: u8 in and out, FP32 sums, optional residual
 * and 2x2 max pool. u.dims = (W, H) of the input, u.f.x = residual scale. Dispatch `tileDispatch`.
 */
export function pointConvShader(s: PointSpec, int = false): string {
    if (int && s.stage) throw new Error('pointConvShader: the integer kernel reads the source directly');
    const { pw, ph, oc4, wgx, wgy } = s;
    const CW = s.cin / 4;
    const COW = s.cout / 4;
    if (s.cin % 4 || COW % oc4 || s.cout % 4) throw new Error('pointConvShader: bad channel counts');
    if (s.pool && (pw % 2 || ph % 2)) throw new Error('pointConvShader: pooling needs even pixel blocks');
    const tileW = wgx * pw;
    const tileH = wgy * ph;
    const tn = tileW * tileH;
    // pooled: a thread owns adjacent columns (its 2x2 windows); else columns lx + px * wgx
    const col = (px: number) => (s.pool ? px : px * wgx);
    const acc = (py: number, px: number, o: number) => `a${py}_${px}_${o}`;
    const O = [...Array(oc4).keys()];
    const pixels: [number, number][] = [];
    for (let py = 0; py < ph; py++) for (let px = 0; px < pw; px++) pixels.push([py, px]);

    const half = s.half && !int;
    const body: string[] = O.flatMap((o) =>
        int
            ? [0, 1, 2, 3].map((c) => `let m${o}_${c} = wt[((og * ${oc4}u + ${o}u) * ${CW}u + k) * 4u + ${c}u];`)
            : [`let m${o} = ${half ? 'half4x4(' : ''}wt[(og * ${oc4}u + ${o}u) * ${CW}u + k]${half ? ')' : ''};`],
    );
    for (const [py, px] of pixels) {
        body.push(
            s.stage
                ? `{ let x = tile[base + ${py * tileW + col(px)}u];`
                : int
                  ? `{ let x = src[((oy + ${py + 1}u) * W2 + ox + ${col(px) + 1}u) * ${CW}u + k];`
                  : `{ let x = vec4<f32>(unpackU8(src[((oy + ${py + 1}u) * W2 + ox + ${col(px) + 1}u) * ${CW}u + k]));`,
        );
        for (const o of O)
            body.push(
                int
                    ? `  ${acc(py, px, o)} += vec4<i32>(${[0, 1, 2, 3].map((c) => `dot4I8Packed(x, m${o}_${c})`).join(', ')});`
                    : `  ${acc(py, px, o)} += m${o} * x;`,
            );
        body.push('}');
    }
    // rounded, saturated value of a pixel's accumulator
    const quant = (py: number, px: number, o: number) => {
        const v = `prod(${int ? `vec4<f32>(${acc(py, px, o)})` : acc(py, px, o)}, q.s) + q.b`;
        const r = s.residual
            ? `${v} + prod(vec4<f32>(unpackU8(res[((oy + ${py + 1}u) * W2 + ox + ${col(px) + 1}u) * ${COW}u + og * ${oc4}u + ${o}u])), vec4<f32>(u.f.x))`
            : v;
        return `clamp(round(${r}), vec4<f32>(0.0), vec4<f32>(255.0))`;
    };
    const store: string[] = [];
    if (s.fe) {
        // raw channel 4f + 2i + j is feature f of pixel (2y + i, 2x + j): an accumulator holds one
        // feature of the four sub-pixels, a stored word four features of one sub-pixel
        if (oc4 % 4 || s.residual || s.pool) throw new Error('pointConvShader: bad feature head');
        const real = (py: number, px: number, o: number) =>
            `prod(${int ? `vec4<f32>(${acc(py, px, o)})` : acc(py, px, o)}, pr[og * ${oc4}u + ${o}u].s) + pr[og * ${oc4}u + ${o}u].b`;
        for (const [py, px] of pixels) {
            store.push(`{ let y = oy + ${py}u; let x = ox + ${col(px)}u; if (y < H && x < W) {`);
            for (let q = 0; q < oc4 / 4; q++) {
                store.push(`  {`);
                for (let c = 0; c < 4; c++) store.push(`    let c${c} = e3m4(${real(py, px, 4 * q + c)});`);
                store.push(
                    `    for (var sub = 0u; sub < 4u; sub++) {`,
                    `      dst[((2u * y + (sub >> 1u)) * 2u * W + 2u * x + (sub & 1u)) * ${COW / 4}u + og * ${oc4 / 4}u + ${q}u] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);`,
                    `    }`,
                    `  }`,
                );
            }
            store.push('} }');
        }
    }
    for (const o of s.fe ? [] : O) {
        store.push(`{ let q = pr[og * ${oc4}u + ${o}u];`);
        if (s.pool) {
            for (let py = 0; py < ph; py += 2)
                for (let px = 0; px < pw; px += 2)
                    store.push(
                        `  { let y = (oy + ${py}u) / 2u; let x = (ox + ${px}u) / 2u; if (y < H / 2u && x < W / 2u) {`,
                        `    dst[((y + 1u) * (W / 2u + 2u) + x + 1u) * ${COW}u + og * ${oc4}u + ${o}u] = packU8(vec4<u32>(max(max(${quant(py, px, o)}, ${quant(py, px + 1, o)}), max(${quant(py + 1, px, o)}, ${quant(py + 1, px + 1, o)})))); } }`,
                    );
        } else {
            for (const [py, px] of pixels)
                store.push(
                    `  { let y = oy + ${py}u; let x = ox + ${col(px)}u; if (y < H && x < W) {`,
                    `    dst[((y + 1u) * W2 + x + 1u) * ${COW}u + og * ${oc4}u + ${o}u] = packU8(vec4<u32>(${quant(py, px, o)})); } }`,
                );
        }
        store.push('}');
    }
    const stage = s.stage
        ? /* wgsl */ `
    for (var i = li; i < ${tn}u; i += ${wgx * wgy}u) {
      let gy = ty0 + i / ${tileW}u;
      let gx = tx0 + i % ${tileW}u;
      var v = vec4<f32>(0.0);
      if (gy < H && gx < W) { v = vec4<f32>(unpackU8(src[((gy + 1u) * W2 + gx + 1u) * ${CW}u + k])); }
      tile[i] = v;
    }
    workgroupBarrier();`
        : '';

    return (
        (int ? 'requires packed_4x8_integer_dot_product;\n' : '') +
        HEADER +
        (half ? HALF : '') +
        /* wgsl */ `
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${int ? 'u32' : half ? 'Half4x4' : 'mat4x4<f32>'}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${s.residual ? '@group(0) @binding(5) var<storage, read> res: array<u32>;' : ''}
${s.stage ? `var<workgroup> tile: array<vec4<f32>, ${tn}>;` : ''}
${
    s.fe
        ? `fn e3m4(x: vec4<f32>) -> vec4<u32> {
  let mag = min(abs(x), vec4<f32>(1984.0));
  let sh = vec4<u32>(mag >= vec4<f32>(32.0)) + vec4<u32>(mag >= vec4<f32>(64.0)) + vec4<u32>(mag >= vec4<f32>(128.0))
         + vec4<u32>(mag >= vec4<f32>(256.0)) + vec4<u32>(mag >= vec4<f32>(512.0)) + vec4<u32>(mag >= vec4<f32>(1024.0));
  let code = (sh << vec4<u32>(4u)) + vec4<u32>(round(mag / vec4<f32>(vec4<u32>(1u) << sh)));
  return code + (vec4<u32>(x < vec4<f32>(0.0)) << vec4<u32>(7u));
}`
        : ''
}

@compute @workgroup_size(${wgx}, ${wgy}, 1)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let og = wg.z;
  let ty0 = wg.y * ${tileH}u;
  let tx0 = wg.x * ${tileW}u;
  let oy = ty0 + l.y * ${ph}u;
  let ox = tx0 + l.x * ${s.pool ? pw : 1}u;
  let base = l.y * ${ph * tileW}u + l.x * ${s.pool ? pw : 1}u;
  ${O.flatMap((o) => pixels.map(([py, px]) => `var ${acc(py, px, o)} = ${int ? `pr[og * ${oc4}u + ${o}u].k` : 'vec4<f32>(0.0)'};`)).join('\n  ')}
  for (var k = 0u; k < ${CW}u; k++) {${stage}
    ${body.join('\n    ')}${s.stage ? '\n    workgroupBarrier();' : ''}
  }
  ${store.join('\n  ')}
}`
    );
}

/** The same weights as packed s8 for the integer tile kernel: a word per (output channel, input word, tap). */
export function packTileWeightsInt(w: Int8Array, O: number, I: number, cout: number): Uint32Array {
    const CW = I / 4;
    const T = w.length / (O * I);
    const out = new Uint8Array((cout / 4) * CW * T * 16);
    for (let o = 0; o < O; o++)
        for (let i = 0; i < I; i++)
            for (let t = 0; t < T; t++) out[((((o >> 2) * CW + (i >> 2)) * T + t) * 4 + (o & 3)) * 4 + (i & 3)] = w[(o * I + i) * T + t];
    return new Uint32Array(out.buffer);
}

/** True when FP32 sums of this layer's u8 x s8 products are exact in any order (see the top of the file). */
export function exactInF32(w: Int8Array, O: number): boolean {
    const per = w.length / O;
    for (let o = 0; o < O; o++) {
        let pos = 0;
        let neg = 0;
        for (let i = 0; i < per; i++) {
            const v = w[o * per + i];
            if (v > 0) pos += v;
            else neg -= v;
        }
        if (255 * Math.max(pos, neg) >= 2 ** 24) return false;
    }
    return true;
}
