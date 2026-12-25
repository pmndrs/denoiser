// Convolutions on subgroup matrices (WGSL `chromium_experimental_subgroup_matrix`).
//
// The conv is a GEMM out[px, oc] = sum over (tap, ic) of in[px + tap, ic] * W[tap, ic, oc]:
// left = M pixels along x by K input channels, right = K input channels by N output channels,
// result = M pixels by N output channels.
//
// Two flavours, by operand type:
//
// - i8 -> i32 (NVIDIA through Vulkan: M = 16, N = 16, K = 32). int8 matrices load from packed
//   bytes (offset and stride in bytes of an array<i32>), which is how the activations are stored
//   already: pixel after pixel, `c` bytes each, as s8 = u8 - 128. So a left operand loads straight
//   from the source tensor with the pixel size as its stride: no staging. Loads run past the
//   tensor's last row and column for the edge tiles, so tensors are allocated with slack
//   (denoiser.ts).
// - f32 or f16 operands with FP32 sums (Apple: f32, 8x8x8; NVIDIA: f16 -> f32, 16x16x16). The
//   workgroup first stages its input patch for one block of K channels in workgroup memory as
//   floats, then loads left operands from there. The values are small integers and the sums stay
//   below 2^24 (checked per layer in denoiser.ts), so FP32 gives the same integers.
//
// The right operands load from the weights, K x N values per (output block, input block, tap).
// Results go through workgroup memory for the usual epilogue per word of four channels: add
// 128 * sum(w) (see shaders.ts), scale, bias, optional residual, round, saturate, optional 2x2
// max, or E3M4 features for the heads.
//
// A workgroup is one subgroup of 32 and computes `th` rows of an M pixel segment for `ob` blocks
// of N output channels, all th * ob results held in registers.
import { HEADER } from './shaders';

export interface MmaConfig {
    M: number;
    N: number;
    K: number;
    /** operand type; the result is i32 for i8 and f32 for the float types */
    T: 'i8' | 'f16' | 'f32';
}

/** NVIDIA through Vulkan */
export const MMA_I8: MmaConfig = { M: 16, N: 16, K: 32, T: 'i8' };
/** Apple */
export const MMA_F32: MmaConfig = { M: 8, N: 8, K: 8, T: 'f32' };

export interface MmaSpec {
    config: MmaConfig;
    k: 1 | 3;
    /** input channels, a multiple of K */
    cin: number;
    /** output channels, a multiple of N * ob */
    cout: number;
    /** rows of a workgroup (even with `pool`) */
    th: number;
    /** blocks of N output channels of a workgroup (N * ob a multiple of 16 with `fe`) */
    ob: number;
    residual?: boolean;
    pool?: boolean;
    /** write E3M4 features, 2x2 pixel shuffled (HWC, no border), instead of activations */
    fe?: boolean;
}

export const mmaDispatch = (s: MmaSpec, w: number, h: number): [number, number, number] => [
    Math.ceil(w / s.config.M),
    Math.ceil(h / s.th),
    s.cout / (s.config.N * s.ob),
];

/** Slack rows and pixels a source tensor needs past its bordered size. */
export const MMA_SLACK = { rows: 10, pixels: 32 };

/** Bytes of workgroup memory the shader of `s` declares. */
export function mmaWorkgroupBytes(s: Pick<MmaSpec, 'config' | 'k' | 'th' | 'ob'>): number {
    const { M, N, K, T } = s.config;
    const patch = T === 'i8' ? 0 : (s.th + s.k - 1) * (M + s.k - 1) * K * (T === 'f16' ? 2 : 4);
    return s.th * s.ob * M * N * 4 + patch;
}

/**
 * u.dims = (W, H) of the input, u.f.x = residual scale. Bindings as the other kernels: 1 weights
 * (`packMmaWeights`), 2 params, 3 source, 4 destination, 5 residual.
 */
export function mmaConvShader(s: MmaSpec): string {
    const { th, ob, cin, cout } = s;
    const { M, N, K, T } = s.config;
    const int = T === 'i8';
    const TR = int ? 'i32' : 'f32';
    const KS = s.k;
    const OFF = KS === 3 ? 0 : 1;
    const NKB = cin / K;
    const COW = cout / 4;
    const NW = N / 4;
    const ROWS = th + KS - 1;
    const COLS = M + KS - 1;
    if (cin % K || cout % (N * ob) || N % 4 || K % 4) throw new Error('mmaConvShader: bad channel counts');
    if (s.pool && (th % 2 || M % 2)) throw new Error('mmaConvShader: pooling needs an even number of rows');
    if (s.fe && (N * ob) % 16) throw new Error('mmaConvShader: feature heads need whole words of 16 channels');
    const R = [...Array(th).keys()];
    const O = [...Array(ob).keys()];
    const c = (r: number, o: number) => `c${r}_${o}`;
    const body: string[] = [];
    for (let kx = 0; kx < KS; kx++) {
        for (const o of O)
            body.push(`let w${o}_${kx} = subgroupMatrixLoad<subgroup_matrix_right<${T}, ${N}, ${K}>>(&wt, (wb${o} + ky * ${KS}u + ${kx}u) * ${K * N}u, false, ${N}u);`);
        for (const r of R) {
            body.push(
                int
                    ? `{ let x = subgroupMatrixLoad<subgroup_matrix_left<i8, ${K}, ${M}>>(&src, ((y0 + ${r + OFF}u + ky) * W2 + x0 + ${kx + OFF}u) * ${cin}u + kb * ${K}u, false, ${cin}u);`
                    : `{ let x = subgroupMatrixLoad<subgroup_matrix_left<${T}, ${K}, ${M}>>(&stg, ((${r}u + ky) * ${COLS}u + ${kx}u) * ${K}u, false, ${K}u);`,
            );
            for (const o of O) body.push(`  ${c(r, o)} = subgroupMatrixMultiplyAccumulate(x, w${o}_${kx}, ${c(r, o)});`);
            body.push('}');
        }
    }
    // float flavours: the patch of this block of K input channels, as floats
    const stage = int
        ? ''
        : /* wgsl */ `
    for (var i = li; i < ${ROWS * COLS * (K / 4)}u; i += 32u) {
      let cw = i % ${K / 4}u; let col = (i / ${K / 4}u) % ${COLS}u; let row = i / ${(K / 4) * COLS}u;
      let v = vec4<f32>(unpackU8(src[((y0 + row + ${OFF}u) * W2 + x0 + col + ${OFF}u) * ${cin / 4}u + kb * ${K / 4}u + cw])) - vec4<f32>(128.0);
      let at = (row * ${COLS}u + col) * ${K}u + cw * 4u;
      stg[at] = ${T}(v.x); stg[at + 1u] = ${T}(v.y); stg[at + 2u] = ${T}(v.z); stg[at + 3u] = ${T}(v.w);
    }
    workgroupBarrier();`;
    // the integer sums of four channels starting at `at`
    const sums = (at: string) => {
        const v = `acc[${at}], acc[${at} + 1u], acc[${at} + 2u], acc[${at} + 3u]`;
        return int ? `vec4<i32>(${v})` : `vec4<i32>(vec4<f32>(${v}))`;
    };
    // rounded, saturated word `q` of block `o` at result row r, column px
    const quant = (r: string, px: string) => {
        const at = `(${r} * ${ob}u + o) * ${M * N}u + ${px} * ${N}u + q * 4u`;
        const res = s.residual ? ` + prod(vec4<f32>(unpackU8(res[((y0 + ${r} + 1u) * W2 + x0 + ${px} + 1u) * ${COW}u + cw])), vec4<f32>(u.f.x))` : '';
        return `clamp(round(prod(vec4<f32>(${sums(at)} + p.k), p.s) + p.b${res}), vec4<f32>(0.0), vec4<f32>(255.0))`;
    };
    const WORDS = (N * ob) / 16;
    const feEpilogue = /* wgsl */ `
  for (var i = li; i < ${th * M * WORDS}u; i += 32u) {
    let wd = i % ${WORDS}u; let px = (i / ${WORDS}u) % ${M}u; let r = i / ${WORDS * M}u;
    let y = y0 + r; let x = x0 + px;
    if (y < H && x < W) {
      ${[0, 1, 2, 3]
          .map(
              (j) =>
                  `let ch${j} = wd * 16u + ${4 * j}u; let at${j} = (r * ${ob}u + ch${j} / ${N}u) * ${M * N}u + px * ${N}u + ch${j} % ${N}u; let p${j} = pr[ob0 * ${NW}u + ch${j} / 4u]; let c${j} = e3m4(prod(vec4<f32>(${sums(`at${j}`)} + p${j}.k), p${j}.s) + p${j}.b);`,
          )
          .join('\n      ')}
      for (var sub = 0u; sub < 4u; sub++) {
        dst[((2u * y + (sub >> 1u)) * 2u * W + 2u * x + (sub & 1u)) * ${cout / 16}u + ob0 * ${N}u / 16u + wd] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);
      }
    }
  }`;
    const epilogue = s.fe
        ? feEpilogue
        : s.pool
          ? /* wgsl */ `
  for (var i = li; i < ${(th / 2) * (M / 2) * ob * NW}u; i += 32u) {
    let q = i % ${NW}u; let o = (i / ${NW}u) % ${ob}u; let px = (i / ${NW * ob}u) % ${M / 2}u; let r = i / ${NW * ob * (M / 2)}u;
    let cw = (ob0 + o) * ${NW}u + q;
    let p = pr[cw];
    let y = (y0 + 2u * r) / 2u; let x = (x0 + 2u * px) / 2u;
    if (y < H / 2u && x < W / 2u) {
      dst[((y + 1u) * (W / 2u + 2u) + x + 1u) * ${COW}u + cw] = packU8(vec4<u32>(max(max(${quant('(2u * r)', '(2u * px)')}, ${quant('(2u * r)', '(2u * px + 1u)')}), max(${quant('(2u * r + 1u)', '(2u * px)')}, ${quant('(2u * r + 1u)', '(2u * px + 1u)')}))));
    }
  }`
          : /* wgsl */ `
  for (var i = li; i < ${th * M * ob * NW}u; i += 32u) {
    let q = i % ${NW}u; let o = (i / ${NW}u) % ${ob}u; let px = (i / ${NW * ob}u) % ${M}u; let r = i / ${NW * ob * M}u;
    let cw = (ob0 + o) * ${NW}u + q;
    let p = pr[cw];
    let y = y0 + r; let x = x0 + px;
    if (y < H && x < W) {
      dst[((y + 1u) * W2 + x + 1u) * ${COW}u + cw] = packU8(vec4<u32>(${quant('r', 'px')}));
    }
  }`;
    return (
        (T === 'f16' ? 'enable f16;\n' : '') +
        'enable chromium_experimental_subgroup_matrix;\n' +
        HEADER +
        /* wgsl */ `
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${int ? 'i32' : T}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<${int ? 'i32' : 'u32'}>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${s.residual ? '@group(0) @binding(5) var<storage, read> res: array<u32>;' : ''}
var<workgroup> acc: array<${TR}, ${th * ob * M * N}>;
${int ? '' : `var<workgroup> stg: array<${T}, ${ROWS * COLS * K}>;`}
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

@compute @workgroup_size(32)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let x0 = wg.x * ${M}u; let y0 = wg.y * ${th}u; let ob0 = wg.z * ${ob}u;
  ${R.flatMap((r) => O.map((o) => `var ${c(r, o)} = subgroup_matrix_result<${TR}, ${N}, ${M}>();`)).join('\n  ')}
  for (var kb = 0u; kb < ${NKB}u; kb++) {${stage}
    ${O.map((o) => `let wb${o} = ((ob0 + ${o}u) * ${NKB}u + kb) * ${KS * KS}u;`).join('\n    ')}
    for (var ky = 0u; ky < ${KS}u; ky++) {
      ${body.join('\n      ')}
    }
    ${int ? '' : 'workgroupBarrier();'}
  }
  ${R.flatMap((r) => O.map((o) => `subgroupMatrixStore(&acc, ${(r * ob + o) * M * N}u, ${c(r, o)}, false, ${N}u);`)).join('\n  ')}
  workgroupBarrier();${epilogue}
}`
    );
}

// a small integer as the bits of an f16 (exact for |v| <= 2048)
function f16Bits(v: number): number {
    if (v === 0) return 0;
    const a = Math.abs(v);
    const e = Math.floor(Math.log2(a));
    return ((v < 0 ? 1 : 0) << 15) | ((e + 15) << 10) | Math.round((a / 2 ** e - 1) * 1024);
}

/**
 * Weights [O][I][K][K] (s8), padded with zeros to `cout` output channels, as right operands:
 * K x N values, row = input channel, column = output channel, per (output block of N, input block
 * of K, tap), in the operand type of `config`. Returned as whole 32 bit words.
 */
export function packMmaWeights(w: Int8Array, O: number, I: number, cout: number, config: MmaConfig): Uint32Array {
    const { N, K, T } = config;
    const taps = w.length / (O * I);
    const NKB = I / K;
    const n = (cout / N) * NKB * taps * K * N;
    const out = T === 'i8' ? new Int8Array(n) : T === 'f16' ? new Uint16Array(n) : new Float32Array(n);
    for (let o = 0; o < O; o++)
        for (let i = 0; i < I; i++)
            for (let t = 0; t < taps; t++) {
                const v = w[(o * I + i) * taps + t];
                out[((Math.floor(o / N) * NKB + Math.floor(i / K)) * taps + t) * K * N + (i % K) * N + (o % N)] = T === 'f16' ? f16Bits(v) : v;
            }
    return new Uint32Array(out.buffer);
}
