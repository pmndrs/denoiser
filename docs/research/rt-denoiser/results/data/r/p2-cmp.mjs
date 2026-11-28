// Track R phase 2: byte compare of two replay output folders (every file below them, run.json and timings.csv excluded), and, with
// --ref, the error of each folder's specular output against the capture's specular_ref on a roughness mask.
//   node p2-cmp.mjs <capture> <outA> <outB>                          (RT_CAPTURE_DIR default C:/dev/sprint-work/r)
//   node p2-cmp.mjs <capture> <outA> <outB> --ref --rmax 0.0316      (RMSE vs ref per frame on pixels with roughness < rmax)
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.RT_CAPTURE_DIR ?? 'C:/dev/sprint-work/r';
const [cap, a, b] = process.argv.slice(2);
const args = process.argv.slice(2);
const rmax = Number(args[args.indexOf('--rmax') + 1] ?? 0.0316);
const dirA = path.join(ROOT, 'outputs', cap, a), dirB = path.join(ROOT, 'outputs', cap, b);
const walk = (d, p = '') => fs.readdirSync(path.join(d, p), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(d, path.join(p, e.name)) : e.name === 'run.json' || e.name === 'timings.csv' ? [] : [path.join(p, e.name)]));
const files = walk(dirA);
let same = 0, differ = 0, missing = 0;
for (const f of files) {
  const fb = path.join(dirB, f);
  if (!fs.existsSync(fb)) { missing++; continue; }
  if (Buffer.compare(fs.readFileSync(path.join(dirA, f)), fs.readFileSync(fb)) === 0) same++; else differ++;
}
console.log(`${cap}: ${a} vs ${b}: ${files.length} files, ${same} identical, ${differ} differ, ${missing} missing in ${b}`);

if (args.includes('--ref')) {
  const f32 = (p) => { const x = fs.readFileSync(p); return new Float32Array(x.buffer, x.byteOffset, x.length / 4); };
  const capDir = path.join(ROOT, 'captures', cap);
  const frames = fs.readdirSync(capDir).filter((n) => n.startsWith('frame_')).sort();
  for (const out of [a, b]) {
    const row = [];
    for (const fr of frames) {
      const o = path.join(ROOT, 'outputs', cap, out, fr, 'specular.f32');
      if (!fs.existsSync(o)) continue;
      const y = f32(o), ref = f32(path.join(capDir, fr, 'specular_ref.f32')), r = f32(path.join(capDir, fr, 'roughness.f32'));
      const z = f32(path.join(capDir, fr, 'viewz.f32'));
      const ch = y.length / r.length, rc = ref.length / r.length;
      let s = 0, n = 0;
      for (let i = 0; i < r.length; i++) {
        if (!(r[i] < rmax) || !(Math.abs(z[i]) > 0 && Math.abs(z[i]) < 1e6)) continue;
        for (let c = 0; c < 3; c++) { const t = ref[i * rc + c]; const d = y[i * ch + c] / (1 + y[i * ch + c]) - t / (1 + t); s += d * d; }
        n += 3;
      }
      row.push(n ? Math.sqrt(s / n) : NaN);
    }
    console.log(`  ${out}: RMSE (Reinhard) vs specular_ref on roughness < ${rmax}, per frame: ${row.map((v) => v.toFixed(4)).join(' ')}`);
  }
}
