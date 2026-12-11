// Jitter bench: is a one-frame flash a bright input sample? For a render pixel (x, y): per frame, the brightest noisy input sample in the
// (2r+1)^2 window around it (in units of the window's reference mean), where it sits, and each arm's output at the pixel (same units).
//   node tools/rt-capture/jitter-spikes.mjs <capture> <x> <y> <arm folder>[,...] [--r 8] [--from 10] [--to 50] [--mean 8]   (RT_CAPTURES / RT_OUTPUTS roots)
import { readF32, readBuffer, readManifest, frameDir } from './lib/capture.mjs';
const a = process.argv, opt = (k, d) => { const i = a.indexOf(`--${k}`); return i < 0 ? d : Number(a[i + 1]); };
const cap = a[2], X = Number(a[3]), Y = Number(a[4]), arms = a[5].split(','), R = opt('r', 8), M = opt('mean', 0), stat = {};
const C = `${process.env.RT_CAPTURES ?? 'C:/dev/pt-shootout/captures'}/${cap}`, O = `${process.env.RT_OUTPUTS ?? 'C:/dev/sprint-work/jb/outputs'}/${cap}`;
const m = readManifest(C), W = m.width, H = m.height;
const lum = (b, i) => 0.2126 * b[3 * i] + 0.7152 * b[3 * i + 1] + 0.0722 * b[3 * i + 2];
const ref = readBuffer(C, 20, 'diffuse_ref');
let rm = 0, n = 0;
for (let y = Math.max(0, Y - R); y <= Math.min(H - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(W - 1, X + R); x++) { rm += lum(ref, y * W + x); n++; }
rm /= n;
console.log(`${cap} render pixel (${X}, ${Y}), window +-${R}; reference mean of the window = 1.00, at the pixel ${(lum(ref, Y * W + X) / rm).toFixed(2)}`);
console.log('frame  input max   at        input mean  ' + arms.map((s) => s.slice(0, 10).padStart(11)).join(''));
for (let f = opt('from', 10); f <= Math.min(opt('to', 50), m.frames.length - 1); f++) {
  const d = readBuffer(C, f, 'diffuse');
  let mx = 0, mxAt = '', s = 0;
  for (let y = Math.max(0, Y - R); y <= Math.min(H - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(W - 1, X + R); x++) { const l = lum(d, y * W + x); s += l; if (l > mx) { mx = l; mxAt = `${x},${y}`; } }
  const outs = arms.map((arm) => {
    const o = readF32(`${O}/${arm}/${frameDir(f)}/diffuse.f32`);
    if (!M) return (lum(o, Y * W + X) / rm).toFixed(2).padStart(11);
    let t = 0;   // --mean M: the output's mean over the +-M window (a flash of a whole surface, not of one pixel)
    for (let y = Math.max(0, Y - M); y <= Math.min(H - 1, Y + M); y++) for (let x = Math.max(0, X - M); x <= Math.min(W - 1, X + M); x++) t += lum(o, y * W + x);
    t /= (Math.min(H - 1, Y + M) - Math.max(0, Y - M) + 1) * (Math.min(W - 1, X + M) - Math.max(0, X - M) + 1) * rm;
    (stat[arm] ??= []).push(t);
    return t.toFixed(3).padStart(11);
  });
  console.log(String(f).padStart(5), (mx / rm).toFixed(1).padStart(10), mxAt.padStart(10), (s / n / rm).toFixed(2).padStart(11), ' ', outs.join(''));
}
if (M) {
  // per arm: mean level, mean and largest frame-to-frame change of the window mean (as a fraction of the level)
  const row = (fn) => arms.map((arm) => fn(stat[arm]).toFixed(3).padStart(11)).join('');
  const lvl = (v) => v.reduce((p, c) => p + c, 0) / v.length, steps = (v) => v.slice(1).map((c, i) => Math.abs(c - v[i]) / lvl(v));
  console.log('level'.padEnd(41), row(lvl));
  console.log('mean step / level'.padEnd(41), row((v) => lvl(steps(v))));
  console.log('max step / level'.padEnd(41), row((v) => Math.max(...steps(v))));
}
