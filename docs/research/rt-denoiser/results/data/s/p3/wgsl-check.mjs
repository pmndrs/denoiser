// Byte check of the shadow WGSL texts (no GPU), phase 3 prune: base shaders/shadow.ts vs the working tree's, both
// against the base shaders/common.ts. Covers every variant that still exists after the prune (the removed phase-1
// experiments historyNoise / antiLagNoise and the debug stabilize pass are not generated any more). Exit 1 if any differ.
//   node wgsl-check.mjs <base src dir> <new src dir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [baseDir, newDir] = process.argv.slice(2);
const T = 'C:/dev/sprint-work/s3/wgsl-tmp';
async function load(tag, dir) {
  const d = path.join(T, tag);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, 'common.ts'), readFileSync(path.join(baseDir, 'shaders/common.ts'), 'utf8'));
  writeFileSync(path.join(d, 'shadow.ts'), readFileSync(path.join(dir, 'shaders/shadow.ts'), 'utf8').replace("from './common'", "from './common.ts'"));
  return import(pathToFileURL(path.join(d, 'shadow.ts')).href + `?${tag}`);
}
const a = await load('base', baseDir), b = await load('new', newDir);
const texts = (m) => {
  const out = {};
  const tv = [{}, { horizonSnap: true }, { horizonSnap: true, lightMotion: true }, { horizonSnap: true, fast: true },
    { horizonSnap: true, significance: 3 }, { horizonSnap: true, significance: 3, fast: true }, { significance: 1 }];
  for (const depth of [true, false]) for (const young of [false, true]) for (const withE of [false, true]) for (const cg of [false, true])
    for (const tr of [undefined, { packed: false }, { packed: true }, { packed: false, compose: true }]) for (const st of [false, true]) for (const eb of [false, true])
      for (const [nc, rel] of [[0, false], [0.95, true]]) tv.forEach((v, i) => {
        out[`T d${+depth} y${+young} e${+withE} cg${+cg} tr${JSON.stringify(tr)} st${+st} eb${+eb} nc${nc} rel${+rel} tv${i}`] =
          m.shadowTemporalWgsl(depth, young, 2, withE, cg, tr, st, eb, nc, rel, v);
      });
  for (const pass of [0, 1]) for (const nw of [false, true]) for (const withE of [false, true]) for (const tr of [undefined, { packed: false }, { packed: true }])
    for (const tt of [false, true]) for (const sv of [{}, { noiseCap: true }, { backface: true, terminatorAnalytic: true, floorE: true }])
      out[`S ${pass} ${+nw} ${+withE} ${JSON.stringify(tr)} ${+tt} ${JSON.stringify(sv)}`] = m.shadowSpatialWgsl(pass, nw, withE, tr, tt, sv);
  out.stab = m.SHADOW_STABILIZE_WGSL;
  out.stabBox1 = m.shadowStabilizeWgsl({ boxSigma: 1 });
  out.stabBox0 = m.shadowStabilizeWgsl({});
  out.tiles = m.SHADOW_TILES_WGSL; out.tilesTr = m.shadowTilesWgsl(true);
  for (const tr of [{ packed: false }, { packed: true }, { packed: false, compose: true }]) for (const tt of [false, true]) out[`stabTr ${JSON.stringify(tr)} ${tt}`] = m.shadowStabilizeTrWgsl(tr, tt);
  return out;
};
const A = texts(a), B = texts(b);
let bad = 0;
for (const k of Object.keys(A)) if (A[k] !== B[k]) { bad++; if (bad < 10) console.log('DIFF', k); }
console.log(`${Object.keys(A).length} WGSL texts compared, ${bad} differ`);
process.exit(bad ? 1 : 0);
