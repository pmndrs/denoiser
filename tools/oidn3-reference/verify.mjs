#!/usr/bin/env node
// Check the WebGPU port (packages/denoiser-oidn3) against the NumPy reference, in dawn.node.
//
//   yarn workspace @pmndrs/denoiser-oidn3 build
//   python tools/oidn3-reference/dump_taps.py <weights.tza> color.pfm albedo.pfm normal.pfm <dir>
//   node tools/oidn3-reference/verify.mjs <weights.tza> <dir> [backend=d3d12] [runs=10] [tune=sg.sb.pg.pb]
//
// dawn.node: `npm i webgpu` somewhere and set DAWN_NODE=/path/to/node_modules/webgpu/index.js.
// Compares the u8 activations and E3M4 features (expected: equal, except where the floating-point
// embedding rounds a tie the other way) and the output image, then times warm runs.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [weightsFile, dir, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.map((a) => a.split('=')));
const dawn = await import(process.env.DAWN_NODE ? pathToFileURL(process.env.DAWN_NODE).href : 'webgpu');
Object.assign(globalThis, dawn.globals);
// toggles=a,b passes Dawn toggles (e.g. disable_robustness: a diagnostic, browsers do not allow it)
// matrix=1: the subgroup-matrix kernel; it needs backend=vulkan (and vulkan-1.dll next to dawn.node on Windows)
const toggles = [opt.toggles, opt.matrix === '1' ? 'allow_unsafe_apis,vulkan_enable_f16_on_nvidia' : ''].filter(Boolean).join(',');
const gpu = dawn.create([`backend=${opt.backend ?? 'd3d12'}`, ...(toggles ? [`enable-dawn-features=${toggles}`] : [])]);
const { Oidn3SpatialDenoiser, oidn3RequiredLimits } = await import(
    pathToFileURL(path.resolve(here, '../../packages/denoiser-oidn3/dist/index.mjs')).href
);

const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
const device = await adapter.requestDevice({
    requiredFeatures: ['timestamp-query', ...(opt.matrix === '1' ? ['chromium-experimental-subgroup-matrix', 'subgroups', 'shader-f16'] : [])].filter((f) => adapter.features.has(f)),
    requiredLimits: oidn3RequiredLimits(adapter),
});
device.addEventListener?.('uncapturederror', (e) => console.error('GPU error:', e.error.message));
console.log('adapter:', adapter.info.description || adapter.info.device, `(${opt.backend ?? 'd3d12'})`);

const meta = JSON.parse(await readFile(path.join(dir, 'meta.json'), 'utf8'));
const { width: W, height: H } = meta;
const raw = async (name, T) => {
    const b = await readFile(path.join(dir, name));
    return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT);
};
const texture = async (name) => {
    const rgb = await raw(`${name}.f32`, Float32Array);
    const rgba = new Float32Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
        rgba[4 * i] = rgb[3 * i];
        rgba[4 * i + 1] = rgb[3 * i + 1];
        rgba[4 * i + 2] = rgb[3 * i + 2];
        rgba[4 * i + 3] = 1;
    }
    const tex = device.createTexture({
        size: [W, H],
        format: 'rgba32float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: tex }, rgba, { bytesPerRow: W * 16 }, [W, H]);
    return tex;
};
const inputs = { color: await texture('color'), albedo: await texture('albedo'), normal: await texture('normal') };

const weights = await readFile(weightsFile);
const t0 = performance.now();
const denoiser = await Oidn3SpatialDenoiser.create(device, {
    weights: weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength),
    profile: opt.profile !== '0',
    tuning: { ...(opt.tune ? Object.fromEntries(opt.tune.split('.').map((v, i) => [['spatGroup', 'spatBlock', 'pointGroup', 'pointBlock'][i], Number(v)])) : {}), ...(opt.kernel ? { kernel: opt.kernel } : {}), ...(opt.tile ? { tile: opt.tile !== '0' } : {}), ...(opt.tileThreads ? { tileThreads: opt.tileThreads.split('.').map(Number) } : {}), ...(opt.tileInt ? { tileInt: opt.tileInt === '1' } : {}), ...(opt.pointInt ? { pointInt: opt.pointInt === '1' } : {}), ...(opt.feBlock ? { feBlock: Number(opt.feBlock) } : {}), ...(opt.feShape ? { feShape: opt.feShape.split('.').map(Number) } : {}), ...(opt.matrix ? { matrix: opt.matrix === '1' } : {}), ...(opt.matrixConfig ? { matrixConfig: (([T, M, N, K]) => ({ T, M: +M, N: +N, K: +K }))(opt.matrixConfig.split('.')) } : {}), ...(opt.matrixHead ? { matrixHead: opt.matrixHead.split('.').map(Number) } : {}), ...(opt.matrixTile ? { matrixTile: opt.matrixTile.split('.').map(Number) } : {}), ...(opt.matrixPoint ? { matrixPoint: opt.matrixPoint.split('.').map(Number) } : {}), ...(opt.point ? { point: opt.point } : {}), ...(opt.pointPool ? { pointPoolGroups: Number(opt.pointPool) } : {}), ...(opt.pointMin ? { pointMinPixels: Number(opt.pointMin) } : {}), ...(opt.pointShape ? { pointPixels: opt.pointShape.split('.').slice(0, 2).map(Number), pointGroups: Number(opt.pointShape.split('.')[2]) } : {}), ...(opt.tileShape ? { tilePixels: opt.tileShape.split('.').slice(0, 2).map(Number), tileGroups: Number(opt.tileShape.split('.')[2]) } : {}) },
});
await denoiser.setSize(W, H);
console.log(`${W}x${H}: load + compile ${(performance.now() - t0).toFixed(0)} ms`);

const halfToFloat = (h) => {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
    return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
};
async function readOutput(tex) {
    const bpr = Math.ceil((W * 8) / 256) * 256;
    const buf = device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const half = new Uint16Array(buf.getMappedRange().slice(0));
    buf.destroy();
    const out = new Float32Array(W * H * 3);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
            for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = halfToFloat(half[y * (bpr / 2) + x * 4 + c]);
    return out;
}
const diff = (a, b) => {
    let max = 0, n = 0;
    if (a.length !== b.length) return `LENGTH ${a.length} vs ${b.length}`;
    for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d > 0) n++;
        if (d > max) max = d;
    }
    return `${n} of ${a.length} differ (${((100 * n) / a.length).toFixed(4)}%), max |d| ${max}`;
};
const psnr = (a, b) => {
    // tonemapped x / (1 + x), gamma 2.2: the metric examples/eval uses for HDR
    const tm = (v) => Math.pow(Math.max(v, 0) / (1 + Math.max(v, 0)), 1 / 2.2);
    let se = 0;
    for (let i = 0; i < a.length; i++) se += (tm(a[i]) - tm(b[i])) ** 2;
    return 10 * Math.log10(1 / (se / a.length));
};
let failed = false;

// 1. End to end, as a user runs it
const refOut = await raw('output.f32', Float32Array);
let out = await readOutput(await denoiser.denoise(inputs));
console.log(`exposure: ${await denoiser.readExposure()} (reference ${meta.exposure})`);
console.log('embed    :', diff((await denoiser.readTensor('embed')).data, await raw('embed.u8', Uint8Array)));
console.log(`output   : ${diff(out, refOut)}, PSNR ${psnr(out, refOut).toFixed(2)} dB`);
if (!(psnr(out, refOut) > 50)) failed = true;

// 2. With the reference's embedding and exposure, the integer network must match exactly
out = await readOutput(await denoiser.denoise({ ...inputs, exposure: meta.exposure }, { embed: await raw('embed.u8', Uint8Array) }));
for (const name of ['skip1', 'skip2', 'skip3']) {
    const d = diff((await denoiser.readTensor(name)).data, await raw(`${name}.u8`, Uint8Array));
    console.log(`${name.padEnd(9)}: ${d}`);
    if (!d.startsWith('0 of')) failed = true;
}
for (let l = 4; l >= 0; l--) {
    const d = diff((await denoiser.readFeatures(l)).data, await raw(`features${l}.f32`, Float32Array));
    console.log(`features${l}: ${d}`);
    if (!d.startsWith('0 of')) failed = true;
}
console.log(`output   : ${diff(out, refOut)}, PSNR ${psnr(out, refOut).toFixed(2)} dB (reference embedding)`);

// 3. Timing: warm runs, queue drained each time
const runs = Number(opt.runs ?? 10);
const times = [];
const sums = new Map();
for (let i = 0; i < runs + 2; i++) {
    const t = performance.now();
    await denoiser.denoise(inputs);
    await device.queue.onSubmittedWorkDone();
    if (i < 2) continue;
    times.push(performance.now() - t);
    for (const p of denoiser.lastProfile) sums.set(p.name, (sums.get(p.name) ?? 0) + p.ms / runs);
}
times.sort((a, b) => a - b);
console.log(`time: median ${times[times.length >> 1].toFixed(1)} ms, min ${times[0].toFixed(1)} ms over ${runs} runs`);
if (sums.size) {
    let total = 0;
    for (const [name, ms] of sums) total += ms;
    console.log(`GPU passes: ${total.toFixed(1)} ms`);
    for (const [name, ms] of [...sums].sort((a, b) => b[1] - a[1]).slice(0, Number(opt.top ?? 12)))
        console.log(`  ${name.padEnd(18)} ${ms.toFixed(2)} ms`);
}
console.log(failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);
