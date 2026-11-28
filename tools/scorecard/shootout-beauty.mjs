#!/usr/bin/env node
// Denoiser shoot-out: the beauty row (CPU only, no GPU).
//
// Remodulates the noisy input, the reference and each pairing's denoised outputs into one beauty image per frame,
//   beauty = diffuse * albedo + specular * f0 + emission
// and writes a derived capture `<work>/captures/<capture>-beauty` (signal `diffuse`, demodulation 'none') plus the
// matching outputs `<work>/outputs/<capture>-beauty/<name>/frame_N/diffuse.f32`, so the scorecard scores it as one more
// diffuse signal (FLIP, PSNR, calm, lag, bias on the final colour).
//
//   node tools/scorecard/shootout-beauty.mjs --capture C:/dev/pt-shootout/captures/pt-sponza-glossy-orbit \
//        --work C:/dev/sprint-work/bd/work --outputs <dir with outputs/<capture>/<folder>/> \
//        --pairs "svgf=svgf/svgf,asvgf=svgf-auto/svgf-auto,gi1+asvgf=gi1/svgf-auto,recurrent=recurrent-diffuse/recurrent-specular" [--frames N]
//
//   --pairs   name=diffuseFolder/specularFolder: folders under <outputs>/outputs/<capture>/ (a scorecard row's output folder,
//             e.g. `svgf`, `svgf-auto`, `recurrent-diffuse`, `gi1`, `ffx-reflections`, `accumulate-32`, `raw`)
//   raw       a folder named `raw` (or `-`) means the capture's own noisy buffer
//   a missing specular output on a scene whose specular is all zero counts as 0 (diffuse-only scenes)
//   --extra   more row names whose outputs you write yourself under <work>/outputs/<capture>-beauty/<name> (e.g. oidn2)
//   --outputs defaults to --work. Emission: the capture's `emission` buffer (3 ch) when present, else 0.
//
// Writes `<work>/beauty-scenes.json` and `<work>/beauty-rows.json`; then score without replaying (OIDN on the beauty
// is replayed first, see the shoot-out report):
//   node tools/scorecard/run.mjs --scenes-file <work>/beauty-scenes.json --rows-file <work>/beauty-rows.json --skip-replay \
//        --work <work> --out <dir> --keep
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { frameDir, readF32, readManifest, writeF32 } from '../rt-capture/lib/capture.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const capDir = path.resolve(opt('capture', ''));
const work = path.resolve(opt('work', ''));
const outputs = path.resolve(opt('outputs', work));
if (!existsSync(path.join(capDir, 'capture.json')) || !opt('work')) { console.error('usage: --capture <dir> --work <dir> [--outputs <dir>] --pairs name=d/s,... [--frames N]'); process.exit(2); }
const capName = path.basename(capDir);
const pairs = String(opt('pairs', 'svgf=svgf/svgf')).split(',').filter(Boolean).map((p) => {
  const [name, ds] = p.split('='); const [d, s] = (ds ?? '').split('/');
  if (!name || !d) throw new Error(`bad pair "${p}"`);
  return { name, d, s: s ?? '-' };
});
const man = readManifest(capDir);
const frames = Number(opt('frames', 0)) || man.frames.length;
const N = man.width * man.height;
const have = new Set(man.buffers.map((b) => b.name));
const beautyName = `${capName}-beauty`;
const beautyDir = path.join(work, 'captures', beautyName);
const outRoot = path.join(work, 'outputs', beautyName);
const srcOut = path.join(outputs, 'outputs', capName);

const GEOMETRY = ['depth', 'viewz', 'normal', 'roughness', 'motion', 'motion_z', 'albedo', 'f0', 'normal_geom'];
const keep = GEOMETRY.filter((b) => have.has(b));
const linkOrCopy = (a, b) => { try { linkSync(a, b); } catch { copyFileSync(a, b); } };
const rd = (dir, f, name) => readF32(path.join(dir, frameDir(f), `${name}.f32`));
const tryRd = (dir, f, name) => { try { return rd(dir, f, name); } catch { return null; } };

/** d * albedo + s * f0 + emission (f0 = 0 when the capture has none: then only the diffuse term) */
function compose(d, s, albedo, f0, em) {
  const o = new Float32Array(N * 3);
  for (let i = 0; i < N * 3; i++) o[i] = (d ? d[i] * albedo[i] : 0) + (s && f0 ? s[i] * f0[i] : 0) + (em ? em[i] : 0);
  return o;
}
const finite = (a) => { let bad = 0; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) bad++; return bad; };

mkdirSync(beautyDir, { recursive: true });
const stats = { nonFinite: 0, missing: new Set() };
for (let f = 0; f < frames; f++) {
  const fd = path.join(beautyDir, frameDir(f));
  mkdirSync(fd, { recursive: true });
  for (const b of keep) { const dst = path.join(fd, `${b}.f32`); if (!existsSync(dst)) linkOrCopy(path.join(capDir, frameDir(f), `${b}.f32`), dst); }
  const albedo = rd(capDir, f, 'albedo');
  const f0 = have.has('f0') ? rd(capDir, f, 'f0') : null;
  const em = have.has('emission') ? rd(capDir, f, 'emission') : null;
  const hasSpec = have.has('specular');
  writeF32(path.join(fd, 'diffuse.f32'), compose(rd(capDir, f, 'diffuse'), hasSpec ? rd(capDir, f, 'specular') : null, albedo, f0, em));
  writeF32(path.join(fd, 'diffuse_ref.f32'), compose(rd(capDir, f, 'diffuse_ref'), hasSpec ? rd(capDir, f, 'specular_ref') : null, albedo, f0, em));
  for (const p of pairs) {
    const get = (folder, sig, rawName) => {
      if (folder === '-' ) return null;
      if (folder === 'raw') return hasSig(sig) ? rd(capDir, f, rawName) : null;
      const a = tryRd(path.join(srcOut, folder), f, sig);
      if (!a) stats.missing.add(`${folder}/${sig}`);
      return a;
    };
    const hasSig = (sig) => have.has(sig);
    const d = get(p.d, 'diffuse', 'diffuse'), s = hasSpec ? get(p.s, 'specular', 'specular') : null;
    if (!d) continue;
    const o = compose(d, s, albedo, f0, em);
    stats.nonFinite += finite(o);
    writeF32(path.join(outRoot, p.name, frameDir(f), 'diffuse.f32'), o);
  }
}
// manifest: the capture's own, with the beauty as `diffuse` and the plain beauty-less buffers dropped
const bm = JSON.parse(JSON.stringify(man));
bm.scene = `${man.scene}-beauty`;
bm.generator = `${man.generator} + tools/scorecard/shootout-beauty.mjs`;
bm.frames = man.frames.slice(0, frames);
bm.demodulation = { ...(man.demodulation ?? {}), diffuse: 'none', specular: 'none' };
bm.buffers = man.buffers.filter((b) => keep.includes(b.name) || b.name === 'diffuse' || b.name === 'diffuse_ref');
bm.extra = { ...(man.extra ?? {}), beauty: 'diffuse * albedo + specular * f0 + emission', source: capName };
writeFileSync(path.join(beautyDir, 'capture.json'), JSON.stringify(bm));

const scenes = { rows: { raw: { kind: 'baseline', label: 'raw 1-ray input' } }, native: {}, cost: [], nativeCost: {},
  scenes: [{ id: beautyName, title: `${capName}: beauty (remodulated, incl. emission)`, capture: beautyName, capturesDir: path.join(work, 'captures').replace(/\\/g, '/'), tonemap: 'aces', native: null, signals: ['diffuse'], status: 'derived: diffuse * albedo + specular * f0 + emission', gates: [] }] };
const rows = Object.fromEntries([...pairs.map((p) => p.name), ...String(opt('extra', '')).split(',').filter(Boolean)].map((n) => [n, { kind: 'ours', label: n, denoiser: { diffuse: n } }]));   // --extra: folders you fill yourself (oidn2)
writeFileSync(path.join(work, 'beauty-scenes.json'), JSON.stringify(scenes, null, 1));
writeFileSync(path.join(work, 'beauty-rows.json'), JSON.stringify(rows, null, 1));
console.log(`beauty: ${frames} frames, ${pairs.length} pairings -> ${beautyDir}; non-finite ${stats.nonFinite}; missing outputs: ${[...stats.missing].join(', ') || 'none'}`);
