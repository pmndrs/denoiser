// P3-DR: compact table from one or more scorecard latest.json files (tune runs and the final run).
//   node sum.mjs <latest.json>... [--rows a,b] [--base <row>]
// Columns: calm k=8 (smooth · dense · moving), disoccluded k=1, still σ k=1 (static camera only), FLIP, PSNR pooled, lag, bias.
// With --base, FLIP / PSNR / boil deltas vs that row (same scene and signal) are appended (rule 9 check).
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args.splice(i, 2)[1] : null; };
const want = opt('rows')?.split(','), base = opt('base');
const f4 = (x) => (x == null ? '–' : x.toFixed(4));
const pct = (a, b) => (a == null || b == null || !b ? '' : `${a >= b ? '+' : ''}${((a / b - 1) * 100).toFixed(0)}%`);
const rows = new Map();   // scene|signal -> [{key, ...}]
for (const file of args) {
  const j = JSON.parse(readFileSync(file, 'utf8'));
  for (const s of j.scenes) for (const [sig, v] of Object.entries(s.signals)) {
    for (const r of v.rows) {
      if (r.rowKey === 'raw' || r.missing || (want && !want.includes(r.rowKey))) continue;
      const k8 = r.calm?.strided?.['8'] ?? {};
      const e = { key: r.rowKey === 'native' ? (r.label.match(/nrd-[a-z-]+/)?.[0] ?? 'native') : r.rowKey, label: r.label, sm: k8.static?.boil, de: k8.dense?.boil, mo: k8.moving?.boil, dis: r.calm?.k1?.disocc?.boil ?? r.calm?.disocc?.boil,
        sigma: r.calm?.sigmaK?.['1']?.sigma ?? null,
        flip: r.detail?.flip, psnr: r.detail?.psnrPooled, frames: s.frames ?? 48, sig, lag: (r.lag ?? []).map((l) => `${l.kind === 'start' ? 'start' : l.kind} ${l.lag}`).join(', '), bias: r.bias?.levels };
      const id = `${s.id} ${sig}`;
      if (!rows.has(id)) rows.set(id, []);
      rows.get(id).push(e);
    }
  }
}
console.log('| scene / signal | row | calm k=8 (smooth · dense · moving) | disocc k=1 | still σ | FLIP | PSNR | lag | bias |' + (base ? ` vs ${base}: FLIP · PSNR · boil (sm · de · mo · dis) |` : ''));
console.log('|---|---|---|---|---|---|---|---|---|' + (base ? '---|' : ''));
for (const [id, es] of rows) {
  const b = base && es.find((e) => e.key === base);
  for (const e of es) {
    const d = b && e !== b ? ` ${pct(e.flip, b.flip)} · ${(e.psnr - b.psnr >= 0 ? '+' : '') + (e.psnr - b.psnr).toFixed(2)} · ${pct(e.sm, b.sm)} ${pct(e.de, b.de)} ${pct(e.mo, b.mo)} ${pct(e.dis, b.dis)} |` : base ? ' |' : '';
    const sg = e.sigma && typeof e.sigma === 'object' ? null : e.sigma;
    console.log(`| ${id} | ${e.key} | ${f4(e.sm)} · ${f4(e.de)} · ${f4(e.mo)} | ${f4(e.dis)} | ${sg == null ? '–' : sg.toFixed(5)} | ${f4(e.flip)} | ${e.psnr?.toFixed(2)} | ${e.lag} | ${e.bias == null ? '–' : (e.bias >= 0 ? '+' : '') + e.bias.toFixed(2)} |${d}`);
  }
}

// pooled over the scenes of each signal (frame-weighted mean of MSE = 10^(-PSNR/10)), and mean FLIP, per row
const pool = new Map();
for (const es of rows.values()) for (const e of es) {
  const k = `${e.sig}|${e.key}`;
  const p = pool.get(k) ?? { sig: e.sig, key: e.key, w: 0, mse: 0, flip: 0, n: 0, scenes: 0 };
  const fr = typeof e.frames === 'number' ? e.frames : 48;
  p.w += fr; p.mse += fr * 10 ** (-e.psnr / 10); p.flip += e.flip; p.n++; pool.set(k, p);
}
console.log('\n| signal | row | scenes | pooled PSNR | mean FLIP |' + (base ? ` vs ${base} |` : ''));
console.log('|---|---|---|---|---|' + (base ? '---|' : ''));
for (const p of pool.values()) {
  const ps = -10 * Math.log10(p.mse / p.w), fl = p.flip / p.n;
  const b = base && pool.get(`${p.sig}|${base}`);
  const bd = b && b !== p ? ` ${(ps + 10 * Math.log10(b.mse / b.w) >= 0 ? '+' : '') + (ps + 10 * Math.log10(b.mse / b.w)).toFixed(3)} dB / ${pct(fl, b.flip / b.n)} |` : base ? ' |' : '';
  console.log(`| ${p.sig} | ${p.key} | ${p.n} | ${ps.toFixed(3)} | ${fl.toFixed(4)} |${bd}`);
}
