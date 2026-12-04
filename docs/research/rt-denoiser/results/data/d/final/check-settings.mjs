// FINAL item 3 (tracks/d.md "Unknown replay settings stop the replay"): does every settings file still parse? Loads the replay registry (tools/rt-capture/src/denoisers.ts) through
// vite's SSR loader and calls each row's entry.create() with a fake device: an "unknown setting" error is a failure, any
// other error (the fake device) means the settings parsed.
//   node check-settings.mjs <rows.json>...
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const REPO = 'C:/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser';
const { createServer } = await import(pathToFileURL(createRequire(`${REPO}/package.json`).resolve('vite')).href);
const server = await createServer({ root: REPO, configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
for (const g of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode']) globalThis[g] ??= new Proxy({}, { get: () => 0 });
const reg = await server.ssrLoadModule('/tools/rt-capture/src/denoisers.ts');
const fake = new Proxy({}, { get: () => { throw new Error('fake device'); } });
let bad = 0;
for (const file of process.argv.slice(2)) {
  const rows = JSON.parse(readFileSync(file, 'utf8'));
  const out = [];
  for (const [key, row] of Object.entries(rows)) {
    if (!row || typeof row !== 'object' || !row.denoiser) continue;
    for (const [sig, spec] of Object.entries(row.denoiser)) {
      const [id, ...rest] = String(spec).split('?');
      const settings = Object.fromEntries(new URLSearchParams(rest.join('?')));
      const e = reg.DENOISERS.get(id);
      if (!e) { out.push(`${key}.${sig}: unknown id ${id}`); continue; }
      const sigs = sig === 'ao' || sig === 'so' ? [sig] : [sig];
      try { e.create(fake, { width: 8, height: 8, signals: sigs, settings }); out.push(`${key}.${sig}: ok (created)`); }
      catch (err) {
        const m = String(err?.message ?? err);
        if (/unknown setting|Ignored|not a .* option/i.test(m)) { bad++; out.push(`${key}.${sig}: FAIL ${m}`); }
        else out.push(`${key}.${sig}: ok`);
      }
    }
  }
  console.log(`== ${path.basename(path.dirname(file))}/${path.basename(file)}\n  ${[...new Set(out)].join('\n  ')}`);
}
await server.close();
console.log(bad ? `${bad} failing` : 'all parse');
