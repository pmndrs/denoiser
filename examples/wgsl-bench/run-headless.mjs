#!/usr/bin/env node
// Run the WGSL bench page in headless Chrome (WebGPU) once per query string and
// print its log + JSON results. Starts the dev server (port 5190) if it isn't up.
//
//   node run-headless.mjs                                    # facade, fp32 + fp16
//   node run-headless.mjs "mode=net&precision=fp16&profile=1"
//   node run-headless.mjs "mode=net&runtimes=wgsl&tiling=4,2,2,8,8"
//
// CHROME overrides the Chrome executable.
import { fileURLToPath } from 'node:url';
import { ensureVite, openPage, waitForState } from '../../tools/rt-capture/lib/headless.mjs';

const BASE = process.env.WGSL_BENCH_URL ?? 'http://127.0.0.1:5190/';
const TIMEOUT = Number(process.env.WGSL_BENCH_TIMEOUT ?? 600_000);
const QUIET = process.env.QUIET === '1';
const MODES = process.argv.slice(2).length ? process.argv.slice(2) : ['precision=fp32', 'precision=fp16'];

async function runMode(query) {
  const { cdp, close } = await openPage(query.includes('.html') ? `${BASE}${query}` : `${BASE}?${query}`, {
    extraArgs: process.platform === 'darwin' ? ['--enable-features=Vulkan'] : [],
  });
  try {
    const r = await waitForState(cdp, '__wgslBench', { timeoutMs: TIMEOUT });
    r.log = await cdp.evalJs(`document.querySelector('#status').textContent`);
    return r;
  } finally {
    await close();
  }
}

const server = await ensureVite({ root: fileURLToPath(new URL('.', import.meta.url)), base: BASE });
for (const mode of MODES) {
  console.log(`\n=== ${mode}`);
  try {
    const r = await runMode(mode);
    console.log(r.log);
    delete r.log;
    if (!QUIET) console.log(JSON.stringify(r));
  } catch (err) {
    console.log(`FAILED: ${err.stack ?? err}`);
  }
}
await server.stop();
