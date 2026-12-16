#!/usr/bin/env node
// Scorecard runner: replays the registry denoisers over each scene's capture, scores the five numbers
// (calm, detail, lag, bias, cost), imports native NRD rows, and writes the dashboard.
//
//   node tools/scorecard/run.mjs                         # every scene in scenes.json; cost reused from latest.json
//   node tools/scorecard/run.mjs --scenes G2-knot-static,corner-pan
//   node tools/scorecard/run.mjs --cost                  # also (re-)measure cost at 1080p (GPU lock + idle GPU, rule 11)
//   node tools/scorecard/run.mjs --cost-only             # only the cost; scenes and gates are taken from latest.json
//   node tools/scorecard/run.mjs --replay-only           # only the replays (run it under tools/gpu-lock.sh with SCORECARD_LOCK_HELD=1)
//   node tools/scorecard/run.mjs --skip-replay           # score existing outputs in the work dir (CPU only, no lock)
//   node tools/scorecard/run.mjs --keep                  # keep the raw outputs (default: deleted after scoring)
//   node tools/scorecard/run.mjs --report-only           # rebuild latest.md / index.html from latest.json
//   node tools/scorecard/run.mjs --fast                  # one capture per golden scene (scenes.json "fast": true), rows raw / ours / pkg / ffx + native
//   node tools/scorecard/run.mjs --fast --variant "name:key=val&key2=val"   # score "ours + these settings" beside ours (repeatable)
//   node tools/scorecard/run.mjs --fast --rows raw,ours --rows-file my-rows.json   # pick rows; add your own (see README)
//
// Options: --captures <dir> (default $SCORECARD_CAPTURES, else $RT_CAPTURE_DIR/captures, else C:/dev/nrd-reference/captures on Windows,
//   or ~/Developer/rt-captures/captures on the Mac; read only), --frames N (score only the first N frames; --fast keeps all of them
//   unless SCORECARD_FAST_FRAMES / --frames says otherwise), --tag <name> (names the work dir and the default output dir of variant runs),
//   --work <dir> (raw outputs, outside git; default ../scorecard-work-<worktree>), --port 5302, --out <dir>,
//   --scenes-file <json> (default scenes.json next to this file), --settle 8, --flip-every 4.
// Env: RT_GPU_LOCK (rule 11), RT_NATIVE_OUTPUTS (native output f32 root laid out outputs/<capture>/<row>/...).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest } from '../rt-capture/lib/capture.mjs';
import { captureInfo, hasSignal, noisySource, outputSource, scoreSignal } from './lib/metrics.mjs';
import { loadNative, loadNativeCost } from './lib/native.mjs';
import { measureCost } from './lib/cost.mjs';
import { replayQueries, startServer } from './lib/replay.mjs';
import { acquireGpu, waitForQuietGpu } from './lib/gpu-lock.mjs';
import { probeAdapter } from './lib/adapter.mjs';
import { cropStrip } from './lib/crops.mjs';
import { readBuffer } from '../rt-capture/lib/capture.mjs';
import { evaluateGates, writeReports } from './lib/report.mjs';
import { applyCommonBar, applyVisibleBar } from './lib/lag.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const optAll = (k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : []));
const flag = (k) => args.includes(`--${k}`);
const log = (...a) => console.log(...a);

const COMMITTED_OUT = path.join(REPO, 'docs', 'research', 'rt-denoiser', 'scorecard');
const VARIANTS = optAll('variant');
const TAG = String(opt('tag', VARIANTS.length || opt('rows-file') ? 'variant' : 'run')).replace(/[^A-Za-z0-9_.-]/g, '_');
// a run with its own rows never overwrites the committed scorecard (other agents share the checkout): it goes to the work dir
const customRows = VARIANTS.length > 0 || !!opt('rows-file') || !!opt('rows');
const WORK = path.resolve(opt('work', path.join(REPO, '..', `scorecard-work-${path.basename(REPO).replace(/^Denoiser-?/, '') || 'main'}`, `${TAG}-${process.pid}`)));
const OUT = path.resolve(opt('out', customRows ? path.join(WORK, 'scorecard') : COMMITTED_OUT));
const defaultCaptures = () => {
  if (process.env.SCORECARD_CAPTURES) return process.env.SCORECARD_CAPTURES;
  const rt = process.env.RT_CAPTURE_DIR;
  const has = (d) => d && existsSync(d) && readdirSync(d).some((n) => existsSync(path.join(d, n, 'capture.json')));
  if (rt && has(path.join(rt, 'captures'))) return path.join(rt, 'captures');
  if (has(rt)) return rt;
  return process.platform === 'win32' ? 'C:/dev/nrd-reference/captures' : process.platform === 'darwin' ? '/Users/dex/Developer/rt-captures/captures' : path.join(os.homedir(), 'rt-captures', 'captures');
};
const SRC_CAPTURES = path.resolve(opt('captures', defaultCaptures()));
const FAST = flag('fast');
// --fast scores the first 48 of the 64 frames (still covers G4's light switch at frame 32 plus its settling window); --frames 0 = all
const FRAMES = Number(opt('frames', FAST ? process.env.SCORECARD_FAST_FRAMES ?? 48 : 0)) || 0;
const limitFrames = (m) => { if (FRAMES > 0 && m.frames.length > FRAMES) m.frames = m.frames.slice(0, FRAMES); return m; };
const readMan = (dir) => limitFrames(readManifest(dir));
// native outputs (f32): on the Windows machine they sit next to the captures (C:/dev/nrd-reference/outputs/<capture>/nrd-*)
if (!process.env.RT_NATIVE_OUTPUTS && process.platform === 'win32' && existsSync('C:/dev/nrd-reference/outputs')) process.env.RT_NATIVE_OUTPUTS = 'C:/dev/nrd-reference';
const PORT = opt('port', '5302');
const BASE = `http://127.0.0.1:${PORT}/`;
const SETTLE = Number(opt('settle', 8)), FLIP_EVERY = Number(opt('flip-every', 4));
const cfg = JSON.parse(readFileSync(path.resolve(opt('scenes-file', path.join(HERE, 'scenes.json'))), 'utf8'));
// ---- rows: scenes.json rows + --rows-file + --variant, then --rows picks (--fast: raw, ours, pkg, ffx and every variant)
const parseSpec = (spec) => { const [id, ...rest] = String(spec).split('?'); return { id, settings: rest.join('?') }; };
if (opt('rows-file')) Object.assign(cfg.rows, JSON.parse(readFileSync(path.resolve(opt('rows-file')), 'utf8')));
const addedRows = new Set(Object.keys(opt('rows-file') ? JSON.parse(readFileSync(path.resolve(opt('rows-file')), 'utf8')) : {}));
for (const v of VARIANTS) {
  const [name, ...rest] = v.split(':'), settings = rest.join(':');
  if (!name || !settings) { console.error(`--variant wants "name:key=val&key2=val", got "${v}"`); process.exit(2); }
  cfg.rows[`ours+${name}`] = { kind: 'ours', label: `ours + ${name}`, base: 'ours', settings, denoiser: cfg.rows.ours.denoiser };
  addedRows.add(`ours+${name}`);
}
const rowFilter = opt('rows') ? new Set(['raw', ...opt('rows').split(',').filter(Boolean)]) : FAST ? new Set(['raw', 'ours', 'pkg', 'ffx', ...addedRows]) : null;
for (const k of Object.keys(cfg.rows)) if (rowFilter && !rowFilter.has(k)) delete cfg.rows[k];
for (const [k, r] of Object.entries(cfg.rows)) if (k !== 'raw' && !r.denoiser) { console.error(`row ${k} has no "denoiser" map`); process.exit(2); }
/** { id, settings, folder } for a row's denoiser on a signal; folder = where its outputs land under outputs/<capture>/ */
const rowSpec = (rowId, signal) => {
  const row = cfg.rows[rowId], raw = row?.denoiser?.[signal];
  if (!raw) return null;
  const p = parseSpec(raw), settings = [p.settings, row.settings].filter(Boolean).join('&');
  return { id: p.id, settings, folder: settings ? `${rowId.replace(/[^A-Za-z0-9_.-]/g, '_')}--${p.id}` : p.id };
};
const wanted = flag('cost-only') ? [] : opt('scenes') ? opt('scenes').split(',') : FAST ? cfg.scenes.filter((s) => s.fast).map((s) => s.id) : null;
const scenes = cfg.scenes.filter((s) => (!wanted || wanted.includes(s.id)) && !(s.optional && !existsSync(path.join(s.capturesDir ?? SRC_CAPTURES, s.capture, 'capture.json')) && (log(`skipping ${s.id}: capture not complete yet`), true)));
const committed = OUT !== COMMITTED_OUT && existsSync(path.join(COMMITTED_OUT, 'latest.json')) ? JSON.parse(readFileSync(path.join(COMMITTED_OUT, 'latest.json'), 'utf8')) : null;   // variant runs reuse its cost
const prev = existsSync(path.join(OUT, 'latest.json')) ? JSON.parse(readFileSync(path.join(OUT, 'latest.json'), 'utf8')) : null;

if (flag('report-only')) {
  if (!prev) { console.error('no latest.json to build from'); process.exit(1); }
  // lag and gates are rebuilt from what the JSON holds (the per-frame error series), so a change to either needs no replay
  for (const sc of prev.scenes) {
    for (const sig of Object.values(sc.signals)) { applyCommonBar(sig.rows, sc.events, sc.frames); applyVisibleBar(sig.rows, sc.events, sc.frames); }
    const def = cfg.scenes.find((x) => x.id === sc.id);
    if (def) sc.gates = evaluateGates(def.gates ?? [], sc, prev);
  }
  writeReports(OUT, prev);
  log(`rebuilt ${OUT}/latest.md and index.html`);
  process.exit(0);
}

// ---- work dir: captures/ (symlinks to the read-only source) + outputs/
mkdirSync(path.join(WORK, 'captures'), { recursive: true });
mkdirSync(path.join(WORK, 'outputs'), { recursive: true });
for (const s of scenes) {
  const dst = path.join(WORK, 'captures', s.capture);
  const srcDir = path.join(s.capturesDir ?? SRC_CAPTURES, s.capture);
  if (!existsSync(dst)) {
    if (!existsSync(path.join(srcDir, 'capture.json'))) { console.error(`capture ${s.capture} (scene ${s.id}) not found under ${srcDir}`); process.exit(2); }
    symlinkSync(srcDir, dst, process.platform === 'win32' ? 'junction' : 'dir');   // a junction needs no admin rights on Windows
  }
}
process.env.RT_CAPTURE_DIR = WORK;

const sh = (c) => { try { return execSync(c, { cwd: REPO, encoding: 'utf8' }).trim(); } catch { return null; } };
const t0 = Date.now();
/** delete this run's work dir; capture links are removed as links, never followed */
function cleanWork() {
  try {
    const cdir = path.join(WORK, 'captures');
    for (const n of existsSync(cdir) ? readdirSync(cdir) : []) { try { unlinkSync(path.join(cdir, n)); } catch { try { rmdirSync(path.join(cdir, n)); } catch { /* leave it */ } } }
    if (!readdirSync(cdir).length) rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    else log(`work dir ${WORK} kept: a capture link would not unlink`);
  } catch (e) { log(`work dir cleanup: ${e.message}`); }
}
const results = { generated: new Date().toISOString(), repoCommit: sh('git rev-parse --short HEAD'), packageCommit: sh('git log -1 --format=%h -- packages/denoiser-realtime/src packages/denoiser-ffx/src'),
  params: { settle: SETTLE, flipEvery: FLIP_EVERY, captures: SRC_CAPTURES, command: args.join(' ') }, gpu: null, cost: prev?.cost ?? committed?.cost ?? null, scenes: [] };
results.gpu = null;
const gpuSeen = new Set();
if (FAST || FRAMES) results.params.fast = FAST;
if (FRAMES) results.params.frames = FRAMES;

try {
  // ---- scoring (CPU, no lock): every (scene, signal) is an independent job, run in worker threads
  const jobs = [], launched = new Set();
  const makeJobs = (s) => {
    const capDir = path.join(WORK, 'captures', s.capture);
    const m = readMan(capDir), info = captureInfo(m), framesTotal = readManifest(capDir).frames.length;
    const outRoot = path.join(WORK, 'outputs', s.capture);
    const nativeOut = process.env.RT_NATIVE_OUTPUTS ? path.join(process.env.RT_NATIVE_OUTPUTS, 'outputs', s.capture) : null;
    const scene = { id: s.id, golden: s.golden, title: s.title, status: s.status + (m.frames.length < framesTotal ? ` [first ${m.frames.length} of ${framesTotal} frames]` : ''), capture: s.capture, width: m.width, height: m.height, frames: m.frames.length,
      referenceSpp: m.referenceSpp, events: info.events, staticCamera: info.staticCamera, signals: {}, gates: [], crops: [] };
    results.scenes.push(scene);
    const out = [];
    for (const signal of s.signals) {
      if (!hasSignal(m, signal)) { log(`[${s.id}] capture has no ${signal}: skipped`); continue; }
      const defs = [{ id: 'raw', rowKey: 'raw' }];
      for (const rowKey of Object.keys(cfg.rows)) { const d = rowSpec(rowKey, signal); if (d && rowKey !== 'raw') defs.push({ id: d.folder, rowKey, spec: d }); }
      const nativeScored = (nativeOut ? cfg.native[signal] ?? [] : []).filter((nid) => existsSync(path.join(nativeOut, nid)));
      const specs = [...defs.map((d) => (d.rowKey === 'raw' ? { kind: 'raw', id: 'raw' } : { kind: 'out', root: outRoot, id: d.id })), ...nativeScored.map((nid) => ({ kind: 'out', root: nativeOut, id: nid, native: true }))];
      out.push({ s, scene, signal, defs, nativeScored, info, m, outRoot, specs, data: { capDir, frames: FRAMES, signal, sceneId: s.id, outDir: OUT, settle: SETTLE, flipEvery: FLIP_EVERY, tonemap: s.tonemap, sources: specs, panelLabels: defs.map((d) => (d.rowKey === 'raw' ? 'raw' : d.rowKey)).concat(nativeScored) } });
    }
    return out;
  };
  const scoreJob = (job) => new Promise((resolve, reject) => {
    const t1 = Date.now();
    const w = new Worker(new URL('./lib/score-worker.mjs', import.meta.url), { workerData: job.data });
    w.once('message', (r) => { log(`[${job.s.id}] ${job.signal} scored in ${((Date.now() - t1) / 1000).toFixed(0)} s (${job.specs.map((x) => x.id).join(', ')})`); resolve(r); });
    w.once('error', reject);
    w.once('exit', (c) => { if (c) reject(new Error(`score worker exited with ${c}`)); });
  });
  const POOL = Number(opt('jobs', Math.max(1, Math.min(8, os.cpus().length - 2))));
  let running = 0; const waiting = [];
  /** start scoring a scene's jobs now (while the next scene replays); at most POOL at once */
  const launch = (s) => {
    if (launched.has(s.id)) return; launched.add(s.id);
    for (const job of makeJobs(s)) {
      jobs.push(job);
      job.done = new Promise((resolve, reject) => {
        const go = () => { running++; scoreJob(job).then(resolve, reject).finally(() => { running--; waiting.shift()?.(); }); };
        if (running < POOL) go(); else waiting.push(go);
      });
      job.done.catch(() => {});   // reported where it is awaited
    }
  };
  mkdirSync(path.join(OUT, 'crops'), { recursive: true });
  // ---- replays: all of them under one GPU lock (a few minutes of short jobs, rule 11), released before scoring
  if (!flag('skip-replay')) {
    const batches = scenes.map((s) => {
      const needs = new Map(); // output folder -> { id, settings, signals }
      for (const signal of s.signals) for (const rowId of Object.keys(cfg.rows)) {
        const d = rowSpec(rowId, signal); if (!d) continue;
        if (!needs.has(d.folder)) needs.set(d.folder, { ...d, signals: new Set() });
        needs.get(d.folder).signals.add(signal);
      }
      const man = readMan(path.join(WORK, 'captures', s.capture));
      return { s, queries: [...needs.values()].map((d) => `mode=replay&capture=${s.capture}&denoiser=${d.id}&signals=${[...d.signals].filter((x) => hasSignal(man, x)).join(',')}&output=${d.folder}${FRAMES ? `&frames=${FRAMES}` : ''}${d.settings ? `&${d.settings}` : ''}`) };
    });
    const release = await acquireGpu(`replays for ${scenes.length} scenes`, { log });
    const server = await startServer(BASE, log);
    try {
      results.gpu = (await probeAdapter({ log })).name;
      for (const { s, queries } of batches) {
        log(`[${s.id}] replaying ${queries.length} denoisers over ${s.capture}`);
        const tr = Date.now();
        replayQueries(queries, { base: BASE, captureDir: WORK, log });
        log(`[${s.id}] replays took ${((Date.now() - tr) / 1000).toFixed(0)} s`);
        if (!flag('replay-only')) launch(s);   // scoring is CPU work: it runs while the next scene replays
      }
    } finally { await server.stop(); release(); }
  }
  if (flag('replay-only')) { log('replays done (--replay-only); score with --skip-replay'); process.exit(0); }

  // ---- collect: results of the scoring jobs, in job order
  for (const s of scenes) launch(s);   // --skip-replay, or scenes the replay loop did not reach
  log(`scoring ${jobs.length} (scene, signal) job(s), up to ${POOL} at a time`);
  const done = await Promise.all(jobs.map((j) => j.done));
  jobs.forEach((job, k) => {
    const { s, scene, signal, defs, nativeScored, info, m, outRoot } = job, { sc, crop } = done[k];
    const rows = defs.map((d) => ({ ...sc.rows[d.id === 'raw' ? 'raw' : d.id], id: d.id, rowKey: d.rowKey, kind: cfg.rows[d.rowKey].kind, label: cfg.rows[d.rowKey].label, ...(cfg.rows[d.rowKey].base ? { costKey: cfg.rows[d.rowKey].base } : {}), ...(d.spec?.settings ? { denoiser: d.spec.id, settings: d.spec.settings } : {}), missing: d.rowKey !== 'raw' && !sc.rows[d.id]?.frames }));
    for (const nid of nativeScored) rows.push({ ...sc.rows[nid], id: nid, rowKey: 'native', kind: 'native', label: `native ${nid}` });
    if (s.native) for (const nr of loadNative(s.native, signal, info.events, m.frames.length)) if (!nativeScored.includes(nr.id)) rows.push({ ...nr, rowKey: 'native', label: `native ${nr.id.replace('nrd-', '')} (imported)` });
    applyCommonBar(rows, info.events, m.frames.length);
    applyVisibleBar(rows, info.events, m.frames.length);
    scene.signals[signal] = { reference: sc.reference, rows };
    if (crop.error) log(`[${s.id}] crop failed for ${signal}: ${crop.error}`); else scene.crops.push(crop);
    // which GPU did the replays really run on? (run.json of every row: the adapter the page itself got)
    for (const d of defs) {
      const rj = path.join(outRoot, d.id, 'run.json');
      if (d.rowKey !== 'raw' && existsSync(rj)) { try { const j = JSON.parse(readFileSync(rj, 'utf8')); gpuSeen.add(j.gpu?.description || j.gpu?.device || JSON.stringify(j.gpu)); } catch { /* unreadable run.json */ } }
    }
  });
  if (!flag('keep')) for (const s of scenes) {
    const outRoot = path.join(WORK, 'outputs', s.capture);
    const mine = new Set(Object.keys(cfg.rows).flatMap((k) => Object.keys(cfg.rows[k].denoiser ?? {}).map((sg) => rowSpec(k, sg)?.folder)));   // only this runner's folders (calibration keeps cal-*)
    for (const d of existsSync(outRoot) ? readdirSync(outRoot) : []) if (mine.has(d)) rmSync(path.join(outRoot, d), { recursive: true, force: true });
  }

  // ---- cost at 1080p (rule 11: lock + idle GPU)
  if (flag('cost') || flag('cost-only')) {
    const capName = cfg.captureTimingScene;
    const src = path.join(SRC_CAPTURES, capName), dst = path.join(WORK, 'captures', capName);
    if (!existsSync(path.join(dst, 'capture.json')) && !existsSync(path.join(src, 'capture.json'))) {
      log('generating the 1080p timing capture (tools/rt-capture/gen-synthetic.mjs)');
      execSync(`node ${path.join(REPO, 'tools/rt-capture/gen-synthetic.mjs')} --name ${capName} --w 1920 --h 1080 --frames 10`, { env: process.env, stdio: 'inherit' });
    } else if (!existsSync(dst)) symlinkSync(src, dst, process.platform === 'win32' ? 'junction' : 'dir');
    const release = await acquireGpu('cost 1080p', { log });
    const server = await startServer(BASE, log);
    try {
      results.gpu = (await probeAdapter({ log })).name;
      await waitForQuietGpu({ log });
      const ROUNDS = Number(opt('cost-rounds', 3));
      log(`timing at 1080p (${ROUNDS} round(s) per row)`);
      const cost = measureCost({ costRows: cfg.cost, capture: capName, base: BASE, captureDir: WORK, log, rounds: ROUNDS, noTimestampRuns: !flag('no-nts') });
      results.cost = { measuredAt: new Date().toISOString(), gpu: results.gpu, capture: capName, protocol: 'rule 11: GPU lock, no other headless Chrome, 50 ms warm-up before each timed dispatch, first frame dropped, median of ' + ROUNDS + ' round(s)' + (process.platform === 'win32' ? '. Laptop GPU, clocks NOT locked (needs an admin shell): rounds differ by 2-3x, so these are order-of-magnitude only; locked-clock numbers are in docs/research/rt-denoiser/native/results/golden/cost' : ''), rows: cost };
    } finally { await server.stop(); release(); }
  }
  // native cost (RTX, imported)
  results.nativeCost = Object.fromEntries(Object.entries(cfg.nativeCost).map(([g, id]) => [g, { id, ...loadNativeCost(id) }]));
  results.config = { rows: cfg.rows, cost: cfg.cost, nativeCost: cfg.nativeCost };

  // ---- merge scenes not re-run this time, then gates (they depend on cost), reports
  if (prev && wanted && !FAST) for (const ps of prev.scenes) if (!results.scenes.some((x) => x.id === ps.id)) results.scenes.push(ps);
  results.scenes = results.scenes.filter((x) => cfg.scenes.some((c) => c.id === x.id));
  if (gpuSeen.size) { results.gpuReplay = [...gpuSeen]; results.gpu = results.gpu ?? [...gpuSeen][0]; log(`GPU adapter seen by the replay pages (run.json): ${[...gpuSeen].join(' | ')}`); }
  if (!results.gpu) results.gpu = prev?.gpu ?? null;
  results.scenes.sort((a, b) => cfg.scenes.findIndex((x) => x.id === a.id) - cfg.scenes.findIndex((x) => x.id === b.id));
  for (const sc of results.scenes) sc.gates = evaluateGates(cfg.scenes.find((x) => x.id === sc.id).gates ?? [], sc, results);
  mkdirSync(OUT, { recursive: true });
  results.wallMin = +((Date.now() - t0) / 60000).toFixed(2);
  writeReports(OUT, results);
  log(`done in ${((Date.now() - t0) / 60000).toFixed(1)} min -> ${OUT}/latest.{json,md} + index.html`);
  if (!flag('keep') && !opt('work')) cleanWork();
} finally {
  // servers are started and stopped inside the lock sections above
}
