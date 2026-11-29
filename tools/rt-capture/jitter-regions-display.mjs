// Jitter bench: region flicker AFTER the upscaler. Frame-to-frame change (% of the reference luminance) per 80x80 display cell, on the
// lum.f32 frames of ?mode=upscale, still captures, all pixels of the cell (edges included).
//   node tools/rt-capture/jitter-regions-display.mjs <capture> <up folder>[,<up folder>...] [--cells x:y,x:y]   (RT_OUTPUTS: the outputs root)
import { readFileSync } from 'node:fs';
import { readF32, frameDir } from './lib/capture.mjs';
const cap = process.argv[2], O = `${process.env.RT_OUTPUTS ?? 'C:/dev/sprint-work/jb/outputs'}/${cap}`;
const arms = process.argv[3].split(',');
const ci = process.argv.indexOf('--cells'), pick = ci > 0 ? process.argv[ci + 1].split(',').map((s) => s.split(':').map(Number)) : null;
const info = JSON.parse(readFileSync(`${O}/up-ref/up.json`, 'utf8')), W = info.width, H = info.height, N = W * H, S = 80;
const ref = readF32(`${O}/up-ref/${frameDir(info.frames[0])}/lum.f32`);
for (const arm of arms) {
  const fr = JSON.parse(readFileSync(`${O}/${arm}/up.json`, 'utf8')).frames.filter((f) => f >= 16);
  const fl = new Float32Array(N); let prev = null;
  for (const f of fr) { const L = readF32(`${O}/${arm}/${frameDir(f)}/lum.f32`); if (prev) for (let i = 0; i < N; i++) fl[i] += Math.abs(L[i] - prev[i]) / (fr.length - 1); prev = L; }
  const cell = (cx, cy) => { let s = 0, r = 0; for (let y = cy * S; y < cy * S + S; y++) for (let x = cx * S; x < cx * S + S; x++) { s += fl[y * W + x]; r += ref[y * W + x]; } return 100 * s / r; };
  if (pick) console.log(arm.padEnd(18), pick.map(([x, y]) => cell(x, y).toFixed(2).padStart(6)).join(''));
  else { console.log(arm); for (let cy = 0; cy < H / S; cy++) console.log([...Array(W / S)].map((_, cx) => cell(cx, cy).toFixed(1).padStart(5)).join('')); }
}
