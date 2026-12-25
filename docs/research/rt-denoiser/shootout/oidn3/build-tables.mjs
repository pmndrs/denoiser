import { readFileSync, existsSync } from 'node:fs';
// Tables of the OIDN 3 shoot-out (../../results/SHOOTOUT-OIDN3-2026-12-25.md) from the scored data in ./data.
//   node docs/research/rt-denoiser/shootout/oidn3/build-tables.mjs <capture> ... > tables.md
// The data comes from tools/scorecard/shootout-oidn3.sh: <work>/out/<capture>-beauty/latest.json and <work>/work/gpu-ms-*.json.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const LABEL = { raw: 'raw (1 spp)', accumulate: 'accumulate-32', svgf: 'SVGF (paper, pinned)', 'asvgf-final': 'ours (A-SVGF, package defaults)', recurrent: 'recurrent', oidn2: 'OIDN 2 fast', 'oidn2-base': 'OIDN 2 balanced', 'oidn3-spatial': 'OIDN 3 spatial', 'oidn3-temporal': 'OIDN 3 temporal' };
const ALIAS = { accumulate: ['accumulate-32'], svgf: ['svgf'], 'asvgf-final': ['asvgf-final--svgf-auto'], recurrent: ['recurrent-diffuse', 'recurrent-specular'] };
const f = (v, d = 3) => (v == null || !Number.isFinite(v) ? 'n/a' : Number(v).toFixed(d));
for (const cap of process.argv.slice(2)) {
  const file = `${root}/${cap}-beauty.json`;
  if (!existsSync(file)) { console.log(`(${cap}: not scored)`); continue; }
  const j = JSON.parse(readFileSync(file, 'utf8'));
  const g1 = existsSync(`${root}/gpu-ms-${cap}.json`) ? JSON.parse(readFileSync(`${root}/gpu-ms-${cap}.json`, 'utf8')) : {};
  const g2 = existsSync(`${root}/gpu-ms-${cap}-beauty.json`) ? JSON.parse(readFileSync(`${root}/gpu-ms-${cap}-beauty.json`, 'utf8')) : {};
  for (const s of j.scenes) for (const [, d] of Object.entries(s.signals)) {
    console.log(`\n#### ${cap}\n\n${s.width}x${s.height}, ${s.frames} frames, reference ${s.referenceSpp} spp.\n`);
    console.log('| | FLIP | PSNR dB | first frame dB | error step | flicker, still | bias (levels) |\n|---|---:|---:|---:|---:|---:|---:|');
    for (const r of d.rows) {
      const c = r.calm ?? {};
      const parts = (ALIAS[r.id] ?? []).map((k) => g1[k]?.gpuMs).filter((v) => v != null);
      const gpu = g2[r.id]?.gpuMs ?? (parts.length ? parts.reduce((a, b) => a + b, 0) : null);
      console.log(`| ${LABEL[r.id] ?? r.id} | ${f(r.detail?.flip)} | ${f(r.detail?.psnrPooled, 1)} | ${f(r.detail?.psnrFrame0, 1)} | ${f(c.dispStep, 2)} | ${f(c.static?.boil, 4)} | ${f(r.bias?.levels, 1)} |`);
    }
    
  }
}
