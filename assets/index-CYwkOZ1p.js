(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),e.crossOrigin===`use-credentials`?t.credentials=`include`:e.crossOrigin===`anonymous`?t.credentials=`omit`:t.credentials=`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})();var e=16855;function t(e){let t=e&32768?-1:1,n=e>>10&31,r=e&1023;return n===0?t*r*2**-24:n===31?r?NaN:t*(1/0):t*(1+r/1024)*2**(n-15)}function n(n){let r=new DataView(n);if(r.getUint16(0,!0)!==e)throw Error(`OIDN 3 weights: not a TZA file`);let i=r.getUint8(2);if(i!==3)throw Error(`OIDN 3 weights: expected TZA version 3, got ${i}`);let a=Number(r.getBigUint64(4,!0)),o=r.getUint32(a,!0);a+=4;let s=new TextDecoder,c=new Map;for(let e=0;e<o;e++){let e=r.getUint16(a,!0);a+=2;let i=s.decode(new Uint8Array(n,a,e));a+=e;let o=r.getUint8(a);a+=1;let l=[];for(let e=0;e<o;e++,a+=4)l.push(r.getUint32(a,!0));a+=o;let u=String.fromCharCode(r.getUint8(a)),d=r.getUint8(a+1);a+=2;let f=Number(r.getBigUint64(a,!0));if(a+=16,d!==0)throw Error(`OIDN 3 weights: ${i} is compressed, which is not supported`);let p=l.reduce((e,t)=>e*t,1),m;if(u===`f`)m=new Float32Array(n.slice(f,f+4*p));else if(u===`h`){let e=new Uint16Array(n.slice(f,f+2*p));m=Float32Array.from(e,t)}else if(u===`b`)m=new Int8Array(n.slice(f,f+p));else if(u===`B`)m=new Uint8Array(n.slice(f,f+p));else throw Error(`OIDN 3 weights: ${i} has unknown data type '${u}'`);c.set(i,{shape:l,dtype:u,data:m})}return c}var r=`0x80808080u`,i=`
struct U { dims: vec4<u32>, f: vec4<f32> }
@group(0) @binding(0) var<uniform> u: U;
// four u8 in a word (bytes stored XOR 0x80, see above)
fn unpackU8(w: u32) -> vec4<u32> { return (vec4<u32>(w ^ ${r}) >> vec4<u32>(0u, 8u, 16u, 24u)) & vec4<u32>(255u); }
// a * b rounded on its own. A compiler may fuse a * b + c into one operation with one rounding
// (Vulkan and Metal do); the reference rounds the product first, and so does this: u.f.w is 0, which
// the compiler cannot know. Only for shaders whose uniform leaves f.w at 0 (the convolutions).
fn prod(a: vec4<f32>, b: vec4<f32>) -> vec4<f32> { return a * b + vec4<f32>(u.f.w); }
fn packU8(v: vec4<u32>) -> u32 { return (v.x | (v.y << 8u) | (v.z << 16u) | (v.w << 24u)) ^ ${r}; }
`,a=`requires packed_4x8_integer_dot_product;
`;function o(e){let t=e.group,n=t/4,r=e.cin/4,o=e.cout/4,s=e.k,c=s===3?0:1,l=e.pool?1:e.block??1;if(e.cin%4||e.cout%t)throw Error(`convShader: bad channel counts`);if(e.out===`fe`&&t!==16)throw Error(`convShader: features need group 16`);let u=[...Array(n).keys()],d=[...Array(t).keys()],f=e.kernel===`float`,p=e.pool?[[0,0],[1,0],[0,1],[1,1]]:[...Array(l).keys()].map(e=>[e,0]),m=p.map((e,t)=>t),h=(e,t=`  `)=>m.flatMap(n=>u.map(r=>t+e(n,r))).join(`
`),g=`
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${f?`mat4x4<f32>`:`u32`}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${e.residual?`@group(0) @binding(5) var<storage, read> res: array<u32>;`:``}
fn val(a: vec4<i32>, p: u32) -> vec4<f32> { return prod(vec4<f32>(a), pr[p].s) + pr[p].b; }
`,_=`
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let g = gid.z;
  let px = gid.x * ${e.pool?2:l}u; let py = gid.y * ${e.pool?2:1}u;
  if (px >= W || py >= H) { return; }
${h((e,t)=>`var a${e}_${t} = ${f?`vec4<i32>(0)`:`pr[g * ${n}u + ${t}u].k`};`)}
  var wi = g * ${s*s*r*(f?n:t)}u;
  for (var ky = 0u; ky < ${s}u; ky++) {
    for (var kx = 0u; kx < ${s}u; kx++) {
${m.map(e=>`      let r${e} = ((py + ${p[e][1]+c}u + ky) * W2 + px + ${p[e][0]+c}u + kx) * ${r}u;`).join(`
`)}
${f?`${h((e,t)=>`var f${e}_${t} = vec4<f32>(0.0);`,`      `)}
      for (var c = 0u; c < ${r}u; c++) {
${u.map(e=>`        let m${e} = wt[wi + ${e}u];`).join(`
`)}
${m.map(e=>`        let x${e} = vec4<f32>(unpackU8(src[r${e} + c]));`).join(`
`)}
${h((e,t)=>`f${e}_${t} += m${t} * x${e};`,`        `)}
        wi += ${n}u;
      }
${h((e,t)=>`a${e}_${t} += vec4<i32>(f${e}_${t});`,`      `)}`:`      for (var c = 0u; c < ${r}u; c++) {
${d.map(e=>`        let w${e} = wt[wi + ${e}u];`).join(`
`)}
${m.map(e=>`        let s${e} = src[r${e} + c];`).join(`
`)}
${h((e,t)=>`a${e}_${t} += vec4<i32>(${[0,1,2,3].map(n=>`dot4I8Packed(s${e}, w${4*t+n})`).join(`, `)});`,`        `)}
        wi += ${t}u;
      }`}
    }
  }`,v=(t,r)=>`clamp(round(${e.residual?`val(a${t}_${r}, g * ${n}u + ${r}u) + prod(vec4<f32>(unpackU8(res[((py + ${p[t][1]+1}u) * W2 + px + ${p[t][0]+1}u) * ${o}u + g * ${n}u + ${r}u])), vec4<f32>(u.f.x))`:`val(a${t}_${r}, g * ${n}u + ${r}u)`}), vec4<f32>(0.0), vec4<f32>(255.0))`,y,b=``;return e.out===`fe`?(b=`
fn e3m4(x: vec4<f32>) -> vec4<u32> {
  let mag = min(abs(x), vec4<f32>(1984.0));
  let sh = vec4<u32>(mag >= vec4<f32>(32.0)) + vec4<u32>(mag >= vec4<f32>(64.0)) + vec4<u32>(mag >= vec4<f32>(128.0))
         + vec4<u32>(mag >= vec4<f32>(256.0)) + vec4<u32>(mag >= vec4<f32>(512.0)) + vec4<u32>(mag >= vec4<f32>(1024.0));
  let code = (sh << vec4<u32>(4u)) + vec4<u32>(round(mag / vec4<f32>(vec4<u32>(1u) << sh)));
  return code + (vec4<u32>(x < vec4<f32>(0.0)) << vec4<u32>(7u));
}`,y=m.map(e=>`
  if (px + ${e}u < W) {
${u.map(t=>`    let c${t} = e3m4(val(a${e}_${t}, g * 4u + ${t}u));`).join(`
`)}
    for (var sub = 0u; sub < 4u; sub++) {
      let di = ((2u * py + (sub >> 1u)) * 2u * W + 2u * (px + ${e}u) + (sub & 1u)) * ${o/4}u + g;
      dst[di] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);
    }
  }`).join(``)):y=e.pool?`
  let di = ((gid.y + 1u) * (W / 2u + 2u) + gid.x + 1u) * ${o}u + g * ${n}u;
${u.map(e=>`  dst[di + ${e}u] = packU8(vec4<u32>(max(max(${v(0,e)}, ${v(1,e)}), max(${v(2,e)}, ${v(3,e)}))));`).join(`
`)}`:m.map(e=>`
  if (px + ${e}u < W) {
    let di = ((py + 1u) * W2 + px + ${e+1}u) * ${o}u + g * ${n}u;
${u.map(t=>`    dst[di + ${t}u] = packU8(vec4<u32>(${v(e,t)}));`).join(`
`)}
  }`).join(``),(f?``:a)+i+g+b+`
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {${_}${y}
}`}function s(e){let t=e/4;return i+`
@group(0) @binding(1) var<storage, read> up: array<u32>;
@group(0) @binding(2) var<storage, read> skip: array<u32>;
@group(0) @binding(3) var<storage, read_write> dst: array<u32>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let W = u.dims.x; let H = u.dims.y;
  if (gid.x >= W || gid.y >= H) { return; }
  let si = ((gid.y + 1u) * (W + 2u) + gid.x + 1u) * ${t}u;
  let ui = ((gid.y / 2u + 1u) * (W / 2u + 2u) + gid.x / 2u + 1u) * ${t}u;
  // saturating add of four u8 at once, on the packed words
  for (var j = 0u; j < ${t}u; j++) {
    let x = up[ui + j] ^ ${r}; let y = skip[si + j] ^ ${r};
    let sum = ((x & 0x7f7f7f7fu) + (y & 0x7f7f7f7fu)) ^ ((x ^ y) & 0x80808080u);
    let carry = ((x & y) | ((x | y) & ~sum)) & 0x80808080u;
    dst[si + j] = (sum | ((carry >> 7u) * 255u)) ^ ${r};
  }
}`}var c=`
fn nz1(x: f32) -> f32 { return select(x, 0.0, (bitcast<u32>(x) & 0x7fffffffu) > 0x7f800000u); }
fn nz(v: vec4<f32>) -> vec4<f32> { return vec4<f32>(nz1(v.x), nz1(v.y), nz1(v.z), nz1(v.w)); }
`,l=`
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
`,u=`
fn pu1(y: f32) -> f32 {
  if (y <= 1.57945760e-06) { return 1.41283765e+03 * y; }
  if (y <= 3.22087631e-02) { return 1.64593172e+00 * pow(y, 4.31384981e-01) - 2.94139609e-03; }
  return 1.92653254e-01 * log(y + 6.26026094e-03) + 9.98620152e-01;
}
`,d=e=>e?7:3;function f(e){let t=[...Array(16).keys()],n=[...Array(8).keys()],a=d(e),o=[...Array(a).keys()];return i+c+(e?l:``)+u+`
@group(0) @binding(1) var<storage, read> exposure: array<f32>;
@group(0) @binding(2) var<storage, read> wa: array<mat4x4<f32>>;
@group(0) @binding(3) var colorTex: texture_2d<f32>;
@group(0) @binding(4) var albedoTex: texture_2d<f32>;
@group(0) @binding(5) var normalTex: texture_2d<f32>;
@group(0) @binding(6) var<storage, read_write> dst: array<u32>;
@group(0) @binding(7) var<storage, read> wb: array<vec4<f32>>;
${e?`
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
}`:``}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let W = u.dims.x; let H = u.dims.y;
  if (gid.x >= W || gid.y >= H) { return; }
${n.map(e=>`  var o${e} = vec4<u32>(0u);`).join(`
`)}
  for (var sub = 0u; sub < 4u; sub++) {
    let p = vec2<u32>(2u * gid.x + (sub & 1u), 2u * gid.y + (sub >> 1u));
${o.map(e=>`    var x${e} = vec4<f32>(0.0);`).join(`
`)}
    if (p.x < u.dims.z && p.y < u.dims.w) {${e?`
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
      x6 = vec4<f32>(quantizeToF16(sh.zw), 0.0, 0.0);`:`
      let c = clamp(nz(textureLoad(colorTex, p, 0) * exposure[0]).rgb, vec3<f32>(0.0), vec3<f32>(3.4028234e38));
      let a = clamp(nz(textureLoad(albedoTex, p, 0)).rgb, vec3<f32>(0.0), vec3<f32>(1.0));
      let n = clamp(nz(textureLoad(normalTex, p, 0)).rgb, vec3<f32>(-1.0), vec3<f32>(1.0)) * 0.5 + 0.5;
      x0 = quantizeToF16(vec4<f32>(pu1(c.r) * u.f.x, pu1(c.g) * u.f.x, pu1(c.b) * u.f.x, a.r));
      x1 = quantizeToF16(vec4<f32>(a.g, a.b, n.r, n.g));
      x2 = vec4<f32>(quantizeToF16(n.b), 0.0, 0.0, 0.0);`}
    }
${t.map(e=>`    let h${e} = quantizeToF16(max(${o.map(t=>`wa[${a*e+t}] * x${t}`).join(` + `)} + wb[${e}], vec4<f32>(0.0)));`).join(`
`)}
    // channel 4c + 2i + j of the unshuffled tensor: byte (2i + j) of word c
${n.map(e=>`    o${e} |= vec4<u32>(clamp(round(${t.map(t=>`wa[${16*a+16*e+t}] * h${t}`).join(` + `)} + wb[${16+e}]), vec4<f32>(0.0), vec4<f32>(255.0))) << vec4<u32>(8u * sub);`).join(`
`)}
  }
  let di = ((gid.y + 1u) * (W + 2u) + gid.x + 1u) * 32u;
${n.map(e=>[0,1,2,3].map(t=>`  dst[di + ${4*e+t}u] = o${e}[${t}] ^ ${r};`).join(`
`)).join(`
`)}
}`}var p=i+c+`
@group(0) @binding(1) var colorTex: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = min(gid.xy, u.dims.zw - vec2<u32>(1u));
  let c = clamp(nz(textureLoad(colorTex, p, 0)), vec4<f32>(0.0), vec4<f32>(65504.0));
  textureStore(dst, gid.xy, c);
}`,m=i+`
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = 2u * gid.xy;
  let s = textureLoad(srcTex, p, 0) + textureLoad(srcTex, p + vec2<u32>(1u, 0u), 0)
        + textureLoad(srcTex, p + vec2<u32>(0u, 1u), 0) + textureLoad(srcTex, p + vec2<u32>(1u, 1u), 0);
  textureStore(dst, gid.xy, s * 0.25);
}`,h=`
fn feat(base: u32, i: u32) -> f32 {
  let c = (fe[base + (i >> 2u)] >> ((i & 3u) * 8u)) & 0xffu;
  let e = (c >> 4u) & 7u;
  let m = c & 15u;
  let mag = f32(select(m, (16u + m) << (max(e, 1u) - 1u), e > 0u)) * 0.03125;
  return select(mag, -mag, c >= 128u);
}`;function g(e){let t=e.K*e.K,n=e.K>>1;return i+`
@group(0) @binding(1) var<storage, read> fe: array<u32>;
@group(0) @binding(2) var img: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
${e.coarse?`@group(0) @binding(4) var coarse: texture_2d<f32>;`:``}
${e.history?`@group(0) @binding(5) var history: texture_storage_2d<rgba16float, write>;`:``}
${h}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.z || gid.y >= u.dims.w) { return; }
  let W = i32(u.dims.x); let H = i32(u.dims.y);
  let base = (gid.y * u.dims.x + gid.x) * ${e.featureWords}u;
  let p = vec2<i32>(gid.xy);

  var l: array<f32, ${t}>;
  var mx = -1e30;
  for (var i = 0u; i < ${t}u; i++) { l[i] = feat(base, i); mx = max(mx, l[i]); }
  var sum = vec4<f32>(0.0);
  var wsum = 0.0;
  for (var j = 0; j < ${e.K}; j++) {
    for (var i = 0; i < ${e.K}; i++) {
      let w = exp(l[j * ${e.K} + i] - mx);
      let q = clamp(p + vec2<i32>(i - ${n}, j - ${n}), vec2<i32>(0), vec2<i32>(W - 1, H - 1));
      sum += w * textureLoad(img, q, 0);
      wsum += w;
    }
  }
  var out = sum / wsum;
${e.coarse?`
  let u0 = feat(base, ${t}u); let u1 = feat(base, ${t+1}u); let u2 = feat(base, ${t+2}u); let u3 = feat(base, ${t+3}u);
  let um = max(max(u0, u1), max(u2, u3));
  let uw = vec4<f32>(exp(u0 - um), exp(u1 - um), exp(u2 - um), exp(u3 - um));
  let cmax = vec2<i32>(W / 2 - 1, H / 2 - 1);
  let cp = (p - vec2<i32>(1)) >> vec2<u32>(1u); // floor((p - 1) / 2)
  let up = (uw.x * textureLoad(coarse, clamp(cp, vec2<i32>(0), cmax), 0)
          + uw.y * textureLoad(coarse, clamp(cp + vec2<i32>(1, 0), vec2<i32>(0), cmax), 0)
          + uw.z * textureLoad(coarse, clamp(cp + vec2<i32>(0, 1), vec2<i32>(0), cmax), 0)
          + uw.w * textureLoad(coarse, clamp(cp + vec2<i32>(1, 1), vec2<i32>(0), cmax), 0)) / (uw.x + uw.y + uw.z + uw.w);
  let blend = 1.0 / (1.0 + exp(-feat(base, ${t+4}u)));
  out = out + blend * (up - out);`:``}
  ${e.history?`textureStore(history, gid.xy, out);`:``}
  ${e.final?`out = max(out, vec4<f32>(0.0));`:``}
  textureStore(dst, gid.xy, out);
}`}var _=i+`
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
}`,v=i+`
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
}`,y=i+c+l+`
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
}`;function b(e,t){let n=t;return i+c+l+`
@group(0) @binding(1) var<uniform> fr: Frame;
@group(0) @binding(2) var<storage, read> fe: array<u32>;
@group(0) @binding(3) var colorTex: texture_2d<f32>;
@group(0) @binding(4) var warpedOutput: texture_2d<f32>;
@group(0) @binding(5) var warpedHidden: texture_2d<f32>;
@group(0) @binding(6) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var hiddenOut: texture_storage_2d<rgba16float, write>;
${h}
fn sigmoid(x: f32) -> f32 { return 1.0 / (1.0 + exp(-x)); }

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.dims.x || gid.y >= u.dims.y) { return; }
  let p = min(gid.xy, u.dims.zw - vec2<u32>(1u));
  let base = (p.y * u.dims.x + p.x) * ${e}u;
  let gate = sigmoid(feat(base, ${n+5}u));

  if (gid.x < u.dims.z && gid.y < u.dims.w) {
    let hNew = vec4<f32>(sigmoid(feat(base, ${n}u)), sigmoid(feat(base, ${n+1}u)), sigmoid(feat(base, ${n+2}u)), sigmoid(feat(base, ${n+3}u)));
    let hw = sigmoid(feat(base, ${n+4}u)) * gate * fr.accum;
    textureStore(hiddenOut, p, hNew + hw * (textureLoad(warpedHidden, p, 0) - hNew));
  }

  var l: array<f32, 9>;
  var mx = -1e30;
  for (var i = 0u; i < 9u; i++) { l[i] = feat(base, ${n+6}u + i); mx = max(mx, l[i]); }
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
  let hist = sigmoid(feat(base, ${n+15}u)) * gate * fr.accum;
  textureStore(dst, gid.xy, v + hist * (textureLoad(warpedOutput, p, 0) - v));
}`}var x={M:16,N:16,K:32,T:`i8`},S=(e,t,n)=>[Math.ceil(t/e.config.M),Math.ceil(n/e.th),e.cout/(e.config.N*e.ob)],C={rows:10,pixels:32};function w(e){let{M:t,N:n,K:r,T:i}=e.config,a=i===`i8`?0:(e.th+e.k-1)*(t+e.k-1)*r*(i===`f16`?2:4);return e.th*e.ob*t*n*4+a}function T(e){let{th:t,ob:n,cin:r,cout:a}=e,{M:o,N:s,K:c,T:l}=e.config,u=l===`i8`,d=u?`i32`:`f32`,f=e.k,p=f===3?0:1,m=r/c,h=a/4,g=s/4,_=t+f-1,v=o+f-1;if(r%c||a%(s*n)||s%4||c%4)throw Error(`mmaConvShader: bad channel counts`);if(e.pool&&(t%2||o%2))throw Error(`mmaConvShader: pooling needs an even number of rows`);if(e.fe&&s*n%16)throw Error(`mmaConvShader: feature heads need whole words of 16 channels`);let y=[...Array(t).keys()],b=[...Array(n).keys()],x=(e,t)=>`c${e}_${t}`,S=[];for(let e=0;e<f;e++){for(let t of b)S.push(`let w${t}_${e} = subgroupMatrixLoad<subgroup_matrix_right<${l}, ${s}, ${c}>>(&wt, (wb${t} + ky * ${f}u + ${e}u) * ${c*s}u, false, ${s}u);`);for(let t of y){S.push(u?`{ let x = subgroupMatrixLoad<subgroup_matrix_left<i8, ${c}, ${o}>>(&src, ((y0 + ${t+p}u + ky) * W2 + x0 + ${e+p}u) * ${r}u + kb * ${c}u, false, ${r}u);`:`{ let x = subgroupMatrixLoad<subgroup_matrix_left<${l}, ${c}, ${o}>>(&stg, ((${t}u + ky) * ${v}u + ${e}u) * ${c}u, false, ${c}u);`);for(let n of b)S.push(`  ${x(t,n)} = subgroupMatrixMultiplyAccumulate(x, w${n}_${e}, ${x(t,n)});`);S.push(`}`)}}let C=u?``:`
    for (var i = li; i < ${_*v*(c/4)}u; i += 32u) {
      let cw = i % ${c/4}u; let col = (i / ${c/4}u) % ${v}u; let row = i / ${c/4*v}u;
      let v = vec4<f32>(unpackU8(src[((y0 + row + ${p}u) * W2 + x0 + col + ${p}u) * ${r/4}u + kb * ${c/4}u + cw])) - vec4<f32>(128.0);
      let at = (row * ${v}u + col) * ${c}u + cw * 4u;
      stg[at] = ${l}(v.x); stg[at + 1u] = ${l}(v.y); stg[at + 2u] = ${l}(v.z); stg[at + 3u] = ${l}(v.w);
    }
    workgroupBarrier();`,w=e=>{let t=`acc[${e}], acc[${e} + 1u], acc[${e} + 2u], acc[${e} + 3u]`;return u?`vec4<i32>(${t})`:`vec4<i32>(vec4<f32>(${t}))`},T=(t,r)=>{let i=`(${t} * ${n}u + o) * ${o*s}u + ${r} * ${s}u + q * 4u`,a=e.residual?` + prod(vec4<f32>(unpackU8(res[((y0 + ${t} + 1u) * W2 + x0 + ${r} + 1u) * ${h}u + cw])), vec4<f32>(u.f.x))`:``;return`clamp(round(prod(vec4<f32>(${w(i)} + p.k), p.s) + p.b${a}), vec4<f32>(0.0), vec4<f32>(255.0))`},E=s*n/16,D=`
  for (var i = li; i < ${t*o*E}u; i += 32u) {
    let wd = i % ${E}u; let px = (i / ${E}u) % ${o}u; let r = i / ${E*o}u;
    let y = y0 + r; let x = x0 + px;
    if (y < H && x < W) {
      ${[0,1,2,3].map(e=>`let ch${e} = wd * 16u + ${4*e}u; let at${e} = (r * ${n}u + ch${e} / ${s}u) * ${o*s}u + px * ${s}u + ch${e} % ${s}u; let p${e} = pr[ob0 * ${g}u + ch${e} / 4u]; let c${e} = e3m4(prod(vec4<f32>(${w(`at${e}`)} + p${e}.k), p${e}.s) + p${e}.b);`).join(`
      `)}
      for (var sub = 0u; sub < 4u; sub++) {
        dst[((2u * y + (sub >> 1u)) * 2u * W + 2u * x + (sub & 1u)) * ${a/16}u + ob0 * ${s}u / 16u + wd] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);
      }
    }
  }`,O=e.fe?D:e.pool?`
  for (var i = li; i < ${t/2*(o/2)*n*g}u; i += 32u) {
    let q = i % ${g}u; let o = (i / ${g}u) % ${n}u; let px = (i / ${g*n}u) % ${o/2}u; let r = i / ${g*n*(o/2)}u;
    let cw = (ob0 + o) * ${g}u + q;
    let p = pr[cw];
    let y = (y0 + 2u * r) / 2u; let x = (x0 + 2u * px) / 2u;
    if (y < H / 2u && x < W / 2u) {
      dst[((y + 1u) * (W / 2u + 2u) + x + 1u) * ${h}u + cw] = packU8(vec4<u32>(max(max(${T(`(2u * r)`,`(2u * px)`)}, ${T(`(2u * r)`,`(2u * px + 1u)`)}), max(${T(`(2u * r + 1u)`,`(2u * px)`)}, ${T(`(2u * r + 1u)`,`(2u * px + 1u)`)}))));
    }
  }`:`
  for (var i = li; i < ${t*o*n*g}u; i += 32u) {
    let q = i % ${g}u; let o = (i / ${g}u) % ${n}u; let px = (i / ${g*n}u) % ${o}u; let r = i / ${g*n*o}u;
    let cw = (ob0 + o) * ${g}u + q;
    let p = pr[cw];
    let y = y0 + r; let x = x0 + px;
    if (y < H && x < W) {
      dst[((y + 1u) * W2 + x + 1u) * ${h}u + cw] = packU8(vec4<u32>(${T(`r`,`px`)}));
    }
  }`;return(l===`f16`?`enable f16;
`:``)+`enable chromium_experimental_subgroup_matrix;
`+i+`
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${u?`i32`:l}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<${u?`i32`:`u32`}>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${e.residual?`@group(0) @binding(5) var<storage, read> res: array<u32>;`:``}
var<workgroup> acc: array<${d}, ${t*n*o*s}>;
${u?``:`var<workgroup> stg: array<${l}, ${_*v*c}>;`}
${e.fe?`fn e3m4(x: vec4<f32>) -> vec4<u32> {
  let mag = min(abs(x), vec4<f32>(1984.0));
  let sh = vec4<u32>(mag >= vec4<f32>(32.0)) + vec4<u32>(mag >= vec4<f32>(64.0)) + vec4<u32>(mag >= vec4<f32>(128.0))
         + vec4<u32>(mag >= vec4<f32>(256.0)) + vec4<u32>(mag >= vec4<f32>(512.0)) + vec4<u32>(mag >= vec4<f32>(1024.0));
  let code = (sh << vec4<u32>(4u)) + vec4<u32>(round(mag / vec4<f32>(vec4<u32>(1u) << sh)));
  return code + (vec4<u32>(x < vec4<f32>(0.0)) << vec4<u32>(7u));
}`:``}

@compute @workgroup_size(32)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let x0 = wg.x * ${o}u; let y0 = wg.y * ${t}u; let ob0 = wg.z * ${n}u;
  ${y.flatMap(e=>b.map(t=>`var ${x(e,t)} = subgroup_matrix_result<${d}, ${s}, ${o}>();`)).join(`
  `)}
  for (var kb = 0u; kb < ${m}u; kb++) {${C}
    ${b.map(e=>`let wb${e} = ((ob0 + ${e}u) * ${m}u + kb) * ${f*f}u;`).join(`
    `)}
    for (var ky = 0u; ky < ${f}u; ky++) {
      ${S.join(`
      `)}
    }
    ${u?``:`workgroupBarrier();`}
  }
  ${y.flatMap(e=>b.map(t=>`subgroupMatrixStore(&acc, ${(e*n+t)*o*s}u, ${x(e,t)}, false, ${s}u);`)).join(`
  `)}
  workgroupBarrier();${O}
}`}function E(e){if(e===0)return 0;let t=Math.abs(e),n=Math.floor(Math.log2(t));return(e<0)<<15|n+15<<10|Math.round((t/2**n-1)*1024)}function D(e,t,n,r,i){let{N:a,K:o,T:s}=i,c=e.length/(t*n),l=n/o,u=r/a*l*c*o*a,d=s===`i8`?new Int8Array(u):s===`f16`?new Uint16Array(u):new Float32Array(u);for(let r=0;r<t;r++)for(let t=0;t<n;t++)for(let i=0;i<c;i++){let u=e[(r*n+t)*c+i];d[((Math.floor(r/a)*l+Math.floor(t/o))*c+i)*o*a+t%o*a+r%a]=s===`f16`?E(u):u}return new Uint32Array(d.buffer)}var O=(e,t,n)=>[Math.ceil(t/(e.wgx*e.pw)),Math.ceil(n/(e.wgy*e.ph)),e.cout/(4*e.oc4)];function k(e,t=!1){let{pw:n,ph:r,oc4:a,wgx:o,wgy:s}=e,c=e.cin/4,l=e.cout/4;if(e.cin%4||l%a||e.cout%4)throw Error(`tileConvShader: bad channel counts`);let u=o*n,d=s*r,f=u+2,p=f*(d+2),m=e=>e*o,h=(e,t,n)=>`a${e}_${t}_${n}`,g=[...Array(a).keys()],_=[];for(let e=0;e<r;e++)for(let t=0;t<n;t++)_.push([e,t]);let v=[];for(let e=0;e<3;e++){for(let n of g)if(t)for(let t=0;t<4;t++)v.push(`let m${n}_${e}_${t} = wt[(wb${n} + ky * 3u + ${e}u) * 4u + ${t}u];`);else v.push(`let m${n}_${e} = wt[wb${n} + ky * 3u + ${e}u];`);for(let[n,r]of _){v.push(`{ let x = tile[base + ky * ${f}u + ${n*f+m(r)+e}u];`);for(let i of g)v.push(t?`  ${h(n,r,i)} += vec4<i32>(${[0,1,2,3].map(t=>`dot4I8Packed(x, m${i}_${e}_${t})`).join(`, `)});`:`  ${h(n,r,i)} += m${i}_${e} * x;`);v.push(`}`)}}let y=[];for(let e of g){y.push(`{ let q = pr[og * ${a}u + ${e}u];`);for(let[n,r]of _)y.push(`  { let y = oy + ${n}u; let x = ox + ${m(r)}u; if (y < H && x < W) {`,`    dst[((y + 1u) * W2 + x + 1u) * ${l}u + og * ${a}u + ${e}u] = packU8(vec4<u32>(clamp(round(prod(${t?`vec4<f32>(${h(n,r,e)})`:h(n,r,e)}, q.s) + q.b), vec4<f32>(0.0), vec4<f32>(255.0)))); } }`);y.push(`}`)}return(t?`requires packed_4x8_integer_dot_product;
`:``)+i+`
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${t?`u32`:`mat4x4<f32>`}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
var<workgroup> tile: array<${t?`u32`:`vec4<f32>`}, ${p}>;

@compute @workgroup_size(${o}, ${s}, 1)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let og = wg.z;
  // the tile with its rim, in the coordinates of the bordered source (pixel (x, y) is at (x + 1, y + 1))
  let ty0 = wg.y * ${d}u;
  let tx0 = wg.x * ${u}u;
  let oy = ty0 + l.y * ${r}u;
  let ox = tx0 + l.x;
  let base = l.y * ${r*f}u + l.x;
  ${g.flatMap(e=>_.map(([n,r])=>`var ${h(n,r,e)} = ${t?`pr[og * ${a}u + ${e}u].k`:`vec4<f32>(0.0)`};`)).join(`
  `)}
  for (var k = 0u; k < ${c}u; k++) {
    for (var i = li; i < ${p}u; i += ${o*s}u) {
      let gy = ty0 + i / ${f}u;
      let gx = tx0 + i % ${f}u;
      var v = ${t?`0x80808080u`:`vec4<f32>(0.0)`};
      if (gy < H + 2u && gx < W2) { v = ${t?`src[(gy * W2 + gx) * ${c}u + k]`:`vec4<f32>(unpackU8(src[(gy * W2 + gx) * ${c}u + k]))`}; }
      tile[i] = v;
    }
    workgroupBarrier();
    ${g.map(e=>`let wb${e} = ((og * ${a}u + ${e}u) * ${c}u + k) * 9u;`).join(`
    `)}
    // a runtime loop over the rows of the kernel keeps the compiler from loading all nine taps' weights at once
    for (var ky = 0u; ky < 3u; ky++) {
      ${v.join(`
      `)}
    }
    workgroupBarrier();
  }
  ${y.join(`
  `)}
}`}function ee(e,t,n,r){let i=n/4,a=e.length/(t*n),o=new Float32Array(r/4*i*a*16);for(let r=0;r<t;r++)for(let t=0;t<n;t++)for(let s=0;s<a;s++)o[((((r>>2)*i+(t>>2))*a+s)*4+(t&3))*4+(r&3)]=e[(r*n+t)*a+s];return o}function A(e,t=!1){if(t&&e.stage)throw Error(`pointConvShader: the integer kernel reads the source directly`);let{pw:n,ph:r,oc4:a,wgx:o,wgy:s}=e,c=e.cin/4,l=e.cout/4;if(e.cin%4||l%a||e.cout%4)throw Error(`pointConvShader: bad channel counts`);if(e.pool&&(n%2||r%2))throw Error(`pointConvShader: pooling needs even pixel blocks`);let u=o*n,d=s*r,f=u*d,p=t=>e.pool?t:t*o,m=(e,t,n)=>`a${e}_${t}_${n}`,h=[...Array(a).keys()],g=[];for(let e=0;e<r;e++)for(let t=0;t<n;t++)g.push([e,t]);let _=h.flatMap(e=>t?[0,1,2,3].map(t=>`let m${e}_${t} = wt[((og * ${a}u + ${e}u) * ${c}u + k) * 4u + ${t}u];`):[`let m${e} = wt[(og * ${a}u + ${e}u) * ${c}u + k];`]);for(let[n,r]of g){_.push(e.stage?`{ let x = tile[base + ${n*u+p(r)}u];`:t?`{ let x = src[((oy + ${n+1}u) * W2 + ox + ${p(r)+1}u) * ${c}u + k];`:`{ let x = vec4<f32>(unpackU8(src[((oy + ${n+1}u) * W2 + ox + ${p(r)+1}u) * ${c}u + k]));`);for(let e of h)_.push(t?`  ${m(n,r,e)} += vec4<i32>(${[0,1,2,3].map(t=>`dot4I8Packed(x, m${e}_${t})`).join(`, `)});`:`  ${m(n,r,e)} += m${e} * x;`);_.push(`}`)}let v=(n,r,i)=>{let o=`prod(${t?`vec4<f32>(${m(n,r,i)})`:m(n,r,i)}, q.s) + q.b`;return`clamp(round(${e.residual?`${o} + prod(vec4<f32>(unpackU8(res[((oy + ${n+1}u) * W2 + ox + ${p(r)+1}u) * ${l}u + og * ${a}u + ${i}u])), vec4<f32>(u.f.x))`:o}), vec4<f32>(0.0), vec4<f32>(255.0))`},y=[];if(e.fe){if(a%4||e.residual||e.pool)throw Error(`pointConvShader: bad feature head`);let n=(e,n,r)=>`prod(${t?`vec4<f32>(${m(e,n,r)})`:m(e,n,r)}, pr[og * ${a}u + ${r}u].s) + pr[og * ${a}u + ${r}u].b`;for(let[e,t]of g){y.push(`{ let y = oy + ${e}u; let x = ox + ${p(t)}u; if (y < H && x < W) {`);for(let r=0;r<a/4;r++){y.push(`  {`);for(let i=0;i<4;i++)y.push(`    let c${i} = e3m4(${n(e,t,4*r+i)});`);y.push(`    for (var sub = 0u; sub < 4u; sub++) {`,`      dst[((2u * y + (sub >> 1u)) * 2u * W + 2u * x + (sub & 1u)) * ${l/4}u + og * ${a/4}u + ${r}u] = c0[sub] | (c1[sub] << 8u) | (c2[sub] << 16u) | (c3[sub] << 24u);`,`    }`,`  }`)}y.push(`} }`)}}for(let t of e.fe?[]:h){if(y.push(`{ let q = pr[og * ${a}u + ${t}u];`),e.pool)for(let e=0;e<r;e+=2)for(let r=0;r<n;r+=2)y.push(`  { let y = (oy + ${e}u) / 2u; let x = (ox + ${r}u) / 2u; if (y < H / 2u && x < W / 2u) {`,`    dst[((y + 1u) * (W / 2u + 2u) + x + 1u) * ${l}u + og * ${a}u + ${t}u] = packU8(vec4<u32>(max(max(${v(e,r,t)}, ${v(e,r+1,t)}), max(${v(e+1,r,t)}, ${v(e+1,r+1,t)})))); } }`);else for(let[e,n]of g)y.push(`  { let y = oy + ${e}u; let x = ox + ${p(n)}u; if (y < H && x < W) {`,`    dst[((y + 1u) * W2 + x + 1u) * ${l}u + og * ${a}u + ${t}u] = packU8(vec4<u32>(${v(e,n,t)})); } }`);y.push(`}`)}let b=e.stage?`
    for (var i = li; i < ${f}u; i += ${o*s}u) {
      let gy = ty0 + i / ${u}u;
      let gx = tx0 + i % ${u}u;
      var v = vec4<f32>(0.0);
      if (gy < H && gx < W) { v = vec4<f32>(unpackU8(src[((gy + 1u) * W2 + gx + 1u) * ${c}u + k])); }
      tile[i] = v;
    }
    workgroupBarrier();`:``;return(t?`requires packed_4x8_integer_dot_product;
`:``)+i+`
struct P { k: vec4<i32>, s: vec4<f32>, b: vec4<f32> }
@group(0) @binding(1) var<storage, read> wt: array<${t?`u32`:`mat4x4<f32>`}>;
@group(0) @binding(2) var<storage, read> pr: array<P>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;
${e.residual?`@group(0) @binding(5) var<storage, read> res: array<u32>;`:``}
${e.stage?`var<workgroup> tile: array<vec4<f32>, ${f}>;`:``}
${e.fe?`fn e3m4(x: vec4<f32>) -> vec4<u32> {
  let mag = min(abs(x), vec4<f32>(1984.0));
  let sh = vec4<u32>(mag >= vec4<f32>(32.0)) + vec4<u32>(mag >= vec4<f32>(64.0)) + vec4<u32>(mag >= vec4<f32>(128.0))
         + vec4<u32>(mag >= vec4<f32>(256.0)) + vec4<u32>(mag >= vec4<f32>(512.0)) + vec4<u32>(mag >= vec4<f32>(1024.0));
  let code = (sh << vec4<u32>(4u)) + vec4<u32>(round(mag / vec4<f32>(vec4<u32>(1u) << sh)));
  return code + (vec4<u32>(x < vec4<f32>(0.0)) << vec4<u32>(7u));
}`:``}

@compute @workgroup_size(${o}, ${s}, 1)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let W = u.dims.x; let H = u.dims.y; let W2 = W + 2u;
  let og = wg.z;
  let ty0 = wg.y * ${d}u;
  let tx0 = wg.x * ${u}u;
  let oy = ty0 + l.y * ${r}u;
  let ox = tx0 + l.x * ${e.pool?n:1}u;
  let base = l.y * ${r*u}u + l.x * ${e.pool?n:1}u;
  ${h.flatMap(e=>g.map(([n,r])=>`var ${m(n,r,e)} = ${t?`pr[og * ${a}u + ${e}u].k`:`vec4<f32>(0.0)`};`)).join(`
  `)}
  for (var k = 0u; k < ${c}u; k++) {${b}
    ${_.join(`
    `)}${e.stage?`
    workgroupBarrier();`:``}
  }
  ${y.join(`
  `)}
}`}function j(e,t,n,r){let i=n/4,a=e.length/(t*n),o=new Uint8Array(r/4*i*a*16);for(let r=0;r<t;r++)for(let t=0;t<n;t++)for(let s=0;s<a;s++)o[((((r>>2)*i+(t>>2))*a+s)*4+(r&3))*4+(t&3)]=e[(r*n+t)*a+s];return new Uint32Array(o.buffer)}function M(e,t){let n=e.length/t;for(let r=0;r<t;r++){let t=0,i=0;for(let a=0;a<n;a++){let o=e[r*n+a];o>0?t+=o:i-=o}if(255*Math.max(t,i)>=2**24)return!1}return!0}function te(e){return{maxStorageBufferBindingSize:e.limits.maxStorageBufferBindingSize,maxBufferSize:e.limits.maxBufferSize}}var N=32,ne=(()=>{let e=Math.fround;return e(1/e(e(.192653254)*e(Math.log(e(65504+e(.00626026094))))+e(.998620152)))})(),P=class{device;lastProfile=[];weights;temporal;frame=null;textures=new Map;profile;tuning;pipelines=new Map;convs=new Map;mmas=new Map;tiles=new Map;embedWeights;embedBias;exposure;owned=[];steps=[];tensors=new Map;features=[];output=null;width=0;height=0;inputWidth=0;inputHeight=0;query=null;static async load(e){let t=e.weights;if(typeof t==`string`){let e=await fetch(t);if(!e.ok)throw Error(`OIDN 3 weights: ${e.status} from ${t}`);t=await e.arrayBuffer()}return n(t)}constructor(e,t,n,r){this.device=e,this.weights=t,this.temporal=r;let i=t.get(`embed.conv_a.weight`)?.shape[1];if(i!==(r?26:9))throw Error(`OIDN 3 weights: this is not the ${r?`temporal (rtvtdu)`:`spatial (rtvsd)`} model`);this.profile=!!n.profile&&e.features.has(`timestamp-query`);let a=globalThis.navigator?.gpu,o=!a?.wgslLanguageFeatures||a.wgslLanguageFeatures.has(`packed_4x8_integer_dot_product`),s=(n.tuning?.kernel??(o?`dot`:`float`))===`dot`;this.tuning={kernel:s?`dot`:`float`,matrix:!1,matrixTile:[4,2],matrixPoint:[2,4],matrixHead:[2,8],tile:!0,tilePixels:s?[2,2]:[4,2],tileGroups:s?8:2,tileInt:s,tileThreads:[8,8],point:`direct`,pointInt:s,pointPixels:s?[2,1]:[2,2],pointGroups:s?16:8,pointPoolGroups:s?12:8,pointMinPixels:s?0:2e4,spatGroup:16,spatBlock:4,pointGroup:16,pointBlock:4,feBlock:1,feShape:[2,1,8],...n.tuning};let c=e=>{let n=t.get(e);if(!n)throw Error(`OIDN 3 weights: missing ${e}`);return n.data},l=d(r),u=new Float32Array((16*l+128)*16),f=c(`embed.conv_a.weight`),p=c(`embed.conv_b.weight`);for(let e=0;e<64;e++)for(let t=0;t<i;t++)u[(((e>>2)*l+(t>>2))*4+(t&3))*4+(e&3)]=f[e*i+t];for(let e=0;e<32;e++)for(let t=0;t<64;t++)u[((16*l+(e>>2)*16+(t>>2))*4+(t&3))*4+(e&3)]=p[e*64+t];let m=new Float32Array(96);m.set(c(`embed.conv_a.bias`),0),m.set(c(`embed.conv_b.bias`),64),this.embedWeights=this.upload(u,GPUBufferUsage.STORAGE),this.embedBias=this.upload(m,GPUBufferUsage.STORAGE),this.exposure=e.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC}),r&&(this.frame=e.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}))}get kernel(){return this.tuning.kernel}get outputTexture(){return this.output}upload(e,t){let n=this.device.createBuffer({size:Math.ceil(e.byteLength/4)*4,usage:t,mappedAtCreation:!0});return new Uint8Array(n.getMappedRange()).set(new Uint8Array(e.buffer,e.byteOffset,e.byteLength)),n.unmap(),n}conv(e,t){let n=`${e}:${t.kernel}:${t.group}:${t.block}`,r=this.convs.get(n);if(r)return r;let i=this.weights.get(`${e}.weight`),a=this.weights.get(`${e}.scale`),o=this.weights.get(`${e}.bias`);if(!i||!a||!o||i.dtype!==`b`)throw Error(`OIDN 3 weights: missing ${e}`);let[s,c,l,u]=i.shape,d=t.group,f=Math.ceil(s/d),p=c/4,m=i.data,h=t.kernel===`float`,g=h?new Float32Array(f*l*u*p*d*4):new Int8Array(f*l*u*p*d*4),_=new ArrayBuffer(d/4*f*48),v=new Int32Array(_),y=new Float32Array(_);for(let e=0;e<s;e++){let t=Math.floor(e/d),n=e%d,r=0;for(let i=0;i<c;i++)for(let a=0;a<l;a++)for(let o=0;o<u;o++){let s=m[((e*c+i)*l+a)*u+o];r+=s;let f=((t*l+a)*u+o)*p+(i>>2);h?g[((d/4*f+(n>>2))*4+(i&3))*4+(n&3)]=s:g[(f*d+n)*4+(i&3)]=s}let i=(e>>2)*12+(e&3);v[i]=h?0:128*r,y[i+4]=a.data[e],y[i+8]=o.data[e]}let b={weights:this.upload(new Uint32Array(g.buffer),GPUBufferUsage.STORAGE),params:this.upload(new Uint32Array(_),GPUBufferUsage.STORAGE),spec:{...t,k:l,cin:c,cout:f*d}};return this.convs.set(n,b),b}mmaConfig(){if(!this.device.features.has(`chromium-experimental-subgroup-matrix`))return null;if(this.tuning.matrixConfig)return this.tuning.matrixConfig;let e=Array.from(this.device.adapterInfo?.subgroupMatrixConfigs??[]),t=(t,n)=>e.filter(e=>e.componentType===t&&e.resultComponentType===n&&e.N%4==0&&e.K%4==0&&e.M%2==0),n=t(`i8`,`i32`).sort((e,t)=>t.M*t.N-e.M*e.N)[0];if(n)return{M:n.M,N:n.N,K:n.K,T:`i8`};let r=t(`f32`,`f32`)[0];return r?{M:r.M,N:r.N,K:r.K,T:`f32`}:e.length?null:x}mmaConv(e,t,n,r,i=!1){let a=this.weights.get(`${e}.weight`),o=this.weights.get(`${e}.scale`),s=this.weights.get(`${e}.bias`);if(!a||!o||!s||a.dtype!==`b`)throw Error(`OIDN 3 weights: missing ${e}`);let[c,l,u]=a.shape,{N:d,K:f}=t,p=i?Math.ceil(c/16)*16:c;if(l%f||p%d)return null;let m=i?16/Math.min(d,16):1,h=e=>p/d%e===0&&e%m===0&&w({config:t,k:u,th:n,ob:e})<=this.device.limits.maxComputeWorkgroupStorageSize,g=Math.max(r,m);for(;g>m&&!h(g);)g--;if(!h(g))return null;let _=`${e}:${n}:${g}`;if(this.mmas.has(_))return this.mmas.get(_);let v=new ArrayBuffer(p/4*48),y=new Float32Array(v),b=new Int32Array(v),x=a.data.length/c;for(let e=0;e<c;e++){let n=0,r=0;for(let t=0;t<x;t++){let i=a.data[e*x+t];n+=i,r+=Math.abs(i)}if(t.T!==`i8`&&128*r>=2**24)return null;let i=(e>>2)*12+(e&3);b[i]=128*n,y[i+4]=o.data[e],y[i+8]=s.data[e]}let S={weights:this.upload(D(a.data,c,l,p,t),GPUBufferUsage.STORAGE),params:this.upload(new Uint32Array(v),GPUBufferUsage.STORAGE),spec:{config:t,k:u,cin:l,cout:p,th:n,ob:g}};return this.mmas.set(_,S),S}floatConv(e,t,n,r=[8,8],i=!1,a=!1){let[o,s]=t,c=this.weights.get(`${e}.weight`),l=n;for(;!a&&c&&l>1&&c.shape[0]/4%l;)l--;let u=c?Math.ceil(c.shape[0]/16)*16:0;for(;a&&l>4&&u/4%l;)l-=4;let d=`${e}:${o}:${s}:${l}:${r}:${i}`;if(this.tiles.has(d))return this.tiles.get(d);let f=this.weights.get(`${e}.scale`),p=this.weights.get(`${e}.bias`);if(!c||!f||!p||c.dtype!==`b`)throw Error(`OIDN 3 weights: missing ${e}`);let[m,h]=c.shape,g=null;if(i||M(c.data,m)){let e=a?u:Math.ceil(m/(4*l))*4*l,t=new ArrayBuffer(e/4*48),n=new Float32Array(t),d=new Int32Array(t),_=c.data.length/m;for(let e=0;e<m;e++){let t=0;for(let n=0;n<_;n++)t+=c.data[e*_+n];d[(e>>2)*12+(e&3)]=128*t}for(let e=0;e<m;e++){let t=(e>>2)*12+(e&3);n[t+4]=f.data[e],n[t+8]=p.data[e]}g={weights:this.upload((i?j:ee)(c.data,m,h,e),GPUBufferUsage.STORAGE),params:this.upload(new Uint32Array(t),GPUBufferUsage.STORAGE),spec:{cin:h,cout:e,pw:o,ph:s,oc4:l,wgx:r[0],wgy:r[1]}}}return this.tiles.set(d,g),g}pipeline(e){let t=this.pipelines.get(e);if(!t){let n=this.device.createShaderModule({code:e});t=this.device.createComputePipelineAsync({layout:`auto`,compute:{module:n,entryPoint:`main`}}),this.pipelines.set(e,t)}return t}uniform(e,t=[]){let n=new ArrayBuffer(32);new Uint32Array(n,0,4).set(e),new Float32Array(n,16,4).set(t);let r=this.upload(new Uint32Array(n),GPUBufferUsage.UNIFORM);return this.owned.push(r),r}tensor(e,t,n,r){let i=((t+2)*(n+2+C.rows)+C.pixels)*r,a=this.device.limits.maxStorageBufferBindingSize;if(i>a)throw Error(`OIDN 3: a ${this.width}x${this.height} frame needs a ${i} byte buffer, over this device's maxStorageBufferBindingSize (${a}). Request oidn3RequiredLimits(adapter) when creating the device.`);let o=this.device.createBuffer({size:i,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,mappedAtCreation:!0});new Uint8Array(o.getMappedRange()).fill(128),o.unmap(),this.owned.push(o);let s={buffer:o,w:t,h:n,c:r};return this.tensors.set(e,s),s}texture(e,t,n=0,r=`rgba16float`){let i=this.device.createTexture({size:[e,t],format:r,usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|n});return this.owned.push(i),i}release(){for(let e of this.owned)e.destroy();this.owned=[],this.steps=[],this.tensors.clear(),this.textures.clear(),this.features=[],this.output=null}dispose(){this.release();for(let e of this.convs.values())e.weights.destroy(),e.params.destroy();for(let e of this.mmas.values())e.weights.destroy(),e.params.destroy();this.mmas.clear();for(let e of this.tiles.values())e?.weights.destroy(),e?.params.destroy();this.tiles.clear(),this.convs.clear(),this.embedWeights.destroy(),this.embedBias.destroy(),this.exposure.destroy(),this.frame?.destroy(),this.query?.set.destroy(),this.query?.resolve.destroy(),this.query?.read.destroy()}async build(e,t,n=e,r=t){if(e===this.width&&t===this.height&&n===this.inputWidth&&r===this.inputHeight&&this.steps.length)return!1;this.release(),this.width=e,this.height=t,this.inputWidth=n,this.inputHeight=r;let i=this.temporal,a=i?3:5,c=this.device,l=Math.max(Math.ceil(e/N)*N,2*N),u=Math.ceil(t/N)*N,d=e=>l>>e,h=e=>u>>e,x=e=>Math.ceil(e/8),C=[],w=[],E=(e,t,n,r,i={})=>{let a={name:e,dispatch:r,...i};w.push(a),C.push(this.pipeline(t).then(e=>{a.pipeline=e;let t=(t,r=0)=>c.createBindGroup({layout:e.getBindGroupLayout(0),entries:n.map((e,n)=>{let a=i.inputSlots?.[n],o=a?t[a]:Array.isArray(e)?e[r]:e;return{binding:n,resource:`createView`in o?o.createView():{buffer:o}}})});i.inputSlots||n.some(e=>Array.isArray(e))?a.inputs=t:a.bind=t()}))},D=(e,t,n,r)=>{let i=this.tuning,a=i.matrix?this.mmaConfig():null;if(a){let o=r.out===`fe`,[s,c]=o?i.matrixHead:r.spat?i.matrixTile:i.matrixPoint,l=this.mmaConv(e,a,r.pool&&s%2?s+1:s,c,o);if(l){let i={...l.spec,residual:!!r.residual,pool:r.pool,fe:o},a=[this.uniform([t.w,t.h,0,0],[r.scale??0]),l.weights,l.params,t.buffer,n];return r.residual&&a.push(r.residual.buffer),E(e,T(i),a,S(i,t.w,t.h)),i.cout}}let s=r.spat&&i.tile?this.floatConv(e,i.tilePixels,i.tileGroups,i.tileThreads,i.tileInt&&i.kernel===`dot`):null;if(s){let r=[this.uniform([t.w,t.h,0,0]),s.weights,s.params,t.buffer,n];return E(e,k(s.spec,i.tileInt&&i.kernel===`dot`),r,O(s.spec,t.w,t.h)),s.spec.cout}let c=!r.spat&&r.out!==`fe`&&i.point!==`off`&&t.w*t.h>=i.pointMinPixels,l=r.pool?[2,2]:i.pointPixels;if(r.out===`fe`&&i.feShape){let r=i.pointInt&&i.kernel===`dot`,a=this.floatConv(e,[i.feShape[0],i.feShape[1]],i.feShape[2],[8,8],r,!0);if(a){let i={...a.spec,stage:!1,fe:!0};return E(e,A(i,r),[this.uniform([t.w,t.h,0,0]),a.weights,a.params,t.buffer,n],O(i,t.w,t.h)),i.cout}}let u=i.pointInt&&i.kernel===`dot`&&i.point===`direct`,d=c?this.floatConv(e,l,r.pool?i.pointPoolGroups:i.pointGroups,[8,8],u):null;if(d){let a={...d.spec,stage:i.point===`staged`,residual:!!r.residual,pool:r.pool},o=[this.uniform([t.w,t.h,0,0],[r.scale??0]),d.weights,d.params,t.buffer,n];return r.residual&&o.push(r.residual.buffer),E(e,A(a,u),o,O(a,t.w,t.h)),a.cout}let f=this.conv(e,{kernel:i.kernel,group:r.out===`fe`?16:r.spat?i.spatGroup:i.pointGroup,block:r.pool?1:r.out===`fe`?i.feBlock:r.spat?i.spatBlock:i.pointBlock,residual:!!r.residual,pool:r.pool,out:r.out??`u8`}),p=r.pool?t.w/2:Math.ceil(t.w/f.spec.block),m=r.pool?t.h/2:t.h,h=[this.uniform([t.w,t.h,0,0],[r.scale??0]),f.weights,f.params,t.buffer,n];return r.residual&&h.push(r.residual.buffer),E(e,o(f.spec),h,[x(p),x(m),f.spec.cout/f.spec.group]),f.spec.cout},ee=e=>this.weights.get(e).data[0],j=e=>this.weights.get(`${e}.weight`).shape[0],M=[],te=[];for(let e=1;e<=5;e++)M[e]=this.tensor(`spat${e}`,d(e),h(e),128),e<5&&(te[e]=this.tensor(`expd${e}`,d(e),h(e),256));let P=(e,t)=>({...e,c:t}),F=(e,t,n,r,i)=>{let a=j(`${e}.spat_conv`),o=P(M[t],a);D(`${e}.spat_conv`,n,o.buffer,{spat:!0});let s=P(te[t],2*a);D(`${e}.expd_conv`,o,s.buffer,{});let c=i?this.tensor(r,d(t+1),h(t+1),a):this.tensor(r,d(t),h(t),a);return D(`${e}.proj_conv`,s,c.buffer,{residual:o,scale:ee(`${e}.proj_conv.residual_scale`),pool:i}),c},I=(e,t,n)=>{let r=j(`${e}.fe_conv`)/4,i=Math.ceil(r/4),a=d(t-1),o=h(t-1),s=c.createBuffer({size:a*o*i*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});this.owned.push(s),this.features[t-1]={buffer:s,w:a,h:o,words:i,count:r},D(`${e}.fe_conv`,n,s,{out:`fe`})},L=(e,t,n,r)=>{let i=this.tensor(e,d(t),h(t),r.c);return E(e,s(r.c),[this.uniform([r.w,r.h,0,0]),n.buffer,r.buffer,i.buffer],[x(r.w),x(r.h),1]),i},re=Math.ceil(n/16),ie=Math.ceil(r/16),ae=c.createBuffer({size:re*ie*4,usage:GPUBufferUsage.STORAGE});this.owned.push(ae);let oe=this.uniform([n,r,re,ie]);E(`exposure.bins`,_,[oe,null,ae],[x(re),x(ie),1],{inputSlots:{1:`color`},auto:!0}),E(`exposure.reduce`,v,[oe,ae,this.exposure],[1,1,1],{auto:!0});let R=this.tensor(`embed`,d(1),h(1),128),z=[this.uniform([d(1),h(1),e,t],[ne]),this.exposure,this.embedWeights,null,null,null,R.buffer,this.embedBias],B=null,V=null,H=null,U=null;if(i){let i=this.texture(n,r),a=this.texture(n,r,0,`r32float`),o=this.texture(n,r,0,`r32float`);this.textures.set(`disocclusion`,i),E(`disocclusion`,y,[this.uniform([n,r,0,0]),this.frame,null,null,[a,o],i,[o,a]],[x(n),x(r),1],{inputSlots:{2:`motion`,3:`depth`}}),H=this.texture(e,t),U=this.texture(e,t),B=this.texture(e,t),V=this.texture(e,t),this.textures.set(`hidden`,U),z.push(this.frame,null,null,null,i,H,U,B,V)}E(`embed`,f(i),z,[x(d(1)),x(h(1)),1],{inputSlots:i?{3:`color`,4:`diffuseAlbedo`,5:`normal`,9:`specularAlbedo`,10:`roughness`,11:`motion`}:{3:`color`,4:`albedo`,5:`normal`}});let W=F(`enc0`,1,R,`skip1`,!0),G=F(`enc1`,2,W,`skip2`,!0),K=F(`enc2`,3,G,`skip3`,!0),se=F(`enc3`,4,K,`enc3`,!0),ce=this.tensor(`enc4a`,d(5),h(5),j(`enc4a.spat_conv`));D(`enc4a.spat_conv`,se,ce.buffer,{spat:!0});let q=P(M[5],j(`enc4b.spat_conv`));D(`enc4b.spat_conv`,ce,q.buffer,{spat:!0}),I(`enc4b`,5,q);let J=F(`dec3`,4,L(`dec_add3`,4,q,K),`dec3`,!1);I(`dec3`,4,J);let Y=F(`dec2`,3,L(`dec_add2`,3,J,G),`dec2`,!1);I(`dec2`,3,Y);let X=F(`dec1`,2,L(`dec_add1`,2,Y,W),`dec1`,!1);I(`dec1`,2,X);let le=L(`dec_add0`,1,X,R),ue=j(`dec0.spat_conv`),de=P(M[1],ue);D(`dec0.spat_conv`,le,de.buffer,{spat:!0});let fe=P(te[1],2*ue);D(`dec0.expd_conv`,de,fe.buffer,{}),I(`dec0`,1,fe);let Z=[];for(let e=0;e<5;e++)Z.push(this.texture(d(e),h(e)));if(this.textures.set(`level0`,Z[0]),i){let n=this.features[0];E(`pyramid0`,b(n.words,a*a+5),[this.uniform([l,u,e,t]),this.frame,n.buffer,null,B,V,Z[0],U],[x(l),x(u),1],{inputSlots:{3:`color`}})}else E(`pyramid0`,p,[this.uniform([l,u,e,t]),null,Z[0]],[x(l),x(u),1],{inputSlots:{1:`color`}});for(let e=1;e<5;e++)E(`pyramid${e}`,m,[this.uniform([d(e),h(e),0,0]),Z[e-1],Z[e]],[x(d(e)),x(h(e)),1]);this.output=this.texture(e,t,GPUTextureUsage.RENDER_ATTACHMENT);let Q=null;for(let n=4;n>=0;n--){let r=this.features[n],i=n===0?this.output:this.texture(d(n),h(n)),o=n===0?e:d(n),s=n===0?t:h(n),c=[this.uniform([d(n),h(n),o,s]),r.buffer,Z[n],i];Q&&c.push(Q);let l=n===0&&!!H;l&&c.push(H),E(`filter${n}`,g({K:a,featureWords:r.words,coarse:!!Q,final:n===0,history:l}),c,[x(o),x(s),1]),Q=i}return await Promise.all(C),this.steps=w,!0}async run(e,t){let n=this.device,r=t.exposure===void 0;r?n.queue.writeBuffer(this.exposure,4,new Float32Array([t.smoothing])):n.queue.writeBuffer(this.exposure,0,new Float32Array([t.exposure,1,0,0])),t.embed&&this.writeTensor(`embed`,t.embed);let i=this.steps.filter(e=>(r||!e.auto)&&!(t.embed&&e.name===`embed`)),a=t.parity,o=n.createCommandEncoder();if(this.profile){if(!this.query||this.query.capacity<i.length*2){let e=i.length*2;this.query={set:n.createQuerySet({type:`timestamp`,count:e}),resolve:n.createBuffer({size:e*8,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),read:n.createBuffer({size:e*8,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),capacity:e}}i.forEach((t,n)=>{let r=o.beginComputePass({timestampWrites:{querySet:this.query.set,beginningOfPassWriteIndex:2*n,endOfPassWriteIndex:2*n+1}});r.setPipeline(t.pipeline),r.setBindGroup(0,t.inputs?t.inputs(e,a):t.bind),r.dispatchWorkgroups(...t.dispatch),r.end()}),o.resolveQuerySet(this.query.set,0,i.length*2,this.query.resolve,0),o.copyBufferToBuffer(this.query.resolve,0,this.query.read,0,i.length*16),n.queue.submit([o.finish()]),await this.query.read.mapAsync(GPUMapMode.READ);let t=new BigUint64Array(this.query.read.getMappedRange().slice(0));this.query.read.unmap(),this.lastProfile=i.map((e,n)=>({name:e.name,ms:Number(t[2*n+1]-t[2*n])/1e6}))}else{let t=o.beginComputePass();for(let n of i)t.setPipeline(n.pipeline),t.setBindGroup(0,n.inputs?n.inputs(e,a):n.bind),t.dispatchWorkgroups(...n.dispatch);t.end(),n.queue.submit([o.finish()])}return this.output}writeTensor(e,t){let n=this.tensors.get(e),r=new Uint8Array((n.w+2)*(n.h+2)*n.c).fill(128);for(let e=0;e<n.h;e++){let i=((e+1)*(n.w+2)+1)*n.c;for(let a=0;a<n.w*n.c;a++)r[i+a]=t[e*n.w*n.c+a]^128}this.device.queue.writeBuffer(n.buffer,0,r)}async readBuffer(e,t){let n=this.device.createBuffer({size:t,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),r=this.device.createCommandEncoder();r.copyBufferToBuffer(e,0,n,0,t),this.device.queue.submit([r.finish()]),await n.mapAsync(GPUMapMode.READ);let i=new Uint8Array(n.getMappedRange().slice(0));return n.destroy(),i}get tensorNames(){return[...this.tensors.keys()]}async readTensor(e){let t=this.tensors.get(e);if(!t)throw Error(`OIDN 3: no tensor named ${e}`);let n=await this.readBuffer(t.buffer,(t.w+2)*(t.h+2)*t.c),r=new Uint8Array(t.w*t.h*t.c);for(let e=0;e<t.h;e++){let i=((e+1)*(t.w+2)+1)*t.c;for(let a=0;a<t.w*t.c;a++)r[e*t.w*t.c+a]=n[i+a]^128}return{data:r,width:t.w,height:t.h,channels:t.c}}async readFeatures(e){let t=this.features[e],n=await this.readBuffer(t.buffer,t.w*t.h*t.words*4),r=new Float32Array(t.w*t.h*t.count),i=t.words*4;for(let e=0;e<t.w*t.h;e++)for(let a=0;a<t.count;a++){let o=n[e*i+a],s=o>>4&7,c=o&15,l=(s>0?16+c<<s-1:c)/32;r[e*t.count+a]=o&128?-l:l}return{data:r,width:t.w,height:t.h,channels:t.count}}async readExposure(){return new Float32Array((await this.readBuffer(this.exposure,16)).buffer)[0]}get textureNames(){return[...this.textures.keys()]}async readTexture(e){let t=e===`output`?this.output:this.textures.get(e);if(!t)throw Error(`OIDN 3: no texture named ${e}`);let{width:n,height:r}=t,i=Math.ceil(n*8/256)*256,a=this.device.createBuffer({size:i*r,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),o=this.device.createCommandEncoder();o.copyTextureToBuffer({texture:t},{buffer:a,bytesPerRow:i},[n,r]),this.device.queue.submit([o.finish()]),await a.mapAsync(GPUMapMode.READ);let s=new Uint16Array(a.getMappedRange().slice(0));a.destroy();let c=new Float32Array(n*r*4);for(let e=0;e<r;e++)for(let t=0;t<n*4;t++){let r=s[e*i/2+t],a=r>>10&31,o=r&1023,l=a===0?o*2**-24:a===31?o?NaN:1/0:(1024+o)*2**(a-25);c[e*n*4+t]=r&32768?-l:l}return{data:c,width:n,height:r}}},F=class e extends P{static async create(t,n){return new e(t,await P.load(n),n,!1)}async setSize(e,t){await this.build(e,t)}async denoise(e,t={}){await this.build(e.color.width,e.color.height);let{color:n,albedo:r,normal:i}=e;return this.run({color:n,albedo:r,normal:i},{exposure:e.exposure,smoothing:1,parity:0,embed:t.embed})}},I=class e extends P{frameIndex=0;prevJitter=[0,0];prevAuto=!1;static async create(t,n){return new e(t,await P.load(n),n,!0)}reset(){this.frameIndex=0,this.prevJitter=[0,0],this.prevAuto=!1}async setSize(e,t,n=e,r=t){let i=(e,t)=>t<e||Math.floor(t/3)>e;if(i(e,n)||i(t,r))throw Error(`OIDN 3: the output (${n}x${r}) must be 1x to 3x the input (${e}x${t})`);await this.build(n,r,e,t)&&this.reset()}async denoise(e,t={}){let n=e.color.width,r=e.color.height;await this.setSize(n,r,e.outputWidth??n,e.outputHeight??r),e.resetHistory&&this.reset();let i=this.frameIndex===0,a=e=>this.weights.get(e).data[0],o=e=>Number.isNaN(e)?0:Math.min(Math.max(e,-.5),.5),s=[o(e.jitter?.[0]??0),o(e.jitter?.[1]??0)],c=i?[0,0]:e.motionScale??[1,1],l=Math.fround,u=[l(l(n)/l(this.width)),l(l(r)/l(this.height))],d=[0,0];if(e.hwDepth){let{near:t,far:n,inverted:r}=e.hwDepth,i=n===1/0?0:t/(t-n),a=n===1/0?t:t*n/(n-t);d=r?[i,a]:[1-i,-a]}this.device.queue.writeBuffer(this.frame,0,new Float32Array([...s,...this.prevJitter,...c,...u,l(1/u[0]),l(1/u[1]),i?0:a(`accum_scale`),i?0:a(`disocclusion_threshold`),...d,+!!e.hwDepth,+!i]));let{color:f,diffuseAlbedo:p,specularAlbedo:m,normal:h,roughness:g,depth:_,motion:v}=e,y=e.exposure===void 0,b=await this.run({color:f,diffuseAlbedo:p,specularAlbedo:m,normal:h,roughness:g,depth:_,motion:v},{exposure:e.exposure,smoothing:this.prevAuto?.05:1,parity:this.frameIndex&1,embed:t.embed});return this.prevJitter=s,this.prevAuto=y,this.frameIndex++,b}},L={$comment:"The ONE list of examples: order, titles, one-line descriptions, sections, tags, screenshots. Read by examples/_shared/shell.ts (top bar: back link, prev/next, jump menu), tools/site.mjs (landing-page cards, for both `yarn examples` and the deployed site) and tools/build-site.mjs (which example dirs deploy). Entry: { id (unique), section (a sections[].id), href (relative to the site root: '<dir>/' or '<dir>/<page>.html'), title, description (one line, plain text), tags (labels from `tags` below), shot (file in examples/site/shots, optional), deployed (built into GitHub Pages) }. To add an example: add its entry here, give it a screenshot, and call mountShell({ id }) in its entry module.",tags:{OIDN:`Intel Open Image Denoise networks`,"path tracing":`path-traced input`,"real-time FFX":`AMD FidelityFX temporal denoisers`,"real-time (ours)":`denoiser/realtime: our per-signal temporal denoisers (experimental)`,"three.js":`three.js WebGPURenderer / TSL`,upscaler:`@pmndrs/upscaler (FSR)`,runtimes:`WGSL / WebNN / ONNX Runtime / HF kernels`,"raw WebGPU":`no framework`,"Babylon.js":`Babylon.js engine`,benchmark:`timings`},sections:[{id:`start`,title:`Start here`,blurb:`The API in a few lines, then what good input looks like.`},{id:`oidn`,title:`Path tracing + OIDN`,blurb:`Whole-frame denoising of path-traced renders with the OIDN networks, in three.js, raw WebGPU and Babylon.js.`},{id:`realtime`,title:`Real-time denoising`,blurb:`One ray per pixel, every frame: the FidelityFX shadow and reflection denoisers, and how they compare.`},{id:`pipeline`,title:`Pipelines & performance`,blurb:`Denoise and upscale on one GPUDevice, and the numbers behind it.`},{id:`tools`,title:`Tools & tests`,blurb:"Internal harnesses, smoke tests and probes. They run locally with `yarn examples` and are not deployed.",internal:!0}],examples:[{id:`hello-world`,section:`start`,href:`hello-world/`,title:`Hello world`,description:`A noisy render, Denoiser.create(), denoise(), canvas. No three.js, no build tricks.`,tags:[`OIDN`],shot:`hello-world.png`,deployed:!0},{id:`gallery`,section:`start`,href:`gallery/`,title:`Before / after gallery`,description:`Pre-rendered path-traced scenes at 1 to 16 samples per pixel, denoised live: drag the divider, step the noise ladder, toggle albedo + normal.`,tags:[`OIDN`,`runtimes`],shot:`gallery.png`,deployed:!0},{id:`aux-inputs`,section:`start`,href:`aux-inputs/`,title:`Aux inputs, explained`,description:`What the network sees: albedo and normal conventions, plus three real bugs you can switch on and watch degrade the output.`,tags:[`OIDN`],shot:`aux-inputs.png`,deployed:!0},{id:`three-pathtracer-webgpu`,section:`oidn`,href:`three-pathtracer-webgpu/`,title:`three.js path tracer`,description:`three.js WebGPUPathTracer and the denoiser on one GPUDevice: an interactive scene, path traced progressively and denoised live.`,tags:[`OIDN`,`path tracing`,`three.js`,`runtimes`],shot:`three-pathtracer-webgpu.png`,deployed:!0},{id:`ldraw-eiffel`,section:`oidn`,href:`ldraw-eiffel/`,title:`LDraw Eiffel Tower`,description:`A LEGO Eiffel Tower: raster preview while you orbit, path trace and denoise when the camera comes to rest.`,tags:[`OIDN`,`path tracing`,`three.js`,`runtimes`],shot:`ldraw-eiffel.png`,deployed:!0},{id:`webgpu-raw`,section:`oidn`,href:`webgpu-raw/`,title:`Raw WebGPU`,description:`No framework: a single-file WGSL path tracer and the denoiser sharing one GPUDevice. The copy-paste integration recipe.`,tags:[`OIDN`,`path tracing`,`raw WebGPU`],shot:`webgpu-raw.png`,deployed:!0},{id:`babylon`,section:`oidn`,href:`babylon/`,title:`Babylon.js`,description:`Babylon renders, the denoiser cleans it: over a timed CPU round trip between two devices, or zero-copy on Babylon's own GPUDevice.`,tags:[`OIDN`,`Babylon.js`],shot:`babylon.png`,deployed:!0},{id:`three-temporal-shadows`,section:`realtime`,href:`three-temporal/shadows.html`,title:`Ray-traced shadows & reflections in a raster app`,description:`A three.js raster scene that traces two effects at 1 ray per pixel, denoised every frame by ffxShadows() / ffxReflections(), vs shadow maps and env maps.`,tags:[`real-time FFX`,`three.js`,`upscaler`],shot:`three-temporal-shadows.png`,deployed:!0},{id:`three-temporal-reflections`,section:`realtime`,href:`three-temporal/reflections-hybrid.html`,title:`Reflections, explained: probe, SSR, ray tracing`,description:`A guided tour of how engines find reflections (probes, SSR, ray tracing, the hybrid): split-screen comparisons of where each one breaks, a view of where every pixel's reflection comes from, and what each costs.`,tags:[`real-time FFX`,`three.js`],shot:`three-temporal-reflections.png`,deployed:!0},{id:`three-temporal-reflections-rooms`,section:`realtime`,href:`three-temporal/reflections-rooms.html`,title:`Reflections in two rooms: probes, SSR and rays`,description:`A probe per room and one in the doorway give every surface the right reflection for almost nothing; SSR and one traced ray per pixel + ffxReflections() add the moving mirror ball, contact and what the probes never saw. Lights that change colour, probes re-baked or frozen.`,tags:[`real-time FFX`,`three.js`],shot:`three-temporal-reflections-rooms.png`,deployed:!0},{id:`three-temporal-reflection-probes`,section:`realtime`,href:`three-temporal/reflection-probes.html`,title:`Reflection probes on r186 (preview of three.js #35046)`,description:`Ben Houston's box-projected, blended reflection probes, running on three r186 until his PR lands: two rooms, a doorway probe, same API, swap in his when it ships.`,tags:[`three.js`],shot:`three-temporal-reflection-probes.png`,deployed:!0},{id:`three-temporal-shadows-split`,section:`realtime`,href:`three-temporal/shadows-split.html`,title:`Baked + dynamic shadows: when to split`,description:`Bake what never moves (a lightmap, denoised once with OIDN, or a world-space cache), trace only the moving objects every frame with FFX: what the split buys, what it costs, and when to use it.`,tags:[`real-time FFX`,`OIDN`,`three.js`],shot:`three-temporal-shadows.png`,deployed:!0},{id:`three-temporal-realtime-shadows`,section:`realtime`,href:`three-temporal/realtime-shadows.html`,title:`Realtime shadows: ours vs FidelityFX (experimental)`,description:`The ray-traced shadows scene, 1 ray per pixel, split-screen: ffxShadows() against realtimeShadows(), the penumbra-aware ShadowDenoiser of denoiser/realtime.`,tags:[`real-time (ours)`,`real-time FFX`,`three.js`],deployed:!1},{id:`three-temporal-chain`,section:`realtime`,href:`three-temporal/chain.html`,title:`Denoise, then upscale (experimental)`,description:`A raster scene at half resolution: ray-traced shadows or reflections at 1 sample per pixel, denoised, composed, then upscaled 2x by @pmndrs/upscaler. Switch what goes into the upscaler: the raw signal, FidelityFX, or denoiser/realtime.`,tags:[`real-time (ours)`,`real-time FFX`,`three.js`],deployed:!1},{id:`three-temporal-realtime-gi`,section:`realtime`,href:`three-temporal/realtime-gi.html`,title:`Realtime GI, reflections and AO (experimental)`,description:`The same scene lit only by 1-ray signals: realtimeDiffuseSpecular() on a traced diffuse bounce and three's stochastic SSR, realtimeOcclusion() for AO, split-screen against the raw signal and ffxReflections().`,tags:[`real-time (ours)`,`real-time FFX`,`three.js`],deployed:!1},{id:`three-temporal-realtime-glass`,section:`realtime`,href:`three-temporal/realtime-glass.html`,title:`Realtime coloured shadows through glass (experimental)`,description:`A stained-glass panel between the light and the floor, 1 ray per pixel, split-screen: realtimeShadows() on grey visibility (times the glass's luminance) against realtimeShadows() with translucency, which keeps the colour. ?moving=1 slides the panel.`,tags:[`real-time (ours)`,`three.js`],deployed:!1},{id:`three-temporal-review`,section:`realtime`,href:`three-temporal/review.html`,title:`Realtime review bench (internal)`,description:`A/B flip tests of denoiser/realtime options on the corner, the knot, Sponza and Bistro: two configurations side by side, draggable divider, blink, |A - B|, reference; every reviewable option and decision from one registry.`,tags:[`real-time (ours)`,`three.js`],deployed:!1},{id:`three-temporal-explain`,section:`realtime`,href:`three-temporal/explain.html`,title:`What the new realtime options do`,description:`One card per new denoiser/realtime option: the same noisy frames denoised with the option off and on, behind a draggable divider, with the one line that turns it on.`,tags:[`real-time (ours)`,`three.js`],deployed:!1},{id:`three-temporal`,section:`realtime`,href:`three-temporal/`,title:`three.js SSR: FidelityFX vs recurrentDenoise`,description:`three's SSR denoise example with the ffxReflections() TSL node swapped in, split-screen against three's own denoiser.`,tags:[`real-time FFX`,`three.js`],shot:`three-temporal.png`,deployed:!0},{id:`ffx-denoiser`,section:`realtime`,href:`ffx-denoiser/`,title:`FidelityFX shadows & reflections`,description:`AMD's FidelityFX denoisers ported to WGSL: 1-sample ray-traced signals denoised every frame vs a converged reference.`,tags:[`real-time FFX`,`raw WebGPU`],shot:`ffx-denoiser.png`,deployed:!0},{id:`realtime-compare`,section:`realtime`,href:`realtime-compare/`,title:`Realtime vs OIDN`,description:`Noisy SSR denoised two ways: three's temporal recurrentDenoise every frame vs OIDN single-image denoising on a cadence.`,tags:[`OIDN`,`three.js`],shot:`realtime-compare.png`,deployed:!0},{id:`pipeline-lab`,section:`pipeline`,href:`pipeline-lab/`,title:`Pipeline Lab`,description:`The full offline pipeline: three-gpu-pathtracer → denoiser → @pmndrs/upscaler, every stage tweakable, with a benchmark you can run on every runtime and share.`,tags:[`OIDN`,`path tracing`,`upscaler`,`benchmark`],shot:`pipeline-lab.png`,deployed:!0},{id:`oidn-web-compare`,section:`pipeline`,href:`oidn-web-compare/`,title:`denoiser vs oidn-web`,description:`The same path-traced frame through this library and oidn-web (WGSL, WebNN, and its older TensorFlow.js build): split view, difference view and a timing + PSNR benchmark.`,tags:[`OIDN`,`path tracing`,`benchmark`],shot:`oidn-web-compare.png`,deployed:!0},{id:`bench`,section:`pipeline`,href:`bench/`,title:`Benchmark`,description:`Cold and warm timings, per-stage stats and fp16-vs-fp32 PSNR for every runtime across image sizes.`,tags:[`OIDN`,`runtimes`,`benchmark`],shot:`bench.jpg`,deployed:!0},{id:`oidn3`,section:`tools`,href:`oidn3/`,title:`OIDN 3 alpha`,description:`The Open Image Denoise 3 viewport denoisers (spatial and temporal) on WebGPU next to the OIDN 2 networks: quality and speed.`,tags:[`OIDN`,`benchmark`],deployed:!1},{id:`oidn3-live`,section:`tools`,href:`oidn3-live/`,title:`OIDN 3 live`,description:`A small path tracer at one sample per pixel, denoised every frame by the OIDN 3 alpha: spatial, temporal, and temporal with 2x upscale.`,tags:[`OIDN`,`temporal`],deployed:!1},{id:`oidn3-compare`,section:`tools`,href:`oidn3-compare/`,title:`OIDN 3 compare`,description:`Compare slider over the recorded shoot-out sequences: OIDN 3 next to OIDN 2 and the real-time filters, frame by frame.`,tags:[`OIDN`,`temporal`],deployed:!1},{id:`eval`,section:`tools`,href:`eval/`,title:`Eval vs native OIDN`,description:`Every OIDN RT model on every runtime and precision vs native OIDN: quality and speed.`,tags:[`OIDN`,`runtimes`,`benchmark`],deployed:!1},{id:`wgsl-bench`,section:`tools`,href:`wgsl-bench/`,title:`WGSL runtime bench`,description:`The Denoiser facade on ORT, HF kernels and hand-written WGSL: parity and warm timings.`,tags:[`runtimes`,`benchmark`],deployed:!1},{id:`webnn-bench`,section:`tools`,href:`webnn-bench/`,title:`WebNN bench`,description:`The OIDN U-Net built as a WebNN graph vs the WGSL runtime: network-only timings and parity.`,tags:[`runtimes`,`benchmark`],deployed:!1},{id:`kernels-smoke`,section:`tools`,href:`kernels-smoke/`,title:`HF kernels smoke test`,description:`The OIDN U-Net op by op on @huggingface/kernels, checked against onnxruntime-web.`,tags:[`runtimes`],deployed:!1},{id:`webgpu-ort-smoke`,section:`tools`,href:`webgpu-ort-smoke/`,title:`ORT WebGPU smoke test`,description:`A converted OIDN ONNX U-Net on onnxruntime-web (WebGPU EP) with zero-copy GPU-buffer IO.`,tags:[`runtimes`],deployed:!1},{id:`aux-split-verify`,section:`tools`,href:`aux-split-verify/`,title:`Aux split-graph check`,description:`Verifies the ORT split-graph workaround for aux models against a WASM reference.`,tags:[`runtimes`],deployed:!1},{id:`denoiser-package-test`,section:`tools`,href:`denoiser-package-test/`,title:`Package end-to-end test`,description:`import { Denoiser } from 'denoiser' with the default AutoRuntime, end to end.`,tags:[`OIDN`],deployed:!1},{id:`upscale-pipeline`,section:`tools`,href:`upscale-pipeline/`,title:`Upscaler wiring check (synthetic noise)`,description:`Raster scene + injected fake noise → denoiser → @pmndrs/upscaler (FSR3 or FSR1) on one device. Checks the texture hand-offs; not path-traced input.`,tags:[`OIDN`,`upscaler`,`three.js`],shot:`upscale-pipeline.png`,deployed:!1}]},re=`https://github.com/pmndrs/denoiser`,ie=`https://pmndrs.github.io/denoiser/`;function ae(e){let t=document.documentElement;e.theme!==!1&&t.classList.add(`dn-themed`);let n=L.examples.find(t=>t.id===e.id),r=new URLSearchParams(location.search).get(`shell`)===`0`,i=document.createElement(`header`);if(i.className=`dn-bar`,i.setAttribute(`data-denoiser-chrome`,`shell`),!r&&(t.classList.add(`dn-has-bar`),oe(i,e,n),document.body.prepend(i),e.theme===!1)){let e=getComputedStyle(document.body);i.style.margin=`-${e.marginTop} -${e.marginRight} ${e.marginTop} -${e.marginLeft}`}return{bar:i,panel:R(e.panel,i),entry:n}}function oe(e,t,n){let r=(n?.href??`${t.id}/`).split(`/`)[0],i=location.pathname.includes(`/${r}/`)?`../`:ie,a=L.examples.filter(e=>e.deployed),o=new Set(L.sections.filter(e=>e.internal).map(e=>e.id)),s=n?a.filter(e=>o.has(e.section)===o.has(n.section)):[],c=n?s.findIndex(e=>e.id===n.id):-1,l=e=>i+e.href,u=z(`a`,`dn-home`);u.href=i,u.title=`All examples`,u.innerHTML=`<span aria-hidden="true">&larr;</span><span class="dn-home-label"><b>denoiser</b> examples</span>`;let d=z(`span`,`dn-title`);d.textContent=t.title??n?.title??t.id,d.title=n?.description??``;let f=z(`nav`,`dn-nav`);f.setAttribute(`aria-label`,`examples`);let p=(e,t,n)=>{let r=z(`a`,`dn-iconbtn`);return r.innerHTML=n,e?(r.href=l(e),r.title=`${t}: ${e.title}`):(r.setAttribute(`aria-disabled`,`true`),r.title=t),r.setAttribute(`aria-label`,t),r},m=z(`label`,`dn-jump`);m.title=`Jump to another example`,m.innerHTML=`<span aria-hidden="true">&#9776;</span><span class="dn-jump-label">Examples</span><span class="dn-caret" aria-hidden="true">&#9662;</span>`;let h=document.createElement(`select`);h.setAttribute(`aria-label`,`Jump to example`),n||h.append(new Option(t.title??t.id,``,!0,!0));for(let e of L.sections){let t=a.filter(t=>t.section===e.id);if(!t.length)continue;let r=document.createElement(`optgroup`);r.label=e.title;for(let e of t)r.append(new Option(e.title,l(e),!1,e.id===n?.id));h.append(r)}h.addEventListener(`change`,()=>{h.value&&(location.href=h.value)}),m.append(h),f.append(p(s[c-1],`Previous example`,`&lsaquo;`),m,p(c>=0?s[c+1]:void 0,`Next example`,`&rsaquo;`));let g=z(`a`,`dn-src`);g.href=`${re}/tree/main/examples/${r}`,g.target=`_blank`,g.rel=`noopener`,g.textContent=`source ↗`,e.append(u,z(`span`,`dn-sep`,`/`),d,f,g)}function R(e,t){let n=typeof e==`string`?document.querySelector(e):e;if(n)return n.classList.add(`dn-panel`),n;let r=document.querySelector(`.dn-panel`);if(r)return r;let i=z(`section`,`dn-panel`);i.setAttribute(`aria-label`,`controls`);let a=document.querySelector(`.dn-head`),o=document.querySelector(`.dn-page`);return a?a.after(i):o?o.prepend(i):t.isConnected?t.after(i):document.body.prepend(i),i}function z(e,t,n){let r=document.createElement(e);return t&&(r.className=t),n!==void 0&&(r.textContent=n),r}var B={group(e,t,n){let r=z(`div`,`dn-group`);return r.append(z(`span`,`dn-label`,e),...Array.isArray(t)?t:[t]),n&&r.append(z(`p`,`dn-hint`,n)),r},segmented(e){let t=z(`div`,`dn-seg`);t.setAttribute(`role`,`group`);let n=e.options.map(t=>{let n=z(`button`,void 0,t.label);return n.type=`button`,n.dataset.v=t.value,t.title&&(n.title=t.title),n.disabled=!!t.disabled,n.addEventListener(`click`,()=>{n.getAttribute(`aria-pressed`)!==`true`&&(r(t.value),e.onChange?.(t.value))}),n}),r=e=>n.forEach(t=>t.setAttribute(`aria-pressed`,String(t.dataset.v===e)));return t.append(...n),r(e.value),{el:t,set:r}},toggle(e,t,n){let r=z(`label`,`dn-check`),i=z(`input`);return i.type=`checkbox`,i.checked=t,i.addEventListener(`change`,()=>n?.(i.checked)),r.append(i,z(`span`,void 0,e)),{el:r,input:i}},slider(e){let t=z(`div`,`dn-row`),n=z(`input`);n.type=`range`,n.min=String(e.min),n.max=String(e.max),n.step=String(e.step??1),n.value=String(e.value);let r=e.format??(e=>String(e)),i=z(`output`,`dn-value`,r(e.value));return n.addEventListener(`input`,()=>{let t=Number(n.value);i.textContent=r(t),e.onInput?.(t)}),t.append(n,i),{el:t,input:n,output:i}},select(e){let t=z(`select`);for(let n of e.options){let r=new Option(n.label,n.value,!1,n.value===e.value);r.disabled=!!n.disabled,n.title&&(r.title=n.title),t.append(r)}return t.addEventListener(`change`,()=>e.onChange?.(t.value)),{el:t}},button(e,t,n={}){let r=z(`button`,n.primary?`dn-btn dn-btn--primary`:`dn-btn`,e);return r.type=`button`,t&&r.addEventListener(`click`,t),r},readout(e=``){let t=z(`span`,`dn-readout`,e);return{el:t,set(e){t.textContent=e}}}},V=`// A brute-force path tracer for a Cornell-box-like scene (the one of examples/webgpu-raw), with an
// orbiting camera and the per-pixel data the OIDN 3 filters take. Three entry points trace the
// same primary ray:
//   trace   one path per pixel -> \`color\` (this frame's sample) and a running mean
//   gbufA   first hit: diffuse albedo, specular albedo, normal, roughness
//   gbufB   first hit: depth, motion to the previous frame, combined albedo
// They are separate passes because a compute stage may only write four storage textures by default.

struct U {
  res: vec4<u32>,            // width, height, frame, samples in the running mean so far
  cam: array<vec4<f32>, 4>,  // position (w: tan of half the vertical field of view), right (w: aspect), up, forward
  prev: array<vec4<f32>, 4>, // the same for the previous frame
  jitter: vec4<f32>,         // xy: offset of the sample from the pixel centre, in pixels. z: 1 = random per pixel instead
}
@group(0) @binding(0) var<uniform> u: U;

@group(1) @binding(0) var prevMean: texture_2d<f32>;
@group(1) @binding(1) var nextMean: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var colorOut: texture_storage_2d<rgba16float, write>;

@group(2) @binding(0) var diffuseOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(1) var specularOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(2) var normalOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(3) var roughnessOut: texture_storage_2d<r32float, write>;

@group(3) @binding(0) var depthOut: texture_storage_2d<r32float, write>;
@group(3) @binding(1) var motionOut: texture_storage_2d<rgba32float, write>;
@group(3) @binding(2) var albedoOut: texture_storage_2d<rgba16float, write>;

const PI = 3.14159265;
const MAX_BOUNCES = 6;
const EPS = 1e-3;
const METAL_ROUGHNESS = 0.06;

var<private> rngState: u32;
fn pcg() -> u32 {
  let s = rngState;
  rngState = s * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rand() -> f32 { return f32(pcg()) / 4294967296.0; }

struct Hit { t: f32, pos: vec3<f32>, normal: vec3<f32>, albedo: vec3<f32>, emission: vec3<f32>, metal: f32 }

fn sphereT(ro: vec3<f32>, rd: vec3<f32>, center: vec3<f32>, r: f32) -> f32 {
  let oc = ro - center;
  let b = dot(oc, rd);
  let disc = b * b - (dot(oc, oc) - r * r);
  if (disc < 0.0) { return -1.0; }
  return -b - sqrt(disc);
}

// one wall: the plane \`axis\` = \`at\`, bounded to [-1, 1] on the two other axes
fn wall(ro: vec3<f32>, rd: vec3<f32>, axis: u32, at: f32, tBest: f32) -> f32 {
  if (rd[axis] == 0.0) { return -1.0; }
  let t = (at - ro[axis]) / rd[axis];
  if (t <= EPS || t >= tBest) { return -1.0; }
  let p = ro + t * rd;
  let a = p[(axis + 1u) % 3u]; let b = p[(axis + 2u) % 3u];
  if (abs(a) > 1.0 || abs(b) > 1.0) { return -1.0; }
  return t;
}

// A box on [-1, 1]^3, open at the front (+z). Left wall red, right wall green, a light on the
// ceiling, a glossy metal sphere and a diffuse one.
fn intersect(ro: vec3<f32>, rd: vec3<f32>, hit: ptr<function, Hit>) -> bool {
  var tBest = 1e30;
  var found = false;
  var t = wall(ro, rd, 1u, -1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(0.0, 1.0, 0.0), vec3(0.73), vec3(0.0), 0.0); }
  t = wall(ro, rd, 1u, 1.0, tBest);
  if (t > 0.0) {
    tBest = t; found = true;
    let p = ro + t * rd;
    let isLight = p.x > -0.4 && p.x < 0.4 && p.z > -0.5 && p.z < 0.3;
    (*hit) = Hit(t, p, vec3(0.0, -1.0, 0.0), vec3(0.73), select(vec3(0.0), vec3(20.0, 17.0, 13.0), isLight), 0.0);
  }
  t = wall(ro, rd, 2u, -1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(0.0, 0.0, 1.0), vec3(0.73), vec3(0.0), 0.0); }
  t = wall(ro, rd, 0u, -1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(1.0, 0.0, 0.0), vec3(0.63, 0.06, 0.06), vec3(0.0), 0.0); }
  t = wall(ro, rd, 0u, 1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(-1.0, 0.0, 0.0), vec3(0.14, 0.45, 0.16), vec3(0.0), 0.0); }

  let c0 = vec3(-0.42, -0.62, -0.28);
  t = sphereT(ro, rd, c0, 0.38);
  if (t > EPS && t < tBest) { tBest = t; found = true; let p = ro + t * rd; (*hit) = Hit(t, p, normalize(p - c0), vec3(0.95), vec3(0.0), 1.0); }
  let c1 = vec3(0.44, -0.66, 0.28);
  t = sphereT(ro, rd, c1, 0.34);
  if (t > EPS && t < tBest) { tBest = t; found = true; let p = ro + t * rd; (*hit) = Hit(t, p, normalize(p - c1), vec3(0.78, 0.62, 0.26), vec3(0.0), 0.0); }
  // walls seen from outside the box are black
  if (found && dot((*hit).normal, rd) > 0.0) { (*hit).albedo = vec3(0.0); (*hit).emission = vec3(0.0); (*hit).metal = 0.0; (*hit).normal = -(*hit).normal; }
  return found;
}

fn cosineDir(n: vec3<f32>) -> vec3<f32> {
  let phi = 2.0 * PI * rand();
  let r2 = rand();
  let a = select(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), abs(n.x) > 0.9);
  let tangent = normalize(cross(a, n));
  let bitan = cross(n, tangent);
  return normalize(tangent * (cos(phi) * sqrt(r2)) + bitan * (sin(phi) * sqrt(r2)) + n * sqrt(1.0 - r2));
}
fn sphereDir() -> vec3<f32> {
  let z = 1.0 - 2.0 * rand();
  let r = sqrt(max(0.0, 1.0 - z * z));
  let ph = 2.0 * PI * rand();
  return vec3(r * cos(ph), r * sin(ph), z);
}

fn seed(gid: vec3<u32>) {
  rngState = (gid.x * 1973u + gid.y * 9277u + u.res.z * 26699u) | 1u;
  pcg(); pcg();
}

// where in the pixel this frame samples, from the pixel centre
fn sampleOffset() -> vec2<f32> {
  if (u.jitter.z > 0.5) { return vec2(rand(), rand()) - vec2(0.5); }
  return u.jitter.xy;
}

fn primaryDir(pixel: vec2<f32>) -> vec3<f32> {
  let uv = pixel / vec2<f32>(u.res.xy);
  let ndc = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let th = u.cam[0].w;
  return normalize(u.cam[1].xyz * (ndc.x * th * u.cam[1].w) + u.cam[2].xyz * (ndc.y * th) + u.cam[3].xyz);
}

@compute @workgroup_size(8, 8)
fn trace(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.res.x || gid.y >= u.res.y) { return; }
  let px = vec2<i32>(gid.xy);
  seed(gid);
  var rd = primaryDir(vec2<f32>(gid.xy) + vec2(0.5) + sampleOffset());
  var ro = u.cam[0].xyz;
  var throughput = vec3(1.0);
  var radiance = vec3(0.0);
  for (var b = 0; b < MAX_BOUNCES; b++) {
    var h: Hit;
    if (!intersect(ro, rd, &h)) { break; }
    radiance += throughput * h.emission;
    if (h.metal > 0.5) { rd = normalize(reflect(rd, h.normal) + METAL_ROUGHNESS * sphereDir()); } else { rd = cosineDir(h.normal); }
    throughput *= h.albedo;
    ro = h.pos + h.normal * EPS;
    if (b >= 2) {
      let p = max(throughput.r, max(throughput.g, throughput.b));
      if (rand() > p) { break; }
      throughput /= max(p, 1e-4);
    }
  }
  radiance = min(radiance, vec3(64.0));
  textureStore(colorOut, px, vec4(radiance, 1.0));
  let prev = textureLoad(prevMean, px, 0).rgb;
  textureStore(nextMean, px, vec4(mix(prev, radiance, 1.0 / (f32(u.res.w) + 1.0)), 1.0));
}

struct First { hit: bool, h: Hit }
fn firstHit(gid: vec3<u32>) -> First {
  seed(gid);
  var h: Hit;
  let found = intersect(u.cam[0].xyz, primaryDir(vec2<f32>(gid.xy) + vec2(0.5) + sampleOffset()), &h);
  return First(found, h);
}

@compute @workgroup_size(8, 8)
fn gbufA(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.res.x || gid.y >= u.res.y) { return; }
  let px = vec2<i32>(gid.xy);
  let f = firstHit(gid);
  var diffuse = vec3(0.0); var specular = vec3(0.0); var normal = vec3(0.0); var roughness = 1.0;
  if (f.hit) {
    normal = f.h.normal;
    if (f.h.metal > 0.5) { specular = f.h.albedo; roughness = METAL_ROUGHNESS; } else { diffuse = f.h.albedo; }
  }
  textureStore(diffuseOut, px, vec4(diffuse, 1.0));
  textureStore(specularOut, px, vec4(specular, 1.0));
  textureStore(normalOut, px, vec4(normal, 1.0));
  textureStore(roughnessOut, px, vec4(roughness, 0.0, 0.0, 1.0));
}

@compute @workgroup_size(8, 8)
fn gbufB(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.res.x || gid.y >= u.res.y) { return; }
  let px = vec2<i32>(gid.xy);
  let f = firstHit(gid);
  var depth = 1000.0; var motion = vec3(0.0); var albedo = vec3(0.0);
  if (f.hit) {
    albedo = f.h.albedo;
    depth = dot(f.h.pos - u.cam[0].xyz, u.cam[3].xyz);
    // where this point was on screen in the previous frame, without jitter, minus where it is now
    let v = f.h.pos - u.prev[0].xyz;
    let z = dot(v, u.prev[3].xyz);
    let th = u.prev[0].w;
    let ndc = vec2(dot(v, u.prev[1].xyz) / (z * th * u.prev[1].w), dot(v, u.prev[2].xyz) / (z * th));
    let was = vec2((ndc.x + 1.0) * 0.5, (1.0 - ndc.y) * 0.5) * vec2<f32>(u.res.xy);
    let now = vec2<f32>(gid.xy) + vec2(0.5) + u.jitter.xy;
    motion = vec3(was - now, z - depth);
  }
  textureStore(depthOut, px, vec4(depth, 0.0, 0.0, 1.0));
  textureStore(motionOut, px, vec4(motion, 1.0));
  textureStore(albedoOut, px, vec4(albedo, 1.0));
}
`,H=[{value:`noisy`,label:`noisy`},{value:`spatial`,label:`OIDN 3 spatial`},{value:`temporal`,label:`OIDN 3 temporal`},{value:`temporal2x`,label:`temporal + 2x upscale`},{value:`reference`,label:`reference`}],U=[[640,360],[960,540],[1280,720]],W=new URLSearchParams(location.search),G=document.querySelector(`#canvas`),K=document.querySelector(`#stage`),se=document.querySelector(`#left-badge`),ce=document.querySelector(`#right-badge`),q=document.querySelector(`#status`),J=document.querySelector(`#problem`),Y={view:W.get(`view`)??`temporal`,size:U[Number(W.get(`size`)??0)]??U[0],orbit:W.get(`orbit`)!==`0`,yaw:0,pitch:.05,jitterSign:Number(W.get(`jitterSign`)??-1)},X={ready:!1,fps:0,ms:0};Object.assign(window,{__live:X,__state:Y});var le=`
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  return vec4(p[i], 0.0, 1.0);
}
fn aces(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0));
}
fn toSrgb(x: vec3<f32>) -> vec3<f32> {
  return select(1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3(0.0031308));
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  // nearest: the source is the target's size or half of it
  let size = vec2<f32>(textureDimensions(src));
  let c = textureLoad(src, vec2<i32>(pos.xy * size / vec2<f32>(TARGET)), 0).rgb;
  return vec4(toSrgb(aces(max(c, vec3(0.0)))), 1.0);
}`,ue=(e,t)=>{let n=1,r=0;for(;e>0;e=Math.floor(e/t))n/=t,r+=e%t*n;return r},de=Array.from({length:16},(e,t)=>[ue(t+1,2)-.5,ue(t+1,3)-.5]),fe=(e,t)=>[e[0]-t[0],e[1]-t[1],e[2]-t[2]],Z=(e,t)=>[e[1]*t[2]-e[2]*t[1],e[2]*t[0]-e[0]*t[2],e[0]*t[1]-e[1]*t[0]],Q=e=>{let t=Math.hypot(...e);return[e[0]/t,e[1]/t,e[2]/t]};function pe(e,t,n){let r=[0,-.08,0],i=4.3,a=[r[0]+i*Math.sin(e)*Math.cos(t),r[1]+i*Math.sin(t),r[2]+i*Math.cos(e)*Math.cos(t)],o=Q(fe(r,a)),s=Q(Z(o,[0,1,0])),c=Z(s,o);return new Float32Array([...a,.3,...s,n,...c,0,...o,0])}var $=class extends Error{title;advice;constructor(e,t,n=``){super(n||e),this.title=e,this.advice=t}},me=`Reload the page to try again. If it keeps happening, close other GPU-heavy tabs or try another browser or device.`;function he(e){if(!J.hidden)return;let t=e instanceof Error?e:Error(String(e));X.error??=t.message,console.error(t);let[n,r]=t instanceof $?[t.title,t.advice]:[`The demo stopped because of an error.`,me],i=document.createElement(`strong`);i.textContent=n;let a=(e,t=``)=>Object.assign(document.createElement(`p`),{textContent:e,className:t});J.replaceChildren(i,a(r)),t.message!==n&&J.append(a(t.message,`detail`)),J.hidden=!1,document.documentElement.classList.add(`failed`)}async function ge(){let{bar:e,panel:t}=ae({id:`oidn3-live`});if(location.pathname.includes(`/oidn3-live/`)||(e.remove(),document.documentElement.classList.remove(`dn-has-bar`)),!navigator.gpu)throw new $(`This browser does not offer WebGPU, which this demo needs.`,window.isSecureContext?`Open the page in an up-to-date Chrome or Edge on a computer.`:`WebGPU only works on secure pages: open this one over https.`);let n=await navigator.gpu.requestAdapter({powerPreference:`high-performance`});if(!n)throw new $(`WebGPU is here, but the browser found no GPU it can use.`,`Check that hardware acceleration is on in the browser settings and that the graphics driver is up to date, or try another device.`);let r=W.get(`matrix`)===`1`,i=r?[`chromium-experimental-subgroup-matrix`,`subgroups`,`shader-f16`]:[],a=await n.requestDevice({requiredLimits:te(n),requiredFeatures:i.filter(e=>n.features.has(e))}).catch(e=>{throw new $(`The browser could not start the GPU.`,me,e.message)});a.lost.then(e=>he(new $(`The GPU stopped responding.`,me,e.message))),a.addEventListener(`uncapturederror`,e=>{let t=e.error.message;he(new $(`The GPU reported an error.`,me,t))}),q.textContent=`loading the OIDN 3 weights (3.6 MB)…`;let o=`./oidn3/`,s=r?{matrix:!0}:{},[c,l]=await Promise.all([F.create(a,{weights:`${o}rtvsd_col_alb_nrm_i8.tza`,tuning:s}),I.create(a,{weights:`${o}rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza`,tuning:s})]);X.kernel=c.kernel;let u=a.createShaderModule({code:V}),d=[`trace`,`gbufA`,`gbufB`].map(e=>a.createComputePipeline({layout:`auto`,compute:{module:u,entryPoint:e}})),f=a.createBuffer({size:160,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),p=d.map(e=>a.createBindGroup({layout:e.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:f}}]})),m=new Map;function h(e,t){let n=`${e}x${t}`,r=m.get(n);if(r)return r;let i=n=>a.createTexture({size:[e,t],format:n,usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING}),o=(e,t)=>({binding:t,resource:e.createView()}),s={w:e,h:t,color:i(`rgba16float`),mean:[i(`rgba16float`),i(`rgba16float`)],diffuse:i(`rgba16float`),specular:i(`rgba16float`),normal:i(`rgba16float`),roughness:i(`r32float`),depth:i(`r32float`),motion:i(`rgba32float`),albedo:i(`rgba16float`)};return r={...s,trace:[0,1].map(e=>a.createBindGroup({layout:d[0].getBindGroupLayout(1),entries:[o(s.mean[e],0),o(s.mean[1-e],1),o(s.color,2)]})),a:a.createBindGroup({layout:d[1].getBindGroupLayout(2),entries:[o(s.diffuse,0),o(s.specular,1),o(s.normal,2),o(s.roughness,3)]}),b:a.createBindGroup({layout:d[2].getBindGroupLayout(3),entries:[o(s.depth,0),o(s.motion,1),o(s.albedo,2)]}),read:0},m.set(n,r),r}let g=G.getContext(`webgpu`),_=navigator.gpu.getPreferredCanvasFormat();g.configure({device:a,format:_});let v=new Map;function y(e,t,n,r,i){let o=`${n}x${r}:${i}`,s=v.get(o);if(!s){let e=a.createShaderModule({code:le.replace(`TARGET`,`${n}.0, ${r}.0`)});s=a.createRenderPipeline({layout:`auto`,vertex:{module:e,entryPoint:`vs`},fragment:{module:e,entryPoint:`fs`,targets:[{format:i}]}}),v.set(o,s)}let c=a.createCommandEncoder(),l=c.beginRenderPass({colorAttachments:[{view:t,loadOp:`clear`,storeOp:`store`}]});l.setPipeline(s),l.setBindGroup(0,a.createBindGroup({layout:s.getBindGroupLayout(0),entries:[{binding:0,resource:e.createView()}]})),l.draw(3),l.end(),a.queue.submit([c.finish()])}let b=0,x=0,S=null,C=``,w=null;async function T(){let[e,t]=Y.size,n=Y.view===`temporal2x`?2:1,r=h(e/n,t/n),i=pe(Y.yaw,Y.pitch,e/t),o=`${Y.view}:${e}:${Y.jitterSign}`,s=!S||i.some((e,t)=>e!==S[t]),u=o!==C;x=s||u?0:x+1;let m=de[b%de.length],v=new ArrayBuffer(160);new Uint32Array(v,0,4).set([r.w,r.h,b,x]),new Float32Array(v,16,16).set(i),new Float32Array(v,80,16).set(u||!S?i:S),new Float32Array(v,144,4).set([m[0],m[1],+(Y.view===`reference`),0]),a.queue.writeBuffer(f,0,v);let T=a.createCommandEncoder(),E=T.beginComputePass(),D=[r.trace[r.read],r.a,r.b],O=Y.view===`noisy`||Y.view===`reference`?1:3;for(let e=0;e<O;e++)E.setPipeline(d[e]),E.setBindGroup(0,p[e]),E.setBindGroup(e+1,D[e]),E.dispatchWorkgroups(Math.ceil(r.w/8),Math.ceil(r.h/8));E.end(),a.queue.submit([T.finish()]);let k=r.mean[1-r.read];r.read=1-r.read,w=Y.view===`spatial`?await c.denoise({color:r.color,albedo:r.albedo,normal:r.normal}):Y.view===`temporal`||Y.view===`temporal2x`?await l.denoise({color:r.color,diffuseAlbedo:r.diffuse,specularAlbedo:r.specular,normal:r.normal,roughness:r.roughness,depth:r.depth,motion:r.motion,jitter:[Y.jitterSign*m[0],Y.jitterSign*m[1]],outputWidth:e,outputHeight:t,resetHistory:u}):Y.view===`reference`?k:r.color,(G.width!==e||G.height!==t)&&(G.width=e,G.height=t),y(w,g.getCurrentTexture().createView(),e,t,_),await a.queue.onSubmittedWorkDone(),S=i,C=o,b++,se.textContent=Y.view===`reference`?`${r.w}×${r.h} · ${x+1} spp`:`${r.w}×${r.h}${n>1?` → ${e}×${t}`:``} · 1 spp per frame`}t.append(B.group(`View`,B.segmented({options:H,value:Y.view,onChange:e=>Y.view=e}).el),B.group(`Output size`,B.segmented({options:U.map(([e,t],n)=>({value:String(n),label:`${e}×${t}`})),value:String(U.indexOf(Y.size)),onChange:e=>Y.size=U[Number(e)]}).el),B.group(`Camera`,B.toggle(`orbit by itself`,Y.orbit,e=>Y.orbit=e).el,`drag the picture to orbit`));let E=null;K.addEventListener(`pointerdown`,e=>{E={x:e.clientX,y:e.clientY,yaw:Y.yaw,pitch:Y.pitch},K.setPointerCapture(e.pointerId)}),K.addEventListener(`pointermove`,e=>{E&&(Y.yaw=Math.max(-.6,Math.min(.6,E.yaw-(e.clientX-E.x)*.005)),Y.pitch=Math.max(-.2,Math.min(.45,E.pitch+(e.clientY-E.y)*.005)))});let D=()=>E=null;K.addEventListener(`pointerup`,D),K.addEventListener(`pointercancel`,D);let O=!1,k=0,ee=performance.now(),A=[];async function j(){if(!X.error){if(!O){let e=performance.now();Y.orbit&&!E&&(k+=(e-ee)/1e3,Y.yaw=.45*Math.sin(k*.5)),ee=e;try{await T()}catch(e){he(e);return}A.push(performance.now()-e),A.length>30&&A.shift(),X.ms=A.reduce((e,t)=>e+t,0)/A.length,X.fps=1e3/X.ms,ce.textContent=`${X.ms.toFixed(1)} ms · ${X.fps.toFixed(0)} fps`}requestAnimationFrame(()=>void j())}}q.textContent=`${n.info?.description||n.info?.vendor||`WebGPU`} · ${c.kernel===`dot`?`integer`:`FP32`} kernels${r&&a.features.has(`chromium-experimental-subgroup-matrix`)?` · subgroup matrices`:``}. Times are whole frames: path tracing, filter and display.`,X.ready=!0,j(),window.__capture=async(e,t,n=.2)=>{O=!0,await new Promise(e=>setTimeout(e,200)),Object.assign(Y,{view:e,yaw:n,orbit:!1});for(let e=0;e<t;e++)await T();let[r,i]=Y.size,o=a.createTexture({size:[r,i],format:`rgba8unorm`,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});y(w,o.createView(),r,i,`rgba8unorm`);let s=Math.ceil(r*4/256)*256,c=a.createBuffer({size:s*i,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),l=a.createCommandEncoder();l.copyTextureToBuffer({texture:o},{buffer:c,bytesPerRow:s},[r,i]),a.queue.submit([l.finish()]),await c.mapAsync(GPUMapMode.READ);let u=new Uint8Array(c.getMappedRange()),d=[];for(let e=0;e<i;e++)for(let t=0;t<r*4;t++)d.push(u[e*s+t]);return c.unmap(),c.destroy(),o.destroy(),O=!1,d}}ge().catch(he);