#!/usr/bin/env node
// Check the WebGPU temporal filter (packages/denoiser-oidn3) against the NumPy reference, frame by
// frame, in dawn.node.
//
//   yarn workspace @pmndrs/denoiser-oidn3 build
//   python tools/oidn3-reference/dump_temporal.py <weights.tza> <capture dir> <dir> [--frames N] [--scale S]
//   node tools/oidn3-reference/verify-temporal.mjs <weights.tza> <dir> [backend=d3d12] [runs=10]
//
// dawn.node: `npm i webgpu` somewhere and set DAWN_NODE=/path/to/node_modules/webgpu/index.js.
// Each frame feeds the next through the history, so the comparison is of the whole sequence: small
// floating-point differences in a frame carry into the following ones.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [weightsFile, dir, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.map((a) => a.split('=')));
const dawn = await import(process.env.DAWN_NODE ? pathToFileURL(process.env.DAWN_NODE).href : 'webgpu');
Object.assign(globalThis, dawn.globals);
// matrix=1: the subgroup-matrix kernel; it needs backend=vulkan
const gpu = dawn.create([`backend=${opt.backend ?? 'd3d12'}`, ...(opt.matrix === '1' ? ['enable-dawn-features=allow_unsafe_apis,vulkan_enable_f16_on_nvidia'] : [])]);
const { Oidn3TemporalDenoiser, oidn3RequiredLimits } = await import(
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
const { width: W, height: H, outputWidth: OW, outputHeight: OH } = meta;
const raw = async (frame, name, T = Float32Array) => {
    const b = await readFile(path.join(dir, `frame${frame}`, name));
    return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT);
};
const texture = async (frame, name, channels) => {
    const src = await raw(frame, `${name}.f32`);
    const rgba = new Float32Array(W * H * 4);
    for (let i = 0; i < W * H; i++) for (let c = 0; c < channels; c++) rgba[4 * i + c] = src[channels * i + c];
    const tex = device.createTexture({
        size: [W, H],
        format: 'rgba32float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: tex }, rgba, { bytesPerRow: W * 16 }, [W, H]);
    return tex;
};
const CHANNELS = { color: 3, diffuseAlbedo: 3, specularAlbedo: 3, normal: 3, roughness: 1, depth: 1, motion: 3 };
const frames = [];
for (let i = 0; i < meta.frames.length; i++) {
    const f = { motionScale: meta.motionScale, jitter: meta.frames[i].jitter, outputWidth: OW, outputHeight: OH };
    for (const [name, c] of Object.entries(CHANNELS)) f[name] = await texture(i, name, c);
    frames.push(f);
}

const weights = await readFile(weightsFile);
const t0 = performance.now();
const denoiser = await Oidn3TemporalDenoiser.create(device, {
    weights: weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength),
    profile: opt.profile !== '0',
    tuning: { ...(opt.kernel ? { kernel: opt.kernel } : {}), ...(opt.matrix ? { matrix: opt.matrix === '1' } : {}), ...(opt.matrixConfig ? { matrixConfig: (([T, M, N, K]) => ({ T, M: +M, N: +N, K: +K }))(opt.matrixConfig.split('.')) } : {}) },
});
await denoiser.setSize(W, H, OW, OH);
console.log(`${W}x${H} -> ${OW}x${OH}, ${frames.length} frames: load + compile ${(performance.now() - t0).toFixed(0)} ms`);

// a: RGBA floats, b: reference with `channels` per pixel
const diff = (a, b, channels, stride = 4) => {
    let max = 0, n = 0;
    const count = b.length / channels;
    if (a.length / stride !== count) return { text: `LENGTH ${a.length / stride} vs ${count}`, max: Infinity, n: 1 };
    for (let i = 0; i < count; i++)
        for (let c = 0; c < channels; c++) {
            const d = Math.abs(a[i * stride + c] - b[i * channels + c]);
            if (d > 0) n++;
            if (!(d <= max)) max = d;
        }
    return { text: `${((100 * n) / b.length).toFixed(3)}% differ, max ${max.toPrecision(3)}`, max, n };
};
// tonemapped x / (1 + x), gamma 2.2: the metric examples/eval uses for HDR
const tm = (v) => Math.pow(Math.max(v, 0) / (1 + Math.max(v, 0)), 1 / 2.2);
const psnr = (a, sa, b, sb) => {
    let se = 0;
    const count = a.length / sa;
    for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) se += (tm(a[i * sa + c]) - tm(b[i * sb + c])) ** 2;
    return 10 * Math.log10(1 / (se / (count * 3)));
};

let failed = false;
async function pass(label, useReference) {
    console.log(`\n${label}`);
    denoiser.reset();
    // The embedding pass also warps the history, so the reference's embedding can only stand in
    // for it on the first frame, where there is no history.
    for (let i = 0; i < (useReference ? 1 : frames.length); i++) {
        const inputs = { ...frames[i] };
        const debug = {};
        if (useReference) {
            inputs.exposure = meta.frames[i].exposure;
            debug.embed = await raw(i, 'embed.u8', Uint8Array);
        }
        await denoiser.denoise(inputs, debug);
        const out = (await denoiser.readTexture('output')).data;
        const ref = await raw(i, 'output.f32');
        const embed = diff((await denoiser.readTensor('embed')).data, await raw(i, 'embed.u8', Uint8Array), 1, 1);
        const dis = diff((await denoiser.readTexture('disocclusion')).data, await raw(i, 'disocclusion.f32'), 4);
        const feat = diff((await denoiser.readFeatures(0)).data, await raw(i, 'features0.f32'), 1, 1);
        const level0 = diff((await denoiser.readTexture('level0')).data, await raw(i, 'level0.f32'), 3);
        const hidden = diff((await denoiser.readTexture('hidden')).data, await raw(i, 'hidden.f32'), 4);
        const p = psnr(out, 4, ref, 3);
        const quality = OW === W && OH === H ? `, vs ground truth ${psnr(out, 4, await raw(i, 'reference.f32'), 3).toFixed(2)} dB` : '';
        console.log(
            `frame ${i}: exposure ${(await denoiser.readExposure()).toFixed(5)} (ref ${meta.frames[i].exposure.toFixed(5)})\n` +
                `  disocclusion ${dis.text}\n  embed        ${embed.text}\n  features0    ${feat.text}\n` +
                `  level0       ${level0.text}\n  hidden       ${hidden.text}\n  output       PSNR ${p.toFixed(2)} dB vs reference${quality}`,
        );
        if (!(p > (useReference ? 45 : 40))) failed = true;
        if (useReference && feat.n !== 0) failed = true;
    }
}
await pass('1. End to end, as a user runs it', false);
await pass("2. First frame with the reference's exposure and embedding: the integer network must match exactly", true);

// 3. Timing: warm runs, queue drained each time
const runs = Number(opt.runs ?? 10);
const times = [];
const sums = new Map();
for (let i = 0; i < runs + 2; i++) {
    const t = performance.now();
    await denoiser.denoise(frames[i % frames.length]);
    await device.queue.onSubmittedWorkDone();
    if (i < 2) continue;
    times.push(performance.now() - t);
    for (const p of denoiser.lastProfile) sums.set(p.name, (sums.get(p.name) ?? 0) + p.ms / runs);
}
times.sort((a, b) => a - b);
console.log(`\ntime: median ${times[times.length >> 1].toFixed(1)} ms, min ${times[0].toFixed(1)} ms over ${runs} runs`);
if (sums.size) {
    let total = 0;
    for (const [, ms] of sums) total += ms;
    console.log(`GPU passes: ${total.toFixed(1)} ms`);
    for (const [name, ms] of [...sums].sort((a, b) => b[1] - a[1]).slice(0, Number(opt.top ?? 10)))
        console.log(`  ${name.padEnd(18)} ${ms.toFixed(2)} ms`);
}
console.log(failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);
