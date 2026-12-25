import { defineConfig } from 'vite';
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rtCapture } from './src/vite-plugin';

// Replay page + capture I/O endpoints. From the repo root:
//   node node_modules/vite/bin/vite.js tools/rt-capture --port 5230 --strictPort --host 127.0.0.1
//
// Environment (all optional):
//   RT_REALTIME_SRC=<dir>  pin denoiser/realtime to a frozen copy of its src/ (as the test bed's
//                          vite.config.ts: `git archive <commit> packages/denoiser-realtime/src | tar -x -C <d>`,
//                          then <d>/packages/denoiser-realtime/src), so results don't move while
//                          another agent edits the package (Vite serves src/ live)
//   RT_UPSCALER_DIR=<dir>  the @pmndrs/upscaler package folder (>= 0.6, dist/core.js) for ?mode=upscale
//   RT_NO_HMR=1            no HMR: a file edit then never reloads a running headless page
// `/tzas/*` serves the OIDN weights (packages/denoiser/tzas) for the offline `oidn` entries.
const root = fileURLToPath(new URL('../..', import.meta.url));
const tzas = path.join(root, 'packages/denoiser/tzas');
const realtime = process.env.RT_REALTIME_SRC;
const alias: { find: string | RegExp; replacement: string }[] = [];
// @pmndrs/upscaler >= 0.6 (its engine-free core) for ?mode=upscale: RT_UPSCALER_DIR, else this repo's own install if it has one.
const upscalerDir = [process.env.RT_UPSCALER_DIR, path.join(root, 'node_modules/@pmndrs/upscaler')].find((d) => d && existsSync(path.join(d, 'dist/core.js')));
const upscaler = upscalerDir ? realpathSync(upscalerDir).replace(/\\/g, '/') : null;
if (realtime) alias.push({ find: /^(\.\.\/)+packages\/denoiser-realtime\/src\/index$/, replacement: `${realtime}/index.ts` });

export default defineConfig({
  plugins: [rtCapture(), {
    name: 'serve-oidn-weights',
    configureServer(server) {
      // `/oidn3/*`: the OIDN 3 alpha weights (packages/denoiser-oidn3/tzas) for the `oidn3-*` entries
      for (const [route, dir] of [['/tzas', tzas], ['/oidn3', path.join(root, 'packages/denoiser-oidn3/tzas')]]) {
        server.middlewares.use(route, (req, res) => {
          const file = path.join(dir, path.basename(decodeURIComponent((req.url ?? '').split('?')[0])));
          // a real 404 (Vite's SPA fallback would answer index.html with 200)
          if (!existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
          res.setHeader('Content-Type', 'application/octet-stream');
          createReadStream(file).pipe(res);
        });
      }
    },
  }],
  server: {
    fs: { allow: ['../..', ...(realtime ? [realtime] : []), ...(upscaler ? [upscaler] : [])] },
    ...(process.env.RT_NO_HMR ? { hmr: false } : {}),
  },
  resolve: { alias },
  define: { __RT_UPSCALER_CORE__: JSON.stringify(upscaler ? `/@fs/${upscaler.replace(/^\//, '')}/dist/core.js` : null) },
});
