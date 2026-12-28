// Unit tests of the pure parts (no GPU): `yarn workspace @pmndrs/denoiser-oidn3 test`.
// Same setup as packages/denoiser-realtime/test/run.mjs: the TypeScript sources are loaded through
// Vite and run with node:test. No test framework to install.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const files = readdirSync(HERE).filter((f) => f.endsWith('.test.ts') && (!only.length || only.some((o) => f.includes(o))));
const server = await createServer({
  root: path.resolve(HERE, '..'), configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  for (const f of files) await server.ssrLoadModule(`/test/${f}`);   // registers the file's node:test tests; they run as the process idles
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await server.close();
}
