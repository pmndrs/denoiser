// WGSL for the OIDN 3 viewport filter. Shaders are generated per layer shape.
//
// Activations are u8, stored four channels to a u32 in storage buffers, HWC, with a one pixel
// border: word index ((y + 1) * (W + 2) + x + 1) * C/4 + c/4. Each byte is stored XOR 0x80, i.e.
// as the signed value (b - 128), so a u8 x s8 product sum is one dot4I8Packed per four channels:
//   sum(b * w) = dot4I8Packed(stored, w) + 128 * sum(w)
// The second term is a per output channel constant that starts the accumulator (`k`). A border
// of 0x80 bytes is therefore the zero padding of the 3x3 convolutions.

const XOR = '0x80808080u';

export const HEADER = /* wgsl */ `
struct U { dims: vec4<u32>, f: vec4<f32> }
@group(0) @binding(0) var<uniform> u: U;
// four u8 in a word (bytes stored XOR 0x80, see above)
fn unpackU8(w: u32) -> vec4<u32> { return (vec4<u32>(w ^ ${XOR}) >> vec4<u32>(0u, 8u, 16u, 24u)) & vec4<u32>(255u); }
// a * b rounded on its own. A compiler may fuse a * b + c into one operation with one rounding
// (Vulkan and Metal do); the reference rounds the product first, and so does this. The product goes
// through an integer XOR with u.f.w, which is 0 but the compiler cannot know: adding that zero as a
// float is not enough, because Metal's fast math moves it to the other side, fma(a, b, 0 + c).
// Only for shaders whose uniform leaves f.w at 0 (the convolutions).
fn pin(v: vec4<f32>) -> vec4<f32> { return bitcast<vec4<f32>>(bitcast<vec4<u32>>(v) ^ vec4<u32>(bitcast<u32>(u.f.w))); }
fn prod(a: vec4<f32>, b: vec4<f32>) -> vec4<f32> { return pin(a * b); }
fn packU8(v: vec4<u32>) -> u32 { return (v.x | (v.y << 8u) | (v.z << 16u) | (v.w << 24u)) ^ ${XOR}; }
`;
const DOT = 'requires packed_4x8_integer_dot_product;\n';

export interface ConvSpec {
    /** kernel size */
    k: 1 | 3;
    cin: number;
    /** output channels, a multiple of `group` (pad the weights with zeros) */
    cout: number;
    /**
     * 'dot': dot4I8Packed on packed s8 weights (needs the WGSL feature packed_4x8_integer_dot_product).
     * 'float': mat4x4<f32> * vec4<f32>, summed in FP32 per kernel tap (at most 256 products of
     * u8 x s8, exact), then accumulated in i32. Both give the same integers.
     */
    kernel: 'dot' | 'float';
    /** output channels per invocation: 8 or 16 */
    group: 8 | 16;
    /** pixels along x per invocation (ignored with `pool`, which computes 2x2) */
    block?: number;
    /** add the scaled `res` tensor (same shape as the output) before rounding */
    residual?: boolean;
    /** 2x2 max pool the output */
    pool?: boolean;
    /** 'u8': rounded, saturated activations. 'fe': E3M4 features, 2x2 pixel shuffled (HWC, no border) */
    out: 'u8' | 'fe';
}

/**
 * One convolution of a block: u.dims = (W, H) of the input, u.f.x = residual scale.
 *
 * An invocation computes `group` output channels of a few pixels: `block` pixels along x, or the
 * 2x2 block of a pooled output pixel. The weights of a tap are loaded once and used for all of them.
 * Dispatch (ceil(ceil(W / block) / 8), ceil(H / 8), cout / group), or over (W / 2, H / 2) if `pool`.
 */
export function convShader(s: ConvSpec): string {
    const G = s.group;
    const NV = G / 4; // vec4 accumulators per pixel
    const CW = s.cin / 4;
    const COW = s.cout / 4;
    const K = s.k;
    const OFF = K === 3 ? 0 : 1;
    const B = s.pool ? 1 : (s.block ?? 1);
    if (s.cin % 4 || s.cout % G) throw new Error('convShader: bad channel counts');
    if (s.out === 'fe' && G !== 16) throw new Error('convShader: features need group 16');
    const v = [...Array(NV).keys()];
    const g16 = [...Array(G).keys()];
    const float = s.kernel === 'float';
    // pixels of an invocation, as offsets from (px, py)
    const px: [number, number][] = s.pool
        ? [[0, 0], [1, 0], [0, 1], [1, 1]]
        : [...Array(B).keys()].map((i) => [i, 0] as [number, number]);
    const P = px.map((_, p) => p);
    const each = (f: (p: number, i: number) => string, indent = '  ') =>
        P.flatMap((p) => v.map((i) => indent + f(p, i))).join('\n');

    const bindings = /* wgsl */ `
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${float ? 'mat4x4<f32>' : 'u32'}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${s.residual ? '@group(0) @binding(5) var<storage, read> res: array<u32>;' : ''}
fn val(a: vec4<i32>, p: u32) -> vec4<f32> { return prod(vec4<f32>(a), pr[p].s) + pr[p].b; }
`;

    const accumulate = /* wgsl */ `
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let g = gid.z;
  let px = gid.x * ${s.pool ? 2 : B}u; let py = gid.y * ${s.pool ? 2 : 1}u;
  if (px >= W || py >= H) { return; }
${each((p, i) => `var a${p}_${i} = ${float ? 'vec4<i32>(0)' : `pr[g * ${NV}u + ${i}u].k`};`)}
  var wi = g * ${K * K * CW * (float ? NV : G)}u;
  for (var ky = 0u; ky < ${K}u; ky++) {
    for (var kx = 0u; kx < ${K}u; kx++) {
${P.map((p) => `      let r${p} = ((py + ${px[p][1] + OFF}u + ky) * W2 + px + ${px[p][0] + OFF}u + kx) * ${CW}u;`).join('\n')}
${
    float
        ? `${each((p, i) => `var f${p}_${i} = vec4<f32>(0.0);`, '      ')}
      for (var c = 0u; c < ${CW}u; c++) {
${v.map((i) => `        let m${i} = wt[wi + ${i}u];`).join('\n')}
${P.map((p) => `        let x${p} = vec4<f32>(unpackU8(src[r${p} + c]));`).join('\n')}
${each((p, i) => `f${p}_${i} += m${i} * x${p};`, '        ')}
        wi += ${NV}u;
      }
${each((p, i) => `a${p}_${i} += vec4<i32>(f${p}_${i});`, '      ')}`
        : `      for (var c = 0u; c < ${CW}u; c++) {
${g16.map((o) => `        let w${o} = wt[wi + ${o}u];`).join('\n')}
${P.map((p) => `        let s${p} = src[r${p} + c];`).join('\n')}
${each(
    (p, i) => `a${p}_${i} += vec4<i32>(${[0, 1, 2, 3].map((c) => `dot4I8Packed(s${p}, w${4 * i + c})`).join(', ')});`,
    '        ',
)}
        wi += ${G}u;
      }`
}
    }
  }`;

    // rounded, saturated value of accumulator i of pixel p, as vec4<f32>
    const quant = (p: number, i: number) => {
        const r = s.residual
            ? `val(a${p}_${i}, g * ${NV}u + ${i}u) + prod(vec4<f32>(unpackU8(res[((py + ${px[p][1] + 1}u) * W2 + px + ${px[p][0] + 1}u) * ${COW}u + g * ${NV}u + ${i}u])), vec4<f32>(u.f.x))`
            : `val(a${p}_${i}, g * ${NV}u + ${i}u)`;
        return `clamp(round(${r}), vec4<f32>(0.0), vec4<f32>(255.0))`;
    };

    let write: string;
    let helpers = '';
    if (s.out === 'fe') {
        helpers = /* wgsl */ `
fn e3m4(x: vec4<f32>) -> vec4<u32> {
  let mag = min(abs(x), vec4<f32>(1984.0));
  let sh = vec4<u32>(mag >= vec4<f32>(32.0)) + vec4<u32>(mag >= vec4<f32>(64.0)) + vec4<u32>(mag >= vec4<f32>(128.0))
         + vec4<u32>(mag >= vec4<f32>(256.0)) + vec4<u32>(mag >= vec4<f32>(512.0)) + vec4<u32>(mag >= vec4<f32>(1024.0));
  let code = (sh << vec4<u32>(4u)) + vec4<u32>(round(mag / vec4<f32>(vec4<u32>(1u) << sh)));
  return code + (vec4<u32>(x < vec4<f32>(0.0)) << vec4<u32>(7u));
}`;
        // raw channel 4f + 2i + j is feature f of pixel (2y + i, 2x + j)
        write = P.map(
            (p) => /* wgsl */ `
  if (px + ${p}u < W) {
${v.map((i) => `    let c${i} = e3m4(val(a${p}_${i}, g * 4u + ${i}u));`).join('\n')}
    for (var sub = 0u; sub < 4u; sub++) {
      let di = ((2u * py + (sub >> 1u)) * 2u * W + 2u * (px + ${p}u) + (sub & 1u)) * ${COW / 4}u + g;
      dst[di] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);
    }
  }`,
        ).join('');
    } else if (s.pool) {
        write = /* wgsl */ `
  let di = ((gid.y + 1u) * (W / 2u + 2u) + gid.x + 1u) * ${COW}u + g * ${NV}u;
${v.map((i) => `  dst[di + ${i}u] = packU8(vec4<u32>(max(max(${quant(0, i)}, ${quant(1, i)}), max(${quant(2, i)}, ${quant(3, i)}))));`).join('\n')}`;
    } else {
        write = P.map(
            (p) => /* wgsl */ `
  if (px + ${p}u < W) {
    let di = ((py + 1u) * W2 + px + ${p + 1}u) * ${COW}u + g * ${NV}u;
${v.map((i) => `    dst[di + ${i}u] = packU8(vec4<u32>(${quant(p, i)}));`).join('\n')}
  }`,
        ).join('');
    }
    return (
        (float ? '' : DOT) +
        HEADER +
        bindings +
        helpers +
        /* wgsl */ `
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {${accumulate}${write}
}`
    );
}

/**
 * Decoder input: dst = saturate(nearest_upsample(up) + skip). u.dims = (W, H) of skip / dst.
 * Dispatch (ceil(W / 8), ceil(H / 8), 1).
 */
export function upAddShader(c: number): string {
    const CW = c / 4;
    return (
        HEADER +
        /* wgsl */ `
@group(0) @binding(1) var<storage, read> up: array<u32>;
@group(0) @binding(2) var<storage, read> skip: array<u32>;
@group(0) @binding(3) var<storage, read_write> dst: array<u32>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let W = u.dims.x; let H = u.dims.y;
  if (gid.x >= W || gid.y >= H) { return; }
  let si = ((gid.y + 1u) * (W + 2u) + gid.x + 1u) * ${CW}u;
  let ui = ((gid.y / 2u + 1u) * (W / 2u + 2u) + gid.x / 2u + 1u) * ${CW}u;
  // saturating add of four u8 at once, on the packed words
  for (var j = 0u; j < ${CW}u; j++) {
    let x = up[ui + j] ^ ${XOR}; let y = skip[si + j] ^ ${XOR};
    let sum = ((x & 0x7f7f7f7fu) + (y & 0x7f7f7f7fu)) ^ ((x ^ y) & 0x80808080u);
    let carry = ((x & y) | ((x | y) & ~sum)) & 0x80808080u;
    dst[si + j] = (sum | ((carry >> 7u) * 255u)) ^ ${XOR};
  }
}`
    );
}

const NAN_TO_ZERO = /* wgsl */ `
fn nz1(x: f32) -> f32 { return select(x, 0.0, (bitcast<u32>(x) & 0x7fffffffu) > 0x7f800000u); }
fn nz(v: vec4<f32>) -> vec4<f32> { return vec4<f32>(nz1(v.x), nz1(v.y), nz1(v.z), nz1(v.w)); }
`;

const FRAME = /* wgsl */ `
// Per frame parameters of the temporal filter
struct Frame {
  jitter: vec2<f32>,      // of this frame, in input pixels
  prevJitter: vec2<f32>,
  motionScale: vec2<f32>, // 0 on the first frame
  invScale: vec2<f32>,    // input size / output size
  upscale: vec2<f32>,     // output size / input size
  accum: f32,             // history retention, 0 on the first frame
  threshold: f32,         // disocclusion threshold, 0 on the first frame
  depthM: vec2<f32>,      // hardware depth: linear = depthM.y / (depth - depthM.x)
  hwDepth: f32,
  history: f32,           // 0 on the first frame: the history reads as zero
}
const FLT_MAX = 3.4028234e38;
`;

const PU = /* wgsl */ `
fn pu1(y: f32) -> f32 {
  if (y <= 1.57945760e-06) { return 1.41283765e+03 * y; }
  if (y <= 3.22087631e-02) { return 1.64593172e+00 * pow(y, 4.31384981e-01) - 2.94139609e-03; }
  return 1.92653254e-01 * log(y + 6.26026094e-03) + 9.98620152e-01;
}
`;

/** WGSL for 4x4 weights stored as half floats: exact for integers up to 2048, half the reads. */
export const HALF = /* wgsl */ `
struct Half4x4 { a: vec4<u32>, b: vec4<u32> }
fn unpackHalf(v: vec2<u32>) -> vec4<f32> { return vec4<f32>(unpack2x16float(v.x), unpack2x16float(v.y)); }
fn half4x4(m: Half4x4) -> mat4x4<f32> { return mat4x4<f32>(unpackHalf(m.a.xy), unpackHalf(m.a.zw), unpackHalf(m.b.xy), unpackHalf(m.b.zw)); }
`;

/** Input vec4s of the embedding: 9 channels (spatial) or 26 (temporal). */
export const embedInputs = (temporal: boolean) => (temporal ? 7 : 3);

/**
 * Input embedding: the network's input channels of each pixel, two 1x1 convolutions in FP16 (FP32
 * accumulate) and a 2x2 pixel unshuffle. u.dims = (W/2, H/2 of the padded output, output width,
 * output height), u.f.x = 1 / PU(65504).
 * `wa` = conv_a as [16 hidden vec4][N input vec4] mat4x4 (column = input channel, row = hidden
 * channel), then conv_b as [8 output vec4][16 hidden vec4]. `wb` = conv_a bias [16], conv_b bias [8].
 * Dispatch (ceil(W/2 / 8), ceil(H/2 / 8), 1).
 *
 * Spatial: color (PU encoded), albedo, normal.
 * Temporal: every output pixel takes the nearest input pixel (unjittered). Besides the AOVs it gets
 * the fractional source position, the disocclusion mask and depth slope, the motion speed, and the
 * previous output and hidden state warped by the dilated motion (4x4 Catmull-Rom, clamped to the
 * range of the inner 2x2 taps), which are also stored for the pyramid pass.
 *
 * `metal`, for Apple GPUs: hides the bound of the loop over the four pixels from the compiler (u.f.w
 * is 0), which unrolls it in the short spatial shader and then takes 15 times as long; and keeps the
 * bias out of the fused multiply-adds, as in the reference.
 * `half`: `wa` holds half floats (the weights are FP16, so nothing is lost).
 */
export function embedShader(temporal: boolean, metal = false, half = false): string {
    const h16 = [...Array(16).keys()];
    const o8 = [...Array(8).keys()];
    const N = embedInputs(temporal);
    const xs = [...Array(N).keys()];
    const sum = (v: string) => (metal ? `pin(${v})` : v);
    const wa = (i: number) => (half ? `half4x4(wa[${i}])` : `wa[${i}]`);
    const spatialCode = /* wgsl */ `
      let c = clamp(nz(textureLoad(colorTex, p, 0) * exposure[0]).rgb, vec3<f32>(0.0), vec3<f32>(3.4028234e38));
      let a = clamp(nz(textureLoad(albedoTex, p, 0)).rgb, vec3<f32>(0.0), vec3<f32>(1.0));
      let n = clamp(nz(textureLoad(normalTex, p, 0)).rgb, vec3<f32>(-1.0), vec3<f32>(1.0)) * 0.5 + 0.5;
      x0 = quantizeToF16(vec4<f32>(pu1(c.r) * u.f.x, pu1(c.g) * u.f.x, pu1(c.b) * u.f.x, a.r));
      x1 = quantizeToF16(vec4<f32>(a.g, a.b, n.r, n.g));
      x2 = vec4<f32>(quantizeToF16(n.b), 0.0, 0.0, 0.0);`;
    const temporalCode = /* wgsl */ `
      let inMax = vec2<i32>(textureDimensions(colorTex)) - vec2<i32>(1);
      let sf = (vec2<f32>(p) + vec2<f32>(0.5)) * fr.invScale + fr.jitter;
      let sfl = floor(sf);
      let s = clamp(vec2<i32>(sfl), vec2<i32>(0), inMax);
      let c = clamp(nz(textureLoad(colorTex, s, 0) * exposure[0]).rgb, vec3<f32>(0.0), vec3<f32>(FLT_MAX));
      let a = clamp(nz(textureLoad(albedoTex, s, 0)).rgb, vec3<f32>(0.0), vec3<f32>(1.0));
      let sa = clamp(nz(textureLoad(specularTex, s, 0)).rgb, vec3<f32>(0.0), vec3<f32>(1.0));
      let n = clamp(nz(textureLoad(normalTex, s, 0)).rgb, vec3<f32>(-1.0), vec3<f32>(1.0)) * 0.5 + 0.5;
      let rough = clamp(nz1(textureLoad(roughnessTex, s, 0).r), 0.0, 1.0);
      let rm = textureLoad(motionTex, s, 0).xy * fr.motionScale;
      let raw = clamp(vec2<f32>(nz1(rm.x), nz1(rm.y)), vec2<f32>(-65504.0), vec2<f32>(65504.0)) * fr.upscale;
      let speed = sqrt(raw.x * raw.x + raw.y * raw.y);
      let dm = textureLoad(dmsTex, s, 0); // dilated motion x, y, disocclusion, depth slope

      // Previous output and hidden state at the position this pixel had in the previous frame
      let pp = vec2<f32>(p) + dm.xy * fr.upscale;
      let pfl = clamp(floor(pp), vec2<f32>(-1.0e9), vec2<f32>(1.0e9));
      let t = pp - pfl;
      let i0 = vec2<i32>(pfl);
      let wx = catmullRom(t.x);
      let wy = catmullRom(t.y);
      let hMax = vec2<i32>(u.dims.zw) - vec2<i32>(1);
      var so = vec4<f32>(0.0); var sh = vec4<f32>(0.0);
      var loO = vec4<f32>(FLT_MAX); var hiO = vec4<f32>(-FLT_MAX);
      var loH = vec4<f32>(FLT_MAX); var hiH = vec4<f32>(-FLT_MAX);
      for (var kh = 0; kh < 4; kh++) {
        for (var kw = 0; kw < 4; kw++) {
          let q = i0 + vec2<i32>(kw - 1, kh - 1);
          let inside = q.x >= 0 && q.y >= 0 && q.x <= hMax.x && q.y <= hMax.y;
          let w = select(0.0, wx[kw] * wy[kh], inside);
          let qc = clamp(q, vec2<i32>(0), hMax);
          let vo = textureLoad(historyOutput, qc, 0) * fr.history;
          let vh = textureLoad(historyHidden, qc, 0) * fr.history;
          so += vo * w;
          sh += vh * w;
          if ((kh == 1 || kh == 2) && (kw == 1 || kw == 2)) {
            let io = select(vec4<f32>(0.0), vo, inside);
            let ih = select(vec4<f32>(0.0), vh, inside);
            loO = min(loO, io); hiO = max(hiO, io);
            loH = min(loH, ih); hiH = max(hiH, ih);
          }
        }
      }
      so = min(max(so, loO), hiO);
      sh = min(max(sh, loH), hiH);
      textureStore(warpedOutput, p, so);
      textureStore(warpedHidden, p, sh);
      let pc = clamp(nz(so * exposure[0]).rgb, vec3<f32>(0.0), vec3<f32>(FLT_MAX));
      let po = vec3<f32>(pu1(pc.r), pu1(pc.g), pu1(pc.b)) * u.f.x;
      let frac = sf - sfl;
      x0 = quantizeToF16(vec4<f32>(pu1(c.r) * u.f.x, pu1(c.g) * u.f.x, pu1(c.b) * u.f.x, a.r));
      x1 = quantizeToF16(vec4<f32>(a.g, a.b, sa.r, sa.g));
      x2 = quantizeToF16(vec4<f32>(sa.b, n));
      x3 = quantizeToF16(vec4<f32>(rough, dm.z, dm.w, frac.x));
      x4 = quantizeToF16(vec4<f32>(frac.y, clamp(speed, 0.0, 1.0), clamp(speed * 0.015625, 0.0, 1.0), po.r));
      x5 = quantizeToF16(vec4<f32>(po.g, po.b, sh.x, sh.y));
      x6 = vec4<f32>(quantizeToF16(sh.zw), 0.0, 0.0);`;
    const temporalBindings = /* wgsl */ `
@group(0) @binding(8) var<uniform> fr: Frame;
@group(0) @binding(9) var specularTex: texture_2d<f32>;
@group(0) @binding(10) var roughnessTex: texture_2d<f32>;
@group(0) @binding(11) var motionTex: texture_2d<f32>;
@group(0) @binding(12) var dmsTex: texture_2d<f32>;
@group(0) @binding(13) var historyOutput: texture_2d<f32>;
@group(0) @binding(14) var historyHidden: texture_2d<f32>;
@group(0) @binding(15) var warpedOutput: texture_storage_2d<rgba16float, write>;
@group(0) @binding(16) var warpedHidden: texture_storage_2d<rgba16float, write>;

fn catmullRom(t: f32) -> vec4<f32> {
  let t2 = t * t;
  return vec4<f32>(t * (-0.5 + t * (1.0 - 0.5 * t)), 1.0 + t2 * (-2.5 + 1.5 * t),
                   t * (0.5 + t * (2.0 - 1.5 * t)), t2 * (-0.5 + 0.5 * t));
}`;
    return (
        HEADER +
        NAN_TO_ZERO +
        (temporal ? FRAME : '') +
        PU +
        (half ? HALF : '') +
        /* wgsl */ `
@group(0) @binding(1) var<storage, read> exposure: array<f32>;
@group(0) @binding(2) var<storage, read> wa: array<${half ? 'Half4x4' : 'mat4x4<f32>'}>;
@group(0) @binding(3) var colorTex: texture_2d<f32>;
@group(0) @binding(4) var albedoTex: texture_2d<f32>;
@group(0) @binding(5) var normalTex: texture_2d<f32>;
@group(0) @binding(6) var<storage, read_write> dst: array<u32>;
@group(0) @binding(7) var<storage, read> wb: array<vec4<f32>>;
${temporal ? temporalBindings : ''}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let W = u.dims.x; let H = u.dims.y;
  if (gid.x >= W || gid.y >= H) { return; }
${o8.map((v) => `  var o${v} = vec4<u32>(0u);`).join('\n')}
  for (var sub = 0u; sub < 4u${metal ? ' + bitcast<u32>(u.f.w)' : ''}; sub++) {
    let p = vec2<u32>(2u * gid.x + (sub & 1u), 2u * gid.y + (sub >> 1u));
${xs.map((i) => `    var x${i} = vec4<f32>(0.0);`).join('\n')}
    if (p.x < u.dims.z && p.y < u.dims.w) {${temporal ? temporalCode : spatialCode}
    }
${h16.map((k) => `    let h${k} = quantizeToF16(max(${sum(xs.map((i) => `${wa(N * k + i)} * x${i}`).join(' + '))} + wb[${k}], vec4<f32>(0.0)));`).join('\n')}
    // channel 4c + 2i + j of the unshuffled tensor: byte (2i + j) of word c
${o8
    .map(
        (v) =>
            `    o${v} |= vec4<u32>(clamp(round(${sum(h16.map((k) => `${wa(16 * N + 16 * v + k)} * h${k}`).join(' + '))} + wb[${16 + v}]), vec4<f32>(0.0), vec4<f32>(255.0))) << vec4<u32>(8u * sub);`,
    )
    .join('\n')}
  }
  let di = ((gid.y + 1u) * (W + 2u) + gid.x + 1u) * 32u;
${o8.map((v) => [0, 1, 2, 3].map((c) => `  dst[di + ${4 * v + c}u] = o${v}[${c}] ^ ${XOR};`).join('\n')).join('\n')}
}`
    );
}

/**
 * Level 0 of the color pyramid: the linear color, clamped to FP16 range and replicated into the
 * padding. u.dims = (padded W, padded H, image width, image height). Dispatch over the padded size.
 */
export const PYRAMID_BASE_SHADER =
    HEADER +
    NAN_TO_ZERO +
    /* wgsl */ `
@group(0) @binding(1) var colorTex: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = min(gid.xy, u.dims.zw - vec2<u32>(1u));
  let c = clamp(nz(textureLoad(colorTex, p, 0)), vec4<f32>(0.0), vec4<f32>(65504.0));
  textureStore(dst, gid.xy, c);
}`;

/** Next pyramid level: 2x2 average. u.dims = (W, H) of the destination. */
export const PYRAMID_DOWN_SHADER =
    HEADER +
    /* wgsl */ `
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = 2u * gid.xy;
  let s = textureLoad(srcTex, p, 0) + textureLoad(srcTex, p + vec2<u32>(1u, 0u), 0)
        + textureLoad(srcTex, p + vec2<u32>(0u, 1u), 0) + textureLoad(srcTex, p + vec2<u32>(1u, 1u), 0);
  textureStore(dst, gid.xy, s * 0.25);
}`;

// Feature i of the pixel whose words start at `base` in the buffer `fe`.
// E3M4: sign, 3 bit exponent, 4 bit mantissa, in steps of 1/32
const FEAT = /* wgsl */ `
fn feat(base: u32, i: u32) -> f32 {
  let c = (fe[base + (i >> 2u)] >> ((i & 3u) * 8u)) & 0xffu;
  let e = (c >> 4u) & 7u;
  let m = c & 15u;
  let mag = f32(select(m, (16u + m) << (max(e, 1u) - 1u), e > 0u)) * 0.03125;
  return select(mag, -mag, c >= 128u);
}`;

export interface FilterSpec {
    /** filter kernel size (5 spatial, 3 temporal) */
    K: number;
    /** words per pixel of the feature buffer */
    featureWords: number;
    /** blend with the learned 2x upsample of the coarser level's result */
    coarse: boolean;
    /** the finest level: clamp to >= 0 */
    final: boolean;
    /** also store the result before that clamp (the temporal filter's history; needs `coarse`) */
    history?: boolean;
}

/**
 * One level of the kernel-predicting filter: softmaxed KxK kernel on the pyramid level, blended
 * with a softmaxed 2x2 upsample of the coarser result. u.dims = (W, H of the level, output W, H).
 * Dispatch over the output size.
 */
export function filterShader(s: FilterSpec): string {
    const KK = s.K * s.K;
    const P = s.K >> 1;
    return (
        HEADER +
        /* wgsl */ `
@group(0) @binding(1) var<storage, read> fe: array<u32>;
@group(0) @binding(2) var img: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
${s.coarse ? '@group(0) @binding(4) var coarse: texture_2d<f32>;' : ''}
${s.history ? '@group(0) @binding(5) var history: texture_storage_2d<rgba16float, write>;' : ''}
${FEAT}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.z || gid.y >= u.dims.w) { return; }
  let W = i32(u.dims.x); let H = i32(u.dims.y);
  let base = (gid.y * u.dims.x + gid.x) * ${s.featureWords}u;
  let p = vec2<i32>(gid.xy);

  var l: array<f32, ${KK}>;
  var mx = -1e30;
  for (var i = 0u; i < ${KK}u; i++) { l[i] = feat(base, i); mx = max(mx, l[i]); }
  var sum = vec4<f32>(0.0);
  var wsum = 0.0;
  for (var j = 0; j < ${s.K}; j++) {
    for (var i = 0; i < ${s.K}; i++) {
      let w = exp(l[j * ${s.K} + i] - mx);
      let q = clamp(p + vec2<i32>(i - ${P}, j - ${P}), vec2<i32>(0), vec2<i32>(W - 1, H - 1));
      sum += w * textureLoad(img, q, 0);
      wsum += w;
    }
  }
  var out = sum / wsum;
${
    s.coarse
        ? /* wgsl */ `
  let u0 = feat(base, ${KK}u); let u1 = feat(base, ${KK + 1}u); let u2 = feat(base, ${KK + 2}u); let u3 = feat(base, ${KK + 3}u);
  let um = max(max(u0, u1), max(u2, u3));
  let uw = vec4<f32>(exp(u0 - um), exp(u1 - um), exp(u2 - um), exp(u3 - um));
  let cmax = vec2<i32>(W / 2 - 1, H / 2 - 1);
  let cp = (p - vec2<i32>(1)) >> vec2<u32>(1u); // floor((p - 1) / 2)
  let up = (uw.x * textureLoad(coarse, clamp(cp, vec2<i32>(0), cmax), 0)
          + uw.y * textureLoad(coarse, clamp(cp + vec2<i32>(1, 0), vec2<i32>(0), cmax), 0)
          + uw.z * textureLoad(coarse, clamp(cp + vec2<i32>(0, 1), vec2<i32>(0), cmax), 0)
          + uw.w * textureLoad(coarse, clamp(cp + vec2<i32>(1, 1), vec2<i32>(0), cmax), 0)) / (uw.x + uw.y + uw.z + uw.w);
  let blend = 1.0 / (1.0 + exp(-feat(base, ${KK + 4}u)));
  out = out + blend * (up - out);`
        : ''
}
  ${s.history ? 'textureStore(history, gid.xy, out);' : ''}
  ${s.final ? 'out = max(out, vec4<f32>(0.0));' : ''}
  textureStore(dst, gid.xy, out);
}`
    );
}

/**
 * Autoexposure, step 1: mean luminance of each bin (at most 16 px). u.dims = (image W, H, bins
 * across, bins down). Dispatch (ceil(bins across / 8), ceil(bins down / 8), 1).
 */
export const EXPOSURE_BINS_SHADER =
    HEADER +
    /* wgsl */ `
@group(0) @binding(1) var colorTex: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> bins: array<f32>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let nw = u.dims.z; let nh = u.dims.w;
  if (gid.x >= nw || gid.y >= nh) { return; }
  let x0 = gid.x * u.dims.x / nw; let x1 = (gid.x + 1u) * u.dims.x / nw;
  let y0 = gid.y * u.dims.y / nh; let y1 = (gid.y + 1u) * u.dims.y / nh;
  var sum = 0.0;
  for (var y = y0; y < y1; y++) {
    for (var x = x0; x < x1; x++) {
      sum += dot(textureLoad(colorTex, vec2<u32>(x, y), 0).rgb, vec3<f32>(0.212671, 0.715160, 0.072169));
    }
  }
  bins[gid.y * nw + gid.x] = sum / f32((x1 - x0) * (y1 - y0));
}`;

/**
 * Autoexposure, step 2: exposure = 0.18 / geometric mean of the bins. Dispatch (1, 1, 1).
 * exposure[1] is the weight of the new value: 1 stores it as is, less blends the brightness
 * (1 / exposure) with the previous frame's, which is also the fallback for a black frame.
 */
export const EXPOSURE_REDUCE_SHADER =
    HEADER +
    /* wgsl */ `
@group(0) @binding(1) var<storage, read> bins: array<f32>;
@group(0) @binding(2) var<storage, read_write> exposure: array<f32>;
@compute @workgroup_size(1)
fn main() {
  let n = u.dims.z * u.dims.w;
  var sum = 0.0;
  var count = 0.0;
  for (var i = 0u; i < n; i++) {
    let b = bins[i];
    if (b > 1e-8) { sum += log2(b); count += 1.0; }
  }
  let weight = exposure[1];
  let prev = select(1.0, exposure[0], weight < 1.0);
  var e = prev;
  if (count > 0.0) { e = 0.18 / exp2(sum / count); }
  if (!(e > 0.0 && e < 3.0e38)) { e = prev; }
  if (weight < 1.0) { e = 1.0 / (weight / e + (1.0 - weight) / prev); }
  exposure[0] = e;
}`;

/**
 * Temporal filter, first pass, at input resolution: motion and depth of the closest pixel in each
 * 3x3 neighborhood, the depth slope, and the disocclusion mask (1 = the history is valid): the
 * previous frame's dilated depth at the reprojected position, compared with the depth this point
 * had then. u.dims = (input W, H). Writes (motion x, y, mask, slope) and this frame's dilated depth.
 */
export const DISOCCLUSION_SHADER =
    HEADER +
    NAN_TO_ZERO +
    FRAME +
    /* wgsl */ `
@group(0) @binding(1) var<uniform> fr: Frame;
@group(0) @binding(2) var motionTex: texture_2d<f32>;
@group(0) @binding(3) var depthTex: texture_2d<f32>;
@group(0) @binding(4) var prevDepth: texture_2d<f32>;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var depthOut: texture_storage_2d<r32float, write>;

// Linear depth; sky and invalid values (<= 0, NaN, infinite) become FLT_MAX
fn depthAt(q: vec2<i32>) -> f32 {
  let v = textureLoad(depthTex, q, 0).r;
  let finite = (bitcast<u32>(v) & 0x7fffffffu) < 0x7f800000u;
  var d = v;
  if (fr.hwDepth > 0.5) { d = fr.depthM.y / (clamp(v, 0.0, 1.0) - fr.depthM.x); }
  let ok = finite && (bitcast<u32>(d) & 0x7fffffffu) < 0x7f800000u && d > 0.0 && d < FLT_MAX;
  return select(FLT_MAX, d, ok);
}
// Scaled motion, and the depth delta
fn motionAt(q: vec2<i32>) -> vec3<f32> {
  let m = textureLoad(motionTex, q, 0).xyz;
  let xy = clamp(vec2<f32>(nz1(m.x * fr.motionScale.x), nz1(m.y * fr.motionScale.y)), vec2<f32>(-65504.0), vec2<f32>(65504.0));
  return vec3<f32>(xy, clamp(nz1(m.z), -FLT_MAX, FLT_MAX));
}
fn capped(x: f32) -> f32 { return select(x, FLT_MAX, bitcast<u32>(x) == 0x7f800000u); }

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = vec2<i32>(gid.xy);
  let pMax = vec2<i32>(u.dims.xy) - vec2<i32>(1);

  let raw = depthAt(p);
  let m0 = motionAt(p);
  var dil = raw;
  var mv = m0.xy;
  var cur = capped(raw + m0.z);
  for (var k = 0; k < 9; k++) {
    if (k == 4) { continue; }
    let q = clamp(p + vec2<i32>(k % 3 - 1, k / 3 - 1), vec2<i32>(0), pMax);
    let d = depthAt(q);
    let m = motionAt(q);
    if (d < dil) { dil = d; mv = m.xy; }
    cur = min(cur, capped(d + m.z));
  }
  let slope = (raw - dil) / max(raw, 1.1754944e-38);

  let pos = vec2<f32>(p) + (mv + (fr.prevJitter - fr.jitter));
  let fl = clamp(floor(pos), vec2<f32>(-1.0e9), vec2<f32>(1.0e9));
  let f = pos - fl;
  let i0 = vec2<i32>(fl);
  var mask = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2<i32>(k & 1, k >> 1);
    let q = i0 + o;
    let prev = textureLoad(prevDepth, clamp(q, vec2<i32>(0), pMax), 0).r;
    let rel = abs((cur - prev) / max(prev, 1e-7));
    let inside = q.x >= 0 && q.y >= 0 && q.x <= pMax.x && q.y <= pMax.y;
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    mask += select(0.0, w, inside && rel < fr.threshold);
  }
  textureStore(dst, p, vec4<f32>(mv, max(mask, 0.0), slope));
  textureStore(depthOut, p, vec4<f32>(dil, 0.0, 0.0, 0.0));
}`;

/**
 * Temporal filter, level 0 of the pyramid: a learned 3x3 resample of the (lower resolution) color,
 * blended with the warped previous output, replicated into the padding. Also updates the hidden
 * state. Both blends are gated by the network's history gate. u.dims = (padded W, padded H, output
 * W, H); `featureBase` is the first of the 16 features this pass reads.
 */
export function temporalPyramidShader(featureWords: number, featureBase: number): string {
    const B = featureBase;
    return (
        HEADER +
        NAN_TO_ZERO +
        FRAME +
        /* wgsl */ `
@group(0) @binding(1) var<uniform> fr: Frame;
@group(0) @binding(2) var<storage, read> fe: array<u32>;
@group(0) @binding(3) var colorTex: texture_2d<f32>;
@group(0) @binding(4) var warpedOutput: texture_2d<f32>;
@group(0) @binding(5) var warpedHidden: texture_2d<f32>;
@group(0) @binding(6) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var hiddenOut: texture_storage_2d<rgba16float, write>;
${FEAT}
fn sigmoid(x: f32) -> f32 { return 1.0 / (1.0 + exp(-x)); }

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = min(gid.xy, u.dims.zw - vec2<u32>(1u));
  let base = (p.y * u.dims.x + p.x) * ${featureWords}u;
  let gate = sigmoid(feat(base, ${B + 5}u));

  if (gid.x < u.dims.z && gid.y < u.dims.w) {
    let hNew = vec4<f32>(sigmoid(feat(base, ${B}u)), sigmoid(feat(base, ${B + 1}u)), sigmoid(feat(base, ${B + 2}u)), sigmoid(feat(base, ${B + 3}u)));
    let hw = sigmoid(feat(base, ${B + 4}u)) * gate * fr.accum;
    textureStore(hiddenOut, p, hNew + hw * (textureLoad(warpedHidden, p, 0) - hNew));
  }

  var l: array<f32, 9>;
  var mx = -1e30;
  for (var i = 0u; i < 9u; i++) { l[i] = feat(base, ${B + 6}u + i); mx = max(mx, l[i]); }
  let inMax = vec2<i32>(textureDimensions(colorTex)) - vec2<i32>(1);
  let s0 = vec2<i32>(floor((vec2<f32>(p) + vec2<f32>(0.5)) * fr.invScale + fr.jitter));
  var sum = vec4<f32>(0.0);
  var wsum = 0.0;
  for (var j = 0; j < 3; j++) {
    for (var i = 0; i < 3; i++) {
      let w = exp(l[j * 3 + i] - mx);
      let q = clamp(s0 + vec2<i32>(i - 1, j - 1), vec2<i32>(0), inMax);
      sum += w * clamp(nz(textureLoad(colorTex, q, 0)), vec4<f32>(0.0), vec4<f32>(65504.0));
      wsum += w;
    }
  }
  let v = sum / wsum;
  let hist = sigmoid(feat(base, ${B + 15}u)) * gate * fr.accum;
  textureStore(dst, gid.xy, v + hist * (textureLoad(warpedOutput, p, 0) - v));
}`
    );
}
