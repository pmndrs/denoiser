// node costsum.mjs <arm> [denoiser]: medians over frames (first dropped) then over rounds
import { readdirSync, readFileSync, existsSync } from 'node:fs';
const [arm, den = 'svgf-auto'] = process.argv.slice(2);
const root = 'C:/dev/sprint-work/d/outputs/synthetic-plane-1080p';
const med = (v) => { v = v.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : NaN; };
for (const mode of ['ts', 'nts']) {
  const rounds = readdirSync(root).filter((d) => d.startsWith(`c-${den}-${mode}-r`) && d.endsWith(`-${arm}`));
  const per = {}; const walls = []; const tot = [];
  for (const d of rounds) {
    const f = `${root}/${d}/timings.csv`; if (!existsSync(f)) continue;
    const rows = readFileSync(f, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
    const frames = [...new Set(rows.map((r) => +r[0]))].sort((a, b) => a - b).slice(1);
    const by = {}; for (const [fr, p, ms] of rows) { if (!frames.includes(+fr)) continue; (by[p] ??= []).push(+ms); }
    for (const [p, v] of Object.entries(by)) (per[p] ??= []).push(med(v));
  }
  const out = Object.fromEntries(Object.entries(per).map(([p, v]) => [p, +med(v).toFixed(4)]));
  console.log(`${arm} ${den} ${mode} rounds=${rounds.length}`, JSON.stringify(out));
}
