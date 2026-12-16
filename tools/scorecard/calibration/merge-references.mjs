#!/usr/bin/env node
// A copy of a kept capture with only its references replaced by better ones, rendered later in batches
// (driver.mjs capture --start --frames --referenceSpp). Everything the denoisers read stays the kept capture's, so replays and
// native outputs of it can be scored against the new references. A frame is taken only if the batch rendered the same inputs: byte
// for byte, but for at most MAX_PX pixels per file (a ray at a triangle's edge can land on either side from run to run).
// Specular is left alone, inputs and reference (its tracer changed since).
//
//   node tools/scorecard/calibration/merge-references.mjs --from <kept capture> --out <new capture dir> <batch dir> [<batch dir> ...]
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1]; };
const from = opt('from'), out = opt('out'), batches = args.filter((a, i) => !a.startsWith('--') && !['--from', '--out'].includes(args[i - 1]));
if (!from || !out || !batches.length) { console.error('usage: merge-references.mjs --from <capture> --out <dir> <batch dir> [...]'); process.exit(2); }
if (existsSync(out)) { console.error(`${out} exists already`); process.exit(2); }
const REFS = ['diffuse_ref.f32', 'visibility_ref.f32', 'ao_ref.f32'];
const MAX_PX = 4;
const SAME = ['depth.f32', 'viewz.f32', 'normal.f32', 'roughness.f32', 'albedo.f32', 'diffuse.f32', 'diffuse_hitt.f32', 'visibility.f32', 'occluder_dist.f32'];
const json = (f) => JSON.parse(readFileSync(f, 'utf8')), fdir = (i) => `frame_${String(i).padStart(4, '0')}`;
const man = json(path.join(from, 'capture.json')), frames = readdirSync(from).filter((d) => /^frame_\d+$/.test(d)).sort();

// batch folders end in -<start>: their frame k is the kept capture's frame start + k
const src = new Map(), spp = new Set();
for (const b of batches) {
  const start = Number(/-(\d+)$/.exec(path.basename(b))?.[1]);
  if (!Number.isInteger(start)) { console.error(`${b}: no start frame in the name`); process.exit(2); }
  spp.add(json(path.join(b, 'capture.json')).golden?.references?.diffuse ?? '?');
  for (const d of readdirSync(b).filter((x) => /^frame_\d+$/.test(x))) src.set(fdir(start + Number(d.slice(6))), path.join(b, d));
}
const missing = frames.filter((f) => !src.has(f));
if (missing.length) { console.error(`no new references for ${missing.length} of ${frames.length} frames: ${missing.join(' ')}`); process.exit(1); }
if (spp.size > 1) { console.error(`batches with different references: ${[...spp].join(' | ')}`); process.exit(1); }
/** pixels of two raw f32 files that differ */
const differing = (a, b) => {
  if (a.length !== b.length) return Infinity;
  const bytes = a.length / (man.width * man.height); let n = 0;
  for (let o = 0; o < a.length; o += bytes) if (a.compare(b, o, o + bytes, o, o + bytes)) n++;
  return n;
};
let compared = 0, offFiles = 0, offPx = 0;
for (const f of frames) for (const n of SAME) {
  const a = path.join(from, f, n), b = path.join(src.get(f), n);
  if (!existsSync(a)) continue;
  const A = readFileSync(a), B = existsSync(b) ? readFileSync(b) : Buffer.alloc(0), px = A.equals(B) ? 0 : differing(A, B);
  if (px > MAX_PX) { console.error(`${f}/${n}: ${px} pixels differ from the kept capture: nothing written`); process.exit(1); }
  if (px) { offFiles++; offPx += px; }
  compared++;
}
let replaced = 0;
for (const f of frames) {
  mkdirSync(path.join(out, f), { recursive: true });
  for (const n of readdirSync(path.join(from, f))) {
    const fresh = REFS.includes(n) && existsSync(path.join(src.get(f), n));
    copyFileSync(path.join(fresh ? src.get(f) : path.join(from, f), n), path.join(out, f, n)); replaced += fresh;
  }
}
man.referencesReplaced = { files: REFS, with: [...spp][0], batches: batches.map((b) => path.basename(b)), date: new Date().toISOString() };
writeFileSync(path.join(out, 'capture.json'), JSON.stringify(man, null, 1));
console.log(`${out}: ${frames.length} frames, ${compared} input files match (${offPx} pixels differ in ${offFiles} of them), ${replaced} reference files replaced (${[...spp][0]})`);
