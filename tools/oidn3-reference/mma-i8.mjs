// Peak rate of the subgroup-matrix units on this GPU (dawn.node, Vulkan), next to dot4I8Packed.
// Operands stay in registers, so this is the ceiling a matrix kernel could approach, not a kernel.
//   DAWN_NODE=/path/to/node_modules/webgpu/index.js node tools/oidn3-reference/mma-i8.mjs
// Windows: copy C:\Windows\System32\vulkan-1.dll next to webgpu/dist/win32-x64/dawn.node first.
import { pathToFileURL } from 'node:url';
const dawn = await import(pathToFileURL(process.env.DAWN_NODE).href);
Object.assign(globalThis, dawn.globals);
const gpu = dawn.create(['backend=vulkan', 'enable-dawn-features=allow_unsafe_apis,vulkan_enable_f16_on_nvidia,disable_timestamp_query_conversion']);
const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
const device = await adapter.requestDevice({ requiredFeatures: ['chromium-experimental-subgroup-matrix', 'subgroups', 'timestamp-query', 'shader-f16'] });
device.addEventListener('uncapturederror', (e) => console.log('GPU error:', e.error.message.slice(0, 600)));
const S = GPUBufferUsage.STORAGE;
const qs = device.createQuerySet({ type: 'timestamp', count: 2 });
const qr = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
const qm = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
const big = device.createBuffer({ size: 1 << 24, usage: S });
async function time(code, groups, macsPerGroup, label) {
  device.pushErrorScope('validation');
  const p = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
  const err = await device.popErrorScope();
  if (err) { console.log(label, 'FAILED:', err.message.slice(0, 700)); return; }
  const bg = device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: big } }] });
  const xs = [];
  for (let r = 0; r < 6; r++) {
    const enc = device.createCommandEncoder();
    const ps = enc.beginComputePass({ timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } });
    ps.setPipeline(p); ps.setBindGroup(0, bg); ps.dispatchWorkgroups(groups); ps.end();
    enc.resolveQuerySet(qs, 0, 2, qr, 0); enc.copyBufferToBuffer(qr, 0, qm, 0, 16);
    device.queue.submit([enc.finish()]);
    await qm.mapAsync(GPUMapMode.READ);
    const t = new BigUint64Array(qm.getMappedRange().slice(0)); qm.unmap();
    xs.push(Number(t[1] - t[0]) / 1e6);
  }
  xs.sort((a, b) => a - b);
  console.log(`${label}: ${xs[0].toFixed(2)} ms min = ${((groups * macsPerGroup) / xs[0] / 1e9).toFixed(2)} TMAC/s`);
}
const ITER = 256, GROUPS = 4096;
for (const [T, R, M, N, K, EL] of [['f16', 'f32', 16, 16, 16, 'f16'], ['i8', 'i32', 16, 16, 32, 'i32'], ['i8', 'i32', 16, 8, 32, 'i32'], ['u8', 'u32', 16, 16, 32, 'u32']]) {
  const ls = M * K, rs = K * N; // elements of a left / right matrix
  const code = `
enable chromium_experimental_subgroup_matrix;
enable f16;
@group(0) @binding(0) var<storage, read_write> o: array<${R}>;
var<workgroup> wa: array<${EL}, ${2 * ls + 2 * rs}>;
@compute @workgroup_size(32) fn main(@builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  for (var i = li; i < ${2 * ls + 2 * rs}u; i += 32u) { wa[i] = ${EL}(i % 7u); }
  workgroupBarrier();
  let l0 = subgroupMatrixLoad<subgroup_matrix_left<${T}, ${K}, ${M}>>(&wa, 0u, false, ${K}u);
  let l1 = subgroupMatrixLoad<subgroup_matrix_left<${T}, ${K}, ${M}>>(&wa, ${ls}u, false, ${K}u);
  let r0 = subgroupMatrixLoad<subgroup_matrix_right<${T}, ${N}, ${K}>>(&wa, ${2 * ls}u, false, ${N}u);
  let r1 = subgroupMatrixLoad<subgroup_matrix_right<${T}, ${N}, ${K}>>(&wa, ${2 * ls + rs}u, false, ${N}u);
  ${[0, 1, 2, 3].map((k) => `var c${k} = subgroup_matrix_result<${R}, ${N}, ${M}>();`).join('\n  ')}
  for (var it = 0u; it < ${ITER}u; it++) {
    ${[0, 1, 2, 3].map((k) => `c${k} = subgroupMatrixMultiplyAccumulate(l${k >> 1}, r${k & 1}, c${k});`).join('\n    ')}
  }
  ${[0, 1, 2, 3].map((k) => `subgroupMatrixStore(&o, (wg.x % 64u) * ${4 * M * N}u + ${k * M * N}u, c${k}, false, ${N}u);`).join('\n  ')}
}`;
  await time(code, GROUPS, ITER * 4 * M * N * K, `${T}->${R} ${M}x${N}x${K} MMA`);
}
// dot4I8Packed on registers: 64 threads, 16 accumulators of vec4<i32>, 4 dots each
await time(`
requires packed_4x8_integer_dot_product;
@group(0) @binding(0) var<storage, read_write> o: array<i32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  var x = g.x * 2654435761u; var w = vec4<u32>(g.x) * vec4<u32>(40503u, 2246822519u, 3266489917u, 668265263u);
  ${Array.from({ length: 8 }, (_, k) => `var a${k} = vec4<i32>(0);`).join(' ')}
  for (var it = 0u; it < ${ITER}u; it++) {
    ${Array.from({ length: 8 }, (_, k) => `a${k} += vec4<i32>(dot4I8Packed(x + ${k}u, w.x), dot4I8Packed(x + ${k}u, w.y), dot4I8Packed(x + ${k}u, w.z), dot4I8Packed(x + ${k}u, w.w));`).join('\n    ')}
    x += 0x01010101u; w += vec4<u32>(it);
  }
  o[g.x % 65536u] = ${Array.from({ length: 8 }, (_, k) => `a${k}.x + a${k}.y + a${k}.z + a${k}.w`).join(' + ')};
}`, 16384, 64 * ITER * 8 * 16, 'dot4I8Packed on registers');
process.exit(0);
