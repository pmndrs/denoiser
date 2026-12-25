// Convolutions on int8 subgroup matrices (WGSL `chromium_experimental_subgroup_matrix`, config
// i8 -> i32 with M = 16, N = 16, K = 32: NVIDIA's tensor cores through Vulkan).
//
// The conv is a GEMM out[px, oc] = sum over (tap, ic) of in[px + tap, ic] * W[tap, ic, oc]:
// left = 16 pixels along x by 32 input channels, right = 32 input channels by 16 output channels,
// result = 16 pixels by 16 output channels in i32.
//
// int8 matrices load from packed bytes (offset and stride in bytes of an array<i32>), which is how
// the activations are stored already: pixel after pixel, `c` bytes each, as s8 = u8 - 128. So a left
// operand loads straight from the source tensor with the pixel size as its stride: no staging.
// The right operands load from the weights, 512 bytes per (output block, input block, tap).
// Results go through workgroup memory for the usual epilogue per word of four channels: add
// 128 * sum(w) (see shaders.ts), scale, bias, optional residual, round, saturate, optional 2x2 max.
//
// A workgroup is one subgroup of 32 and computes `th` rows of a 16 pixel segment for `ob` blocks
// of 16 output channels, all th * ob results held in registers. Loads run past the tensor's last
// row and column for the edge tiles, so tensors are allocated with slack (denoiser.ts).
import { HEADER } from './shaders';

export const MMA_M = 16;
export const MMA_N = 16;
export const MMA_K = 32;

export interface MmaSpec {
    k: 1 | 3;
    /** input channels, a multiple of 32 */
    cin: number;
    /** output channels, a multiple of 16 * ob */
    cout: number;
    /** rows of a workgroup (even with `pool`) */
    th: number;
    /** blocks of 16 output channels of a workgroup */
    ob: number;
    residual?: boolean;
    pool?: boolean;
    /** write E3M4 features, 2x2 pixel shuffled (HWC, no border), instead of activations */
    fe?: boolean;
    /** 3x3 only: load each source row once per column tap and use it for the three kernel rows */
    reuse?: boolean;
}

export const mmaDispatch = (s: MmaSpec, w: number, h: number): [number, number, number] => [
    Math.ceil(w / MMA_M),
    Math.ceil(h / s.th),
    s.cout / (MMA_N * s.ob),
];

/** Slack rows and pixels a source tensor needs past its bordered size. */
export const MMA_SLACK = { rows: 10, pixels: 32 };

/**
 * u.dims = (W, H) of the input, u.f.x = residual scale. Bindings as the other kernels: 1 weights
 * (`packMmaWeights`), 2 params, 3 source, 4 destination, 5 residual.
 */
export function mmaConvShader(s: MmaSpec): string {
    const { th, ob, cin, cout } = s;
    const KS = s.k;
    const OFF = KS === 3 ? 0 : 1;
    const NKB = cin / MMA_K;
    const COW = cout / 4;
    if (cin % MMA_K || cout % (MMA_N * ob)) throw new Error('mmaConvShader: bad channel counts');
    if (s.pool && th % 2) throw new Error('mmaConvShader: pooling needs an even number of rows');
    const R = [...Array(th).keys()];
    const O = [...Array(ob).keys()];
    const c = (r: number, o: number) => `c${r}_${o}`;
    const body: string[] = [];
    for (let kx = 0; kx < KS; kx++) {
        for (const o of O)
            body.push(`let w${o}_${kx} = subgroupMatrixLoad<subgroup_matrix_right<i8, ${MMA_N}, ${MMA_K}>>(&wt, (wb${o} + ky * ${KS}u + ${kx}u) * ${MMA_K * MMA_N}u, false, ${MMA_N}u);`);
        for (const r of R) {
            body.push(`{ let x = subgroupMatrixLoad<subgroup_matrix_left<i8, ${MMA_K}, ${MMA_M}>>(&src, ((y0 + ${r + OFF}u + ky) * W2 + x0 + ${kx + OFF}u) * ${cin}u + kb * ${MMA_K}u, false, ${cin}u);`);
            for (const o of O) body.push(`  ${c(r, o)} = subgroupMatrixMultiplyAccumulate(x, w${o}_${kx}, ${c(r, o)});`);
            body.push('}');
        }
    }
    // the same sums with fewer loads: (th + 2) * 3 left operands per input block instead of th * 9
    const reuse = !!s.reuse && KS === 3;
    const rbody: string[] = [];
    if (reuse) {
        for (let kx = 0; kx < 3; kx++) {
            rbody.push('{');
            for (const o of O)
                for (let ky = 0; ky < 3; ky++)
                    rbody.push(`  let w${o}_${ky} = subgroupMatrixLoad<subgroup_matrix_right<i8, ${MMA_N}, ${MMA_K}>>(&wt, (wb${o} + ${ky * 3 + kx}u) * ${MMA_K * MMA_N}u, false, ${MMA_N}u);`);
            for (let sr = 0; sr < th + 2; sr++) {
                rbody.push(`  { let x = subgroupMatrixLoad<subgroup_matrix_left<i8, ${MMA_K}, ${MMA_M}>>(&src, ((y0 + ${sr}u) * W2 + x0 + ${kx}u) * ${cin}u + kb * ${MMA_K}u, false, ${cin}u);`);
                for (let ky = 0; ky < 3; ky++) {
                    const r = sr - ky;
                    if (r < 0 || r >= th) continue;
                    for (const o of O) rbody.push(`    ${c(r, o)} = subgroupMatrixMultiplyAccumulate(x, w${o}_${ky}, ${c(r, o)});`);
                }
                rbody.push('  }');
            }
            rbody.push('}');
        }
    }
    // rounded, saturated word `q` of block `o` at result row r, column px
    const quant = (r: string, px: string) => {
        const at = `(${r} * ${ob}u + o) * ${MMA_M * MMA_N}u + ${px} * ${MMA_N}u + q * 4u`;
        const res = s.residual ? ` + prod(vec4<f32>(unpackU8(res[((y0 + ${r} + 1u) * W2 + x0 + ${px} + 1u) * ${COW}u + cw])), vec4<f32>(u.f.x))` : '';
        return `clamp(round(prod(vec4<f32>(vec4<i32>(acc[${at}], acc[${at} + 1u], acc[${at} + 2u], acc[${at} + 3u]) + p.k), p.s) + p.b${res}), vec4<f32>(0.0), vec4<f32>(255.0))`;
    };
    const feEpilogue = /* wgsl */ `
  for (var i = li; i < ${th * MMA_M * ob}u; i += 32u) {
    let o = i % ${ob}u; let px = (i / ${ob}u) % ${MMA_M}u; let r = i / ${ob * MMA_M}u;
    let y = y0 + r; let x = x0 + px;
    if (y < H && x < W) {
      let at = (r * ${ob}u + o) * ${MMA_M * MMA_N}u + px * ${MMA_N}u;
      ${[0, 1, 2, 3].map((j) => `let p${j} = pr[(ob0 + o) * 4u + ${j}u]; let c${j} = e3m4(prod(vec4<f32>(vec4<i32>(acc[at + ${4 * j}u], acc[at + ${4 * j + 1}u], acc[at + ${4 * j + 2}u], acc[at + ${4 * j + 3}u]) + p${j}.k), p${j}.s) + p${j}.b);`).join('\n      ')}
      for (var sub = 0u; sub < 4u; sub++) {
        dst[((2u * y + (sub >> 1u)) * 2u * W + 2u * x + (sub & 1u)) * ${cout / 16}u + ob0 + o] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);
      }
    }
  }`;
    const epilogue = s.fe ? feEpilogue : s.pool
        ? /* wgsl */ `
  for (var i = li; i < ${(th / 2) * (MMA_M / 2) * ob * 4}u; i += 32u) {
    let q = i % 4u; let o = (i / 4u) % ${ob}u; let px = (i / ${4 * ob}u) % ${MMA_M / 2}u; let r = i / ${4 * ob * (MMA_M / 2)}u;
    let cw = (ob0 + o) * 4u + q;
    let p = pr[cw];
    let y = (y0 + 2u * r) / 2u; let x = (x0 + 2u * px) / 2u;
    if (y < H / 2u && x < W / 2u) {
      dst[((y + 1u) * (W / 2u + 2u) + x + 1u) * ${COW}u + cw] = packU8(vec4<u32>(max(max(${quant('(2u * r)', '(2u * px)')}, ${quant('(2u * r)', '(2u * px + 1u)')}), max(${quant('(2u * r + 1u)', '(2u * px)')}, ${quant('(2u * r + 1u)', '(2u * px + 1u)')}))));
    }
  }`
        : /* wgsl */ `
  for (var i = li; i < ${th * MMA_M * ob * 4}u; i += 32u) {
    let q = i % 4u; let o = (i / 4u) % ${ob}u; let px = (i / ${4 * ob}u) % ${MMA_M}u; let r = i / ${4 * ob * MMA_M}u;
    let cw = (ob0 + o) * 4u + q;
    let p = pr[cw];
    let y = y0 + r; let x = x0 + px;
    if (y < H && x < W) {
      dst[((y + 1u) * W2 + x + 1u) * ${COW}u + cw] = packU8(vec4<u32>(${quant('r', 'px')}));
    }
  }`;
    return (
        'enable chromium_experimental_subgroup_matrix;\n' +
        HEADER +
        /* wgsl */ `
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<i32>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<i32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${s.residual ? '@group(0) @binding(5) var<storage, read> res: array<u32>;' : ''}
var<workgroup> acc: array<i32, ${th * ob * MMA_M * MMA_N}>;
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
  let x0 = wg.x * ${MMA_M}u; let y0 = wg.y * ${th}u; let ob0 = wg.z * ${ob}u;
  ${R.flatMap((r) => O.map((o) => `var ${c(r, o)} = subgroup_matrix_result<i32, ${MMA_N}, ${MMA_M}>();`)).join('\n  ')}
  for (var kb = 0u; kb < ${NKB}u; kb++) {
    ${O.map((o) => `let wb${o} = ((ob0 + ${o}u) * ${NKB}u + kb) * ${KS * KS}u;`).join('\n    ')}
    ${reuse ? rbody.join('\n    ') : `for (var ky = 0u; ky < ${KS}u; ky++) {
      ${body.join('\n      ')}
    }`}
  }
  ${R.flatMap((r) => O.map((o) => `subgroupMatrixStore(&acc, ${(r * ob + o) * MMA_M * MMA_N}u, ${c(r, o)}, false, ${MMA_N}u);`)).join('\n  ')}
  workgroupBarrier();${epilogue}
}`
    );
}

/**
 * Weights [O][I][K][K] (s8), padded with zeros to `cout` output channels, as right operands: 32 x 16 bytes, row = input channel, column = output
 * channel, per (output block of 16, input block of 32, tap).
 */
export function packMmaWeights(w: Int8Array, O: number, I: number, cout = O): Int32Array {
    const T = w.length / (O * I);
    const NKB = I / MMA_K;
    const out = new Int8Array((cout / MMA_N) * NKB * T * MMA_K * MMA_N);
    for (let o = 0; o < O; o++)
        for (let i = 0; i < I; i++)
            for (let t = 0; t < T; t++)
                out[((Math.floor(o / MMA_N) * NKB + Math.floor(i / MMA_K)) * T + t) * MMA_K * MMA_N + (i % MMA_K) * MMA_N + (o % MMA_N)] = w[(o * I + i) * T + t];
    return new Int32Array(out.buffer);
}
