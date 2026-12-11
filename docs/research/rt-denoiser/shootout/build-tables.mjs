#!/usr/bin/env node
// Shoot-out tables: one markdown table per capture and signal from scorecard `latest.json` files (and the replay GPU-ms files).
//   node build-tables.mjs <out.md> <latest.json>[+<extra latest.json>...][|<gpu-ms.json>[+<gpu-ms.json>...]] ...
// An extra latest.json (same scene ids) adds its non-raw rows to the first one's tables, so a row scored later (the phase-3 defaults row) sits
// next to the rows as they were scored.
// Picks the numbers the report quotes: FLIP (lower better), PSNR (higher), boil in moving / still regions (lower),
// lag of the capture's first non-start event or of the start (lower), bias in 8-bit levels (nearer 0), GPU ms (replay median).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [out, ...inputs] = process.argv.slice(2);
const f = (v, d = 3) => (v == null || !Number.isFinite(v) ? 'n/a' : Number(v).toFixed(d));
const lines = [];
const BEAUTY = { accumulate: 'accumulate-32', svgf: 'SVGF (paper, pinned)', asvgf: 'A-SVGF (antiLag auto)', recurrent: 'recurrent', gi1: 'AMD GI-1.0 (port) diffuse', 'gi1+asvgf': 'GI-1.0 diffuse + A-SVGF specular (A-SVGF: defaults before phase 3)', 'asvgf+ffx': 'A-SVGF diffuse + FFX reflections (A-SVGF: defaults before phase 3)', oidn2: 'OIDN 2 (fast, async)', 'asvgf-new': 'phase-3 defaults (superseded: diffuse antiLagRobust on)', 'asvgf-final': 'ours, final defaults (2026-11-29)' };
// by scorecard row key: the A-SVGF row was scored before the phase-3 default change (2026-11-29 03:21), the phase-3 row after it,
// the final row after diffuse antiLagRobust went back off (FINAL, 2026-11-29)
const RELABEL = { asvgf: 'A-SVGF, defaults before phase 3', 'asvgf-new': 'phase-3 defaults (superseded: diffuse antiLagRobust on)', 'asvgf-final': 'ours, final defaults (2026-11-29)' };
const s_id = (sc) => sc.id;
const summary = [];   // machine-readable best / worst per table
for (const spec of inputs) {
  const [jfAll, gf] = spec.split('|');
  const [jf, ...extras] = jfAll.split('+');
  const j = JSON.parse(readFileSync(jf, 'utf8'));
  for (const ef of extras) {
    const e = JSON.parse(readFileSync(ef, 'utf8'));
    for (const s of j.scenes) {
      const es = e.scenes.find((x) => x.id === s.id);
      for (const [sig, d] of Object.entries(s.signals)) for (const r of es?.signals?.[sig]?.rows ?? []) if (r.id !== 'raw' && !d.rows.some((x) => x.id === r.id)) d.rows.push(r);
    }
  }
  const gpu = Object.assign({}, ...(gf ? gf.split('+') : []).filter(existsSync).map((x) => JSON.parse(readFileSync(x, 'utf8'))));   // several files joined with +
  const ALIAS = { accumulate: ['accumulate-32'], asvgf: ['svgf-auto'], 'asvgf-new': ['asvgf-new--svgf-auto'], 'asvgf-final': ['asvgf-final--svgf-auto'], recurrent: ['recurrent-diffuse', 'recurrent-specular'], 'gi1+asvgf': ['gi1', 'svgf-auto'], 'asvgf+ffx': ['svgf-auto', 'ffx-reflections'] };   // beauty pairing -> replay folders whose GPU ms add up (svgf-auto is joint: diffuse + specular)
  for (const s of j.scenes) {
    for (const [sig, d] of Object.entries(s.signals)) {
      const ev = s.events ?? [];
      lines.push(`### ${s.title} — ${sig}`, '', `${s.width}x${s.height}, ${s.frames} frames scored, reference ${s.referenceSpp} spp${ev.length > 1 ? `, events: ${ev.map((e) => `${e.kind}@${e.frame}`).join(', ')}` : ''}.`, '',
        '| arm | FLIP | PSNR dB | boil moving | boil still | lag (frames) | bias (levels) | GPU ms |', '|---|---|---|---|---|---|---|---|');
      const refBoil = d.rows.find((r) => r.id === 'raw')?.calm;
      const table = [];
      for (const r of d.rows) {
        const lagE = (r.lag ?? []).find((l) => l.kind !== 'start') ?? (r.lag ?? [])[0];
        const parts = (ALIAS[r.id] ?? []).map((k) => gpu[k]?.gpuMs).filter((v) => v != null);
        const g = gpu[r.id] ?? gpu[r.rowKey] ?? (parts.length ? { gpuMs: parts.reduce((a, b) => a + b, 0) } : undefined);
        const c = r.calm ?? {};
        const row = { arm: r.id === 'raw' ? 'raw (1 spp)' : (RELABEL[r.rowKey] ?? BEAUTY[r.id] ?? r.label), flip: r.detail?.flip, psnr: r.detail?.psnrPooled, moving: c.moving?.boil, still: c.static?.boil, lag: lagE?.lag, lagNote: lagE?.note, bias: r.bias?.levels, gpu: g?.gpuMs };
        table.push(row);
        lines.push(`| ${row.arm} | ${f(row.flip)} | ${f(row.psnr, 1)} | ${f(row.moving, 4)} | ${f(row.still, 4)} | ${row.lag == null ? (row.lagNote ? 'n/a' : 'n/a') : row.lag} | ${f(row.bias, 2)} | ${row.gpu == null ? '-' : f(row.gpu, 2)} |`);
      }
      for (const n of /beauty/.test(s_id(s)) ? ['native NRD REBLUR', 'native NRD RELAX', 'OIDN 3'] : ['native NRD REBLUR', 'native NRD RELAX']) lines.push(`| ${n} | not run | | | | | | |`);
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
