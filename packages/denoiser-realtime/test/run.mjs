// Unit tests of the pure parts (no GPU): `yarn workspace @pmndrs/denoiser-realtime test`.
// The sources are TypeScript with extensionless imports and `?raw` shader imports, so the test files are loaded
// through Vite (already a dev dependency) and run with node:test. No test framework to install.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(HERE, '..');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const files = readdirSync(HERE).filter((f) => f.endsWith('.test.ts') && (!only.length || only.some((o) => f.includes(o))));
const server = await createServer({
  root, configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  // the workspace dependency from source, so the tests do not need a build first
  resolve: { alias: { '@pmndrs/denoiser-core': path.resolve(root, '..', 'denoiser-core', 'src', 'index.ts') } },
  ssr: { noExternal: ['@pmndrs/denoiser-core'] },
});
try {
  for (const f of files) await server.ssrLoadModule(`/test/${f}`);   // registers the file's node:test tests; they run as the process idles
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await server.close();
}
