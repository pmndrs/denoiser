// A WebGPU device from dawn.node (npm `webgpu`) with the browser globals our packages
// use, for runs outside the browser. Setup: see dawn-net.mjs.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// fp16 weights/inputs need Float16Array (Node 24+, or Node 22 with --js-float16array)
if (!globalThis.Float16Array) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--js-float16array', ...process.argv.slice(1)], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

/** `resolve` maps a non-http fetch URL to a file on disk. */
export async function openDawn({ backend, toggles, resolve }) {
  // dawn.node does not keep the event loop alive while GPU promises are pending
  const keepAlive = setInterval(() => {}, 1000);

  const webgpu = await import(process.env.DAWN_NODE ? pathToFileURL(process.env.DAWN_NODE).href : 'webgpu');
  Object.assign(globalThis, webgpu.globals);
  const gpu = webgpu.create([
    `backend=${backend}`,
    `enable-dawn-features=${toggles}`,
    'disable-dawn-features=timestamp_quantization',
  ]);
  Object.defineProperty(globalThis, 'navigator', { value: { gpu }, configurable: true });

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    return /^https?:/.test(u) ? realFetch(url, init) : new Response(await readFile(resolve(u)));
  };

  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no adapter');
  const info = adapter.info ?? {};
  const want = ['chromium-experimental-subgroup-matrix', 'shader-f16', 'subgroups', 'timestamp-query'];
  const requiredLimits = {};
  for (const k in adapter.limits) if (typeof adapter.limits[k] === 'number') requiredLimits[k] = adapter.limits[k];
  const device = await adapter.requestDevice({
    requiredFeatures: want.filter((f) => adapter.features.has(f)),
    requiredLimits,
  });
  device.addEventListener?.('uncapturederror', (e) => console.error('uncaptured:', e.error?.message));
  const configs = Array.from(info.subgroupMatrixConfigs ?? []).map((c) => `${c.componentType}->${c.resultComponentType} ${c.M}x${c.N}x${c.K}`);
  console.log(`dawn.node · ${backend} +${toggles} · ${info.vendor} ${info.architecture} ${info.description ?? ''}`);
  console.log(`subgroups ${info.subgroupMinSize}..${info.subgroupMaxSize} · matrix configs: ${configs.join(', ') || 'none'}`);
  console.log(`features: ${want.map((f) => `${f} ${device.features.has(f) ? 'yes' : 'no'}`).join(' · ')}`);
  // the runtime reads device.adapterInfo; dawn.node 0.6.2's has an empty subgroupMatrixConfigs, the adapter's is complete
  if (!device.adapterInfo?.subgroupMatrixConfigs?.length) Object.defineProperty(device, 'adapterInfo', { value: info, configurable: true });
  return { device, info, configs, close: () => { clearInterval(keepAlive); device.destroy(); } };
}
