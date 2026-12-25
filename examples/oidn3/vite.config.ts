import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';

// /tzas -> OIDN 2 weights, /oidn3 -> OIDN 3 weights, /scenes -> the gallery's path-traced scenes,
// /captures -> capture sequences for the temporal benchmark.
const root = fileURLToPath(new URL('../..', import.meta.url));
const dirs: Record<string, string> = {
  '/tzas': path.join(root, 'packages/denoiser/tzas'),
  '/oidn3': path.join(root, 'packages/denoiser-oidn3/tzas'),
  '/scenes': path.join(root, 'examples/gallery/public/scenes'),
  '/captures': path.join(root, 'tools/rt-capture/captures'),
};

export default defineConfig({
  server: { fs: { allow: ['../..'] } },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  plugins: [{
    name: 'serve-data',
    configureServer(server) {
      for (const [prefix, dir] of Object.entries(dirs)) {
        server.middlewares.use(prefix, (req, res, next) => {
          const file = path.join(dir, decodeURIComponent((req.url ?? '').split('?')[0]));
          if (!existsSync(file) || !statSync(file).isFile()) return next();
          res.setHeader('Content-Type', file.endsWith('.png') ? 'image/png' : 'application/octet-stream');
          createReadStream(file).pipe(res);
        });
      }
    },
  }],
});
