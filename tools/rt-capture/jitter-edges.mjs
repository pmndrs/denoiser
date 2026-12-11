#!/usr/bin/env node
// Jitter bench scorer (issue #51): does a denoiser's output flicker more at pixels whose surface changes under the
// camera jitter than elsewhere? Reads output images only, so it scores our replays and native outputs the same way.
//
//   node tools/rt-capture/jitter-edges.mjs <capture> <name>=<output dir>[,<name>=<dir>...] [--from 16] [--json out.json] [--signal diffuse]
//
// <output dir> holds frame_NNNN/<signal>.f32 (3 channels). The names `raw` and `ref` need no dir (the capture's own
// noisy input and reference), nor does `oracle`: the reference averaged over the 5x5 neighbours on the pixel's own surface
// this frame. It is clean but follows every surface switch, so its flicker is the part of edge flicker that is the
// jittered signal itself, not denoiser noise.
// Pixel classes, per frame, from the capture's guides (the same pixels for every arm):
//   edge   a 4-neighbour is another surface (viewz differs by > 5 %, normals differ by > ~25 deg, or hit / sky):
//          the pixels a +-0.5 px jitter can move onto the other surface
//   flip   still captures only: the pixel's own guides changed surface between two consecutive frames at least once
//   rest   scored pixels that are neither
// Numbers per class, on the luminance L of the signal, frames >= --from:
//   error    mean |L(out) - L(ref)| / mean L(ref)
//   bias     still only: mean |L(mean over frames of out) - L(ref)| / mean L(ref) (what is left when flicker averages out)
//   flicker  mean |L_t - L_(t-1)| / mean L(ref), the previous frame resampled along the capture motion (bilinear, valid
//            taps only: viewz within 2 %); still camera: the same pixel
//   phase    still only: mean |L_t - L_(t-P)| / mean L(ref), P = the jitter period (--period, default 32): both frames
//            were traced at the same sub-pixel offset, so the surface is the same and what is left is the denoiser's
//            own instability (the oracle reads 0). Needs FROM + P < frames.
// and edge / rest ratios of flicker and error: the read-out. A ratio near the reference's own means "no worse at edges".
import { writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { frameDir, isScored, readBuffer, readF32, readManifest, resolveCapture } from './lib/capture.mjs';

const args = process.argv.slice(2);
const VAL = new Set(['from', 'json', 'signal', 'frames', 'ref', 'period', 'cell', 'settle']);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && VAL.has(args[i - 1].slice(2))));
const capDir = resolveCapture(pos[0]);
const signal = opt('signal', 'diffuse');
const arms = pos[1].split(',').map((s) => { const [name, dir] = s.split('='); return { name, dir }; });
const m = readManifest(capDir);
const W = m.width, H = m.height, N = W * H, F = Math.min(m.frames.length, Number(opt('frames', m.frames.length))), FROM = Number(opt('from', 16));
const still = m.frames.every((f) => f.camera.view.every((v, i) => Math.abs(v - m.frames[0].camera.view[i]) < 1e-9));
const hasMz = m.buffers.some((b) => b.name === 'motion_z');
const lum = (a, i) => { const r = a[3 * i], g = a[3 * i + 1], b = a[3 * i + 2]; const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return Number.isFinite(l) ? l : 0; };
// --ref <buffer>: the reference of error / bias (default <signal>_ref; e.g. diffuse_phase_ref, the frame's own jitter offset)
const REF = opt('ref') ?? `${signal}_ref`;
function oracle(f) {
  const ref = readBuffer(capDir, f, REF), g = guides[f], o = new Float32Array(3 * N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!g.sc[i]) continue;
    let n = 0, r = 0, gg = 0, b = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const q = yy * W + xx;
      if (!g.sc[q] || g.edge[q] || other(g.vz, g.nrm, i, q)) continue;
      r += ref[3 * q]; gg += ref[3 * q + 1]; b += ref[3 * q + 2]; n++;
    }
    if (n) { o[3 * i] = r / n; o[3 * i + 1] = gg / n; o[3 * i + 2] = b / n; } else { o[3 * i] = ref[3 * i]; o[3 * i + 1] = ref[3 * i + 1]; o[3 * i + 2] = ref[3 * i + 2]; }
  }
  return o;
}
const load = (arm, f) => arm.name === 'oracle' ? oracle(f) : arm.name === 'raw' ? readBuffer(capDir, f, signal) : arm.name === 'ref' ? readBuffer(capDir, f, REF) : readF32(path.join(arm.dir, frameDir(f), `${signal}.f32`));
for (const a of arms) if (a.dir && !existsSync(path.join(a.dir, frameDir(0), `${signal}.f32`))) throw new Error(`${a.name}: no ${signal}.f32 in ${a.dir}`);

const other = (vz, nrm, i, q) => {
  const a = Math.abs(vz[i]), b = Math.abs(vz[q]);
  if (Math.abs(a - b) > 0.05 * Math.max(a, b)) return true;
  return nrm[3 * i] * nrm[3 * q] + nrm[3 * i + 1] * nrm[3 * q + 1] + nrm[3 * i + 2] * nrm[3 * q + 2] < 0.9;
};

// ---- pass 1: classes ------------------------------------------------------------
const guides = [];
const flipEver = new Uint8Array(N);
for (let f = 0; f < F; f++) {
  const depth = readBuffer(capDir, f, 'depth'), vz = readBuffer(capDir, f, 'viewz'), nrm = readBuffer(capDir, f, 'normal');
  const sc = new Uint8Array(N), edge = new Uint8Array(N);
  for (let i = 0; i < N; i++) sc[i] = isScored(depth[i]) ? 1 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!sc[i]) continue;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const q = yy * W + xx;
      if (!sc[q] || other(vz, nrm, i, q)) { edge[i] = 1; break; }
    }
  }
  if (still && f > 0) {
    const g = guides[f - 1];
    for (let i = 0; i < N; i++) {
      if (sc[i] !== g.sc[i]) { flipEver[i] = 1; continue; }
      if (!sc[i]) continue;
      const a = Math.abs(vz[i]), b = Math.abs(g.vz[i]);
      if (Math.abs(a - b) > 0.05 * Math.max(a, b) || nrm[3 * i] * g.nrm[3 * i] + nrm[3 * i + 1] * g.nrm[3 * i + 1] + nrm[3 * i + 2] * g.nrm[3 * i + 2] < 0.9) flipEver[i] = 1;
    }
  }
  guides.push({ sc, edge, vz, nrm });
}

// history taps for moving captures (bilinear over valid taps)
function taps(f) {
  const q4 = new Int32Array(4 * N).fill(-1), w4 = new Float32Array(4 * N), inside = new Uint8Array(N);
  const mo = readBuffer(capDir, f, 'motion'), mz = hasMz ? readBuffer(capDir, f, 'motion_z') : null;
  const g = guides[f], p = guides[f - 1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!g.sc[i]) continue;
    const px = x - 0.5 * mo[2 * i] * W, py = y + 0.5 * mo[2 * i + 1] * H;
    const bx = Math.floor(px), by = Math.floor(py), fx = px - bx, fy = py - by;
    const zExp = g.vz[i] + (mz ? mz[i] : 0), tol = 0.02 * Math.abs(g.vz[i]);
    let sw = 0, all = !g.edge[i];
    for (let k = 0; k < 4; k++) {
      const qx = bx + (k & 1), qy = by + (k >> 1);
      const w = ((k & 1) ? fx : 1 - fx) * ((k >> 1) ? fy : 1 - fy);
      if (w <= 1e-3) continue;
      if (qx < 0 || qy < 0 || qx >= W || qy >= H) { all = false; continue; }
      const q = qy * W + qx;
      if (!p.sc[q] || Math.abs(p.vz[q] - zExp) > tol) { all = false; continue; }
      if (p.edge[q]) all = false;
      q4[4 * i + k] = q; w4[4 * i + k] = w; sw += w;
    }
    if (sw > 0) { for (let k = 0; k < 4; k++) w4[4 * i + k] /= sw; if (all) inside[i] = 1; }
  }
  // inside: every history tap is in the frame, on the same surface and off an edge of the previous frame (cell step only)
  return { q4, w4, inside };
}

// ---- pass 2: metrics --------------------------------------------------------------
// Cell step (issue #57; as in jitter-edges-display.mjs, here in --cell x --cell render pixels, default 4 = 8 display pixels at 2x):
// per frame and cell |mean L_t - mean L_(t-1)| / max(mean L_(t-1), 5 % of the reference's mean luminance) over the cell's scored
// pixels with a history value. Only cells made entirely of `rest` pixels count: at render resolution a cell with an edge or a
// surface-flipping pixel steps by hundreds of percent every frame under jitter, which is the signal and not a flash. On a moving
// capture the pixel's history taps must also all be in the frame, on the same surface and off an edge of the previous frame
// (a cell on a disocclusion steps because of the motion). `mean` = a frame's largest step averaged over frames, `worst` =
// the largest of the clip, `> 10 %` = the share of all cell-frames stepping by more than 10 %.
// `settled` = the `> 10 %` share over frames >= --settle only (default 40), which leaves out steps from a denoiser still converging.
const SETTLE = Number(opt('settle') ?? 40);
const CELL = Math.max(1, Number(opt('cell', 4))), CW = Math.floor(W / CELL), CH = Math.floor(H / CELL), CN = CW * CH;
const CELL_FLOOR = (() => { const ref = readBuffer(capDir, Math.min(FROM, F - 1), opt('ref') ?? `${signal}_ref`); let t = 0; for (let i = 0; i < N; i++) t += lum(ref, i); return 0.05 * t / N; })();
const cS = new Float64Array(CN), cH = new Float64Array(CN), cK = new Uint16Array(CN);
const CLASSES = still ? ['edge', 'flip', 'rest'] : ['edge', 'rest'];
const res = { capture: path.basename(capDir), still, frames: F, from: FROM, signal, classes: {}, arms: {} };
const cnt = Object.fromEntries(CLASSES.map((c) => [c, 0])), refSum = Object.fromEntries(CLASSES.map((c) => [c, 0]));
const PERIOD = Number(opt('period') ?? 32), phase = still && FROM + PERIOD < F;
const A = arms.map((a) => ({ ...a, err: {}, flick: {}, flickN: {}, ph: {}, phN: {}, old: new Map(), mean: still ? new Float64Array(N) : null, prev: null, cellMax: [], cellOver: 0, cellN: 0, cellOverS: 0, cellNS: 0 }));
for (const a of A) for (const c of CLASSES) { a.err[c] = 0; a.flick[c] = 0; a.flickN[c] = 0; a.ph[c] = 0; a.phN[c] = 0; }
const refMean = still ? new Float64Array(N) : null;
let nf = 0;
const inClass = (c, g, i) => (c === 'edge' ? g.edge[i] : c === 'flip' ? flipEver[i] : !g.edge[i] && !(still && flipEver[i]));
for (let f = Math.max(FROM - 1, 0); f < F; f++) {
  const g = guides[f], ref = readBuffer(capDir, f, REF);
  const t = !still && f > 0 ? taps(f) : null;
  const count = f >= FROM;
  if (count) {
    nf++;
    for (let i = 0; i < N; i++) {
      if (!g.sc[i]) continue;
      const l = lum(ref, i);
      if (refMean) refMean[i] += l;
      for (const c of CLASSES) if (inClass(c, g, i)) { cnt[c]++; refSum[c] += l; }
    }
  }
  for (const a of A) {
    const out = load(a, f);
    const L = new Float32Array(N);
    for (let i = 0; i < N; i++) L[i] = lum(out, i);
    if (count) {
      cS.fill(0); cH.fill(0); cK.fill(0);
      for (let i = 0; i < N; i++) {
        if (!g.sc[i]) continue;
        const e = Math.abs(L[i] - lum(ref, i));
        if (a.mean) a.mean[i] += L[i];
        let d = NaN, h = NaN;
        if (a.prev) {
          if (still) { h = a.prev[i]; d = Math.abs(L[i] - h); }
          else {
            let v = 0, ok = false;
            for (let k = 0; k < 4; k++) { const q = t.q4[4 * i + k]; if (q >= 0) { v += t.w4[4 * i + k] * a.prev[q]; ok = true; } }
            if (ok) { h = v; d = Math.abs(L[i] - v); }
          }
        }
        if (h === h && inClass('rest', g, i) && (still || t.inside[i])) {
          const x = i % W, y = (i - x) / W;
          if (x < CW * CELL && y < CH * CELL) { const c = Math.floor(y / CELL) * CW + Math.floor(x / CELL); cS[c] += L[i]; cH[c] += h; cK[c]++; }
        }
        for (const c of CLASSES) if (inClass(c, g, i)) { a.err[c] += e; if (d === d) { a.flick[c] += d; a.flickN[c]++; } }
      }
      if (a.prev) {
        let mx = -1;
        for (let c = 0; c < CN; c++) {
          if (cK[c] < CELL * CELL) continue;
          const st = Math.abs(cS[c] - cH[c]) / Math.max(cH[c], cK[c] * CELL_FLOOR);
          a.cellN++; if (st > 0.1) a.cellOver++; if (st > mx) mx = st;
          if (f >= SETTLE) { a.cellNS++; if (st > 0.1) a.cellOverS++; }
        }
        if (mx >= 0) a.cellMax.push(mx);
      }
      if (phase) {
        const o = a.old.get(f - PERIOD);
        if (o) {
          for (let i = 0; i < N; i++) {
            if (!g.sc[i]) continue;
            const d = Math.abs(L[i] - o[i]);
            for (const c of CLASSES) if (inClass(c, g, i)) { a.ph[c] += d; a.phN[c]++; }
          }
          a.old.delete(f - PERIOD);
        }
        if (f + PERIOD < F) a.old.set(f, L);
      }
    }
    a.prev = L;
  }
}
for (const c of CLASSES) res.classes[c] = { pixelsPerFrame: cnt[c] / nf, share: cnt[c] / CLASSES.reduce((s, k) => s + (k === 'flip' ? 0 : cnt[k]), 0), meanRefL: refSum[c] / cnt[c] };
const g0 = guides[F - 1];
for (const a of A) {
  const r = {};
  for (const c of CLASSES) {
    const mr = refSum[c] / cnt[c];
    r[c] = { error: a.err[c] / cnt[c] / mr, flicker: a.flick[c] / Math.max(a.flickN[c], 1) / mr, ...(phase ? { phase: a.ph[c] / Math.max(a.phN[c], 1) / mr } : {}) };
    if (still) {
      let s = 0, n = 0;
      for (let i = 0; i < N; i++) if (g0.sc[i] && inClass(c, g0, i)) { s += Math.abs(a.mean[i] / nf - refMean[i] / nf); n++; }
      r[c].bias = s / n / mr;
    }
  }
  r.ratio = { flicker: r.edge.flicker / r.rest.flicker, error: r.edge.error / r.rest.error, ...(still ? { flipFlicker: r.flip.flicker / r.rest.flicker, flipError: r.flip.error / r.rest.error } : {}) };
  r.cell = { size: CELL, mean: a.cellMax.reduce((x, y) => x + y, 0) / Math.max(a.cellMax.length, 1), worst: a.cellMax.reduce((x, y) => Math.max(x, y), 0), over10: a.cellOver / Math.max(a.cellN, 1), frames: a.cellMax.length, settleFrom: SETTLE, over10Settled: a.cellNS ? a.cellOverS / a.cellNS : NaN };
  res.arms[a.name] = r;
}
const f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : 'n/a'), f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : 'n/a');
console.log(`${res.capture}: ${W}x${H}, frames ${FROM}..${F - 1}, ${still ? 'still' : 'moving'} camera, ${signal}. Pixels: ${CLASSES.map((c) => `${c} ${(100 * res.classes[c].share).toFixed(1)} %`).join(', ')}${still ? ' (flip overlaps edge)' : ''}\n`);
console.log(`| arm | flicker rest | flicker edge | edge / rest |${still ? ' flicker flip | flip / rest |' : ''} error rest | error edge | edge / rest |${still ? ' bias rest | bias edge |' : ''}${phase ? ' same-phase rest | same-phase edge |' : ''} cell step mean | worst | > 10 % | settled |`);
console.log(`|---|---|---|---|${still ? '---|---|' : ''}---|---|---|${still ? '---|---|' : ''}${phase ? '---|---|' : ''}---|---|---|---|`);
for (const a of A) {
  const r = res.arms[a.name];
  console.log(`| ${a.name} | ${f3(r.rest.flicker)} | ${f3(r.edge.flicker)} | ${f2(r.ratio.flicker)} |${still ? ` ${f3(r.flip.flicker)} | ${f2(r.ratio.flipFlicker)} |` : ''} ${f3(r.rest.error)} | ${f3(r.edge.error)} | ${f2(r.ratio.error)} |${still ? ` ${f3(r.rest.bias)} | ${f3(r.edge.bias)} |` : ''}${phase ? ` ${f3(r.rest.phase)} | ${f3(r.edge.phase)} |` : ''} ${(100 * r.cell.mean).toFixed(1)} % | ${(100 * r.cell.worst).toFixed(1)} % | ${(100 * r.cell.over10).toFixed(3)} % | ${Number.isFinite(r.cell.over10Settled) ? (100 * r.cell.over10Settled).toFixed(3) + ' %' : 'n/a'} |`);
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(res, null, 1));
