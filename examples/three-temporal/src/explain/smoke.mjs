#!/usr/bin/env node
// Headless smoke of explain.html (one GPU job: run it through tools/gpu-lock.sh with `timeout 600`):
//   tools/gpu-lock.sh "EX-den explain smoke" timeout 600 node examples/three-temporal/src/explain/smoke.mjs
// Starts the review-config Vite server (denoiser packages as SOURCE, port 5262, unless one already answers there), opens the page in
// headless Chrome, and per live card: steps frames, reads both halves back (finite? non-black? different?), saves a small PNG
// to docs/research/rt-denoiser/results/data/examples/. Writes smoke.json next to the PNGs. Stops what it started.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage, waitForState, sleep, REPO_ROOT } from '../../../../tools/rt-capture/lib/headless.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const PORT = Number(opt('port', 5262));
const FRAMES = Number(opt('frames', 90));
const OUT = path.join(REPO_ROOT, 'docs', 'research', 'rt-denoiser', 'results', 'data', 'examples');
const ROOT = path.dirname(fileURLToPath(new URL('../../package.json', import.meta.url)));
const base = `http://127.0.0.1:${PORT}/explain.html`;

async function startVite() {
  const up = async () => { try { return (await fetch(base)).ok; } catch { return false; } };
  if (await up()) return { stop: async () => {}, started: false };
  const req = createRequire(path.join(ROOT, 'package.json'));
  const pkgFile = req.resolve('vite/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const bin = path.join(path.dirname(pkgFile), typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.vite);
  const child = spawn(process.execPath, [bin, '--config', 'vite.review.config.ts', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  let exited = false; child.on('exit', () => { exited = true; });
  for (let i = 0; i < 240 && !(await up()); i++) { if (exited) throw new Error('vite exited'); await sleep(250); }
  return { started: true, stop: async () => { if (!exited) child.kill(); for (let i = 0; i < 30 && !exited; i++) await sleep(100); } };
}

fs.mkdirSync(OUT, { recursive: true });
const server = await startVite();
const report = { adapter: null, frames: FRAMES, cards: {}, logs: [] };
let page;
try {
  page = await openPage(base, { windowSize: '1100,900' });
  const { cdp } = page;
  const state = await waitForState(cdp, '__explain', { timeoutMs: 240_000 });
  if (!state?.ready) throw new Error(`page did not get ready: ${JSON.stringify(state)}`);
  report.adapter = state.adapter;
  console.log('adapter:', state.adapter);
  const T = async (expr) => JSON.parse(await cdp.evalJs(`(async () => JSON.stringify((await (${expr})) ?? null))()`, true));
  for (const c of state.cards) {
    if (!c.live) { report.cards[c.id] = { status: 'placeholder' }; console.log(`${c.id}: placeholder`); continue; }
    try {
    await T(`window.__explain.select(${JSON.stringify(c.id)})`);
    await T(`window.__explain.setScenario(${JSON.stringify(c.scenario)})`);
    await T(`window.__explain.step(${FRAMES})`);
    const st = await T('window.__explain.stats()');
    const ms = await T('window.__explain.ms()');
    // a second sample under a different change: the light (GI cards) or the other motion (shadow cards)
    let st2 = null;
    if (c.id === 'stabilize' || c.id === 'anti-lag-robust') { await T('window.__explain.flipLight()'); await T('window.__explain.step(4)'); st2 = await T('window.__explain.stats()'); await T('window.__explain.step(40)'); }
    const png = await T('window.__explain.capture()');
    fs.writeFileSync(path.join(OUT, `${c.id}.png`), Buffer.from(png.split(',')[1], 'base64'));
    const finite = st.badOff === 0 && st.badOn === 0;
    const nonBlack = st.nonBlackOff > 0.05 && st.nonBlackOn > 0.05;
    const differs = st.meanAbsDiff > 1e-4 || st.diffPixels > 1e-4;
    const cost = c.kind === 'cost';
    let host = null;
    if (c.extra === 'host') host = await T('window.__explain.measureHost()');
    const status = !finite ? 'NON-FINITE' : !nonBlack ? 'BLACK' : cost ? (differs ? 'cost card but pictures differ' : 'works (identical, as expected)') : differs ? 'works' : 'no visible difference';
    report.cards[c.id] = { status, finite, nonBlack, differs, stats: st, afterLightFlip: st2, ms, host };
    console.log(`${c.id}: ${status}  meanAbsDiff ${st.meanAbsDiff.toExponential(2)}  diffPx ${(100 * st.diffPixels).toFixed(2)}%  max ${st.maxAbsDiff.toFixed(3)}  ms ${JSON.stringify(ms)}${host ? '  host ' + JSON.stringify(host) : ''}`);
    } catch (e) { report.cards[c.id] = { status: 'ERROR', error: String(e?.message ?? e) }; console.error(`${c.id}: ERROR ${e?.message ?? e}`); }
  }
  // probes of the fast-path card: the same pair in each scenario, and a control (identical options on both halves, which must be 0)
  report.probes = {};
  const probe = async (name, off, on, scn) => {
    await T(`window.__explain.select('fast-path')`);
    await T(`window.__explain.setOptions(${JSON.stringify(off)}, ${JSON.stringify(on)})`);
    await T(`window.__explain.setScenario(${JSON.stringify(scn)})`);
    await T(`window.__explain.step(${FRAMES})`);
    const st = await T('window.__explain.stats()');
    const ms = await T('window.__explain.sampleMs(40)');
    report.probes[name] = { st, ms };
    console.log(`probe ${name}: meanAbsDiff ${st.meanAbsDiff.toExponential(2)} diffPx ${(100 * st.diffPixels).toFixed(3)}% max ${st.maxAbsDiff.toFixed(3)} ms ${JSON.stringify(ms)}`);
  };
  try {
    await probe('control-orbit', { uniformFastPath: true }, { uniformFastPath: true }, 'orbit');
    await probe('fast-still', { uniformFastPath: false }, { uniformFastPath: true }, 'still');
    await probe('fast-occluder', { uniformFastPath: false }, { uniformFastPath: true }, 'occluder');
    await probe('fast-orbit', { uniformFastPath: false }, { uniformFastPath: true }, 'orbit');
  } catch (e) { report.probes.error = String(e?.message ?? e); console.error('probe error', e?.message ?? e); }
  report.gpuErrors = await T('window.__explain.gpuErrors');
  console.log('gpu errors:', report.gpuErrors.length);
} catch (e) {
  report.error = String(e?.stack ?? e);
  console.error(report.error);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(OUT, 'smoke.json'), JSON.stringify(report, null, 2));
  await page?.close();
  await server.stop();
}
