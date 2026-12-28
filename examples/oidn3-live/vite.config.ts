import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// <base>/oidn3 -> the OIDN 3 weights in the package folder: served from there in dev, copied into dist by a build
const dir = path.join(fileURLToPath(new URL('../..', import.meta.url)), 'packages/denoiser-oidn3/tzas');
const WEIGHTS = ['rtvsd_col_alb_nrm_i8.tza', 'rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza'];

export default defineConfig({
  // relative, so dist works at any path; `--base` overrides it
  base: './',
  server: { fs: { allow: ['../..'] } },
  plugins: [{
    name: 'oidn3-weights',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}oidn3`, (req, res, next) => {
        const file = path.join(dir, decodeURIComponent((req.url ?? '').split('?')[0]));
        if (!existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const name of [...WEIGHTS, 'LICENSE.txt']) {
        const source = readFileSync(path.join(dir, name));
        if (source.subarray(0, 40).toString('latin1').startsWith('version https://git-lfs')) {
          this.error(`${name} is a Git LFS pointer. Run: git lfs pull --include 'packages/denoiser-oidn3/tzas/*'`);
        }
        this.emitFile({ type: 'asset', fileName: `oidn3/${name}`, source });
      }
    },
  }],
});
