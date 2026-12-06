#!/usr/bin/env node
// Energy check (issue #54): how much of the reference's light an output keeps. Reads output images only.
//
//   node tools/rt-capture/energy.mjs <capture> <name>=<output dir>[,<name>=<dir>...] [--signal specular] [--from 16] [--ref <buffer>] [--input <buffer>] [--json out.json]
//
// <output dir> holds frame_NNNN/<signal>.f32 (3 channels); the name `raw` needs no dir (the capture's own noisy input).
// On the luminance L of the signal, scored pixels, frames >= --from:
//   all        sum L(out) / sum L(ref)                               1 = all the light is kept
//   bright 1 % the same over the 1 % of pixels brightest in the reference of that frame (highlights)
//   bright 10 % the same over the brightest 10 %
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { frameDir, isScored, readBuffer, readF32, readManifest, resolveCapture } from './lib/capture.mjs';

const args = process.argv.slice(2);
const VAL = new Set(['from', 'json', 'signal', 'frames', 'ref', 'input']);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && VAL.has(args[i - 1].slice(2))));
if (pos.length < 2) { console.error('usage: energy.mjs <capture> <name>=<dir>[,...] [--signal specular] [--from 16] [--json out.json]'); process.exit(2); }
const capDir = resolveCapture(pos[0]);
const signal = opt('signal', 'specular');
const arms = pos[1].split(',').map((s) => { const [name, dir] = s.split('='); return { name, dir }; });
const m = readManifest(capDir);
const N = m.width * m.height, F = Math.min(m.frames.length, Number(opt('frames', m.frames.length))), FROM = Number(opt('from', 16));
const lum = (a, i) => { const l = 0.2126 * a[3 * i] + 0.7152 * a[3 * i + 1] + 0.0722 * a[3 * i + 2]; return Number.isFinite(l) ? l : 0; };
const BANDS = ['all', 'bright1', 'bright10'];
const sums = arms.map(() => Object.fromEntries(BANDS.map((b) => [b, 0])));
const refSum = Object.fromEntries(BANDS.map((b) => [b, 0]));

for (let f = FROM; f < F; f++) {
  const depth = readBuffer(capDir, f, 'depth'), ref = readBuffer(capDir, f, opt('ref', `${signal}_ref`));
  const idx = [];
  for (let i = 0; i < N; i++) if (isScored(depth[i])) idx.push(i);
  const lr = new Float64Array(N);
  for (const i of idx) lr[i] = lum(ref, i);
  const sorted = Float64Array.from(idx, (i) => lr[i]).sort();
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const t1 = q(0.99), t10 = q(0.9);
  const band = (i) => [true, lr[i] >= t1, lr[i] >= t10];
  for (const i of idx) { const b = band(i); BANDS.forEach((k, j) => { if (b[j]) refSum[k] += lr[i]; }); }
  arms.forEach((a, ai) => {
    const out = a.name === 'raw' ? readBuffer(capDir, f, opt('input', signal)) : readF32(path.join(a.dir, frameDir(f), `${signal}.f32`));
    for (const i of idx) { const b = band(i), l = lum(out, i); BANDS.forEach((k, j) => { if (b[j]) sums[ai][k] += l; }); }
  });
}

const rows = arms.map((a, ai) => ({ name: a.name, ...Object.fromEntries(BANDS.map((b) => [b, refSum[b] > 0 ? sums[ai][b] / refSum[b] : null])) }));
const fmt = (v) => (v === null ? 'n/a' : v.toFixed(3));
console.log(`${path.basename(capDir)}: ${signal}, frames ${FROM}..${F - 1}. Light kept, output / reference (1 = all of it).\n`);
console.log('| arm | all | bright 1 % | bright 10 % |\n|---|---|---|---|');
for (const r of rows) console.log(`| ${r.name} | ${fmt(r.all)} | ${fmt(r.bright1)} | ${fmt(r.bright10)} |`);
if (opt('json')) writeFileSync(opt('json'), JSON.stringify({ capture: path.basename(capDir), signal, from: FROM, frames: F, rows }, null, 1));
