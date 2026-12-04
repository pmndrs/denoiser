// WGSL text identity of the generators between two src trees: node run.mjs <srcA> <srcB>
import { build } from 'file:///C:/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser/node_modules/rolldown/dist/index.mjs';
import { writeFileSync } from 'node:fs';
const [A, B] = process.argv.slice(2);
async function load(src, tag) {
  const entry = `C:/dev/sprint-work/d/textcheck/entry-${tag}.ts`;
  writeFileSync(entry, `export * from '${src}/shaders/svgf';\nexport * from '${src}/shaders/gradient';\nexport { withF16Rounding } from '${src}/f16';\n`);
  const out = `C:/dev/sprint-work/d/textcheck/out-${tag}.mjs`;
  await build({ input: entry, output: { file: out, format: 'esm' }, logLevel: 'silent' });
  return import('file:///' + out + '?' + Date.now());
}
const a = await load(A, 'a'), b = await load(B, 'b');
const K = [['diffuse'], ['specular'], ['diffuse', 'specular']];
let n = 0, bad = 0;
const cmp = (label, f) => { n++; const x = f(a), y = f(b); if (x !== y) { bad++; console.log('DIFF', label); } };
for (const k of K) {
  for (const writeHist of [false, true]) for (const last of [false, true]) for (const box of [true, false]) for (const tile of [0, 1, 2, 4])
    for (const yl of [false, true]) for (const yn of [false, true]) for (const yt of [false, true]) for (const sd of [false, true]) {
      if (tile && !box) continue;
      const v = { writeHist, last, box, ...(tile ? { tile } : {}), ...(yl ? { youngLum: k.map(() => true) } : {}), ...(yn ? { youngNormal: k.map(() => true) } : {}), ...(yt ? { youngTile: true } : {}), ...(sd ? { sharedDepth: true } : {}) };
      cmp(`atrous ${k} ${JSON.stringify(v)}`, (m) => m.atrousPass(k, v).code);
    }
  for (const vv of [{}, { tile: true }, { tile: true, youngFlag: k.map(() => true) }, { historyWeight: k.map(() => true) }])
    cmp(`variance ${k} ${JSON.stringify(vv)}`, (m) => m.variancePass(k, vv).code);
  cmp(`temporal ${k}`, (m) => m.temporalPass(k).code);
  cmp(`temporal soft ${k}`, (m) => m.temporalPass(k, { normalTest: 'soft', soft: { tol: 0.5, frames: k.map(() => 3) } }).code);
  cmp(`stabilize ${k}`, (m) => m.stabilizePass(k, { alpha: k.map(() => 0.1), clip: k.map(() => 1), maxHistory: k.map(() => 32) }).code);
  for (const gv of [undefined, { chroma: true, gain: k.map(() => 1) }, { gain: k.map(() => 2) }]) {
    cmp(`gcreate ${k} ${JSON.stringify(gv)}`, (m) => m.gradientCreatePassV2(k.length, false, gv).code);
    cmp(`gatrous ${k} ${JSON.stringify(gv)}`, (m) => m.gradientAtrousPassV2(k.length, gv).code);
    cmp(`glambda ${k} ${JSON.stringify(gv)}`, (m) => m.gradientLambdaPassV2(k.length, gv).code);
  }
}
console.log(`${n} generator outputs compared, ${bad} differ`);
