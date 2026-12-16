#!/usr/bin/env node
// A light switch under camera jitter (pmndrs/denoiser#69): how long each arm shows the old light, at edges and elsewhere.
// Reads output images only.
//
//   node tools/rt-capture/jitter-switch.mjs <capture dir> <name>=<output dir>[,...] --switch <frame> [--json out.json]
//
// edge = a 4-neighbour is another surface this frame (the rule of jitter-edges.mjs). Error = mean |output - reference| as shown
// (luma, code values of 255), per frame. `back` = frames after the switch until the error stays within 2 code values of the best
// arm's settled level (the last 8 frames); settled levels differ by arm, so an arm can have no such frame.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { frameDir, isScored, readBuffer, readF32, readManifest } from './lib/capture.mjs';
import { lumaFrame } from '../scorecard/lib/display.mjs';

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1]; };
const [dir, list] = args, SW = Number(opt('switch')), m = readManifest(dir), W = m.width, H = m.height, N = W * H, F = m.frames.length;
if (!list || !Number.isInteger(SW) || SW < 9 || SW > F - 9) { console.error('usage: jitter-switch.mjs <capture> <name>=<dir>[,...] --switch <frame>'); process.exit(2); }
const arms = list.split(',').map((s) => { const [name, d] = s.split('='); return { name, d, edge: [], rest: [] }; });
const other = (z, n, i, q) => Math.abs(Math.abs(z[i]) - Math.abs(z[q])) > 0.05 * Math.max(Math.abs(z[i]), Math.abs(z[q])) || n[3 * i] * n[3 * q] + n[3 * i + 1] * n[3 * q + 1] + n[3 * i + 2] * n[3 * q + 2] < 0.9;
let edgeShare = 0;
for (let f = 0; f < F; f++) {
  const depth = readBuffer(dir, f, 'depth'), z = readBuffer(dir, f, 'viewz'), n = readBuffer(dir, f, 'normal'), ref = lumaFrame(readBuffer(dir, f, 'diffuse_ref'), 3, N);
  const cls = new Uint8Array(N); // 0 not scored, 1 rest, 2 edge
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!isScored(depth[i])) continue; cls[i] = 1;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= W || b >= H) continue; const q = b * W + a; if (!isScored(depth[q]) || other(z, n, i, q)) { cls[i] = 2; break; } }
  }
  edgeShare += cls.reduce((s, c) => s + (c === 2), 0) / N / F;
  for (const a of arms) {
    const o = lumaFrame(a.d ? readF32(path.join(a.d, frameDir(f), 'diffuse.f32')) : readBuffer(dir, f, a.name === 'ref' ? 'diffuse_ref' : 'diffuse'), 3, N), s = [0, 0, 0], c = [0, 0, 0];
    for (let i = 0; i < N; i++) { s[cls[i]] += Math.abs(o[i] - ref[i]); c[cls[i]]++; }
    a.rest.push(s[1] / c[1]); a.edge.push(s[2] / c[2]);
  }
}
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length, at = [0, 1, 2, 4, 8, 16].filter((k) => SW + k < F);
console.log(`${path.basename(dir)}: ${F} frames, switch at ${SW}, edge pixels ${(100 * edgeShare).toFixed(1)} %. Error in code values of 255.`);
for (const k of ['edge', 'rest']) {
  for (const a of arms) a[`${k}Settled`] = mean(a[k].slice(-8));
  const floor = Math.min(...arms.filter((a) => a.d).map((a) => a[`${k}Settled`]));
  console.log(`\n| ${k} | before | ${at.map((x) => `+${x}`).join(' | ')} | settled | sum over 24 frames | back |\n|---|---|${at.map(() => '---|').join('')}---|---|---|`);
  for (const a of arms) {
    let t = F; while (t > SW && a[k][t - 1] <= floor + 2) t--;
    a[`${k}Back`] = t === F ? null : t - SW;
    console.log(`| ${a.name} | ${mean(a[k].slice(SW - 8, SW)).toFixed(2)} | ${at.map((x) => a[k][SW + x].toFixed(2)).join(' | ')} | ${a[`${k}Settled`].toFixed(2)} | ${a[k].slice(SW, SW + 24).reduce((x, y) => x + y, 0).toFixed(0)} | ${a[`${k}Back`] ?? 'never'} |`);
  }
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify({ capture: path.basename(dir), switch: SW, frames: F, edgeShare, arms: arms.map(({ d, ...a }) => a) }, (k, v) => (typeof v === 'number' ? +v.toFixed(4) : v)) + '\n');
