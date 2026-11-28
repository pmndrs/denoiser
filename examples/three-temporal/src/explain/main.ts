// three-temporal/explain: one card per new option of denoiser/realtime, each with the same frames denoised twice
// (option off | on) behind a draggable divider. The scene is the review bench's knot room (src/review/scenes.ts, no
// new assets); the denoisers are built the way the bench builds them, with the card's options as the only difference.
// window.__explain is the hook of the headless smoke (src/explain/smoke.mjs).
import * as THREE from 'three/webgpu';
import { float, vec2, vec3, vec4, uniform, screenCoordinate, renderOutput, select, mix, acesFilmicToneMapping, Loop, Fn } from 'three/tsl';
import { realtimeDiffuse, realtimeShadows, realtimeSpecular } from 'denoiser/three';
import { mountShell } from '../../../_shared/shell';
import { type N, readTexture, nonFiniteCount } from '../realtime/scene';
import { KNOT_VIEW } from '../realtime/path';
import { cornerKit, type Kit } from '../review/scenes';
import { CARDS, type Card, type Opts, type Scenario } from './cards';

mountShell({ id: 'three-temporal-explain' });

const q = new URLSearchParams(location.search);
const W = Number(q.get('w') ?? 960), H = Number(q.get('h') ?? 544); // H a multiple of 8: the tile mask lines up with the filter's 8x8 tiles
const statusEl = document.querySelector<HTMLPreElement>('#status')!;
const log = (m: string) => { statusEl.textContent = m; console.log('[explain]', m); };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

interface Side {
  node: N;
  /** Output texture of the denoiser (for the smoke's readback). */
  tex: () => THREE.Texture;
  /** What the half shows, before tone mapping. */
  show: N;
  ms: () => number | undefined;
}
interface Current { card: Card; off: Side; on: Side }

async function main() {
  const canvas = $<HTMLCanvasElement>('#view');
  canvas.width = W; canvas.height = H;
  if (!navigator.gpu) { log('WebGPU is not available in this browser.'); return; }
  const adapter = await navigator.gpu.requestAdapter();
  const adapterName = adapter ? `${adapter.info.vendor} / ${adapter.info.architecture} / ${adapter.info.description || adapter.info.device}` : 'none';
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false } as N);
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;
  const gpuErrors: string[] = [];
  device.addEventListener('uncapturederror', (e) => {
    const msg = (e as GPUUncapturedErrorEvent).error.message;
    gpuErrors.push(msg);
    console.error('[webgpu uncapturederror]', msg);
  });
  device.lost.then((i) => log(`DEVICE LOST: ${i.reason} ${i.message}`));

  // ---- the scene: the knot room, free-running (the knot turns, the camera drifts a little) -------------------------
  const uFrame = uniform(0, 'uint');
  log('building the scene...');
  const kit: Kit = await cornerKit('knot', W, H, uFrame, '');
  const uSplit = uniform(0.5);
  const uTiles = uniform(1);

  // ---- state ------------------------------------------------------------------------------------------------------
  let scenario: Scenario = 'still';
  let dimmed = false; // the light switch
  let frame = 0;
  let busy = false; // the host timing owns the frame loop
  let cur: Current | null = null;
  const graveyard: { nodes: N[]; at: number }[] = [];

  // ---- one half: a denoiser with the card's options -------------------------------------------------------------
  const makeSide = (card: Card, opts: Opts): Side => {
    const ms = (n: N) => n.denoiser?.gpuTimings?.get('total') as number | undefined;
    if (card.node === 'shadow') {
      const n = realtimeShadows(kit.inputs.sh, { ...kit.guides, hitDistance: kit.inputs.shDist, light: kit.light, denoiser: opts as N }) as N;
      return { node: n, tex: () => n.getOutputTexture(0), show: vec3(n.r), ms: () => ms(n) };
    }
    if (card.node === 'specular') {
      // the SSR reflection of the room, shown only where the ray hit something (as the review bench does)
      const n = realtimeSpecular(kit.inputs.ssr, { ...kit.guides, roughness: kit.roughness, denoiser: opts as N }) as N;
      const hit = kit.inputs.ssr.a.greaterThan(0).select(float(1), float(0));
      return { node: n, tex: () => n.getOutputTexture(0), show: acesFilmicToneMapping(n.rgb.mul(hit).mul(5), float(1)), ms: () => ms(n) };
    }
    const n = realtimeDiffuse(kit.inputs.dif, { ...kit.guides, hitDistance: kit.inputs.difHit, denoiser: opts as N }) as N;
    return { node: n, tex: () => n.getOutputTexture(0), show: acesFilmicToneMapping(n.rgb.mul(1.5), float(1)), ms: () => ms(n) };
  };

  // Tiles of the shadow filter (8x8, 2 texels of halo) whose raw samples are all lit or all dark: the ones uniformFastPath skips.
  let tileMask: N = null;
  const tilesOf = () => (tileMask ??= Fn(() => {
    const px = screenCoordinate.xy.floor();
    const base = px.div(8).floor().mul(8).sub(2);
    const sum = float(0).toVar();
    Loop({ start: 0, end: 12, type: 'int', name: 'j', condition: '<' } as N, ({ j }: N) => {
      Loop({ start: 0, end: 12, type: 'int', name: 'i', condition: '<' } as N, ({ i }: N) => {
        const p = base.add(vec2(float(i), float(j))).add(0.5);
        sum.addAssign(kit.inputs.sh.sample(vec2(p.x.div(W), float(1).sub(p.y.div(H)))).r);
      });
    });
    return sum.lessThan(0.5).or(sum.greaterThan(143.5)).select(float(1), float(0));
  })());

  // ---- output: split view, or one half alone (the host timing) ------------------------------------------------------
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const buildOutput = (only: 'split' | 'off' | 'on' = 'split') => {
    if (!cur) return;
    const a = cur.off.show.toVar(), b = cur.on.show.toVar();
    const keep = cur.off.node.r.add(cur.on.node.r).mul(0);
    let col: N;
    if (only === 'off') col = a; else if (only === 'on') col = b;
    else {
      const x = screenCoordinate.x, cut = uSplit.mul(W);
      const bShown = cur.card.extra === 'tiles' ? mix(b, vec3(0.1, 0.9, 0.35), tilesOf().mul(0.5).mul(uTiles)) : b;
      col = select(x.sub(cut).abs().lessThan(1), vec3(1, 1, 1), select(x.lessThan(cut), a, bShown));
    }
    const k = only === 'split' ? keep : float(0);
    pipeline.outputNode = renderOutput(vec4(col.add(vec3(k)), 1), THREE.NoToneMapping, THREE.SRGBColorSpace) as N;
    pipeline.needsUpdate = true;
  };

  // ---- frame loop -------------------------------------------------------------------------------------------------
  // The camera: the bench's knot view (the knot, its pedestal and its shadow on the wall and floor), still or swinging around the knot.
  const view = KNOT_VIEW.position.clone().sub(KNOT_VIEW.target);
  const placeCamera = () => {
    const cam = kit.camera;
    const a = scenario === 'orbit' ? 0.5 * Math.sin(frame * 0.02) : 0;
    cam.position.copy(KNOT_VIEW.target).add(view.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a));
    cam.lookAt(KNOT_VIEW.target);
    cam.updateMatrixWorld();
  };
  const resetAll = () => { if (cur) { cur.off.node.resetHistory(); cur.on.node.resetHistory(); } };
  const renderSafe = () => {
    try { pipeline.render(); } catch (e) {
      const msg = `ERROR: ${(e as Error).message ?? e}`;
      if (statusEl.textContent !== msg) { log(msg); gpuErrors.push(msg); }
    }
  };
  let job: { left: number; done: () => void } | null = null;
  const frames = (n: number) => new Promise<void>((res) => { job = { left: n, done: res }; });
  const tick = () => {
    kit.advance(scenario !== 'still', false); // free-running scene (no scripted path): the knot turns, nothing wraps
    placeCamera();
    uFrame.value = frame;
    renderSafe();
    frame++;
    while (graveyard.length && graveyard[0].at <= frame) for (const n of graveyard.shift()!.nodes) n.dispose();
  };
  renderer.setAnimationLoop(() => {
    if (busy) return;
    tick();
    sampleMs();
    if (frame % 15 === 0) paintMs();
    if (job && --job.left === 0) { const d = job.done; job = null; d(); }
  });
  const idle = () => device.queue.onSubmittedWorkDone();

  // ---- controls ---------------------------------------------------------------------------------------------------
  const press = (sel: string, v: string) => document.querySelectorAll<HTMLButtonElement>(`${sel} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  const setScenario = (s: Scenario) => {
    scenario = s; press('#seg-scn', s); resetAll();
  };
  const flipLight = () => { dimmed = !dimmed; kit.events.brightness(); };
  const setSplit = (v: number) => { uSplit.value = Math.min(1, Math.max(0, v)); };
  const dragTo = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width); };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); dragTo(e); });
  canvas.addEventListener('pointermove', (e) => { if (e.buttons & 1) dragTo(e); });
  document.querySelectorAll<HTMLButtonElement>('#seg-scn button').forEach((b) => b.addEventListener('click', () => setScenario(b.dataset.v as Scenario)));
  $('#btn-light').addEventListener('click', flipLight);
  $('#btn-reset').addEventListener('click', resetAll);

  // ---- cards ------------------------------------------------------------------------------------------------------
  const hostOut = new Map<string, HTMLElement>();
  const cardsEl = $('#cards');
  cardsEl.innerHTML = CARDS.map((c) => `
    <article class="ex-card${c.placeholder ? ' placeholder' : ''}" data-id="${c.id}" aria-current="false">
      <h2>${esc(c.title)}${c.placeholder ? ' <span class="badge warn">not built yet</span>' : ''}${c.kind === 'cost' ? ' <span class="badge cost">about cost</span>' : ''}</h2>
      ${c.placeholder ? `<p>${esc(c.placeholder)}</p>` : `
      <p>${esc(c.what)}</p>
      <p class="look"><b>Look at:</b> ${esc(c.look)}</p>
      <pre><code>${esc(c.snippet)}</code></pre>
      ${c.extra === 'host' ? '<div class="ex-extra"><button class="dn-btn" data-act="measure">measure</button><span class="ex-out" data-out="host">press measure (about 10 s)</span></div>' : ''}
      ${c.extra === 'tiles' ? '<div class="ex-extra"><label class="dn-check"><input type="checkbox" data-act="tiles" checked /> show the tiles that can skip</label></div>' : ''}`}
    </article>`).join('');
  for (const el of cardsEl.querySelectorAll<HTMLElement>('[data-out="host"]')) hostOut.set('host', el);

  // GPU ms of one frame jumps around: the tags show a running average
  const avg: { off?: number; on?: number } = {};
  const sampleMs = () => {
    if (!cur) return;
    for (const k of ['off', 'on'] as const) { const v = cur[k].ms(); if (v !== undefined) avg[k] = avg[k] === undefined ? v : avg[k]! * 0.9 + v * 0.1; }
  };
  const paintMs = () => {
    if (!cur) return;
    const cost = cur.card.kind === 'cost';
    const fmt = (k: 'off' | 'on') => (avg[k] === undefined ? (cost ? `${k} · no GPU timers` : k) : `${k} · ${avg[k]!.toFixed(2)} ms`);
    $('#tag-off').textContent = fmt('off');
    $('#tag-on').textContent = fmt('on');
  };

  /** `own`: other off / on options for the open card (the smoke's probes); the card list is unchanged. */
  const activate = (id: string, own?: { off: Opts; on: Opts }) => {
    const card = { ...CARDS.find((c) => c.id === id)!, ...own };
    if (card.placeholder || (!own && cur?.card.id === id)) return;
    if (cur) graveyard.push({ nodes: [cur.off.node, cur.on.node], at: frame + 4 });
    cur = { card, off: makeSide(card, card.off), on: makeSide(card, card.on) };
    avg.off = avg.on = undefined;
    if (dimmed) flipLight();
    scenario = card.scenario; press('#seg-scn', scenario);
    $<HTMLButtonElement>('#btn-light').disabled = !card.light;
    $('#hint-light').textContent = card.light ? '' : 'the shadow signal does not depend on how bright the light is';
    $('#ex-title').textContent = card.title;
    buildOutput();
    document.querySelectorAll<HTMLElement>('.ex-card').forEach((el) => el.setAttribute('aria-current', String(el.dataset.id === id)));
    paintMs();
    log(`${card.title}: off ${JSON.stringify(card.off)} | on ${JSON.stringify(card.on)}`);
  };
  cardsEl.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const card = t.closest<HTMLElement>('.ex-card');
    if (!card) return;
    if (t.matches('input[data-act="tiles"]')) { uTiles.value = (t as HTMLInputElement).checked ? 1 : 0; return; }
    activate(card.dataset.id!);
    if (t.matches('button[data-act="measure"]')) void measureHost();
  });

  // ---- host time of timestamps off / on ------------------------------------------------------------------------------
  // Each half alone in the graph, alternating off / on / off / on: CPU ms inside pipeline.render() (recording and submitting the
  // frame) and wall ms per frame (render until the GPU is done). The picture is the same.
  const measureOnce = async (which: 'off' | 'on', n: number) => {
    buildOutput(which);
    for (let i = 0; i < 20; i++) tick(); // warm up (pipelines, first timer reads)
    await idle();
    let cpu = 0;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { const c0 = performance.now(); tick(); cpu += performance.now() - c0; }
    await idle();
    return { cpu: cpu / n, wall: (performance.now() - t0) / n };
  };
  async function measureHost(n = 60) {
    if (!cur || cur.card.extra !== 'host' || busy) return null;
    busy = true;
    const out = hostOut.get('host')!;
    out.textContent = 'measuring...';
    try {
      await idle();
      const acc = { off: { cpu: 0, wall: 0 }, on: { cpu: 0, wall: 0 } };
      for (let round = 0; round < 2; round++) for (const w of ['off', 'on'] as const) { const r = await measureOnce(w, n); acc[w].cpu += r.cpu / 2; acc[w].wall += r.wall / 2; }
      buildOutput();
      const f = (x: number) => x.toFixed(2);
      out.textContent = `timers off: CPU ${f(acc.off.cpu)} ms, frame ${f(acc.off.wall)} ms | timers on: CPU ${f(acc.on.cpu)} ms, frame ${f(acc.on.wall)} ms (whole page, 2 x ${n} frames each)`;
      return acc;
    } finally { busy = false; }
  }

  // ---- smoke hook ---------------------------------------------------------------------------------------------------
  const copy = document.createElement('canvas');
  const CW = 640, CH = Math.round(640 * H / W);
  copy.width = CW; copy.height = CH;
  const cctx = copy.getContext('2d')!;
  const api = {
    ready: true,
    adapter: adapterName,
    size: { W, H },
    gpuErrors,
    cards: CARDS.map((c) => ({ id: c.id, title: c.title, live: !c.placeholder, kind: c.kind ?? null, extra: c.extra ?? null, scenario: c.scenario })),
    select: (id: string) => activate(id),
    setOptions: (off: Opts, on: Opts) => { activate(cur!.card.id, { off, on }); },
    /** Medians of the denoisers' GPU ms over n frames. */
    async sampleMs(n = 30) {
      const o: number[] = [], i: number[] = [];
      for (let k = 0; k < n; k++) { await frames(1); const m = cur!.off.ms(), p = cur!.on.ms(); if (m !== undefined) o.push(m); if (p !== undefined) i.push(p); }
      const med = (a: number[]) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : null);
      return { off: med(o), on: med(i), min: { off: o.length ? Math.min(...o) : null, on: i.length ? Math.min(...i) : null } };
    },
    setScenario,
    flipLight,
    reset: resetAll,
    setSplit,
    step: (n: number) => frames(n),
    ms: () => cur ? { off: cur.off.ms() ?? null, on: cur.on.ms() ?? null } : null,
    measureHost: () => measureHost(),
    /** Both halves of the open card: non-finite counts, how much of each is non-black, and how much they differ (RGB, 0..1 scale). */
    async stats() {
      if (!cur) throw new Error('no card open');
      // pause the frame loop: both halves must be read from the same frame (a readback awaits, frames keep coming otherwise)
      busy = true;
      let a: Awaited<ReturnType<typeof readTexture>>, b: typeof a;
      try { await idle(); a = await readTexture(renderer, cur.off.tex()); b = await readTexture(renderer, cur.on.tex()); } finally { busy = false; }
      const n = a.w * a.h;
      let sumA = 0, sumB = 0, nonBlackA = 0, nonBlackB = 0, sumD = 0, maxD = 0, diffPx = 0;
      for (let i = 0; i < n; i++) {
        let d = 0, la = 0, lb = 0;
        for (let c = 0; c < 3; c++) { const va = a.data[i * 4 + c], vb = b.data[i * 4 + c]; la = Math.max(la, va); lb = Math.max(lb, vb); d += Math.abs(va - vb); }
        sumA += la; sumB += lb; if (la > 1e-3) nonBlackA++; if (lb > 1e-3) nonBlackB++;
        d /= 3; sumD += d; if (d > maxD) maxD = d; if (d > 1e-3) diffPx++;
      }
      return {
        card: cur.card.id, w: a.w, h: a.h,
        badOff: nonFiniteCount(a.data), badOn: nonFiniteCount(b.data),
        meanOff: sumA / n, meanOn: sumB / n, nonBlackOff: nonBlackA / n, nonBlackOn: nonBlackB / n,
        meanAbsDiff: sumD / n, maxAbsDiff: maxD, diffPixels: diffPx / n,
      };
    },
    /** The canvas as a small PNG (data URL) with the card title and the two tags drawn on. */
    async capture(): Promise<string> {
      await frames(1);
      cctx.drawImage(canvas, 0, 0, CW, CH);
      await idle();
      cctx.font = '600 13px monospace';
      const tag = (t: string, x: number, y: number, align: CanvasTextAlign) => {
        cctx.textAlign = align; const w = cctx.measureText(t).width + 12;
        cctx.fillStyle = '#000b'; cctx.fillRect(align === 'left' ? x : align === 'right' ? x - w : x - w / 2, y - 14, w, 20);
        cctx.fillStyle = '#fff'; cctx.fillText(t, align === 'left' ? x + 6 : align === 'right' ? x - 6 : x, y);
      };
      tag($('#tag-off').textContent!, 8, 22, 'left'); tag($('#tag-on').textContent!, CW - 8, 22, 'right'); tag(cur?.card.title ?? '', CW / 2, CH - 10, 'center');
      return copy.toDataURL('image/png');
    },
    state: () => ({ card: cur?.card.id ?? null, scenario, dimmed, frame }),
  };
  (window as unknown as { __explain: typeof api }).__explain = api;

  activate(q.get('card') && CARDS.some((c) => c.id === q.get('card') && !c.placeholder) ? q.get('card')! : CARDS[0].id);
  log(`ready - three r${THREE.REVISION}, ${W}x${H}; ${adapterName}`);
}

main().catch((e) => { log(`ERROR: ${(e as Error).stack ?? e}`); console.error(e); (window as unknown as { __error?: string }).__error = String(e); });
