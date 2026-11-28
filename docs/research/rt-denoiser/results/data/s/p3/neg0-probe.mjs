// What the WGSL ops of the shadow temporal pass's tile statistics do with -0.0 and NaN on this browser's adapter
// (phase 3 review fix 1). Needs a dev server on BASE (any page of the origin: only navigator.gpu is used); run under
// tools/gpu-lock.sh; CHROME_FLAGS picks another adapter (e.g. --use-webgpu-power-preference=force-low-power,
// --use-webgpu-adapter=swiftshader). Inputs come from a storage buffer, so nothing is constant-folded.
import { openPage, waitForState } from 'file:///C:/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser/tools/rt-capture/lib/headless.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:5304/';
const js = `(async () => {
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const d = await a.requestDevice();
  const code = \`
@group(0) @binding(0) var<storage, read> inp: array<f32, 4>;    // -0.0, NaN, +0.0, 1.0
@group(0) @binding(1) var<storage, read_write> o: array<u32, 10>;
@compute @workgroup_size(1) fn main() {
  let n0 = inp[0]; let nan = inp[1]; let p0 = inp[2];
  o[0] = bitcast<u32>(clamp(n0, 0.0, 1.0));                         // old rawVis on -0.0
  var t = p0; t = max(t, n0); o[1] = bitcast<u32>(t);               // tHi = max(tHi, v), tHi = +0.0
  o[2] = bitcast<u32>(max(n0, p0));
  o[3] = bitcast<u32>(clamp(nan, 0.0, 1.0));                        // old rawVis on NaN
  var u = p0; u = max(u, nan); o[4] = bitcast<u32>(u);
  o[5] = bitcast<u32>(select(0.0, min(n0, 1.0), n0 > 0.0));         // new rawVis on -0.0
  o[6] = bitcast<u32>(select(0.0, min(nan, 1.0), nan > 0.0));       // new rawVis on NaN
  o[7] = bitcast<u32>(n0);                                          // the input itself
  o[8] = bitcast<u32>(min(p0, n0));
  o[9] = bitcast<u32>(1.0 - clamp(n0, 0.0, 1.0));
}\`;
  const m = d.createShaderModule({ code });
  const p = d.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
  const inp = d.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const u = new Uint32Array([0x80000000, 0x7fc00000, 0, 0x3f800000]);
  d.queue.writeBuffer(inp, 0, u);
  const out = d.createBuffer({ size: 40, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rb = d.createBuffer({ size: 40, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bg = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: inp } }, { binding: 1, resource: { buffer: out } }] });
  const e = d.createCommandEncoder(); const c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, bg); c.dispatchWorkgroups(1); c.end();
  e.copyBufferToBuffer(out, 0, rb, 0, 40); d.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const r = [...new Uint32Array(rb.getMappedRange())].map((x) => '0x' + x.toString(16).padStart(8, '0'));
  const names = ['clamp(-0,0,1)', 'max(+0,-0)', 'max(-0,+0)', 'clamp(NaN,0,1)', 'max(+0,NaN)', 'new rawVis(-0)', 'new rawVis(NaN)', 'input -0', 'min(+0,-0)', '1-clamp(-0)'];
  return JSON.stringify({ adapter: a.info.description || a.info.vendor + ' ' + a.info.architecture, backend: a.info.backend ?? '', ops: Object.fromEntries(names.map((n, i) => [n, r[i]])) });
})()`;
const { cdp, close } = await openPage(BASE);
try {
  await waitForState(cdp, '__rtc', { timeoutMs: 60000 }).catch(() => {});
  console.log(await cdp.evalJs(js, true));
} finally { await close(); }
