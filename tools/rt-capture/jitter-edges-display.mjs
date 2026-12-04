#!/usr/bin/env node
// Jitter bench scorer AFTER the upscaler (issue #51): the same numbers as jitter-edges.mjs, at display resolution, on the frames
// `?mode=upscale` wrote (tools/rt-capture/src/upscale.ts). It answers what the render-resolution score cannot: whether a calmer or a more
// exact denoiser output gives the better picture once the upscaler has put the jittered frames together.
//
//   node tools/rt-capture/jitter-edges-display.mjs <capture> <name>=<dir>[,<name>=<dir>...] --ref <dir> [--from 16] [--period 32] [--json out.json]
//
// <dir> holds up.json and frame_NNNN/lum.f32 (display resolution, 1 channel). --ref is the display-resolution reference in the same layout
// (input=display:...; a still has one frame), with its two independent halves lum_a.f32 / lum_b.f32. The reference is also scored as arm
// `ref` (its flicker on a moving capture is its own noise plus what resampling the previous frame costs: the floor of that column).
// Classes come from the capture's render-resolution guides, as in jitter-edges.mjs; a display pixel takes the class of the render pixel
// it lies in (so the edge class is one render pixel wide, `ratio` display pixels).
// Per class, on luminance, frames >= --from (flicker and phase: all of them; error and bias: those that have a reference frame, which
// on a moving capture may be a few well-sampled poses):
//   error    in display code values (0..255): sqrt(mean (g(out) - g(a))(g(out) - g(b))) * 255, with g = exposure, clamp, sRGB (the
//            encoding of the PNGs the viewer plays; exposure from the reference's up.json) and a, b the reference halves. The halves'
//            noise is independent, so it cancels in the product: this is the rms error against the true picture as displayed. (A plain
//            |out - ref| has a floor of 5 to 7 % from the reference's own noise at 1024 samples per display pixel, more than the arms
//            differ by; it is kept in the JSON as `abs`. `ref noise` in the header is that noise, linear, relative.) A linear rms is
//            decided by the few brightest pixels and a relative one by the darkest, so neither is used.
//   bias     still only: `error` with the mean over frames of L(out): what is left when flicker averages out
//   flicker  mean |L_t - L_(t-1)| / mean L(ref); moving: the previous frame resampled along the capture motion (bilinear at display
//            resolution, taps whose render pixel is on the same surface: viewz within 2 %)
//   phase    still only: mean |L_t - L_(t-P)| / mean L(ref), P = the jitter period
// Whole frame, no classes (issue #57: the means above did not show one- or two-frame flashes of a surface; this does):
//   cell step   the frame is cut into --cell x --cell display pixels (default 8). Per frame and cell: |mean L_t - mean L_(t-1)| /
//               max(mean L_(t-1), 5 % of the reference's mean luminance), over the cell's scored pixels (moving: the previous frame
//               along the capture motion, pixels with a valid tap; cells with fewer than half their pixels are skipped).
//               `mean` = the largest cell step of a frame, averaged over frames; `worst` = the largest of the clip;
//               `> 10 %` = the share of all cell-frames that step by more than 10 %. JSON also has the per-frame p99 (`p99`).
//               `settled` = the same share over frames >= --settle only (default 40): a denoiser that is still converging at
//               --from steps without flashing, and this column leaves that out.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { frameDir, isScored, readBuffer, readF32, readManifest, resolveCapture } from './lib/capture.mjs';

const args = process.argv.slice(2);
const VAL = new Set(['from', 'json', 'frames', 'ref', 'period', 'cell', 'settle']);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && VAL.has(args[i - 1].slice(2))));
const capDir = resolveCapture(pos[0]);
const refDir = opt('ref');
if (!refDir || !pos[1]) { console.error('usage: <capture> <name>=<dir>[,...] --ref <dir> [--from 16] [--period 32] [--cell 8] [--settle 40] [--json out.json]'); process.exit(2); }
const SETTLE = Number(opt('settle', 40));
const arms = [...pos[1].split(',').map((s) => { const [name, dir] = s.split('='); return { name, dir }; }), { name: 'ref', dir: refDir }];
const m = readManifest(capDir);
const refInfo = JSON.parse(readFileSync(path.join(refDir, 'up.json'), 'utf8'));
const W = m.width, H = m.height, N = W * H, DW = refInfo.width, DH = refInfo.height, DN = DW * DH, R = DW / W;
if (!Number.isInteger(R) || DH !== H * R) throw new Error(`display ${DW}x${DH} is not an integer multiple of ${W}x${H}`);
const F = Math.min(m.frames.length, Number(opt('frames', m.frames.length))), FROM = Math.max(1, Number(opt('from', 16))), PERIOD = Number(opt('period', 32));
const still = m.frames.every((f) => f.camera.view.every((v, i) => Math.abs(v - m.frames[0].camera.view[i]) < 1e-9));
const hasMz = m.buffers.some((b) => b.name === 'motion_z');
const refFrames = new Set(refInfo.frames);
const hasRef = (f) => (still ? refFrames.size > 0 : refFrames.has(f));
const loadRef = (f, h = '') => readF32(path.join(refDir, frameDir(still ? refInfo.frames[0] : f), `lum${h}.f32`));
const load = (arm, f) => (arm.name === 'ref' ? (hasRef(f) ? loadRef(f) : null) : readF32(path.join(arm.dir, frameDir(f), 'lum.f32')));
const EXPOSURE = refInfo.exposure ?? 1;
const enc = (v) => { const c = Math.min(1, Math.max(0, v * EXPOSURE)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };

const other = (vz, nrm, i, q) => {
  const a = Math.abs(vz[i]), b = Math.abs(vz[q]);
  if (Math.abs(a - b) > 0.05 * Math.max(a, b)) return true;
  return nrm[3 * i] * nrm[3 * q] + nrm[3 * i + 1] * nrm[3 * q + 1] + nrm[3 * i + 2] * nrm[3 * q + 2] < 0.9;
};

// ---- pass 1: classes at render resolution (as jitter-edges.mjs) ---------------------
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
      if (sc[i] && other2(vz, nrm, g, i)) flipEver[i] = 1;
    }
  }
  guides.push({ sc, edge, vz, nrm });
}
function other2(vz, nrm, g, i) {
  const a = Math.abs(vz[i]), b = Math.abs(g.vz[i]);
  return Math.abs(a - b) > 0.05 * Math.max(a, b) || nrm[3 * i] * g.nrm[3 * i] + nrm[3 * i + 1] * g.nrm[3 * i + 1] + nrm[3 * i + 2] * g.nrm[3 * i + 2] < 0.9;
}
const CLASSES = still ? ['edge', 'flip', 'rest'] : ['edge', 'rest'];
const BIT = { edge: 1, flip: 2, rest: 4 };
/** Class bits of every display pixel of frame f (0 = not scored). */
function classMask(f) {
  const g = guides[f], k = new Uint8Array(DN);
  for (let Y = 0; Y < DH; Y++) for (let X = 0; X < DW; X++) {
    const i = Math.floor(Y / R) * W + Math.floor(X / R);
    if (!g.sc[i]) continue;
    const fl = still && flipEver[i];
    k[Y * DW + X] = (g.edge[i] ? 1 : 0) | (fl ? 2 : 0) | (!g.edge[i] && !fl ? 4 : 0);
  }
  return k;
}

/** The previous frame's value for every display pixel of frame f, along the capture motion (NaN where no valid tap). */
function reproject(f, prev) {
  const out = new Float32Array(DN).fill(NaN);
  const mo = readBuffer(capDir, f, 'motion'), mz = hasMz ? readBuffer(capDir, f, 'motion_z') : null;
  const g = guides[f], p = guides[f - 1];
  for (let Y = 0; Y < DH; Y++) for (let X = 0; X < DW; X++) {
    const i = Math.floor(Y / R) * W + Math.floor(X / R);
    if (!g.sc[i]) continue;
    const px = X - 0.5 * mo[2 * i] * DW, py = Y + 0.5 * mo[2 * i + 1] * DH;
    const bx = Math.floor(px), by = Math.floor(py), fx = px - bx, fy = py - by;
    const zExp = g.vz[i] + (mz ? mz[i] : 0), tol = 0.02 * Math.abs(g.vz[i]);
    let sw = 0, v = 0;
    for (let k = 0; k < 4; k++) {
      const qx = bx + (k & 1), qy = by + (k >> 1);
      const w = ((k & 1) ? fx : 1 - fx) * ((k >> 1) ? fy : 1 - fy);
      if (w <= 1e-3 || qx < 0 || qy < 0 || qx >= DW || qy >= DH) continue;
      const q = Math.floor(qy / R) * W + Math.floor(qx / R);
      if (!p.sc[q] || Math.abs(p.vz[q] - zExp) > tol) continue;
      sw += w; v += w * prev[qy * DW + qx];
    }
    if (sw > 0) out[Y * DW + X] = v / sw;
  }
  return out;
}

// ---- cell steps -------------------------------------------------------------------------
const CELL = Math.max(1, Number(opt('cell', 8))), CW = Math.floor(DW / CELL), CH = Math.floor(DH / CELL), CN = CW * CH;
const CELL_FLOOR = (() => { const L = loadRef(refInfo.frames[0]); let t = 0; for (let i = 0; i < DN; i++) t += L[i]; return 0.05 * t / DN; })();
const cS = new Float64Array(CN), cH = new Float64Array(CN), cK = new Uint16Array(CN);
/** Relative step of every cell's mean against `hist` (scored pixels with a history value); cells under half full are left out. */
function cellSteps(L, hist, k) {
  cS.fill(0); cH.fill(0); cK.fill(0);
  for (let Y = 0; Y < CH * CELL; Y++) {
    const row = Math.floor(Y / CELL) * CW;
    for (let X = 0; X < CW * CELL; X++) {
      const i = Y * DW + X, h = hist[i];
      if (!k[i] || h !== h) continue;
      const c = row + Math.floor(X / CELL);
      cS[c] += L[i]; cH[c] += h; cK[c]++;
    }
  }
  const out = [];
  for (let c = 0; c < CN; c++) if (cK[c] * 2 >= CELL * CELL) out.push(Math.abs(cS[c] - cH[c]) / Math.max(cH[c], cK[c] * CELL_FLOOR));
  return out;
}

// ---- pass 2: metrics ------------------------------------------------------------------
const zero = () => Object.fromEntries(CLASSES.map((c) => [c, 0]));
const cnt = zero(), refSum = zero();
const phase = still && FROM + PERIOD < F;
const seen = new Uint16Array(DN);
const A = arms.map((a) => ({ ...a, abs: zero(), err: zero(), flick: zero(), flickN: zero(), ph: zero(), phN: zero(), old: new Map(), mean: still ? new Float64Array(DN) : null, prev: null, cellMax: [], cellP99: [], cellOver: 0, cellN: 0, cellOverS: 0, cellNS: 0 }));
let nf = 0, lastMask = null, refStill = null, noise = 0, noiseN = 0;
for (let f = Math.max(FROM - 1, 1); f < F; f++) {
  const scoreF = f >= FROM, count = scoreF && hasRef(f);
  const k = classMask(f);
  const ref = count ? (still ? (refStill ??= loadRef(f)) : loadRef(f)) : null;
  const ra = count ? (still ? (refStill.a ??= loadRef(f, '_a')) : loadRef(f, '_a')) : null, rb = count ? (still ? (refStill.b ??= loadRef(f, '_b')) : loadRef(f, '_b')) : null;
  if (count) {
    nf++; lastMask = k;
    for (let i = 0; i < DN; i++) { const b = k[i]; if (!b) continue; seen[i]++; noise += (ra[i] - rb[i]) ** 2 / 4; noiseN++; for (const c of CLASSES) if (b & BIT[c]) { cnt[c]++; refSum[c] += ref[i]; } }
  }
  for (const a of A) {
    const L = load(a, f);
    if (!L) { a.prev = null; continue; }
    if (scoreF) {
      const hist = a.prev ? (still ? a.prev : reproject(f, a.prev)) : null;
      if (hist) {
        const st = cellSteps(L, hist, k).sort((x, y) => x - y);
        if (st.length) {
          a.cellMax.push(st[st.length - 1]); a.cellP99.push(st[Math.floor(0.99 * (st.length - 1))]); a.cellN += st.length;
          let ov = 0; for (let j = st.length - 1; j >= 0 && st[j] > 0.1; j--) ov++;
          a.cellOver += ov; if (f >= SETTLE) { a.cellOverS += ov; a.cellNS += st.length; }
        }
      }
      for (let i = 0; i < DN; i++) {
        const b = k[i]; if (!b) continue;
        let e = 0, e1 = 0;
        if (count) { const g = enc(L[i]); e = (g - enc(ra[i])) * (g - enc(rb[i])); e1 = Math.abs(L[i] - ref[i]); if (a.mean) a.mean[i] += L[i]; }
        const d = hist ? Math.abs(L[i] - hist[i]) : NaN;
        for (const c of CLASSES) if (b & BIT[c]) { a.err[c] += e; a.abs[c] += e1; if (d === d) { a.flick[c] += d; a.flickN[c]++; } }
      }
      if (phase) {
        const o = a.old.get(f - PERIOD);
        if (o) {
          for (let i = 0; i < DN; i++) { const b = k[i]; if (!b) continue; const d = Math.abs(L[i] - o[i]); for (const c of CLASSES) if (b & BIT[c]) { a.ph[c] += d; a.phN[c]++; } }
          a.old.delete(f - PERIOD);
        }
        if (f + PERIOD < F) a.old.set(f, L);
      }
    }
    a.prev = L;
  }
}
if (!nf) throw new Error('no frame >= --from has a reference');
let allRef = 0, allN = 0; for (const c of CLASSES) if (c !== 'flip') { allRef += refSum[c]; allN += cnt[c]; }
const res = { capture: path.basename(capDir), still, display: [DW, DH], frames: F, from: FROM, scoredFrames: nf, refNoiseRms: Math.sqrt(noise / noiseN) / (allRef / allN), classes: {}, arms: {} };
for (const c of CLASSES) res.classes[c] = { share: cnt[c] / CLASSES.reduce((s, x) => s + (x === 'flip' ? 0 : cnt[x]), 0), meanRefL: refSum[c] / cnt[c] };
for (const a of A) {
  const r = {};
  for (const c of CLASSES) {
    const mr = refSum[c] / cnt[c];
    r[c] = { error: 255 * Math.sqrt(Math.max(0, a.err[c] / cnt[c])), abs: a.abs[c] / cnt[c] / mr, flicker: a.flick[c] / Math.max(a.flickN[c], 1) / mr, ...(phase ? { phase: a.ph[c] / Math.max(a.phN[c], 1) / mr } : {}) };
    if (still) {
      let s = 0, n = 0;
      for (let i = 0; i < DN; i++) if ((lastMask[i] & BIT[c]) && seen[i]) { const g = enc(a.mean[i] / seen[i]); s += (g - enc(refStill.a[i])) * (g - enc(refStill.b[i])); n++; }
      r[c].bias = 255 * Math.sqrt(Math.max(0, s / n));
    }
  }
  const avg = (v) => v.reduce((x, y) => x + y, 0) / Math.max(v.length, 1);
  r.cell = { size: CELL, mean: avg(a.cellMax), worst: a.cellMax.reduce((x, y) => Math.max(x, y), 0), p99: avg(a.cellP99), over10: a.cellOver / Math.max(a.cellN, 1), frames: a.cellMax.length, settleFrom: SETTLE, over10Settled: a.cellNS ? a.cellOverS / a.cellNS : NaN };
  res.arms[a.name] = r;
}
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : 'n/a');
const f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : 'n/a');
const pc = (v) => `${(100 * v).toFixed(1)} %`;
console.log(`${res.capture} after the upscaler: ${DW}x${DH}, ${F - FROM} frames from ${FROM} (${nf} with a reference), ${still ? 'still' : 'moving'} camera, ref noise ${f3(res.refNoiseRms)} rms (cancelled in error and bias; error and bias in display code values of 255, exposure ${EXPOSURE}). Pixels: ${CLASSES.map((c) => `${c} ${(100 * res.classes[c].share).toFixed(1)} %`).join(', ')}${still ? ' (flip overlaps edge)' : ''}\n`);
console.log(`| arm | flicker rest | flicker edge |${still ? ' flicker flip |' : ''} error rest | error edge |${still ? ' error flip | bias rest | bias edge |' : ''}${phase ? ' same-phase rest | same-phase edge |' : ''} cell step mean | worst | > 10 % | settled |`);
console.log(`|---|---|---|${still ? '---|' : ''}---|---|${still ? '---|---|---|' : ''}${phase ? '---|---|' : ''}---|---|---|---|`);
for (const a of A) {
  const r = res.arms[a.name];
  console.log(`| ${a.name} | ${f3(r.rest.flicker)} | ${f3(r.edge.flicker)} |${still ? ` ${f3(r.flip.flicker)} |` : ''} ${f1(r.rest.error)} | ${f1(r.edge.error)} |${still ? ` ${f1(r.flip.error)} | ${f1(r.rest.bias)} | ${f1(r.edge.bias)} |` : ''}${phase ? ` ${f3(r.rest.phase)} | ${f3(r.edge.phase)} |` : ''} ${pc(r.cell.mean)} | ${pc(r.cell.worst)} | ${(100 * r.cell.over10).toFixed(3)} % | ${Number.isFinite(r.cell.over10Settled) ? (100 * r.cell.over10Settled).toFixed(3) + ' %' : 'n/a'} |`);
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(res, null, 1));
