#!/usr/bin/env node
// Headless checks for the denoiser/realtime pages (Chrome + WebGPU over CDP, no puppeteer),
// same pattern as run-headless.mjs. Needs a dev server: `yarn dev` (port 5220) or --port=N.
//
//   node run-realtime.mjs shadows [--port=5220] [--query=sampler=white] [--metrics] [--bench]
//        realtime-shadows.html: loads, screenshots (split / FFX / ours / noisy / reference),
//        NaN checks (static, moving, after a cut), denoiser GPU ms, and with --metrics the
//        static-camera PSNR / FLIP vs a 4096-ray reference
//        --metrics-only skips the screenshots (fresh page: at 1080p a long page session ran the tab out of memory)
//   node run-realtime.mjs gi [...]    realtime-gi.html: diffuse + specular + AO, same checks
//   node run-realtime.mjs bench --page=realtime-shadows --view=ffx|ours [--query=...]
//   node run-realtime.mjs bench --page=realtime-gi --signal=specular --view=ours|other   (joint / FFX reflections)
//        one denoiser per page load, per-pass ms (median / min of 120 frames)
//   node run-realtime.mjs smoke --page=shadows.html     load any page, report errors only
//   node run-realtime.mjs chain [--query=signal=reflections] [--phase=shots|still|moving] [--speed=1] [--t0=0]
//        chain.html (signal -> denoiser -> @pmndrs/upscaler): screenshots of every view, or its scores against the
//        display-resolution reference (results/UPSCALE-CHAIN.md); one phase per call keeps a call short
//   node run-realtime.mjs review [--port=5262] [--scenes=corner,sponza]
//        review.html (the review bench; serve it with `yarn review`, port 5262): per scene one page load; screenshots
//        of every signal and view, options toggled on side B (incl. filter switches and the SH payload) with side A's
//        nodes checked untouched, a decision preset (q23 / q29 flip tests) with A != B on screen, NaN checks, and the
//        registry defaults the package resolved differently (reported, not a failure)
//   node run-realtime.mjs path [--page=realtime-shadows|realtime-gi] [--at=0,20,39,48,63] [--view=split]
//        screenshots along the scripted camera path (?path=orbit)
//   node run-realtime.mjs capture [--set=moving] [--windows=name:start:frames,...] [--refShadow=1024]
//        [--refDiffuse=1024] [--refSpec=256] [--dry] [--no-validate]
//        realtime-gi.html?path=orbit&ref=1: writes CAPTURE-FORMAT v0 captures of the scripted camera
//        path with a converged reference per pose (CAPTURES.md here), then tools/rt-capture/validate.mjs.
//        Default set "moving": three-orbit (path frames 0-39) and three-pan (32-63; the pan starts at 8).
//        --set=knot-static / --set=knot-orbit: the moving-occluder captures (torus knot rotating, CAPTURES.md):
//        three-knot-static (48 frames, static camera) / three-knot-orbit (path frames 0-39); --path= overrides.
//        --chunk=N: write each window in N-frame chunks, one page load per chunk (retried, resumable), then merge.
//        --set=sponza-orbit|sponza-pan|sponza-move|bistro-orbit|bistro-pan|bistro-move: the Bistro / Sponza captures
//        (48 frames each on realtime-gi.html?scene=..; CAPTURES.md "Bistro and Sponza").
//
// Screenshots go to ./out/ (or $OUT); --json=file writes the results. Exit 1 if a check fails.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromeArgs, chromePath } from '../../tools/rt-capture/lib/headless.mjs';

const CHROME = chromePath(); // $CHROME, else the platform's default install
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const flag = (k) => args.includes(`--${k}`);
const scenario = args.find((a) => !a.startsWith('--')) ?? 'shadows';
const PORT = Number(opt('port', 5220));
const OUT = process.env.OUT ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = { scenario, checks: [], logs: [], data: {} };
const check = (name, ok, detail = '') => {
  results.checks.push({ name, ok, detail });
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' - ' + detail : ''}`);
};
const savePng = (name, dataUrl) => {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name);
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('  saved', path.relative(process.cwd(), file));
};

function cdpClient(ws, onEvent) {
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id === undefined) { onEvent?.(msg); return; }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expression, awaitPromise = true) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? 'eval error');
    return r.result.value;
  };
  return { send, evalJs };
}

async function openPage(url) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-headless-m6-'));
  // same flags as tools/rt-capture/lib/headless.mjs (--use-angle=metal only on macOS, $CHROME_FLAGS)
  const chrome = spawn(CHROME, chromeArgs({ userDir: profile, url, windowSize: '1100,900' }), { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port;
  for (let i = 0; i < 100 && !port; i++) { await sleep(150); if (fs.existsSync(portFile)) port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]; }
  if (!port) throw new Error('Chrome did not start');
  let tab;
  for (let i = 0; i < 60 && !tab; i++) {
    try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl); } catch { /* not yet */ }
    if (!tab) await sleep(250);
  }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const cdp = cdpClient(ws, (msg) => {
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      results.logs.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
    }
    if (msg.method === 'Runtime.exceptionThrown') results.logs.push(`exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
    if (msg.method === 'Log.entryAdded' && ['error', 'warning'].includes(msg.params.entry.level)) results.logs.push(`log.${msg.params.entry.level}: ${msg.params.entry.text.slice(0, 300)}`);
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  // the profile can stay locked for a moment after the kill on Windows: retry, never throw
  const close = () => {
    try { ws.close(); } catch { /* noop */ }
    chrome.kill('SIGKILL');
    setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* temp dir, best effort */ } }, 500);
  };
  return { cdp, close };
}

async function waitReady(cdp, probe = 'window.__t?.ready', timeoutMs = 240_000) {
  const deadline = Date.now() + timeoutMs;
  let state;
  while (Date.now() < deadline) {
    state = await cdp.evalJs(`JSON.stringify({ ready: !!(${probe}), err: window.__error ?? null })`, false).then(JSON.parse).catch(() => null);
    if (state?.ready || state?.err) break;
    await sleep(500);
  }
  return state;
}

const validationOf = async (cdp) => {
  const gpu = await cdp.evalJs('JSON.stringify(window.__t?.gpuErrors ?? [])').then(JSON.parse).catch(() => []);
  return [...gpu, ...results.logs.filter((l) => /invalid|validation|uncaptured|exception/i.test(l))];
};

// Evaluates a page expression; a call that hangs (e.g. a lost device stops the frame loop) fails
// after --stepTimeout ms with the page's status line instead of waiting for the global timeout.
function makeT(cdp) {
  const limit = Number(opt('stepTimeout', 600_000));
  return async (expr) => {
    let timer;
    const dead = new Promise((_, rej) => { timer = setTimeout(async () => {
      const st = await Promise.race([cdp.evalJs("document.querySelector('#status')?.textContent ?? ''", false).catch(() => '?'), sleep(5000).then(() => '(page unresponsive)')]);
      rej(new Error(`step timed out after ${limit} ms: ${expr.slice(0, 80)} | status: ${st.slice(0, 200)} | logs: ${results.logs.slice(-3).join(' | ')}`));
    }, limit); });
    try {
      const s = await Promise.race([cdp.evalJs(`(async () => JSON.stringify(await (${expr})))()`), dead]);
      return s === undefined ? undefined : JSON.parse(s);
    } finally { clearTimeout(timer); }
  };
}

async function runShadows(cdp) {
  const T = makeT(cdp);
  const info = await T('window.__t.info');
  console.log('  ', JSON.stringify(info));
  results.data.info = info;
  check('BVH built over the scene meshes', info.triangles > 5000, `${info.triangles} triangles`);
  const tag = info.sampler === 'white' ? '-white' : '';
  if (!flag('metrics-only')) await shadowShots(T, cdp, tag);
  if (flag('metrics')) await shadowMetrics(T, info);
}

async function shadowShots(T, cdp, tag) {
  await T('window.__t.setModes({ moving: false, shot: 0, show: "lit" })');
  for (const v of ['split', 'ffx', 'ours', 'noisy', 'ref']) {
    await T(`window.__t.setModes({ view: '${v}' })`);
    await T(`window.__t.step(${v === 'ref' ? 260 : 60})`);
    savePng(`realtime-shadows${tag}-${v}.png`, await cdp.evalJs('window.__t.capture()'));
  }
  await T('window.__t.setModes({ view: "split", show: "mask" })');
  await T('window.__t.step(30)');
  savePng(`realtime-shadows${tag}-split-mask.png`, await cdp.evalJs('window.__t.capture()'));
  await T('window.__t.setModes({ show: "lit", shot: 1 })');
  await T('window.__t.step(60)');
  savePng(`realtime-shadows${tag}-close-split.png`, await cdp.evalJs('window.__t.capture()'));
  const fin0 = await T('window.__t.finiteCheck()');
  check('no NaN/Inf in either output (static)', fin0.ffx.bad === 0 && fin0.ours.bad === 0, JSON.stringify(fin0));

  await T('window.__t.setModes({ view: "split", moving: true, shot: 0 })');
  for (let i = 0; i < 2; i++) { await T('window.__t.step(45)'); savePng(`realtime-shadows${tag}-moving-${i}.png`, await cdp.evalJs('window.__t.capture()')); }
  const fin1 = await T('window.__t.finiteCheck()');
  check('no NaN/Inf in either output (moving)', fin1.ffx.bad === 0 && fin1.ours.bad === 0, JSON.stringify(fin1));
  await T('window.__t.cut()');
  await T('window.__t.step(2)');
  const fin2 = await T('window.__t.finiteCheck()');
  check('no NaN/Inf right after a camera cut', fin2.ffx.bad === 0 && fin2.ours.bad === 0, JSON.stringify(fin2));
  await T('window.__t.cut()');

  console.log('denoiser GPU ms in split view (both run every frame; bench one per page load for costs):');
  const c = await T('window.__t.costs(60)');
  results.data.splitCosts = c;
  for (const k of ['ffx', 'ours']) console.log(`  ${k}: ${Object.entries(c[k]).map(([p, s]) => `${p} ${s.median.toFixed(3)}`).join(', ')}`);

}

async function shadowMetrics(T, info) {
  {
    console.log('static camera vs the converged reference (wide shot, then close-up):');
    for (const shot of opt('shots', '0,1').split(',').map(Number)) {
      await T(`window.__t.setModes({ moving: false, shot: ${shot}, t: 0 })`);
      const m = await T(`window.__t.metrics({ frames: ${Number(opt('frames', 64))}, errImages: ${info.w <= 960} })`);
      const tag2 = `${info.sampler === 'white' ? '-white' : ''}${info.w !== 960 ? '-' + info.h : ''}`;
      for (const [k, url] of Object.entries(m.errImages ?? {})) savePng(`realtime-shadows${tag2}-err-shot${shot}-${k}.png`, url);
      delete m.errImages;
      results.data[`metrics-shot${shot}`] = m;
      console.log(`  shot ${shot}: ${m.receivers} receivers, ${m.penumbraPx} penumbra px, ${m.refRays} ref rays, ppd ${m.ppd}`);
      for (const r of m.rows) console.log(`   f${String(r.frame).padStart(3)}  ` + ['noisy', 'ffx', 'ours'].map((k) => `${k} ${r[k].psnr.toFixed(2)} / pen ${r[k].penumbra.toFixed(2)}`).join('   '));
      console.log('   FLIP (last frame):', JSON.stringify(m.flip));
      const last = m.rows.at(-1);
      check(`metrics shot ${shot}: no NaN in readbacks`, last.ffx.bad === 0 && last.ours.bad === 0);
    }
  }
}

async function runGi(cdp) {
  const T = makeT(cdp);
  const info = await T('window.__t.info');
  console.log('  ', JSON.stringify(info));
  results.data.info = info;
  await T('window.__t.setModes({ moving: false, shot: 0 })');
  for (const [sig, views] of [['lit', ['split', 'noisy', 'ref']], ['diffuse', ['split', 'noisy', 'ref']], ['specular', ['split', 'noisy', 'ref']], ['ao', ['split', 'noisy', 'ref']]]) {
    for (const v of views) {
      await T(`window.__t.setModes({ signal: '${sig}', view: '${v}' })`);
      await T(`window.__t.step(${v === 'ref' ? 260 : 60})`);
      savePng(`realtime-gi-${sig}-${v}.png`, await cdp.evalJs('window.__t.capture()'));
    }
  }
  await T('window.__t.setModes({ signal: "lit", view: "split" })');
  const fin0 = await T('window.__t.finiteCheck()');
  check('no NaN/Inf in outputs (static)', Object.values(fin0).every((r) => r.bad === 0), JSON.stringify(fin0));
  await T('window.__t.setModes({ moving: true })');
  for (let i = 0; i < 2; i++) { await T('window.__t.step(45)'); savePng(`realtime-gi-moving-${i}.png`, await cdp.evalJs('window.__t.capture()')); }
  const fin1 = await T('window.__t.finiteCheck()');
  check('no NaN/Inf in outputs (moving)', Object.values(fin1).every((r) => r.bad === 0), JSON.stringify(fin1));
  await T('window.__t.cut()');
  await T('window.__t.step(2)');
  const fin2 = await T('window.__t.finiteCheck()');
  check('no NaN/Inf right after a camera cut', Object.values(fin2).every((r) => r.bad === 0), JSON.stringify(fin2));
  await T('window.__t.cut()');
  const c = await T('window.__t.costs(60)');
  results.data.costs = c;
  for (const [k, m] of Object.entries(c)) console.log(`  ${k}: ${Object.entries(m).map(([p, s]) => `${p} ${s.median.toFixed(3)}`).join(', ')}`);
  if (flag('metrics')) {
    for (const shot of opt('shots', '0,1').split(',').map(Number)) {
      await T(`window.__t.setModes({ moving: false, shot: ${shot}, t: 0 })`);
      const m = await T(`window.__t.metrics({ frames: ${Number(opt('frames', 64))} })`);
      results.data[`metrics-shot${shot}`] = m;
      console.log(`  shot ${shot}:`, JSON.stringify(m.summary ?? m));
    }
  }
}

async function runBench(cdp) {
  const T = makeT(cdp);
  const view = opt('view', 'ours');
  const sig = opt('signal');
  await T(`window.__t.setModes({ ${sig ? `signal: '${sig}', ` : ''}view: '${view}', moving: ${!flag('static')} })`);
  await T('window.__t.step(60)');
  const c = await T(`window.__t.costs(${Number(opt('frames', 120))})`);
  results.data.costs = c;
  for (const [k, m] of Object.entries(c)) if (Object.keys(m).length) console.log(`  ${k}: ${Object.entries(m).map(([p, s]) => `${p} ${s.median.toFixed(3)} (min ${s.min.toFixed(3)})`).join(', ')}`);
}

// chain.html: one phase per call. shots: every view after 48 frames, paused. still / moving: __t.still() / __t.moving().
async function runChain(cdp) {
  const T = makeT(cdp);
  const info = await T('window.__t.info');
  const phase = opt('phase', 'shots'), t0 = Number(opt('t0', 0));
  results.data.info = info;
  if (phase === 'shots') {
    await T(`window.__t.setModes({ moving: false, t: ${t0} })`);
    for (const v of [...info.views, 'ref']) {
      await T(`window.__t.setModes({ view: '${v}' })`);
      await T(`window.__t.step(${v === 'ref' ? 260 : 48})`);
      savePng(`chain-${info.signal}-${v}.png`, await T('window.__t.capture()'));
    }
    return;
  }
  const r = phase === 'still'
    ? await T(`window.__t.still({ t0: ${t0} })`)
    : await T(`window.__t.moving({ t0: ${t0}, speed: ${Number(opt('speed', 1))} })`);
  results.data[phase] = r;
  console.log(`  ${info.signal} ${phase}${phase === 'moving' ? ` x${r.speed}` : ''}, mask ${(100 * r.maskShare).toFixed(1)} % of the frame`);
  for (const [v, row] of Object.entries(r.rows)) console.log(`  ${v.padEnd(6)} ${JSON.stringify(row)}`);
}

// Screenshots along the scripted path (?path=orbit): the page starts at path frame 0 and advances one
// path frame per rendered frame, so after k steps it shows path frame k.
async function runPathShots(cdp) {
  const T = makeT(cdp);
  const at = opt('at', '0,20,39,48,63').split(',').map(Number);
  await T(`window.__t.setModes({ view: '${opt('view', 'split')}', moving: true })`);
  let f = 0;
  for (const k of at) {
    if (k > f) { await T(`window.__t.step(${k - f})`); f = k; }
    // capture() renders one more frame; pause so it shows path frame k
    await T('window.__t.setModes({ moving: false })');
    savePng(`${opt('page', 'realtime-shadows')}-path-${String(k).padStart(2, '0')}.png`, await cdp.evalJs('window.__t.capture()'));
    await T('window.__t.setModes({ moving: true })');
  }
}

// The review bench (review.html): one page per scene (the caller loops), see the header.
async function runReview(cdp, sceneName) {
  const T = makeT(cdp);
  const info = await T('window.__t.info');
  console.log('  ', JSON.stringify(info));
  results.data[`info-${sceneName}`] = info;
  check(`${sceneName}: registry loaded`, info.options >= 30 && info.decisions >= 10, `${info.options} options, ${info.decisions} decisions`);
  const tag = `review-${sceneName}`;
  await T('window.__t.setModes({ moving: true, view: "split", signal: "lit" })');
  await T('window.__t.step(30)');
  savePng(`${tag}-lit-split.png`, await cdp.evalJs('window.__t.capture()'));
  const fin0 = await T('window.__t.finiteCheck()');
  check(`${sceneName}: no NaN/Inf, both sides at shipped defaults`, Object.values(fin0).every((r) => r.bad === 0), JSON.stringify(fin0));
  // side B: options of every filter, the two filter switches and the SH payload; side A must keep its nodes (history)
  const keysA0 = (await T('window.__t.state()')).keys.A;
  const toggles = [
    ['shadows.stepTest', false], ['shadows.floorE', 0], ['shadows.lightMotion', 1], ['svgf.normalTest', 'center'], ['svgf.antiLagChroma', false],
    ['ao.filter', 'recurrent'], ['gi.filter', 'recurrent'], ['recurrent.historyFix', 'mips'], ['gi.filter', 'svgf'], ['gi.payload', 'sh'], ['sh.shDetailNormalPower', 16],
  ];
  for (const [id, v] of toggles) {
    await T(`window.__t.setOption('B', ${JSON.stringify(id)}, ${JSON.stringify(v)})`);
    await T('window.__t.step(8)');
  }
  const st = await T('window.__t.state()');
  check(`${sceneName}: B toggles rebuilt only side B`, JSON.stringify(st.keys.A) === JSON.stringify(keysA0), `B = ${JSON.stringify(st.B)}`);
  for (const sig of ['lit', 'diffuse', 'specular', 'ao', 'shadow']) {
    await T(`window.__t.setModes({ signal: '${sig}', view: 'split' })`);
    await T('window.__t.step(20)');
    savePng(`${tag}-${sig}-split.png`, await cdp.evalJs('window.__t.capture()'));
  }
  const fin1 = await T('window.__t.finiteCheck()');
  check(`${sceneName}: no NaN/Inf after the B toggles (recurrent AO, SH diffuse)`, Object.values(fin1).every((r) => r.bad === 0), JSON.stringify(fin1));
  for (const v of ['diff', 'A', 'B', 'noisy', 'ref']) {
    await T(`window.__t.setModes({ view: '${v}' })`);
    await T(`window.__t.step(${v === 'ref' ? 64 : 10})`);
    savePng(`${tag}-shadow-${v}.png`, await cdp.evalJs('window.__t.capture()'));
  }
  // a decision preset: the q23 / q29 flip tests (A = without, B = with) must show a difference in the shadow signal
  await T('window.__t.setOption("B", "gi.payload", undefined)');
  // #23: the coverage input on side B's specular (the joint denoiser), with each filter
  for (const f of ['svgf', 'recurrent']) {
    await T(`window.__t.setOption('B', 'gi.filter', '${f}')`);
    await T('window.__t.setOption("B", "gi.input", "coverage")');
    await T('window.__t.setModes({ signal: "specular", view: "split", moving: true })');
    await T('window.__t.step(24)');
    const diff = await T('window.__t.abDifference()');
    const fin = await T('window.__t.finiteCheck()');
    results.data[`${sceneName}-coverage-${f}`] = { meanAbsDiff: diff };
    check(`${sceneName}: coverage input (${f}) is finite and differs from side A`, diff > 0 && Object.values(fin).every((r) => r.bad === 0), `mean |A - B| ${diff.toFixed(3)} / 255`);
    savePng(`${tag}-coverage-${f}-split.png`, await cdp.evalJs('window.__t.capture()'));
  }
  await T('window.__t.setOption("B", "gi.input", undefined)');
  await T('window.__t.setOption("B", "gi.filter", undefined)');
  for (const d of ['q23', 'q29']) {
    await T(`window.__t.loadDecision('${d}', true)`);
    await T('window.__t.setModes({ signal: "shadow", view: "split", moving: true })');
    await T('window.__t.step(24)');
    const diff = await T('window.__t.abDifference()');
    const s2 = await T('window.__t.state()');
    results.data[`${sceneName}-${d}`] = { A: s2.A, B: s2.B, meanAbsDiff: diff };
    // Sponza's free view has almost no sun on screen and no hard contacts: q29 (floorE) can be pixel-identical there
    const detail = `mean |A - B| ${diff.toFixed(3)} / 255; A ${JSON.stringify(s2.A)} B ${JSON.stringify(s2.B)}`;
    if (d === 'q23' || sceneName !== 'sponza') check(`${sceneName}: ${d} flip test differs on screen`, diff > 0, detail);
    else console.log(`  (info) ${sceneName}: ${d} ${detail}`);
    savePng(`${tag}-${d}-split.png`, await cdp.evalJs('window.__t.capture()'));
  }
  // E-2b: OIDN on side B (src/review/oidn.ts, lockstep): every signal gets a result, outputs are finite, A and B differ
  await T('window.__t.loadDecision("E2b", true)');
  await T('window.__t.setOption("B", "oidn.engine", "oidn-fast")');
  for (const sig of ['lit', 'diffuse']) {
    await T(`window.__t.setModes({ signal: '${sig}', view: 'split', moving: true })`);
    await T('window.__t.step(3)');
    savePng(`${tag}-oidn-${sig}-split.png`, await cdp.evalJs('window.__t.capture()'));
  }
  const os = await T('window.__t.oidnState()');
  results.data[`${sceneName}-oidn`] = os;
  check(`${sceneName}: OIDN (side B) denoised all four signals in lockstep`, os.sides.B && Object.values(os.sides.B.denoised).every(Boolean), JSON.stringify(os));
  const fin3 = await T('window.__t.finiteCheck()');
  check(`${sceneName}: no NaN/Inf with OIDN on side B`, Object.entries(fin3).every(([, r]) => r.bad === 0) && Object.keys(fin3).some((k) => k.startsWith('B.oidn-')), JSON.stringify(fin3));
  const dOidn = await T('window.__t.abDifference()');
  check(`${sceneName}: OIDN side differs from the real-time side`, dOidn > 0, `mean |A - B| ${dOidn.toFixed(3)} / 255`);
  await T('window.__t.setOption("B", "oidn.engine", undefined)');
  await T('window.__t.step(2)');
  check(`${sceneName}: OIDN off again`, !(await T('window.__t.oidnState()')).sides.B);
  await T('window.__t.swap()');
  await T('window.__t.flip()');
  await T('window.__t.step(4)');
  const fin2 = await T('window.__t.finiteCheck()');
  check(`${sceneName}: no NaN/Inf after swap / flip`, Object.values(fin2).every((r) => r.bad === 0));
  const live = await T('window.__t.liveDefaults()');
  results.data[`${sceneName}-liveDefaults`] = live;
  console.log(live.length ? `  registry defaults the package resolved differently: ${live.map((r) => `${r.id} registry ${r.registry} / package ${r.live}`).join('; ')}` : '  registry defaults match the package');
}

// The moving-camera capture set (CAPTURES.md): name:start:frames on the 64-frame path of src/realtime/path.ts
export const CAPTURE_SETS = { moving: 'three-orbit:0:40,three-pan:32:32', 'knot-static': 'three-knot-static:0:48', 'knot-orbit': 'three-knot-orbit:0:40', 'knot-still': 'three-knot-still:0:32' };
// scripted path (src/realtime/path.ts) of each set; one page load per path
const SET_PATHS = { moving: 'orbit', 'knot-static': 'knot-static', 'knot-orbit': 'knot-orbit', 'knot-still': 'knot-still' };
// Bistro / Sponza (src/realtime/scenes.ts, CAPTURES.md "Bistro and Sponza"): set = path = capture name, 48 frames each,
// on realtime-gi.html?scene=<sponza|bistro> (models served from outside git by scene-assets-plugin.ts)
const SET_SCENES = {};
for (const sc of ['sponza', 'bistro']) for (const p of ['orbit', 'pan', 'move']) {
  CAPTURE_SETS[`${sc}-${p}`] = `${sc}-${p}:0:48`; SET_PATHS[`${sc}-${p}`] = `${sc}-${p}`; SET_SCENES[`${sc}-${p}`] = sc;
}
// review target D (docs/research/rt-denoiser/results/DISTANCE-LONG.md): bistro-orbit's last pose held still, path frames 48-79
// (looped into long holds by tools/rt-capture/loop-capture.mjs; low per-frame references, averaged over the window there)
CAPTURE_SETS['bistro-hold'] = 'bistro-hold:48:32'; SET_PATHS['bistro-hold'] = 'bistro-hold'; SET_SCENES['bistro-hold'] = 'bistro';

async function runCapture(cdp) {
  const T = makeT(cdp);
  const info = await T('window.__t.info');
  console.log('  ', JSON.stringify(info));
  if (!info.capMode) throw new Error('page is not in capture mode (needs path=<orbit|knot-static|knot-orbit>&ref=1)');
  const windows = (opt('windows') ?? CAPTURE_SETS[opt('set', 'moving')]).split(',').map((w) => {
    const [name, start, frames] = w.split(':');
    return { name, start: Number(start ?? 0), frames: Number(frames ?? 64) };
  });
  const refs = { refShadow: Number(opt('refShadow', 1024)), refDiffuse: Number(opt('refDiffuse', 1024)), refSpec: Number(opt('refSpec', 256)) };
  for (const w of windows) {
    console.log(`capture ${w.name}: path frames ${w.start}..${w.start + w.frames - 1}, ${JSON.stringify(refs)}`);
    const r = await T(`window.__t.capturePath(${JSON.stringify({ ...w, ...refs, write: !flag('dry') })})`);
    results.data[w.name] = r;
    console.log(`  ${r.frames} frames in ${r.seconds} s (${(r.seconds / r.frames).toFixed(2)} s/frame), refs ${JSON.stringify(r.refRays)}, gpu errors ${r.gpuErrors}`);
    check(`capture ${w.name} written`, flag('dry') || !!r.path, r.path ?? '');
    if (!flag('dry') && !flag('no-validate')) {
      const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
      const v = spawnSync(process.execPath, [path.join(repo, 'tools', 'rt-capture', 'validate.mjs'), w.name, '--quiet'], { stdio: 'inherit', env: process.env });
      check(`validate.mjs ${w.name}`, v.status === 0, `exit ${v.status}`);
    }
  }
}

// --chunk=N (capture): each window is written in N-frame chunks, one page load per chunk (a page reloaded under GPU
// contention mid-capture once; a failed chunk is retried up to 3 times, finished chunks are kept, so a rerun resumes),
// then the chunks are merged into one capture (frame dirs renamed, manifests joined, one reset at frame 0) and validated.
async function runChunkedCapture(url) {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { CAPTURES_DIR, frameDir } = await import(path.join(repo, 'tools', 'rt-capture', 'lib', 'capture.mjs'));
  const chunk = Number(opt('chunk'));
  const windows = (opt('windows') ?? CAPTURE_SETS[opt('set', 'moving')]).split(',').map((w) => {
    const [name, start, frames] = w.split(':');
    return { name, start: Number(start ?? 0), frames: Number(frames ?? 64) };
  });
  const refs = { refShadow: Number(opt('refShadow', 1024)), refDiffuse: Number(opt('refDiffuse', 1024)), refSpec: Number(opt('refSpec', 256)) };
  for (const w of windows) {
    const parts = [];
    for (let s = w.start; s < w.start + w.frames; s += chunk) {
      const n = Math.min(chunk, w.start + w.frames - s);
      const name = `${w.name}.part${String(s).padStart(3, '0')}`;
      parts.push(name);
      const man = path.join(CAPTURES_DIR, name, 'capture.json');
      if (fs.existsSync(man) && JSON.parse(fs.readFileSync(man, 'utf8')).frames.length === n) { console.log(`  ${name}: done before, kept`); continue; }
      let ok = false;
      for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
        const { cdp, close } = await openPage(url);
        try {
          const state = await waitReady(cdp);
          if (!state?.ready) throw new Error(`page not ready: ${JSON.stringify(state)}`);
          const T = makeT(cdp);
          // watchdog: a reload or a lost device ends the attempt at once (instead of waiting --stepTimeout)
          const origin = await cdp.evalJs('performance.timeOrigin', false);
          let watching = true;
          const watchdog = (async () => {
            while (watching) {
              await sleep(15000);
              if (!watching) return;
              const st = await Promise.race([cdp.evalJs("JSON.stringify({ o: performance.timeOrigin, s: document.querySelector('#status')?.textContent ?? '' })", false).then(JSON.parse), sleep(10000).then(() => null)]).catch(() => null);
              if (st && (st.o !== origin || /DEVICE LOST|ERROR/.test(st.s))) throw new Error(`page reloaded or device lost: ${st.s.slice(0, 160)}`);
            }
          })();
          let r;
          try { r = await Promise.race([T(`window.__t.capturePath(${JSON.stringify({ name, start: s, frames: n, continues: s > w.start, ...refs })})`), watchdog]); }
          finally { watching = false; }
          console.log(`  ${name}: ${r.frames} frames in ${r.seconds} s (${(r.seconds / r.frames).toFixed(1)} s/frame), gpu errors ${r.gpuErrors}`);
          ok = !!r.path && r.frames === n;
        } catch (e) { console.log(`  ${name}: attempt ${attempt} failed: ${String(e.message ?? e).slice(0, 300)}`); }
        finally { close(); await sleep(1500); }
      }
      check(`capture ${name} written`, ok);
      if (!ok) return;
    }
    // merge
    const dst = path.join(CAPTURES_DIR, w.name);
    fs.rmSync(dst, { recursive: true, force: true });
    fs.mkdirSync(dst, { recursive: true });
    let base = null, k = 0;
    for (const p of parts) {
      const m = JSON.parse(fs.readFileSync(path.join(CAPTURES_DIR, p, 'capture.json'), 'utf8'));
      for (const fr of m.frames) {
        fs.renameSync(path.join(CAPTURES_DIR, p, frameDir(fr.index)), path.join(dst, frameDir(k)));
        (base ??= { ...m, frames: [] }).frames.push({ ...fr, index: k, reset: k === 0 });
        k++;
      }
      fs.rmSync(path.join(CAPTURES_DIR, p), { recursive: true, force: true });
    }
    if (base.threeTemporal) {
      delete base.threeTemporal.continues;
      Object.assign(base.threeTemporal, { start: w.start, frames: k, chunks: `${parts.length} chunks of <= ${chunk} frames, one page load each (merged by run-realtime.mjs --chunk)` });
    }
    fs.writeFileSync(path.join(dst, 'capture.json'), JSON.stringify(base, null, 1));
    check(`capture ${w.name} merged`, k === w.frames, `${k} frames`);
    if (!flag('no-validate')) {
      const v = spawnSync(process.execPath, [path.join(repo, 'tools', 'rt-capture', 'validate.mjs'), w.name, '--quiet'], { stdio: 'inherit', env: process.env });
      check(`validate.mjs ${w.name}`, v.status === 0, `exit ${v.status}`);
    }
  }
}

async function main() {
  setTimeout(() => { console.error('FAILED: timed out'); process.exit(3); }, Number(opt('timeout', 1_800_000))).unref();
  const page = scenario === 'smoke' ? opt('page', 'shadows.html') : `${opt('page', scenario === 'gi' || scenario === 'capture' ? 'realtime-gi' : scenario === 'review' ? 'review' : scenario === 'chain' ? 'chain' : 'realtime-shadows').replace(/\.html$/, '')}.html`;
  const pathQ = `path=${opt('path', SET_PATHS[opt('set', 'moving')] ?? 'orbit')}${SET_SCENES[opt('set', 'moving')] ? `&scene=${SET_SCENES[opt('set', 'moving')]}` : ''}`;
  const extra = [scenario === 'capture' ? `${pathQ}&ref=1` : scenario === 'path' ? pathQ : '', opt('query', '')].filter(Boolean).join('&');
  const url = `http://127.0.0.1:${PORT}/${page}?manual=1${extra ? '&' + extra : ''}`;
  console.log(url);
  if (scenario === 'capture' && opt('chunk')) {
    await runChunkedCapture(url);
    const json = opt('json');
    if (json) fs.writeFileSync(json, JSON.stringify(results, null, 1));
    const failed = results.checks.filter((c) => !c.ok);
    console.log(failed.length ? `\n${failed.length} check(s) FAILED` : '\nall checks passed');
    process.exit(failed.length ? 1 : 0);
  }
  if (scenario === 'review') {
    // one page load per scene: a scene switch reloads the bench anyway
    for (const sc of opt('scenes', 'corner,sponza').split(',')) {
      const { cdp, close } = await openPage(`${url}&scene=${sc}`);
      try {
        const state = await waitReady(cdp);
        if (!state?.ready) throw new Error(`page not ready (${sc}): ${JSON.stringify(state)}\n${results.logs.join('\n')}`);
        console.log(`page ${page} ready (scene ${sc})`);
        await runReview(cdp, sc);
        const validation = await validationOf(cdp);
        check(`${sc}: no WebGPU validation errors / exceptions`, validation.length === 0, validation.slice(0, 3).join(' | '));
      } finally { close(); await sleep(1000); }
    }
    if (results.logs.length) console.log('console warnings/errors:\n  ' + [...new Set(results.logs)].slice(0, 12).join('\n  '));
    const json = opt('json');
    if (json) fs.writeFileSync(json, JSON.stringify(results, null, 1));
    const failed = results.checks.filter((c) => !c.ok);
    console.log(failed.length ? `\n${failed.length} check(s) FAILED` : '\nall checks passed');
    process.exit(failed.length ? 1 : 0);
  }
  const { cdp, close } = await openPage(url);
  try {
    if (scenario === 'smoke') {
      // pages without the manual-stepping hooks: let them run, then look at the console
      const state = await waitReady(cdp, "window.__t?.ready || window.__ffx?.ready || document.querySelector('#status')?.textContent?.startsWith('ready')", 120_000);
      await sleep(4000);
      const status = await cdp.evalJs("document.querySelector('#status, .dn-status')?.textContent?.slice(0, 200) ?? ''", false).catch(() => '');
      console.log('  status:', JSON.stringify(status));
      check(`${page} loads`, !!state?.ready && !state?.err, JSON.stringify(state));
    } else {
      const state = await waitReady(cdp);
      if (!state?.ready) throw new Error(`page not ready: ${JSON.stringify(state)}\n${results.logs.join('\n')}`);
      console.log(`page ${page} ready`);
      if (scenario === 'shadows') await runShadows(cdp);
      else if (scenario === 'gi') await runGi(cdp);
      else if (scenario === 'bench') await runBench(cdp);
      else if (scenario === 'capture') await runCapture(cdp);
      else if (scenario === 'path') await runPathShots(cdp);
      else if (scenario === 'chain') await runChain(cdp);
    }
    const validation = await validationOf(cdp);
    check('no WebGPU validation errors / exceptions', validation.length === 0, validation.slice(0, 3).join(' | '));
    if (results.logs.length) console.log('console warnings/errors:\n  ' + [...new Set(results.logs)].slice(0, 12).join('\n  '));
  } finally {
    close();
  }
  const json = opt('json');
  if (json) fs.writeFileSync(json, JSON.stringify(results, null, 1));
  const failed = results.checks.filter((c) => !c.ok);
  console.log(failed.length ? `\n${failed.length} check(s) FAILED` : '\nall checks passed');
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error('FAILED:', e.stack ?? e); process.exit(2); });
