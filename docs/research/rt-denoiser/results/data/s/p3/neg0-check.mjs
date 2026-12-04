// Synthetic check of the -0.0 / NaN visibility hazard in the shadow temporal pass (phase 3 review fix 1, tracks/s.md
// "Phase 3 review fixes"). No GPU here: it writes the inputs and compares the replays' outputs.
//
//   node neg0-check.mjs make <work> <frames>    write <work>/captures/{neg0-g2,nan-g2}: the first <frames> frames of
//                                              golden-G2-occluder (read only) with every 0 visibility texel stored as
//                                              -0.0 (neg0-g2), or as NaN at 1 in 16 of them (nan-g2); everything else
//                                              copied as is. A correct denoiser treats both like the original capture.
//   node neg0-check.mjs cmp <work> <ctlCap>/<ctlOut> <cap>/<out> ...
//                                              per frame: pixels that differ from the control output, of those the
//                                              control has lit (> 0.5) but the run outputs as 0, NaN outputs, and how
//                                              many 8x8 tiles hold a difference; "identical" when the bytes match.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const SRC = 'C:/dev/nrd-reference/captures/golden-G2-occluder';
const [mode, work, ...rest] = process.argv.slice(2);

if (mode === 'make') {
  const frames = Number(rest[0] ?? 6);
  const meta = JSON.parse(readFileSync(path.join(SRC, 'capture.json'), 'utf8'));
  for (const [name, edit] of [
    ['neg0-g2', (u, _i) => (u === 0 ? 0x80000000 : u)],
    ['nan-g2', (u, i) => (u === 0 && i % 16 === 0 ? 0x7fc00000 : u)],
  ]) {
    const dst = path.join(work, 'captures', name);
    mkdirSync(dst, { recursive: true });
    writeFileSync(path.join(dst, 'capture.json'), JSON.stringify({ ...meta, scene: `${meta.scene} (${name}, synthetic)`, frames: meta.frames.slice(0, frames) }, null, 1));
    let changed = 0;
    for (let f = 0; f < frames; f++) {
      const fd = `frame_${String(f).padStart(4, '0')}`;
      mkdirSync(path.join(dst, fd), { recursive: true });
      for (const file of readdirSync(path.join(SRC, fd))) {
        if (file !== 'visibility.f32') { copyFileSync(path.join(SRC, fd, file), path.join(dst, fd, file)); continue; }
        const b = readFileSync(path.join(SRC, fd, file));
        const u = new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
        for (let i = 0; i < u.length; i++) { const v = edit(u[i], i); if (v !== u[i]) { u[i] = v; changed++; } }
        writeFileSync(path.join(dst, fd, file), Buffer.from(u.buffer));
      }
    }
    console.log(`${name}: ${frames} frames, ${changed} visibility texels rewritten`);
  }
} else if (mode === 'cmp') {
  const meta = JSON.parse(readFileSync(path.join(SRC, 'capture.json'), 'utf8'));
  const W = meta.width, H = meta.height;
  const [ctl, ...runs] = rest;
  const read = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  for (const run of runs) {
    const dir = path.join(work, 'outputs', run);
    const rows = [];
    for (const fd of readdirSync(dir).filter((d) => d.startsWith('frame_')).sort()) {
      const pa = path.join(work, 'outputs', ctl, fd, 'visibility.f32'), pb = path.join(dir, fd, 'visibility.f32');
      if (!existsSync(pa)) continue;
      const a = read(pa), b = read(pb);
      const ua = new Uint32Array(a.buffer), ub = new Uint32Array(b.buffer);
      let bits = 0, diff = 0, big = 0, litToBlack = 0, nan = 0;
      const tiles = new Set();
      for (let i = 0; i < W * H; i++) {
        if (Number.isNaN(b[i])) nan++;
        if (ua[i] === ub[i]) continue;
        bits++;
        if (a[i] === b[i]) continue;   // -0.0 vs +0.0: same value
        diff++;
        if (Math.abs(a[i] - b[i]) > 0.1) big++;
        if (a[i] > 0.5 && b[i] === 0) litToBlack++;
        tiles.add(((i / W / 8) | 0) * 1000 + (((i % W) / 8) | 0));
      }
      rows.push(bits === 0 ? `${fd} identical` : `${fd} ${bits} px differ in bits, ${diff} in value (${big} by > 0.1, ${litToBlack} lit -> 0, ${nan} NaN) in ${tiles.size} 8x8 tiles`);
    }
    console.log(`${run} vs ${ctl}:\n  ${rows.join('\n  ')}`);
  }
} else {
  console.log('usage: neg0-check.mjs make <work> <frames> | cmp <work> <ctlCap>/<ctlOut> <cap>/<out> ...');
  process.exit(1);
}
