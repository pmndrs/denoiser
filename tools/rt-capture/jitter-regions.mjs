import { readF32, readBuffer, readManifest, frameDir, isScored } from './lib/capture.mjs';
// Jitter bench: where in the picture does an arm flicker away from depth edges? Prints frame-to-frame change (% of the reference) per 40x40 cell.
//   node tools/rt-capture/jitter-regions.mjs <capture> <arm folder>[,<arm folder>...]   (RT_CAPTURES / RT_OUTPUTS: the two roots)
const cap = process.argv[2], C = `${process.env.RT_CAPTURES ?? 'C:/dev/pt-shootout/captures'}/${cap}`, O = `${process.env.RT_OUTPUTS ?? 'C:/dev/sprint-work/jb/outputs'}/${cap}`;
const m = readManifest(C), W = m.width, H = m.height, N = W * H, F = m.frames.length;
const arms = process.argv[3].split(',');
const lum = (a, i) => 0.2126 * a[3 * i] + 0.7152 * a[3 * i + 1] + 0.0722 * a[3 * i + 2];
// edge mask (any frame) so we look at region flicker only
const edge = new Uint8Array(N);
for (let f = 16; f < F; f += 4) { const vz = readBuffer(C, f, 'viewz'), d = readBuffer(C, f, 'depth'); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!isScored(d[i])) { edge[i] = 1; continue; } for (const q of [i - 1, i + 1, i - W, i + W]) if (Math.abs(vz[i] - vz[q]) > 0.05 * Math.abs(vz[i])) edge[i] = 1; } }
const ref = readBuffer(C, 20, 'diffuse_ref');
const res = {};
for (const arm of arms) {
  const fl = new Float32Array(N); let prev = null;
  for (let f = 16; f < F; f++) { const o = readF32(`${O}/${arm}/${frameDir(f)}/diffuse.f32`); const L = new Float32Array(N); for (let i = 0; i < N; i++) L[i] = lum(o, i); if (prev) for (let i = 0; i < N; i++) fl[i] += Math.abs(L[i] - prev[i]) / (F - 17); prev = L; }
  res[arm] = fl;
}
// 16x9 grid of 40x40 cells: relative flicker of non-edge pixels
const cell = (fl, cx, cy) => { let s = 0, r = 0, n = 0; for (let y = cy * 40; y < cy * 40 + 40; y++) for (let x = cx * 40; x < cx * 40 + 40; x++) { const i = y * W + x; if (edge[i]) continue; s += fl[i]; r += lum(ref, i); n++; } return n > 200 ? s / r : NaN; };
for (const arm of arms) { console.log(arm); for (let cy = 0; cy < 9; cy++) console.log([...Array(16)].map((_, cx) => { const v = cell(res[arm], cx, cy); return Number.isFinite(v) ? (100 * v).toFixed(1).padStart(5) : '    .'; }).join('')); }
