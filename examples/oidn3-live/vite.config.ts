import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';

// /oidn3 -> the OIDN 3 weights in the package folder
const dir = path.join(fileURLToPath(new URL('../..', import.meta.url)), 'packages/denoiser-oidn3/tzas');

export default defineConfig({
  server: { fs: { allow: ['../..'] } },
  plugins: [{
    name: 'serve-weights',
    configureServer(server) {
      server.middlewares.use('/oidn3', (req, res, next) => {
        const file = path.join(dir, decodeURIComponent((req.url ?? '').split('?')[0]));
        if (!existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
  }],
});
