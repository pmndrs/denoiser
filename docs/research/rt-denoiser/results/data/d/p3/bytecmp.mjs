// (P3-DR copy of ../p2/bytecmp.mjs; root from $BC_OUT) usage: node bytecmp.mjs <armA> <armB>  -> compares outputs/<cap>/<tag>-<armA> vs <tag>-<armB> for every tag found
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
const [A, B] = process.argv.slice(2);
const root = process.env.BC_OUT ?? 'C:/dev/sprint-work/p3-dr/bc/outputs';
let files = 0, diff = 0, missing = 0;
for (const cap of readdirSync(root)) {
  for (const dir of readdirSync(path.join(root, cap))) {
    if (!dir.endsWith('-' + A)) continue;
    const tag = dir.slice(0, -A.length - 1);
    const other = path.join(root, cap, `${tag}-${B}`);
    if (!existsSync(other)) { console.log(`missing ${cap}/${tag}-${B}`); missing++; continue; }
    let d = 0, n = 0, maxAbs = 0;
    for (const fr of readdirSync(path.join(root, cap, dir)).filter((f) => f.startsWith('frame_'))) {
      for (const f of readdirSync(path.join(root, cap, dir, fr))) {
        const a = readFileSync(path.join(root, cap, dir, fr, f));
        const pb = path.join(other, fr, f);
        if (!existsSync(pb)) { missing++; continue; }
        const b = readFileSync(pb);
        n++;
        if (!a.equals(b)) {
          d++;
          const fa = new Float32Array(a.buffer, a.byteOffset, a.length / 4), fb = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
          for (let i = 0; i < fa.length; i++) maxAbs = Math.max(maxAbs, Math.abs(fa[i] - fb[i]));
        }
      }
    }
    files += n; diff += d;
    console.log(`${cap}/${tag}: ${n} files, ${d} differ${d ? `, max |d| ${maxAbs}` : ''}`);
  }
}
console.log(`TOTAL ${files} files, ${diff} differ, ${missing} missing`);
process.exit(diff || missing ? 1 : 0);
