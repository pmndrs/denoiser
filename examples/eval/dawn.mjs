#!/usr/bin/env node
// The eval cases (src/cases.ts) on the WGSL runtime in dawn.node instead of Chrome:
// the only way to reach subgroup matrices on Windows / NVIDIA (Dawn's Vulkan backend).
// Saves one column for run.mjs (EXTRA=<file>). Setup: examples/wgsl-bench/dawn-net.mjs.
//
//   DAWN_NODE=/path/to/node_modules/webgpu/index.js node dawn.mjs fp16           # matrix kernel
//   DAWN_NODE=... node dawn.mjs fp16 portable                                    # portable kernel, same backend
//   ONLY='spheres/' DAWN_NODE=... node dawn.mjs fp16
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDawn } from '../wgsl-bench/dawn-device.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = path.join(root, 'tools/eval/out');
const precision = process.argv[2] === 'fp32' ? 'fp32' : 'fp16';
const portable = process.argv[3] === 'portable';
const backend = os.platform() === 'darwin' ? 'metal' : 'vulkan';
const toggles = backend === 'vulkan' ? 'allow_unsafe_apis,vulkan_enable_f16_on_nvidia' : 'allow_unsafe_apis';

const { device, close } = await openDawn({
  backend, toggles,
  resolve: (u) => (u.startsWith('/eval/') ? path.join(OUT, u.slice(6)) : path.join(root, 'packages/denoiser', u)),
});
const { WgslRuntime } = await import('denoiser/wgsl');
const { runCases } = await import('./src/cases.ts');

const runtimeName = `dawn-${backend} ${portable ? 'portable' : 'matrix'}`;
const state = { done: false, runtime: runtimeName, precision, results: [] };
// true, not 'auto': 'auto' keeps fp16 models on the portable kernel
const runtime = new WgslRuntime({ tzaUrl: '/tzas', device, subgroupMatrix: !portable });
await runCases({
  runtime,
  runtimeName, precision, only: process.env.ONLY ? new RegExp(process.env.ONLY) : undefined, warm: Number(process.env.WARM ?? 10), state,
  log: (m) => console.log(m),
});
const kernels = Object.values(runtime.layerKernels ?? {});
const wrong = kernels.filter((k) => k.startsWith('portable') !== portable).length;
console.log(`kernels: ${[...new Set(kernels)].join(', ')}`);
if (!kernels.length || wrong) { console.error(`${wrong} of ${kernels.length} layers did not run on the ${portable ? 'portable' : 'matrix'} kernel`); process.exit(1); }
const file = path.join(OUT, `dawn-${portable ? 'portable' : 'matrix'}-${precision}.json`);
writeFileSync(file, JSON.stringify(state, null, 1));
console.log(`wrote ${file}`);
close();
process.exit(0);
