#!/usr/bin/env node
// Build the blind A/B calibration set for the review bench (examples/three-temporal/src/review/calibration.ts).
//
//   node tools/scorecard/calibration/make-pairs.mjs [--sources <file>] [--work <dir>] [--port 5302] [--captures <dir>] [--skip-replay] [--seed 7]
//        [--exclude-key <key.json>]   leave out pairs an earlier set already showed (same source, same two options, overlapping crop)
//        [--replay-only] [--only-capture <name>]   one capture's replays per call keeps each GPU job under the 10-minute cap:
//        tools/gpu-lock.sh "<id> cal replay" timeout 600 node .../make-pairs.mjs --sources f.json --work W --replay-only --only-capture C
//   A source may give "capturesDir" (captures kept somewhere else, e.g. the 128-frame ones of capture-long.mjs).
//   $SCORECARD_LONG_CAPTURES = where the 128-frame captures are. Sheets need cwebp, or ImageMagick's magick (Windows).
//
// 1. replays every variant of calibration/sources.json over its capture (GPU lock, rule 11),
// 2. scores each variant in several crop windows (tools/scorecard/lib/metrics.mjs, windowed) on the exact frames the
//    clip shows: calm = 12 consecutive frames after the settle window; detail = one settled frame (FLIP + PSNR vs the
//    reference); lag = the window after the capture's last event (a light change; the cold start when there is none),
//    scored for the pair against the bar the two options share (lib/lag.mjs),
//    Crops with nothing to compare in them are skipped (lib/display.mjs isBlank: flat and without edges, as shown).
// 3. keeps, per metric, perMetric pairs, spread over sources and windows. Detail: FLIP 10-60 % apart. Calm and lag are
//    chosen on the display-space candidates (lib/display.mjs error step; lib/lag.mjs visibleLag), about two thirds
//    'clear' pairs (calm: error step 20-70 % and 0.15 code values apart; lag: 12 or more frames apart) and one third
//    'near' pairs the candidate calls a tie (calm: within 5 %, both above 0.15; lag: within 3 frames), so an answered set tests both the direction and
//    the tie band. Lag pairs need a transient one can see (an error drop of 5 code values in one option).
// 4. writes sprite sheets (row 0 = option A, row 1 = option B, detail also row 2 = reference) and
//    examples/three-temporal/src/review/calibration/{pairs.json (labels-free, for the page), sheets/*.png}
//    plus tools/scorecard/calibration/key.json (labels, windows and every metric value; read by analyze.mjs only).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readBuffer, readManifest } from '../../rt-capture/lib/capture.mjs';
import { captureInfo, noisySource, outputSource, scoreSignal, SIG_CH, REF_BUFFER } from '../lib/metrics.mjs';
import { encodePng, pickWindow, renderTile } from '../lib/crops.mjs';
import { replayQueries, startServer } from '../lib/replay.mjs';
import { acquireGpu } from '../lib/gpu-lock.mjs';
import { applyCommonBar, LAG_TOL, visibleLag } from '../lib/lag.mjs';
import { contentOf, displayTracker, isBlank, lumaTile } from '../lib/display.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const WORK = path.resolve(opt('work', path.join(REPO, '..', `scorecard-work-${path.basename(REPO).replace(/^Denoiser-?/, '') || 'main'}`)));
const SRC_CAPTURES = path.resolve(opt('captures', process.env.SCORECARD_CAPTURES ?? (process.platform === 'win32' ? 'C:/dev/nrd-reference/captures' : process.platform === 'darwin' ? '/Users/dex/Developer/rt-captures/captures' : path.join(os.homedir(), 'rt-captures', 'captures'))));
const BASE = `http://127.0.0.1:${opt('port', '5302')}/`;
const SEED = Number(opt('seed', 7));
const cfg = JSON.parse(readFileSync(path.resolve(opt('sources', path.join(HERE, 'sources.json'))), 'utf8'));
const ONLY = opt('only-capture');
const EXCLUDE = opt('exclude-key') ? JSON.parse(readFileSync(path.resolve(opt('exclude-key')), 'utf8')).pairs : [];
const has = (bin, arg) => { try { return spawnSync(bin, [arg], { stdio: 'ignore' }).status === 0; } catch { return false; } };
const ENCODER = has('cwebp', '-version') ? 'cwebp' : has('magick', '-version') ? 'magick' : null;
const SIZE = cfg.size ?? 80, PER = cfg.perMetric ?? 12;
const SHEETS = path.join(REPO, 'examples', 'three-temporal', 'src', 'review', 'calibration', 'sheets');
const PAIRS_JSON = path.join(REPO, 'examples', 'three-temporal', 'src', 'review', 'calibration', 'pairs.json');
const KEY_JSON = path.join(HERE, 'key.json');
const SETTLE = 8, FPS = 24;   // clips run from the settle frame to the end of the capture (the longest the kept captures allow)
const log = (...a) => console.log(...a);

// tiny seeded PRNG (mulberry32) so reruns pick the same pairs
let seed = SEED >>> 0;
const rnd = () => { seed += 0x6d2b79f5; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

mkdirSync(path.join(WORK, 'captures'), { recursive: true });
mkdirSync(path.join(WORK, 'outputs'), { recursive: true });
for (const s of cfg.sources) {
  const dst = path.join(WORK, 'captures', s.capture);
  if (!existsSync(dst)) {
    // first place that has it: the source's own dir, --captures, then $SCORECARD_LONG_CAPTURES (the 128-frame captures)
    const from = [s.capturesDir, SRC_CAPTURES, process.env.SCORECARD_LONG_CAPTURES].filter(Boolean).map((d) => path.join(path.resolve(d), s.capture)).find((d) => existsSync(path.join(d, 'capture.json')));
    if (!from) { console.error(`capture ${s.capture} not found (--captures, or SCORECARD_LONG_CAPTURES for the 128-frame ones)`); process.exit(2); }
    symlinkSync(from, dst, process.platform === 'win32' ? 'junction' : 'dir');
  }
}
process.env.RT_CAPTURE_DIR = WORK;
const outName = (v) => `cal-${v.id}`;
// a `native` variant is read from the native outputs (never replayed, never written), every other one from its replay here
const NATIVE = path.resolve(process.env.RT_NATIVE_OUTPUTS ?? 'C:/dev/nrd-reference', 'outputs');
const isNative = (id) => cfg.sources.some((s) => s.variants.some((v) => v.id === id && v.native));
const placeOf = (capture, id) => (isNative(id) ? [path.join(NATIVE, capture), id] : [path.join(WORK, 'outputs', capture), outName({ id })]);
const sourceOf = (capture, id, signal) => outputSource(...placeOf(capture, id), signal);

// ---- 1. replays
if (!process.argv.includes('--skip-replay')) {
  {
    const byCap = new Map();
    for (const s of cfg.sources) {
      const set = byCap.get(s.capture) ?? new Map(); byCap.set(s.capture, set);
      for (const v of s.variants) { if (v.native) continue; const key = outName(v) + '|' + s.signal; set.set(key, { v, signal: s.signal }); }
    }
    const release = await acquireGpu('calibration replays', { log });
    const server = await startServer(BASE, log);
    try {
      for (const [cap, set] of byCap) {
        if (ONLY && cap !== ONLY) continue;
        // one output folder per variant id; a variant used for two signals of one capture shares the folder, so group by (variant, signals)
        const q = new Map();
        for (const { v, signal } of set.values()) { const k = outName(v) + (v.query ?? ''); const e = q.get(k) ?? { v, signals: new Set() }; e.signals.add(signal); q.set(k, e); }
        const queries = [...q.values()].map(({ v, signals }) => `mode=replay&capture=${cap}&denoiser=${v.denoiser ?? v.id}&signals=${[...signals].join(',')}&output=${outName(v)}${v.query ? '&' + v.query : ''}`);
        log(`replaying ${queries.length} variants over ${cap}`);
        replayQueries(queries, { base: BASE, captureDir: WORK, log });
      }
    } finally { await server.stop(); release(); }
  }
}

if (process.argv.includes('--replay-only')) { log('replays done (--replay-only)'); process.exit(0); }

// ---- 2. windowed metrics
const candidates = { calm: [], detail: [], lag: [] };
const rel = (x, y) => Math.abs(x - y) / Math.max(x, y, 1e-9);
const sourceMeta = [];
for (const s of cfg.sources) {
  const capDir = path.join(WORK, 'captures', s.capture);
  const m = readManifest(capDir), info = captureInfo(m);
  const W = m.width, H = m.height, ch = SIG_CH[s.signal];
  const outRoot = path.join(WORK, 'outputs', s.capture);
  const have = s.variants.filter((v) => existsSync(path.join(...placeOf(s.capture, v.id), 'frame_0000', `${s.signal}.f32`)));
  if (have.length < 2) { log(`skip ${s.capture}/${s.signal}: ${have.length} variants with outputs`); continue; }
  const f0 = SETTLE, fDetail = Math.min(m.frames.length - 1, Math.floor(m.frames.length * 0.7));
  // windows: top reference-gradient windows (spread out) + a calmer one
  const fRef = fDetail;
  const ref = readBuffer(capDir, fRef, REF_BUFFER[s.signal]), depth = readBuffer(capDir, fRef, 'depth');
  const wins = [];
  const grid = [];
  for (let y = 0; y + SIZE <= H; y += 16) for (let x = 0; x + SIZE <= W; x += 16) grid.push({ x, y });
  const energy = (w) => { // gradient energy + fraction of valid pixels
    let e = 0, v = 0;
    for (let yy = 0; yy < SIZE; yy += 2) for (let xx = 0; xx < SIZE; xx += 2) {
      const i = (w.y + yy) * W + w.x + xx;
      if (depth[i] > 0 && depth[i] < 1) { v++; const a = ch === 3 ? ref[3 * i + 1] / (1 + ref[3 * i + 1]) : ref[i], b = ch === 3 ? ref[3 * (i + 1) + 1] / (1 + ref[3 * (i + 1) + 1]) : ref[i + 1], c = ch === 3 ? ref[3 * (i + W) + 1] / (1 + ref[3 * (i + W) + 1]) : ref[i + W]; e += Math.abs(a - b) + Math.abs(a - c); }
    }
    return v < (SIZE * SIZE) / 4 * 0.95 ? -1 : e;
  };
  const scored = grid.map((w) => ({ ...w, e: energy(w) })).filter((w) => w.e >= 0).sort((a, b) => b.e - a.e);
  const apart = (w) => wins.every((q) => Math.abs(q.x - w.x) >= SIZE + 20 || Math.abs(q.y - w.y) >= SIZE + 20);
  // what the crop shows of the reference, at the first, the detail and the last frame: a crop that is blank at any of them is skipped
  const refsAt = [f0, fRef, m.frames.length - 1].map((f) => (f === fRef ? ref : readBuffer(capDir, f, REF_BUFFER[s.signal])));
  const content = (w) => refsAt.map((r) => contentOf(lumaTile(r, ch, W, w, SIZE), SIZE)).reduce((a, c) => (c.std < a.std ? c : a));
  let blank = 0;
  const take = (w, kind) => { if (!apart(w)) return; const c = content(w); if (isBlank(c)) { blank++; return; } wins.push({ x: w.x, y: w.y, kind, content: { std: +c.std.toFixed(1), edge: +c.edge.toFixed(3) } }); };
  for (const w of scored) { if (wins.length >= 3) break; take(w, 'edges'); }
  const mid = scored[Math.floor(scored.length * 0.4)]; if (mid) take(mid, 'smooth');
  // a set with a fixed list (cfg.pairs) uses the first windows by index, and the exact ones it names
  if (cfg.pairs) {
    const mine = cfg.pairs.filter((p) => p.capture === s.capture && p.signal === s.signal), auto = wins.filter((_, i) => mine.some((p) => p.window === i));
    mine.forEach((p) => { if (Number.isInteger(p.window)) { const w = wins[p.window]; if (!w) throw new Error(`${s.capture}/${s.signal}: no window ${p.window}`); p.at = [w.x, w.y]; } else p.at = p.window; });
    const named = mine.filter((p) => Array.isArray(p.window)).map((p) => ({ x: p.window[0], y: p.window[1], kind: 'named' }));
    wins.splice(0, wins.length, ...auto, ...named.filter((w, i) => named.findIndex((q) => q.x === w.x && q.y === w.y) === i && !auto.some((q) => q.x === w.x && q.y === w.y)));
  }
  if (blank) log(`  ${s.capture}/${s.signal}: ${blank} blank crops skipped`);
  sourceMeta.push({ capture: s.capture, signal: s.signal, windows: wins, f0, fDetail, last: m.frames.length - 1 });
  log(`scoring ${s.capture}/${s.signal}: ${have.length} variants x ${wins.length} windows`);
  const srcList = () => have.map((v) => sourceOf(s.capture, v.id, s.signal)).map((x, k) => ({ ...x, id: have[k].id }));
  for (const win of wins) {
    const window = { x: win.x, y: win.y, w: SIZE, h: SIZE };
    // calm clip + detail frame in one pass; lag from the same pass's windowed error series
    const sc = scoreSignal({ capDir, m, info, signal: s.signal, sources: srcList(), opts: { window, countFrames: [f0, m.frames.length - 1], flipFrames: [fDetail], settle: SETTLE, strides: [8] }, log: () => {} });
    for (const v of have) {
      const r = sc.rows[v.id];
      // lag: the window after the last event (light change), else the cold start; the error series is kept for the pair's common bar
      const evK = info.events.length - 1, ev = info.events[evK], lagEv = r.lag[evK];
      const series = (r.rmseSeries ?? []).slice(ev.frame, m.frames.length);
      const entry = { source: `${s.capture}/${s.signal}`, capture: s.capture, signal: s.signal, window: win, variant: v.id,
        calm: { boil: r.calm.all.boil, refBoil: r.calm.all.refBoil, errBoil: r.calm.all.errBoil, legacyBoil: r.calm.legacyBoil, sigma: r.calm.sigma?.sigma ?? null, n: r.calm.all.n,
          k1: r.calm.k1.all.boil, k8: r.calm.strided[8].all.boil, refK1: r.calm.k1.all.refBoil, refK8: r.calm.strided[8].all.refBoil, valid8: r.calm.strided[8].all.validFrac,
          sigK1: r.calm.sigmaK?.[1]?.sigma ?? null, sigK8: r.calm.sigmaK?.[8]?.sigma ?? null },
        detail: { flip: r.detail.flip, psnr: r.detail.psnrSettledPooled },
        lag: { lag: lagEv?.lag ?? null, settled: lagEv?.settled ?? null, start: lagEv?.start ?? null, event: ev.frame, kind: ev.kind, series,
          clip: [Math.max(0, ev.frame - 4), Math.min(m.frames.length - 1, ev.frame + 39)] } };
      (candidates._v ??= []).push(entry);
    }
  }
  // display-space candidates, on the frames the clips show: the calm clip (f0 to the end) and the lag window (the last event to the end)
  {
    const evFrame = info.events[info.events.length - 1].frame, from = Math.min(f0, evFrame), last = m.frames.length - 1;
    const mine = (candidates._v ?? []).filter((e) => e.capture === s.capture && e.signal === s.signal);
    const tr = new Map(mine.map((e) => [e, { calm: displayTracker(), lag: displayTracker() }]));
    const srcs = new Map(have.map((v) => [v.id, sourceOf(s.capture, v.id, s.signal)]));
    for (let f = from; f <= last; f++) {
      const r = readBuffer(capDir, f, REF_BUFFER[s.signal]);
      const refL = new Map(wins.map((w) => [w, lumaTile(r, ch, W, w, SIZE)]));
      for (const v of have) {
        const data = srcs.get(v.id).get(f);
        if (!data) continue;
        for (const e of mine) {
          if (e.variant !== v.id) continue;
          const o = lumaTile(data, ch, W, e.window, SIZE), t = tr.get(e);
          if (f >= f0) t.calm.push(o, refL.get(e.window));
          if (f >= evFrame) t.lag.push(o, refL.get(e.window));
        }
      }
    }
    for (const e of mine) { const t = tr.get(e); e.calm.dispStep = t.calm.errorStep; e.lag.vis = t.lag.series.slice(0, e.lag.clip[1] - e.lag.event + 1).map((x) => +x.toFixed(2)); }
  }
}

// ---- 3. choose pairs
const all = candidates._v ?? [];
const groups = new Map();
for (const e of all) { const k = `${e.source}|${e.window.x},${e.window.y}`; (groups.get(k) ?? groups.set(k, []).get(k)).push(e); }
const metricsOf = { calm: (e) => e.calm.boil, detail: (e) => e.detail.flip, lag: (e) => e.lag.lag };
const picks = { calm: [], detail: [], lag: [], tradeoff: [] };
const srcMetrics = Object.fromEntries(cfg.sources.map((s) => [`${s.capture}/${s.signal}`, s.metrics]));
// a pair an earlier set showed: same capture and signal, the same two options, crops that overlap
const shown = (a, b) => EXCLUDE.some((p) => p.capture === a.capture && p.signal === a.signal
  && [p.a.variant, p.b.variant].sort().join() === [a.variant, b.variant].sort().join()
  && Math.abs(p.window.x - a.window.x) < SIZE && Math.abs(p.window.y - a.window.y) < SIZE);
const keepLag = (l, e) => ({ lag: l.never ? null : l.lag, never: l.never, own: l.own, settled: l.settled, start: l.start, bar: l.bar, excess: l.excess, event: e.lag.event, kind: e.lag.kind, series: e.lag.series.map((x) => (Number.isFinite(x) ? +x.toFixed(5) : null)) });
for (const p of cfg.pairs ?? []) {
  const of = (id) => all.find((e) => e.capture === p.capture && e.signal === p.signal && e.variant === id && e.window.x === p.at[0] && e.window.y === p.at[1]);
  const a = of(p.a), b = of(p.b);
  if (!a || !b) throw new Error(`no outputs for ${p.metric} ${p.capture}/${p.signal}: ${p.a} vs ${p.b}`);
  const c = { key: `${a.source}|${p.at}`, a, b, r: 0, set: p.set };
  if (p.metric === 'lag') {
    const n = Math.min(a.lag.series.length, b.lag.series.length), rows = [a, b].map((e, k) => ({ id: k ? 'b' : 'a', rowKey: 'x', kind: 'ours', rmseSeries: e.lag.series.slice(0, n) }));
    applyCommonBar(rows, [{ frame: 0, kind: a.lag.kind }], n);
    const [la, lb] = rows.map((r) => r.lag[0]);
    c.lag = { a: { ...keepLag(la, a), vis: a.lag.vis }, b: { ...keepLag(lb, b), vis: b.lag.vis } };
  }
  picks[p.metric].push(c);
}
for (const metric of cfg.pairs ? [] : ['calm', 'detail', 'lag', 'tradeoff']) {
  const cands = [];
  for (const [k, list] of groups) {
    if (!srcMetrics[list[0].source].includes(metric === 'tradeoff' ? 'calm' : metric)) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (shown(a, b)) continue;
      if (metric === 'tradeoff') {
        // calmer-but-blurrier vs sharper-but-boils: one option has >= 12 % lower boil, the other >= 12 % lower FLIP
        const ok2 = Number.isFinite(a.calm.boil) && Number.isFinite(b.calm.boil) && Number.isFinite(a.detail.flip) && Number.isFinite(b.detail.flip) && a.calm.n >= 2000
          && rel(a.calm.boil, b.calm.boil) >= 0.12 && rel(a.detail.flip, b.detail.flip) >= 0.12 && (a.calm.boil < b.calm.boil) !== (a.detail.flip < b.detail.flip);
        if (ok2) cands.push({ key: k, a, b, r: rnd() });
        continue;
      }
      if (metric === 'calm') {
        // calm: stride 1 and stride 8 boil; `dis` = they disagree on the winner (calibration then says which one matches his eye)
        if (!(a.calm.valid8 > 0.5 && b.calm.valid8 > 0.5) || a.calm.n < 20000) continue;
        const dis = (a.calm.k1 < b.calm.k1) !== (a.calm.k8 < b.calm.k8);
        if (!Number.isFinite(a.calm.dispStep) || !Number.isFinite(b.calm.dispStep)) continue;
        const rd = rel(a.calm.dispStep, b.calm.dispStep);
        // something has to be seen to change: a clear pair differs by 0.15 code values per frame or more, a near pair has both above that
        const lo = Math.min(a.calm.dispStep, b.calm.dispStep), hi = Math.max(a.calm.dispStep, b.calm.dispStep);
        const cls = rd >= 0.2 && rd <= 0.7 && hi - lo >= 0.15 ? 'clear' : rd <= 0.05 && lo >= 0.15 ? 'near' : null;
        if (cls) cands.push({ key: k, a, b, r: rnd(), dis, cls });
        continue;
      }
      if (metric === 'lag') {
        // both options against the bar they share. 'timing': levels matched (within the tolerance), lags >= 3 frames apart.
        // 'excess': the excess error differs by >= 40 % (and by >= 1 frame's worth), whatever the levels.
        const n = Math.min(a.lag.series.length, b.lag.series.length);
        const rows = [a, b].map((e, k) => ({ id: k ? 'b' : 'a', rowKey: 'x', kind: 'ours', rmseSeries: e.lag.series.slice(0, n) }));
        applyCommonBar(rows, [{ frame: 0, kind: a.lag.kind }], n);
        const [la, lb] = rows.map((r2) => r2.lag?.[0]);
        if (!la || !lb || !Number.isFinite(la.settled) || !Number.isFinite(lb.settled)) continue;
        const of = (l) => (l.never ? n : l.lag);
        const matched = rel(la.settled, lb.settled) <= LAG_TOL && !la.never && !lb.never;
        const timing = matched && Math.abs(of(la) - of(lb)) >= 3;
        const exc = Math.abs(la.excess - lb.excess) >= 1 && rel(la.excess, lb.excess) >= 0.4;
        // chosen on the visible lag (display space); the common-bar numbers above stay in the key so analyze.mjs can compare the definitions
        const vis = visibleLag(a.lag.vis, b.lag.vis);
        if (!vis || Math.max(vis.dropA, vis.dropB) < 5) continue;
        const dv = Math.abs(vis.a - vis.b);
        const cls = dv >= 12 ? 'clear' : dv <= 3 ? 'near' : null;
        if (cls) cands.push({ key: k, a, b, r: rnd(), cls, lagKind: timing ? 'timing' : exc ? 'excess' : 'other', lag: { a: { ...keepLag(la, a), vis: a.lag.vis }, b: { ...keepLag(lb, b), vis: b.lag.vis } } });
        continue;
      }
      const va = metricsOf[metric](a), vb = metricsOf[metric](b);
      if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;
      let ok;
      if (metric === 'lag') ok = Math.abs(va - vb) >= 1 && Math.abs(va - vb) <= 6 && Math.max(va, vb) >= 2;
      else { const rel = Math.abs(va - vb) / Math.max(va, vb, 1e-9); ok = rel >= 0.10 && rel <= 0.60; }
      // calm needs a window with real pixels counted; detail needs distinct images
      if (metric === 'calm' && (a.calm.n < 2000 || a.calm.refBoil === undefined)) continue;
      if (ok) cands.push({ key: k, a, b, r: rnd() });
    }
  }
  cands.sort((x, y) => x.r - y.r);
  const NEAR = metric === 'calm' || metric === 'lag' ? Math.round(PER * 0.3) : 0;   // pairs the candidate calls a tie
  const perSource = new Map(), perWin = new Map(), used = new Set();
  const seenPair = new Set();
  const half = Math.floor(PER / 2);
  void half;
  // passes 0, 1: clear pairs (strict, then looser spread); 2, 3: near pairs; 4, 5: whatever is left, if the set is short
  for (const pass of [0, 1, 2, 3, 4, 5]) for (const c of cands) {
    if (picks[metric].length >= PER) break;
    const cls = c.cls ?? 'clear', nNear = picks[metric].filter((x) => x.cls === 'near').length;
    if (pass <= 1 && (cls !== 'clear' || picks[metric].length - nNear >= PER - NEAR)) continue;
    if ((pass === 2 || pass === 3) && (cls !== 'near' || nNear >= NEAR)) continue;
    const src = c.a.source, ps = perSource.get(src) ?? 0, pw = perWin.get(c.key) ?? 0;
    const id = `${c.key}|${[c.a.variant, c.b.variant].sort().join(',')}`;
    if (seenPair.has(id)) continue;
    const lo = pass % 2 === 0;
    if (lo && (ps >= 3 || pw >= 1)) continue;
    if (!lo && (ps >= 4 || pw >= 2)) continue;
    seenPair.add(id); perSource.set(src, ps + 1); perWin.set(c.key, pw + 1); picks[metric].push(c); used.add(id);
  }
  if (NEAR) log(`${metric}: ${cands.filter((c) => c.cls === 'clear').length} clear and ${cands.filter((c) => c.cls === 'near').length} near candidates, picked ${picks[metric].filter((c) => c.cls === 'clear').length} + ${picks[metric].filter((c) => c.cls === 'near').length}`);
  log(`${metric}: ${cands.length} candidate pairs, ${picks[metric].length} picked from ${new Set(picks[metric].map((c) => c.a.source)).size} sources`);
}

// ---- 4. sheets + manifests
rmSync(SHEETS, { recursive: true, force: true });
mkdirSync(SHEETS, { recursive: true });
const pairsOut = [], key = [];
const TITLES = {
  tradeoff: { title: 'Calm vs sharp', question: 'Which would you rather ship?', hint: 'One is calmer but softer, the other sharper but boils. Compare each with the reference on the right and pick the one you would accept in a real scene.' },
  calm: { title: 'Calmer', question: 'Which one is calmer?', hint: 'Watch the whole loop for flicker, boiling, crawling and slow rippling or swimming of shapes. A steady image counts as calm even when it is a bit soft. Noise and speckle count against it.' },
  detail: { title: 'More detail', question: 'Which one is closer to the reference?', hint: 'Compare each with the reference on the right: edges, texture and small shapes kept, and no noise or blotches. Not a time question: these are still frames.' },
  lag: { title: 'Settles faster', question: 'Which one settles faster?', hint: 'Near the start of each loop a light changes (or the clip starts cold, from a noisy frame). Which one reaches its final, clean look sooner? (Use the speed menu to slow it down.)' },
};
for (const metric of ['calm', 'detail', 'lag', 'tradeoff']) {
  picks[metric].forEach((c, n) => {
    const id = `${metric}-${String(n + 1).padStart(2, '0')}`;
    const sc = cfg.sources.find((s) => `${s.capture}/${s.signal}` === c.a.source);
    const capDir = path.join(WORK, 'captures', sc.capture), m = readManifest(capDir);
    const W = m.width, ch = SIG_CH[sc.signal];
    const meta = sourceMeta.find((x) => x.capture === sc.capture && x.signal === sc.signal);
    const still = metric === 'detail', clip = metric === 'calm' || metric === 'tradeoff';
    const nClip = meta.last - meta.f0 + 1;
    const frames = still ? [meta.fDetail] : clip ? Array.from({ length: nClip }, (_, k) => meta.f0 + k) : Array.from({ length: c.a.lag.clip[1] - c.a.lag.clip[0] + 1 }, (_, k) => c.a.lag.clip[0] + k);
    const flip = rnd() < 0.5; // which variant is row 0 ("a")
    const [va, vb] = flip ? [c.b, c.a] : [c.a, c.b];
    const rows = still || metric === 'tradeoff' ? 3 : 2;
    // WebP is at most 16383 px wide: a long clip wraps onto bands of COLS frames (band b holds frames b*COLS.., each band has the rows)
    const COLS = Math.min(frames.length, Math.floor(16383 / SIZE)), BANDS = Math.ceil(frames.length / COLS);
    const W2 = COLS * SIZE, H2 = BANDS * rows * SIZE;
    const rgb = Buffer.alloc(W2 * H2 * 3);
    frames.forEach((f, k) => {
      const tiles = [sourceOf(sc.capture, va.variant, sc.signal).get(f), sourceOf(sc.capture, vb.variant, sc.signal).get(f)];
      if (rows === 3) tiles.push(readBuffer(capDir, f, REF_BUFFER[sc.signal]));
      tiles.forEach((data, r) => {
        const t = renderTile(data, ch, W, c.a.window, SIZE);
        for (let y = 0; y < SIZE; y++) t.copy(rgb, (((Math.floor(k / COLS) * rows + r) * SIZE + y) * W2 + (k % COLS) * SIZE) * 3, y * SIZE * 3, (y + 1) * SIZE * 3);
      });
    });
    // sheets are near-lossless WebP (cwebp -near_lossless 20: ~3x smaller than PNG, low bits only); PNG is the intermediate
    const sheet = `${id}.webp`, tmp = path.join(WORK, `${id}.png`);
    writeFileSync(tmp, encodePng(rgb, W2, H2));
    // calm and detail stay near-lossless (the judgement is about fine temporal / spatial structure); lag and trade-off clips are lossy q92 (repo size)
    const enc = metric === 'calm' || metric === 'detail' ? ['-near_lossless', '20', '-z', '6'] : ['-q', '92', '-m', '6'];
    if (!ENCODER) throw new Error('sheets need cwebp or ImageMagick (magick) on the PATH');
    if (ENCODER === 'cwebp') execFileSync('cwebp', ['-quiet', ...enc, tmp, '-o', path.join(SHEETS, sheet)]);
    else execFileSync('magick', [tmp, ...(enc[0] === '-near_lossless' ? ['-define', 'webp:near-lossless=20', '-define', 'webp:lossless=true', '-define', 'webp:method=6'] : ['-quality', '92', '-define', 'webp:method=6']), path.join(SHEETS, sheet)]);
    rmSync(tmp);
    pairsOut.push({ id, metric, sheet, frames: frames.length, size: SIZE, rows, cols: COLS, fps: FPS, ...(still ? { still: true } : {}) });
    key.push({ id, metric, capture: sc.capture, signal: sc.signal, window: c.a.window, frames: [frames[0], frames[frames.length - 1]],
      dis: c.dis ?? null, ...(c.set ? { set: c.set } : {}), ...(c.lagKind ? { lagKind: c.lagKind } : {}), ...(c.cls ? { cls: c.cls } : {}),
      a: { variant: va.variant, calm: va.calm, detail: va.detail, lag: c.lag ? (flip ? c.lag.b : c.lag.a) : { ...va.lag, series: undefined, vis: undefined } },
      b: { variant: vb.variant, calm: vb.calm, detail: vb.detail, lag: c.lag ? (flip ? c.lag.a : c.lag.b) : { ...vb.lag, series: undefined, vis: undefined } } });
  });
}
mkdirSync(path.dirname(PAIRS_JSON), { recursive: true });
const generated = new Date().toISOString();
writeFileSync(PAIRS_JSON, JSON.stringify({ version: 1, generated, metrics: TITLES, pairs: pairsOut }, null, 1));
writeFileSync(KEY_JSON, JSON.stringify({ version: 1, generated, note: 'Private key for analyze.mjs: which option is which and every metric value. Do not show it while judging.', seed: SEED, size: SIZE, pairs: key }, null, 1));
const bytes = readdirSync(SHEETS).reduce((a, f) => a + readFileSync(path.join(SHEETS, f)).length, 0);
log(`wrote ${pairsOut.length} pairs (${pairsOut.filter((p) => p.metric === 'calm').length} calm, ${pairsOut.filter((p) => p.metric === 'detail').length} detail, ${pairsOut.filter((p) => p.metric === 'lag').length} lag, ${pairsOut.filter((p) => p.metric === 'tradeoff').length} tradeoff), sheets ${(bytes / 1e6).toFixed(1)} MB`);
