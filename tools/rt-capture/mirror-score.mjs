#!/usr/bin/env node
// Mirror scorer (issue #45): how does a denoiser's specular output do on mirror pixels, where the roughness guide is
// under sqrt(0.001) (GGX alpha < 0.001, the floor three's sampler and the test bed's tracer trace with)?
// Reads output images only. Written for the reflect captures (examples/realtime-denoiser, `--set=reflect`): the
// state moves on frames 1..40 and holds from frame 41.
//
//   node tools/rt-capture/mirror-score.mjs <capture dir> <name>=<output dir>[,<name>=<dir>...] [--hold 41] [--rmax 0.0316] [--json out.json]
//
// <output dir> holds frame_NNNN/specular.f32 (3 channels). The names `raw` and `ref` need no dir (the capture's noisy
// input and its reference). Pixels: roughness < --rmax in that frame. Numbers on the luminance L:
//   error    mean |L(out) - L(ref)| / mean L(ref), moving frames (1 .. hold-1) and held frames (hold ..)
//   worst    the same over the 1 % of mirror pixels with the largest error, moving frames: ghosts and trails of the
//            reflected markers show here, not in the mean
//   flicker  held frames only: mean |L_t - L_(t-1)| / mean L(ref), same pixel (nothing moves, so this is noise)
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'));
const [capDir, armList] = pos;
if (!capDir || !armList) { console.error('usage: mirror-score.mjs <capture dir> <name>=<dir>[,...] [--hold 41] [--rmax 0.0316] [--json f]'); process.exit(2); }
const HOLD = Number(opt('hold', 41));
const RMAX = Number(opt('rmax', 0.0316));
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const frames = readdirSync(capDir).filter((f) => f.startsWith('frame_')).sort();
const arms = armList.split(',').map((a) => { const [name, dir] = a.split('='); return { name, dir }; });
const fileOf = (arm, fr) => (arm.name === 'raw' ? path.join(capDir, fr, 'specular.f32') : arm.name === 'ref' ? path.join(capDir, fr, 'specular_ref.f32') : path.join(arm.dir, fr, 'specular.f32'));
const lum = (a, n) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = 0.2126 * a[3 * i] + 0.7152 * a[3 * i + 1] + 0.0722 * a[3 * i + 2]; return o; };

const out = { capture: path.basename(capDir), hold: HOLD, rmax: RMAX, frames: frames.length, arms: {} };
let share = 0;
for (const arm of arms) {
  const acc = { mov: 0, movN: 0, held: 0, heldN: 0, worst: 0, worstN: 0, flick: 0, flickN: 0, refMov: 0, refHeld: 0 };
  let prev = null, prevMask = null;
  for (let f = 1; f < frames.length; f++) {
    const p = fileOf(arm, frames[f]);
    if (!existsSync(p)) { acc.missing = (acc.missing ?? 0) + 1; prev = null; continue; }
    const r = f32(path.join(capDir, frames[f], 'roughness.f32'));
    const n = r.length;
    const L = lum(f32(p), n), R = lum(f32(path.join(capDir, frames[f], 'specular_ref.f32')), n);
    const mask = new Uint8Array(n);
    const errs = [];
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (!(r[i] < RMAX)) continue;
      mask[i] = 1; m++;
      const e = Math.abs(L[i] - R[i]);
      if (f < HOLD) { acc.mov += e; acc.refMov += R[i]; acc.movN++; errs.push(e); } else { acc.held += e; acc.refHeld += R[i]; acc.heldN++; }
      if (f > HOLD && prev && prevMask[i]) { acc.flick += Math.abs(L[i] - prev[i]); acc.flickN++; }
    }
    if (f === 1) share = m / n;
    if (errs.length) {
      const s = Float32Array.from(errs).sort();
      const k = Math.max(1, Math.round(s.length * 0.01));
      for (let i = s.length - k; i < s.length; i++) acc.worst += s[i];
      acc.worstN += k;
    }
    prev = L; prevMask = mask;
  }
  const mRefMov = acc.refMov / Math.max(1, acc.movN), mRefHeld = acc.refHeld / Math.max(1, acc.heldN);
  out.arms[arm.name] = {
    errorMoving: acc.mov / Math.max(1, acc.movN) / mRefMov,
    worstMoving: acc.worst / Math.max(1, acc.worstN) / mRefMov,
    errorHeld: acc.held / Math.max(1, acc.heldN) / mRefHeld,
    flickerHeld: acc.flick / Math.max(1, acc.flickN) / mRefHeld,
    ...(acc.missing ? { missingFrames: acc.missing } : {}),
  };
}
out.mirrorShare = share;
const x = (v) => v.toFixed(4);
console.log(`${out.capture}: mirror pixels (r < ${RMAX}) ${(100 * share).toFixed(1)} % of the frame; moving frames 1..${HOLD - 1}, held ${HOLD}..${frames.length - 1}\n`);
console.log('| arm | error, moving | worst 1 %, moving | error, held | flicker, held |\n|---|---|---|---|---|');
for (const [name, a] of Object.entries(out.arms)) console.log(`| ${name} | ${x(a.errorMoving)} | ${x(a.worstMoving)} | ${x(a.errorHeld)} | ${x(a.flickerHeld)} |${a.missingFrames ? ` (${a.missingFrames} frames missing)` : ''}`);
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
