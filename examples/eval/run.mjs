#!/usr/bin/env node
// Drive the eval page in headless Chrome once per (runtime, precision), merge
// with native OIDN results (tools/eval/native.py), and write
// tools/eval/out/report.{json,md}. Starts the dev server (:5196) if it isn't up.
//
//   node run.mjs                         # full matrix
//   node run.mjs ort:fp32 wgsl:fp16      # subset (-> report-partial-<ts>.{md,json})
//   ONLY='spheres/' node run.mjs         # filter cases (regex on scene/model)
//   WARM=0 node run.mjs                 # quality only (timings heat a laptop until it throttles)
//   EXTRA=a.json,b.json node run.mjs ... # add columns saved by dawn.mjs
//
// Headless Chrome runs with --enable-unsafe-webgpu, which exposes the
// experimental subgroup-matrix feature: `wgsl` fp32 uses it, `wgsl-portable`
// is the kernel normal users get. WebNN (`webnn`, `webnn-npu`) needs
// --enable-features=WebMachineLearningNeuralNetwork, which every run passes.
// EVAL_URL overrides the dev server URL, CHROME the Chrome executable.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureVite, openPage, sleep } from '../../tools/rt-capture/lib/headless.mjs';

const BASE = process.env.EVAL_URL ?? 'http://127.0.0.1:5196/';
const OUT = fileURLToPath(new URL('../../tools/eval/out/', import.meta.url));
const COMBOS = process.argv.slice(2).length ? process.argv.slice(2) : [
  'ort:fp32', 'ort:fp16', 'kernels:fp32', 'kernels:fp16', 'wgsl:fp32', 'wgsl-portable:fp32', 'wgsl:fp16',
  'webnn:fp32', 'webnn:fp16', 'webnn-npu:fp16',
];

// WebNN is behind a flag; on macOS the explicit mapping makes 'npu' the Neural Engine
const FEATURES = process.platform === 'darwin'
  ? 'Vulkan,WebMachineLearningNeuralNetwork,WebNNCoreMLExplicitGPUOrNPU'
  : 'WebMachineLearningNeuralNetwork';

async function runCombo(runtime, precision) {
  const q = new URLSearchParams({ runtime, precision, ...(process.env.ONLY ? { only: process.env.ONLY } : {}), ...(process.env.WARM ? { warm: process.env.WARM } : {}) });
  const { cdp, close } = await openPage(`${BASE}?${q}`, { extraArgs: [`--enable-features=${FEATURES}`] });
  try {
    let printed = 0;
    for (const deadline = Date.now() + 45 * 60_000; Date.now() < deadline;) {
      const s = await cdp.evalJs('JSON.stringify({ done: window.__eval?.done, log: document.querySelector("#status").textContent })')
        .then(JSON.parse).catch(() => null);
      if (s?.log) {
        const lines = s.log.split('\n');
        for (; printed < lines.length - 1; printed++) console.log(`  [${runtime}:${precision}] ${lines[printed]}`);
      }
      if (s?.done) break;
      await sleep(1000);
    }
    return JSON.parse(await cdp.evalJs('JSON.stringify(window.__eval)'));
  } finally {
    await close();
  }
}

// ---- report ---------------------------------------------------------------------

const fmt = (v, d = 1) => (v == null ? '—' : v === Infinity || v === null ? '∞' : v.toFixed(d));
const q = (v) => (v ? `${v.psnr === null || v.psnr === Infinity ? '∞' : v.psnr.toFixed(1)} / ${v.maxByte}` : '—');

function report(native, runs) {
  const cases = Object.keys(native.results);
  const gpuName = `native ${(native.gpu ?? 'gpu').replace('metal', 'Metal').replace('cuda', 'CUDA')}`;
  const label = (r) => `${r.runtime} ${r.precision}`;
  const get = (r, key) => r.results.find((x) => `${x.scene}/${x.model}` === key);
  const md = [];
  md.push('# Denoiser eval: every RT model, every runtime, vs native OIDN', '');
  md.push(`Generated ${new Date().toISOString()} by examples/eval/run.mjs. Native: OIDN 2.5.1 (${native.device.split('\n').filter((l) => l.includes('Name')).map((l) => l.split('Name:')[1].trim()).join(', ')}). Web adapter: ${[...new Set(runs.map((r) => r.adapter))].join(', ')}.`);
  md.push('Inputs are rounded to fp16 for every setup. Quality = PSNR (dB) / max 8-bit Δ against native OIDN **CPU** output (the reference implementation, same weights); HDR compared after x/(1+x) + gamma 2.2. Timings = warm median, `denoiseTextures` → texture, awaited (web) / `oidnDenoise` filter time (native, excludes host IO).', '');

  for (const size of ['1080', '512']) {
    md.push(`## Speed @ ${size === '1080' ? '1920×1080' : '512²'} (ms, warm median)`, '');
    md.push(`| case | ${gpuName} | native CPU | ${runs.map(label).join(' | ')} |`);
    md.push(`|---|---|---|${runs.map(() => '---').join('|')}|`);
    for (const key of cases) {
      const n = native.results[key];
      md.push(`| ${key} | ${fmt(n.gpu[size].median)} | ${fmt(n.cpu[size].median, 0)} | ${runs.map((r) => {
        const x = get(r, key);
        return x?.error ? 'ERR' : fmt(x?.time?.[size]?.median);
      }).join(' | ')} |`);
    }
    md.push('');
  }

  md.push('## Quality vs native CPU (PSNR dB / max 8-bit Δ)', '');
  md.push(`| case | ${gpuName} | ${runs.map(label).join(' | ')} |`);
  md.push(`|---|---|${runs.map(() => '---').join('|')}|`);
  for (const key of cases) {
    // native GPU vs CPU as max abs difference of the raw float outputs
    md.push(`| ${key} | max abs ${native.results[key].gpuVsCpuMaxAbs.toExponential(1)} | ${runs.map((r) => {
      const x = get(r, key);
      return x?.error ? 'ERR' : q(x?.vsNativeCpu);
    }).join(' | ')} |`);
  }
  md.push('');

  md.push('## Quality vs converged reference (LDR scenes, PSNR dB)', '');
  md.push(`| case | native CPU | ${runs.map(label).join(' | ')} |`);
  md.push(`|---|---|${runs.map(() => '---').join('|')}|`);
  for (const key of cases.filter((k) => !k.startsWith('hdrdump'))) {
    const any = runs.map((r) => get(r, key)).find((x) => x?.nativeVsReference != null);
    md.push(`| ${key} | ${fmt(any?.nativeVsReference, 2)} | ${runs.map((r) => {
      const x = get(r, key);
      return x?.error ? 'ERR' : fmt(x?.vsReference, 2);
    }).join(' | ')} |`);
  }
  md.push('');

  md.push('## Cold start (ms): engine load / first call @ 512² (includes compile)', '');
  md.push(`| case | ${runs.map(label).join(' | ')} |`);
  md.push(`|---|${runs.map(() => '---').join('|')}|`);
  for (const key of cases) {
    md.push(`| ${key} | ${runs.map((r) => {
      const x = get(r, key);
      return x?.error ? 'ERR' : `${fmt(x?.loadMs, 0)} / ${fmt(x?.time?.['512']?.cold, 0)}`;
    }).join(' | ')} |`);
  }
  md.push('');
  return md.join('\n');
}

const native = JSON.parse(readFileSync(path.join(OUT, 'native.json'), 'utf8'));
const runs = [];
const server = await ensureVite({ root: fileURLToPath(new URL('.', import.meta.url)), base: BASE });
for (const combo of COMBOS) {
  const [runtime, precision] = combo.split(':');
  console.log(`=== ${runtime} ${precision}`);
  const state = await runCombo(runtime, precision);
  if (state.error) console.log(`  page error: ${state.error}`);
  runs.push(state);
}
await server.stop();
for (const f of (process.env.EXTRA ?? '').split(',').filter(Boolean)) runs.push(JSON.parse(readFileSync(f, 'utf8')));
// Partial runs (combo subset or ONLY filter) never overwrite the full report.
const partial = process.argv.slice(2).length > 0 || !!process.env.ONLY || !!process.env.WARM;
const stem = partial ? `report-partial-${Date.now()}` : 'report';
writeFileSync(path.join(OUT, `${stem}.json`), JSON.stringify({ native, runs }, null, 1));
writeFileSync(path.join(OUT, `${stem}.md`), report(native, runs));
console.log(`\nwrote ${path.join(OUT, `${stem}.md`)}`);
