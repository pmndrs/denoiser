#!/usr/bin/env node
// Splits a shadow variant's PSNR change against a baseline output by region and by frame (tracks/s.md, phase 3 tune
// list: "G4's -0.27 dB with s3b1"). CPU only; reads replay outputs.
//
//   node g4-split.mjs <capture> <baseline> <variant,...> --outputs <dir> [--frames N] [--json out.json]
//
// History age per pixel: chained along the capture motion (max-weight valid bilinear tap, viewz within 2 %, as
// knot-boil.mjs); age 0 = no valid tap this frame (disocclusion or frame-edge reveal).
// Regions, exclusive, tested in this order (R = reference visibility, 3x3 smoothed for the tests only):
//   young     history age < 8 frames
//   geoEdge   a 4-neighbour's viewz differs by > 5 % (thin geometry, silhouettes)
//   penumbra  0.02 < R < 0.98
//   nearEdge  R flat here but a penumbra pixel within 4 px (the shoulder of a shadow edge)
//   lit       R >= 0.98
//   umbra     R <= 0.02
// Per region: share of scored pixels, PSNR of baseline and variant, and the share of the pooled squared-error change
// (variant - baseline) that the region carries. Per frame: pooled MSE of both.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { frameDir, isScored, readBuffer, readF32, readManifest, resolveCapture } from '../../../../../../../tools/rt-capture/lib/capture.mjs';

const args = process.argv.slice(2);
const VAL = new Set(['outputs', 'frames', 'json']);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && VAL.has(args[i - 1].slice(2))));
const capDir = resolveCapture(pos[0]);
const base = pos[1], variants = pos[2].split(',');
const outRoot = path.join(path.resolve(opt('outputs')), path.basename(capDir));
const m = readManifest(capDir);
const W = m.width, H = m.height, N = W * H, F = Math.min(m.frames.length, Number(opt('frames', m.frames.length)));
const cl = (v) => (Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0);
const hasMz = m.buffers.some((b) => b.name === 'motion_z');
const REGIONS = ['young', 'geoEdge', 'penumbra', 'nearEdge', 'lit', 'umbra'];
const names = [base, ...variants];
const acc = Object.fromEntries(names.map((n) => [n, { se: new Float64Array(REGIONS.length), perFrame: new Float64Array(F), bias: new Float64Array(REGIONS.length) }]));
const cnt = new Float64Array(REGIONS.length), cntFrame = new Float64Array(F);
// split of the young region by age, and of every region by "pan phase" (frames < 32 / >= 32)
const half = Object.fromEntries(names.map((n) => [n, [new Float64Array(REGIONS.length), new Float64Array(REGIONS.length)]]));
const halfCnt = [new Float64Array(REGIONS.length), new Float64Array(REGIONS.length)];

let age = new Uint16Array(N);
for (let f = 0; f < F; f++) {
  const depth = readBuffer(capDir, f, 'depth'), vz = readBuffer(capDir, f, 'viewz');
  const R = readBuffer(capDir, f, 'visibility_ref');
  const nage = new Uint16Array(N);
  if (f > 0 && !m.frames[f].reset) {
    const pdepth = readBuffer(capDir, f - 1, 'depth'), pvz = readBuffer(capDir, f - 1, 'viewz');
    const mo = readBuffer(capDir, f, 'motion'), mz = hasMz ? readBuffer(capDir, f, 'motion_z') : null;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!isScored(depth[i])) continue;
      const px = x - 0.5 * mo[2 * i] * W, py = y + 0.5 * mo[2 * i + 1] * H;
      const bx = Math.floor(px), by = Math.floor(py), fx = px - bx, fy = py - by;
      const zExp = vz[i] + (mz ? mz[i] : 0), tol = 0.02 * Math.abs(vz[i]);
      let bestW = -1, best = -1;
      for (let k = 0; k < 4; k++) {
        const qx = bx + (k & 1), qy = by + (k >> 1);
        const w = ((k & 1) ? fx : 1 - fx) * ((k >> 1) ? fy : 1 - fy);
        if (w <= 1e-3 || qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        const q = qy * W + qx;
        if (!isScored(pdepth[q]) || Math.abs(pvz[q] - zExp) > tol) continue;
        if (w > bestW) { bestW = w; best = q; }
      }
      if (best >= 0) nage[i] = Math.min(age[best] + 1, 65535);
    }
  }
  age = nage;
  // smoothed reference and penumbra mask
  const Rs = new Float32Array(N), pen = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const q = yy * W + xx;
      if (isScored(depth[q])) { s += cl(R[q]); n++; }
    }
    const i = y * W + x;
    Rs[i] = n ? s / n : cl(R[i]);
    pen[i] = Rs[i] > 0.02 && Rs[i] < 0.98 ? 1 : 0;
  }
  // dilate penumbra by 4 px (separable max)
  const t = new Uint8Array(N), near = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let d = -4; d <= 4 && !v; d++) { const xx = x + d; if (xx >= 0 && xx < W && pen[y * W + xx]) v = 1; } t[y * W + x] = v; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let d = -4; d <= 4 && !v; d++) { const yy = y + d; if (yy >= 0 && yy < H && t[yy * W + x]) v = 1; } near[y * W + x] = v; }
  const outs = names.map((n) => readF32(path.join(outRoot, n, frameDir(f), 'visibility.f32')));
  const h = f < 32 ? 0 : 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!isScored(depth[i])) continue;
    let r;
    if (age[i] < 8) r = 0;
    else {
      const z = Math.abs(vz[i]), tol = 0.05 * z;
      const e = (x > 0 && Math.abs(Math.abs(vz[i - 1]) - z) > tol) || (x < W - 1 && Math.abs(Math.abs(vz[i + 1]) - z) > tol)
        || (y > 0 && Math.abs(Math.abs(vz[i - W]) - z) > tol) || (y < H - 1 && Math.abs(Math.abs(vz[i + W]) - z) > tol);
      if (e) r = 1; else if (pen[i]) r = 2; else if (near[i]) r = 3; else if (Rs[i] >= 0.98) r = 4; else r = 5;
    }
    cnt[r]++; cntFrame[f]++; halfCnt[h][r]++;
    const ref = cl(R[i]);
    for (let k = 0; k < names.length; k++) {
      const d = cl(outs[k][i]) - ref, a = acc[names[k]];
      a.se[r] += d * d; a.perFrame[f] += d * d; a.bias[r] += d; half[names[k]][h][r] += d * d;
    }
  }
}
const sum = (a) => a.reduce((s, v) => s + v, 0);
const db = (se, n) => (n > 0 && se > 0 ? -10 * Math.log10(se / n) : Infinity);
const total = sum(cnt);
const res = { capture: path.basename(capDir), frames: F, base, regions: {}, perFrame: {}, pooled: {} };
console.log(`${res.capture}, ${F} frames, baseline ${base}; pooled PSNR ${db(sum(acc[base].se), total).toFixed(2)} dB\n`);
for (const v of variants) {
  const dSE = sum(acc[v].se) - sum(acc[base].se);
  res.pooled[v] = { base: db(sum(acc[base].se), total), variant: db(sum(acc[v].se), total) };
  console.log(`### ${v}: pooled ${db(sum(acc[v].se), total).toFixed(2)} dB (${(db(sum(acc[v].se), total) - db(sum(acc[base].se), total)).toFixed(2)})`);
  console.log('| region | pixels | base dB | variant dB | Δ dB | share of error change | Δ dB frames 0–31 | Δ dB frames 32–63 | bias base → variant |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  res.regions[v] = {};
  REGIONS.forEach((name, r) => {
    const b = db(acc[base].se[r], cnt[r]), c = db(acc[v].se[r], cnt[r]);
    const hd = [0, 1].map((h) => db(half[v][h][r], halfCnt[h][r]) - db(half[base][h][r], halfCnt[h][r]));
    const share = (acc[v].se[r] - acc[base].se[r]) / dSE;
    res.regions[v][name] = { pixels: cnt[r] / total, base: b, variant: c, share, half: hd };
    console.log(`| ${name} | ${(100 * cnt[r] / total).toFixed(1)} % | ${b.toFixed(2)} | ${c.toFixed(2)} | ${(c - b).toFixed(2)} | ${(100 * share).toFixed(0)} % | ${hd[0].toFixed(2)} | ${hd[1].toFixed(2)} | ${(acc[base].bias[r] / cnt[r]).toFixed(4)} → ${(acc[v].bias[r] / cnt[r]).toFixed(4)} |`);
  });
  const pf = [];
  for (let f = 0; f < F; f++) pf.push(db(acc[v].perFrame[f], cntFrame[f]) - db(acc[base].perFrame[f], cntFrame[f]));
  res.perFrame[v] = pf;
  console.log(`\nΔ dB per frame (8-frame means): ${Array.from({ length: Math.ceil(F / 8) }, (_, k) => (pf.slice(8 * k, 8 * k + 8).reduce((s, x) => s + x, 0) / pf.slice(8 * k, 8 * k + 8).length).toFixed(2)).join(' · ')}\n`);
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(res, null, 1));
