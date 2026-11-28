#!/usr/bin/env node
// Shoot-out tables: one markdown table per capture and signal from scorecard `latest.json` files (and the replay GPU-ms files).
//   node build-tables.mjs <out.md> <latest.json>[:<gpu-ms.json>] ...
// Picks the numbers the report quotes: FLIP (lower better), PSNR (higher), boil in moving / still regions (lower),
// lag of the capture's first non-start event or of the start (lower), bias in 8-bit levels (nearer 0), GPU ms (replay median).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [out, ...inputs] = process.argv.slice(2);
const f = (v, d = 3) => (v == null || !Number.isFinite(v) ? 'n/a' : Number(v).toFixed(d));
const lines = [];
const summary = [];   // machine-readable best / worst per table
for (const spec of inputs) {
  const [jf, gf] = spec.split('|');
  const j = JSON.parse(readFileSync(jf, 'utf8'));
  const gpu = Object.assign({}, ...(gf ? gf.split('+') : []).filter(existsSync).map((x) => JSON.parse(readFileSync(x, 'utf8'))));   // several files joined with +
  const ALIAS = { accumulate: 'accumulate-32', asvgf: 'svgf-auto', recurrent: 'recurrent-diffuse' };   // beauty row names -> replay folders
  for (const s of j.scenes) {
    for (const [sig, d] of Object.entries(s.signals)) {
      const ev = s.events ?? [];
      lines.push(`### ${s.title} — ${sig}`, '', `${s.width}x${s.height}, ${s.frames} frames scored, reference ${s.referenceSpp} spp${ev.length > 1 ? `, events: ${ev.map((e) => `${e.kind}@${e.frame}`).join(', ')}` : ''}.`, '',
        '| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |', '|---|---|---|---|---|---|---|---|');
      const refBoil = d.rows.find((r) => r.id === 'raw')?.calm;
      const table = [];
      for (const r of d.rows) {
        const lagE = (r.lag ?? []).find((l) => l.kind !== 'start') ?? (r.lag ?? [])[0];
        const g = gpu[r.id] ?? gpu[r.rowKey] ?? gpu[ALIAS[r.id]];
        const c = r.calm ?? {};
        const row = { arm: r.id === 'raw' ? 'raw (1 spp)' : r.label, flip: r.detail?.flip, psnr: r.detail?.psnrPooled, moving: c.moving?.boil, still: c.static?.boil, lag: lagE?.lag, lagNote: lagE?.note, bias: r.bias?.levels, gpu: g?.gpuMs };
        table.push(row);
        lines.push(`| ${row.arm} | ${f(row.flip)} | ${f(row.psnr, 1)} | ${f(row.moving, 4)} | ${f(row.still, 4)} | ${row.lag == null ? (row.lagNote ? 'n/a' : 'n/a') : row.lag} | ${f(row.bias, 2)} | ${row.gpu == null ? '-' : f(row.gpu, 2)} |`);
      }
      const rc = d.reference?.regions;
      lines.push('', `Reference's own boil (the floor): moving ${f(d.reference?.regions?.moving?.boil, 4)}, still ${f(d.reference?.regions?.static?.boil, 4)}. Pixels per frame: ${JSON.stringify(d.reference?.regionPixelsPerFrame ?? {})}.`, '');
      const den = table.filter((r) => r.arm !== 'raw (1 spp)' && r.flip != null);
      den.sort((a, b) => a.flip - b.flip);
      summary.push({ scene: s.id, signal: sig, best: den[0]?.arm, bestFlip: den[0]?.flip, worst: den.at(-1)?.arm, worstFlip: den.at(-1)?.flip, raw: table.find((r) => r.arm === 'raw (1 spp)')?.flip });
    }
  }
}
writeFileSync(out, lines.join('\n') + '\n');
writeFileSync(out.replace(/\.md$/, '.summary.json'), JSON.stringify(summary, null, 1));
console.log(`wrote ${out}`);
