#!/usr/bin/env node
// Denoiser shoot-out: replay one capture through every row of shootout-rows.json and keep the GPU times.
//
// run.mjs replays and scores in one go but throws the per-replay GPU time away. This does the replay half only (what
// `run.mjs --replay-only` does), prints and saves `medianGpuTotalMs` / `medianWallMs` of every replay, and leaves the outputs
// where `run.mjs --skip-replay --keep --work <same dir>` finds them. Hold the GPU lock around it (rule 2):
//
//   tools/gpu-lock.sh "BD replay <capture>" timeout 600 node tools/scorecard/shootout-replay.mjs \
//        --captures C:/dev/pt-shootout/captures --capture pt-sponza-glossy-orbit --work C:/dev/sprint-work/bd/work \
//        [--signals diffuse,specular] [--rows svgf,asvgf,...] [--frames N] [--rows-file tools/scorecard/shootout-rows.json]
//   node tools/scorecard/run.mjs --scenes-file tools/scorecard/shootout-scenes.json --rows-file tools/scorecard/shootout-rows.json \
//        --scenes <scene id> --captures C:/dev/pt-shootout/captures --work C:/dev/sprint-work/bd/work --out <dir> --skip-replay --keep
//
// Extra replays that are not rows (e.g. OIDN): `--query "denoiser=oidn-default&oidn.aux=albedo&output=oidn2&signals=diffuse"` (repeatable).
// GPU times: `<work>/gpu-ms-<capture>.json` = { <output folder>: { gpuMs, wallMs, signals } }.
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest } from '../rt-capture/lib/capture.mjs';
import { replayQueries, startServer } from './lib/replay.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const optAll = (k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : []));
const capName = opt('capture');
const capRoot = path.resolve(opt('captures', 'C:/dev/nrd-reference/captures'));
const work = path.resolve(opt('work', ''));
if (!capName || !opt('work')) { console.error('usage: --captures <dir> --capture <name> --work <dir> [--signals a,b] [--rows a,b] [--frames N] [--rows-file f] [--query q]...'); process.exit(2); }
const frames = Number(opt('frames', 0)) || 0;
const rows = JSON.parse(readFileSync(path.resolve(opt('rows-file', path.join(HERE, 'shootout-rows.json'))), 'utf8'));
const pick = opt('rows') ? new Set(opt('rows').split(',')) : null;
const man = readManifest(path.join(capRoot, capName));
const sigs = (opt('signals') ? opt('signals').split(',') : ['diffuse', 'specular']).filter((s) => man.buffers.some((b) => b.name === s));

mkdirSync(path.join(work, 'captures'), { recursive: true });
mkdirSync(path.join(work, 'outputs'), { recursive: true });
const dst = path.join(work, 'captures', capName);
if (!existsSync(dst)) symlinkSync(path.join(capRoot, capName), dst, process.platform === 'win32' ? 'junction' : 'dir');

// one query per output folder, as run.mjs builds them (folder = id, or `<row>--<id>` with settings)
const needs = new Map();
for (const [rowKey, row] of Object.entries(rows)) {
  if (pick && !pick.has(rowKey)) continue;
  for (const s of sigs) {
    const raw = row.denoiser?.[s]; if (!raw) continue;
    const [id, ...rest] = String(raw).split('?'); const settings = rest.join('?');
    const folder = settings ? `${rowKey}--${id}` : id;
    if (!needs.has(folder)) needs.set(folder, { id, settings, folder, signals: new Set() });
    needs.get(folder).signals.add(s);
  }
}
const frameQ = frames ? `&frames=${frames}` : '';
const queries = [...needs.values()].map((d) => ({ folder: d.folder, signals: [...d.signals], q: `mode=replay&capture=${capName}&denoiser=${d.id}&signals=${[...d.signals].join(',')}&output=${d.folder}${frameQ}${d.settings ? `&${d.settings}` : ''}` }));
for (const q of optAll('query')) queries.push({ folder: (/output=([^&]+)/.exec(q) ?? [])[1] ?? q, signals: [], q: `mode=replay&capture=${capName}&${q}${frameQ}` });

const BASE = `http://127.0.0.1:${opt('port', '5303')}/`;
const log = (...a) => console.log(...a);
process.env.RT_CAPTURE_DIR = work;
const server = await startServer(BASE, log);
const t0 = Date.now();
let results;
try { results = replayQueries(queries.map((x) => x.q), { base: BASE, captureDir: work, log }); } finally { await server.stop(); }
const gpu = {};
queries.forEach((x, i) => {
  const r = results[i];
  gpu[x.folder] = r ? { gpuMs: r.medianGpuTotalMs ?? null, wallMs: r.medianWallMs ?? null, signals: x.signals, frames: r.frames } : { failed: true, signals: x.signals };
  log(`${x.folder.padEnd(28)} ${r ? `gpu ${r.medianGpuTotalMs?.toFixed?.(3) ?? 'n/a'} ms, wall ${r.medianWallMs?.toFixed?.(1)} ms` : 'FAILED'}`);
});
writeFileSync(path.join(work, `gpu-ms-${capName}.json`), JSON.stringify(gpu, null, 1));
log(`replays took ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${path.join(work, `gpu-ms-${capName}.json`)}`);
process.exit(Object.values(gpu).some((g) => g.failed) ? 1 : 0);
