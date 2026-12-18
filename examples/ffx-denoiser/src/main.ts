// FidelityFX denoiser test bed: an analytic WGSL-ray-traced scene produces the
// G-buffer, a 1-spp noisy signal and a converged reference every frame along a
// scripted camera path (with a camera cut -> resetHistory()).
//
//   ?signal=shadows|reflections
//   &mode=view    (default) animated noisy | denoised | reference panels
//   &mode=eval    120-frame path at WxH: per-frame PSNR (noisy / denoised vs
//                 reference) + flicker, results in window.__ffx
//   &mode=bench   denoiser GPU time per frame (timestamps) + wall time w/ queue sync
//   &w=1920&h=1080&frames=120&refspp=256&stopAt=N (view: freeze at frame N)
//   &motion=uv    (reflections) hand the denoiser uv-space motion (current - previous,
//                 y down) with motionVectorScale [-1, -1] instead of the NDC delta;
//                 the results must match the default bit for bit
import * as FFX from '@pmndrs/denoiser-ffx';
import type { FfxReflectionTileList, FrameCamera, TemporalDenoiser } from '@pmndrs/denoiser-ffx';
import { camState, CUT, FAR, NEAR, VIEW_CUT, VIEW_FRAMES, viewPathFrame, mul, invert } from './camera';
import { METRICS_WGSL, VIEW_WGSL } from './eval';
import { REFLECTION_SCENE_WGSL, SHADOW_SCENE_WGSL } from './scene';
import { mountShell } from '../../_shared/shell';

mountShell({ id: 'ffx-denoiser' });
// mark the active signal/mode link in the panel
for (const a of document.querySelectorAll<HTMLAnchorElement>('.dn-seg > a')) {
  const p = new URLSearchParams(a.search);
  const cur = new URLSearchParams(location.search);
  const on = p.get('signal') === (cur.get('signal') ?? 'shadows') && (p.get('mode') ?? 'view') === (cur.get('mode') ?? 'view');
  if (on) a.setAttribute('aria-current', 'page');
}

const q = new URLSearchParams(location.search);
const signal = (q.get('signal') ?? 'shadows') as 'shadows' | 'reflections';
const mode = q.get('mode') ?? 'view';
const W = Number(q.get('w') ?? 1920);
const H = Number(q.get('h') ?? 1080);
// view mode runs the slowed-down path (VIEW_FRAMES, see camera.ts); eval/bench keep 120 scripted frames
const FRAMES = Number(q.get('frames') ?? (mode === 'view' ? VIEW_FRAMES : 120));
const REFSPP = Number(q.get('refspp') ?? (mode === 'view' ? 64 : 256));
// baseline: reset history every frame (spatial-only) to see what the temporal part buys
const NO_HISTORY = q.get('noHistory') === '1';
// static camera (debug: isolates temporal accumulation from reprojection)
const STATIC = q.get('static') === '1';
const STOP_AT = q.has('stopAt') ? Number(q.get('stopAt')) : -1;
let paused = false; // view mode: camera pause toggle
const status = document.querySelector<HTMLPreElement>('#status')!;
const log = (s: string) => { status.textContent += s + '\n'; };

type State = { ready: boolean; error?: string; results?: unknown; frame?: number };
const out: State = { ready: false };
(window as unknown as { __ffx: State }).__ffx = out;

async function main() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('WebGPU unavailable');
  const features: GPUFeatureName[] = [];
  if (adapter.features.has('timestamp-query')) features.push('timestamp-query');
  // the test-bed scene shader writes 6 storage textures (the denoisers need <= 4)
  const device = await adapter.requestDevice({
    requiredFeatures: features,
    requiredLimits: { maxStorageTexturesPerShaderStage: Math.min(8, adapter.limits.maxStorageTexturesPerShaderStage) },
  });
  device.addEventListener('uncapturederror', (e) => {
    const msg = (e as GPUUncapturedErrorEvent).error.message;
    console.error(msg);
    out.error ??= msg;
    log('GPU error: ' + msg);
  });
  log(`${signal} ${mode} ${W}x${H} features=[${[...device.features].join(',')}]`);

  // ---- scene textures
  const S = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
  const tex = (format: GPUTextureFormat, label: string) => device.createTexture({ label, size: [W, H], format, usage: S });
  const depth = tex('r32float', 'depth');
  const normal = tex('rgba16float', 'normal');
  const motion = tex('rg32float', 'motion');
  const rough = tex('r32float', 'roughness');
  const sigFormat: GPUTextureFormat = signal === 'shadows' ? 'r32float' : 'rgba16float';
  const noisy = tex(sigFormat, 'noisy');
  const hitDist = tex('r32float', 'hitDistance');
  const reference = tex(sigFormat, 'reference');

  const sceneModule = device.createShaderModule({ code: signal === 'shadows' ? SHADOW_SCENE_WGSL : REFLECTION_SCENE_WGSL });
  const info = await sceneModule.getCompilationInfo();
  for (const m of info.messages) if (m.type === 'error') throw new Error(`scene WGSL: ${m.message} @${m.lineNum}`);
  const noisyPipe = device.createComputePipeline({ layout: 'auto', compute: { module: sceneModule, entryPoint: 'noisy' } });
  const refPipe = device.createComputePipeline({ layout: 'auto', compute: { module: sceneModule, entryPoint: 'reference' } });
  const sceneU = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const noisyBG = device.createBindGroup({
    layout: noisyPipe.getBindGroupLayout(0),
    entries: [sceneU, depth, normal, motion, rough, noisy, hitDist].map((r, i) => ({
      binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r.createView(),
    })),
  });
  const refBG = device.createBindGroup({
    layout: refPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: sceneU } }, { binding: 7, resource: reference.createView() }],
  });

  // &motion=uv: uv-space copy of the scene's NDC motion (x * 0.5, y * -0.5, exact in fp32)
  const MOTION_UV = signal === 'reflections' && q.get('motion') === 'uv';
  const motionUv = MOTION_UV ? tex('rg32float', 'motion (uv)') : undefined;
  const motionUvPipe = MOTION_UV ? device.createComputePipeline({
    layout: 'auto',
    compute: {
      entryPoint: 'main',
      module: device.createShaderModule({
        code: /* wgsl */ `
@group(0) @binding(0) var t_ndc: texture_2d<f32>;
@group(0) @binding(1) var o_uv: texture_storage_2d<rg32float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(t_ndc))) { return; }
  textureStore(o_uv, id.xy, vec4f(textureLoad(t_ndc, id.xy, 0).xy * vec2f(0.5, -0.5), 0.0, 0.0));
}`,
      }),
    },
  }) : undefined;
  const motionUvBG = motionUvPipe && device.createBindGroup({
    layout: motionUvPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: motion.createView() }, { binding: 1, resource: motionUv!.createView() }],
  });

  // ---- denoiser
  let denoiser: TemporalDenoiser<object>;
  if (signal === 'shadows') {
    denoiser = new FFX.FfxShadowDenoiser(device);
  } else {
    // &stats=current|ffx (see FfxReflectionDenoiserOptions.currentFrameStatistics), &tsf=0.7 (FFX's value; default 0.3)
    const stats = q.get('stats');
    // &hitDistW=<k> (hitDistanceWeight), &hitSource=split (separateHitSources with a synthetic
    // source: screen-space hits on the left half, ray-traced on the right; the seam must stay sharp),
    denoiser = new FFX.FfxReflectionDenoiser(device, {
      ...(stats ? { currentFrameStatistics: stats === 'current' } : {}),
      ...(MOTION_UV ? { motionVectorScale: [-1, -1] as const } : {}),
      ...(q.has('tsf') ? { temporalStabilityFactor: Number(q.get('tsf')) } : {}),
      ...(q.has('hitDistW') ? { hitDistanceWeight: Number(q.get('hitDistW')) } : {}),
      ...(q.get('hitSource') === 'split' ? { separateHitSources: true } : {}),
      // &keepBlack=1 (keepHistoryOnBlack, W78): black samples keep the resolve's history
      ...(q.get('keepBlack') === '1' ? { keepHistoryOnBlack: true } : {}),
      // preserveEnergy (#28): plain 8x8 average, no radiance weight in the prefilter. On by default; &energy=0: FFX as is
      ...(q.has('energy') ? { preserveEnergy: q.get('energy') !== '0' } : {}),
    });
  }
  denoiser.configure({ width: W, height: H });
  let hitSource: GPUTexture | undefined;
  if (signal === 'reflections' && q.get('hitSource') === 'split') {
    hitSource = device.createTexture({ size: [W, H], format: 'r32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const row = new Float32Array(W).map((_, x) => (x < W / 2 ? 1 : 2));
    const all = new Float32Array(W * H);
    for (let y = 0; y < H; y++) all.set(row, y * W);
    device.queue.writeTexture({ texture: hitSource }, all, { bytesPerRow: W * 4 }, [W, H]);
  }
  const inputs = signal === 'shadows' ? { visibility: noisy, hitDistance: hitDist } : { radiance: noisy, hitDistance: hitDist, ...(hitSource ? { hitSource } : {}) };
  const guides = { depth, normal, motion: motionUv ?? motion, roughness: rough };

  const aspect = W / H;
  // `frame` = displayed/noise-seed frame; the camera path frame defaults to it (eval/bench),
  // view mode passes fractional path frames to slow the camera down.
  const writeScene = (frame: number, spp: number, pathFrame = frame, prevPathFrame = Math.max(frame - 1, 0)) => {
    const c = camState(STATIC ? 0 : pathFrame, aspect);
    const p = camState(STATIC ? 0 : prevPathFrame, aspect);
    const vp = mul(c.proj, c.view);
    const pvp = mul(p.proj, p.view);
    const b = new ArrayBuffer(256);
    const f = new Float32Array(b), u = new Uint32Array(b);
    f.set(invert(vp), 0); f.set(vp, 16); f.set(pvp, 32);
    f.set(c.eye, 48); u[51] = frame;
    u[52] = W; u[53] = H; u[54] = spp; u[55] = 0;
    device.queue.writeBuffer(sceneU, 0, b);
    const cam: FrameCamera = {
      view: c.view, projection: c.proj, prevView: p.view, prevProjection: p.proj,
      near: NEAR, far: FAR, position: c.eye,
    };
    return cam;
  };
  const renderScene = (frame: number, withRef: boolean, pathFrame?: number, prevPathFrame?: number) => {
    const cam = writeScene(frame, REFSPP, pathFrame, prevPathFrame);
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(noisyPipe); pass.setBindGroup(0, noisyBG);
    pass.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
    if (withRef) { pass.setPipeline(refPipe); pass.setBindGroup(0, refBG); pass.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8)); }
    pass.end();
    if (motionUvPipe) {
      const mp = enc.beginComputePass();
      mp.setPipeline(motionUvPipe); mp.setBindGroup(0, motionUvBG!); mp.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
      mp.end();
    }
    device.queue.submit([enc.finish()]);
    return cam;
  };
  // `seed` = noise seed; defaults to `frame` (view mode passes a free-running counter so the
  // 1-spp signal keeps re-rolling while the camera is paused)
  const step = (frame: number, withRef: boolean, forceReset = false, seed = frame) => {
    // view mode: slowed path (jump cut at VIEW_CUT displayed frames); other modes: scripted frame == path frame
    const view = mode === 'view';
    const pf = view ? viewPathFrame(frame) : frame;
    const prev = view ? (frame === 0 || frame === VIEW_CUT ? pf : viewPathFrame(frame - 1)) : Math.max(frame - 1, 0);
    const cam = renderScene(seed, withRef, pf, view && paused ? pf : prev);
    if (frame === 0 || frame === (view ? VIEW_CUT : CUT) || NO_HISTORY || forceReset) denoiser.resetHistory();
    return denoiser.dispatch(inputs as never, guides, cam);
  };

  // &tiles=all|checker (reflections): dispatch through an indirect tile list (FFX layout,
  // 2-D args 37 wide, count and args at byte 12 as @pmndrs/reflections lays them out).
  // all: every tile, in shuffled order; the results must match the default bit for bit.
  // checker: every other tile (the rest stays black). &shuffle=0 keeps raster order.
  function tileList(): FfxReflectionTileList | undefined {
    const which = q.get('tiles');
    if (!which) return undefined;
    const tx = Math.ceil(W / 8), ty = Math.ceil(H / 8);
    const tiles: number[] = [];
    for (let y = 0; y < ty; y++) for (let x = 0; x < tx; x++) {
      if (which === 'all' || (x + y) % 2 === 0) tiles.push(((y * 8) << 16) | (x * 8));
    }
    // shuffle (fixed seed): the denoiser must not depend on the tile order; &shuffle=0
    // keeps raster order (better cache locality, closer to a classifier's list for timing)
    let seed = 12345;
    for (let i = q.get('shuffle') === '0' ? 0 : tiles.length - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const j = seed % (i + 1);
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    const n = tiles.length;
    const gx = 37, gy = Math.ceil(n / gx); // 2-D args that overshoot the count
    const buf = (data: Uint32Array<ArrayBuffer>, usage: number) => {
      const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data);
      return b;
    };
    const list = buf(new Uint32Array([0, 0, 0, 0, ...tiles]), GPUBufferUsage.STORAGE);
    const count = buf(new Uint32Array([0, 0, 0, n]), GPUBufferUsage.STORAGE);
    const indirect = buf(new Uint32Array([0, 0, 0, gx, gy, 1]), GPUBufferUsage.INDIRECT);
    log(`tile list: ${n} of ${tx * ty} tiles, args ${gx} x ${gy}`);
    return { list, listOffset: 16, count, countOffset: 12, indirect, indirectOffset: 12 };
  }

  const tiles = signal === 'reflections' ? tileList() : undefined;
  if (tiles) Object.assign(inputs, { tiles });

  // ---- metrics
  const metricsPipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: METRICS_WGSL }), entryPoint: 'main' } });
  const eN = tex('r32float', 'errNoisy'), eD = tex('r32float', 'errDen');
  const wgX = Math.ceil(W / 16), wgY = Math.ceil(H / 16);
  const partials = device.createBuffer({ size: wgX * wgY * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readback = device.createBuffer({ size: wgX * wgY * 48, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const metricsU = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const score = async (den: GPUTexture, validPrev: boolean) => {
    device.queue.writeBuffer(metricsU, 0, new Uint32Array([W, H, signal === 'shadows' ? 0 : 1, validPrev ? 1 : 0]));
    const bg = device.createBindGroup({
      layout: metricsPipe.getBindGroupLayout(0),
      entries: [metricsU, noisy, den, reference, depth, eN, eD, partials].map((r, i) => ({
        binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r.createView(),
      })),
    });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(metricsPipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(wgX, wgY); pass.end();
    enc.copyBufferToBuffer(partials, 0, readback, 0, partials.size);
    device.queue.submit([enc.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    const a = new Float32Array(readback.getMappedRange());
    const s = new Float64Array(12);
    for (let i = 0; i < a.length; i += 12) for (let k = 0; k < 12; k++) s[k] += a[i + k];
    readback.unmap();
    const n = s[4], nf = s[5];
    const psnr = (sse: number, cnt = n) => 10 * Math.log10(1 / Math.max(sse / cnt, 1e-12));
    return {
      psnrNoisy: psnr(s[0]), psnrDen: psnr(s[1]),
      psnrNoisyPen: psnr(s[8], s[10]), psnrDenPen: psnr(s[9], s[10]), penumbraPixels: s[10],
      biasDen: s[10] ? s[11] / s[10] : 0, // mean signed (denoised - reference) on the scored pixels
      flickerNoisy: nf ? s[2] / nf : NaN, flickerDen: nf ? s[3] / nf : NaN, pixels: n,
      nonFiniteInputs: s[6], nonFiniteDenoised: s[7],
    };
  };

  // ---- view
  // three canvases (one per panel, labels sit below each in the HTML; CSS stacks them on narrow screens)
  const canvases = [...document.querySelectorAll<HTMLCanvasElement>('canvas.panel')];
  const panelW = Math.max(200, Math.min(640, Math.round(canvases[0].clientWidth || 640)));
  const panelH = Math.round(panelW * H / W);
  const fmt = navigator.gpu.getPreferredCanvasFormat();
  const ctxs = canvases.map((c) => {
    c.width = panelW; c.height = panelH;
    const cx = c.getContext('webgpu')!;
    cx.configure({ device, format: fmt });
    return cx;
  });
  const viewModule = device.createShaderModule({ code: VIEW_WGSL });
  const viewPipe = device.createRenderPipeline({
    layout: 'auto', vertex: { module: viewModule, entryPoint: 'vs' },
    fragment: { module: viewModule, entryPoint: 'fs', targets: [{ format: fmt }] },
  });
  const viewUs = canvases.map(() => device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  // debug: replace the middle panel with a denoiser internal (e.g. debug=sampleCount.0&dscale=0.1),
  // or a public texture (reflections: debug=variance, the last dispatch's variance)
  const DEBUG = q.get('debug');
  const DSCALE = Number(q.get('dscale') ?? 1);
  const internal = (): GPUTexture | undefined => {
    if (!DEBUG) return undefined;
    const [field, idx] = DEBUG.split('.');
    const v = (denoiser as unknown as Record<string, GPUTexture | GPUTexture[]>)[field];
    return Array.isArray(v) ? v[Number(idx ?? 0)] : v;
  };
  const show = (den: GPUTexture) => {
    den = internal() ?? den;
    const enc = device.createCommandEncoder();
    canvases.forEach((canvas, panel) => {
      const b = new ArrayBuffer(32);
      new Float32Array(b).set([canvas.width, canvas.height, W, H]);
      new Uint32Array(b)[4] = signal === 'shadows' ? 0 : 1;
      new Float32Array(b)[5] = DEBUG ? DSCALE : 1;
      new Float32Array(b)[6] = Number(q.get('err') ?? 0); // error heat-map gain for the middle panel
      new Float32Array(b)[7] = panel; // which of the 3 textures this canvas shows
      device.queue.writeBuffer(viewUs[panel], 0, b);
      const bg = device.createBindGroup({
        layout: viewPipe.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: viewUs[panel] } }, ...[noisy, den, reference].map((t, i) => ({ binding: i + 1, resource: t.createView() }))],
      });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctxs[panel].getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      pass.setPipeline(viewPipe); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
    });
    device.queue.submit([enc.finish()]);
  };

  if (mode === 'eval') {
    const perFrame: ReturnType<typeof score> extends Promise<infer R> ? R[] : never = [];
    for (let f = 0; f < FRAMES; f++) {
      const den = step(f, true);
      const r = await score(den, f !== 0 && f !== CUT);
      perFrame.push(r);
      if (f % 10 === 0 || f === FRAMES - 1) { show(den); log(`frame ${f}: noisy ${r.psnrNoisy.toFixed(2)} dB  denoised ${r.psnrDen.toFixed(2)} dB  (penumbra ${r.psnrNoisyPen.toFixed(2)} -> ${r.psnrDenPen.toFixed(2)})  flicker ${r.flickerDen.toFixed(4)}`); }
      out.frame = f;
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    // "settled" frames: skip the first 8 frames after each history reset
    const settled = perFrame.filter((_, f) => !(f < 8 || (f >= CUT && f < CUT + 8)));
    const flick = perFrame.filter((r) => !Number.isNaN(r.flickerDen));
    const summary = {
      signal, width: W, height: H, frames: FRAMES, refSpp: REFSPP, cut: CUT, noHistory: NO_HISTORY, query: location.search,
      psnrNoisy: mean(perFrame.map((r) => r.psnrNoisy)),
      psnrDenoised: mean(perFrame.map((r) => r.psnrDen)),
      psnrDenoisedSettled: mean(settled.map((r) => r.psnrDen)),
      psnrDenoisedFirstFrame: perFrame[0].psnrDen,
      // shadows: only pixels whose reference is in (0.02, 0.98) — the penumbrae
      psnrNoisyPenumbra: mean(perFrame.map((r) => r.psnrNoisyPen)),
      psnrDenoisedPenumbra: mean(perFrame.map((r) => r.psnrDenPen)),
      psnrDenoisedPenumbraSettled: mean(settled.map((r) => r.psnrDenPen)),
      meanBiasDenoised: mean(perFrame.map((r) => r.biasDen)),
      psnrDenoisedAfterCut: perFrame[CUT]?.psnrDen,
      nonFiniteInputsTotal: perFrame.reduce((a, r) => a + r.nonFiniteInputs, 0),
      nonFiniteDenoisedTotal: perFrame.reduce((a, r) => a + r.nonFiniteDenoised, 0),
      flickerNoisy: mean(flick.map((r) => r.flickerNoisy)),
      flickerDenoised: mean(flick.map((r) => r.flickerDen)),
      // [psnrNoisy, psnrDen, psnrNoisyPen, psnrDenPen, flickerNoisy, flickerDen]
      perFrame: perFrame.map((r) => [r.psnrNoisy, r.psnrDen, r.psnrNoisyPen, r.psnrDenPen, r.flickerNoisy, r.flickerDen].map((x) => +x.toFixed(4))),
    };
    log(JSON.stringify({ ...summary, perFrame: undefined }, null, 1));
    out.results = summary;
    out.ready = true;
  } else if (mode === 'bench') {
    const WARM = 20, N = Number(q.get('n') ?? 100);
    const gpu: number[] = [];
    const wall: number[] = [];
    const perPass = new Map<string, number[]>();
    for (let i = 0; i < WARM + N; i++) {
      const f = i % FRAMES;
      renderScene(f, false);
      if (f === 0 || f === CUT) denoiser.resetHistory();
      await device.queue.onSubmittedWorkDone();
      const t0 = performance.now();
      denoiser.dispatch(inputs as never, guides, writeScene(f, REFSPP));
      await device.queue.onSubmittedWorkDone();
      const t1 = performance.now();
      await new Promise((r) => setTimeout(r, 0)); // let the timestamp mapAsync land
      if (i >= WARM) {
        wall.push(t1 - t0);
        const t = denoiser.gpuTimings?.get('total');
        if (t !== undefined) gpu.push(t);
        for (const [k, v] of denoiser.gpuTimings ?? []) { if (!perPass.has(k)) perPass.set(k, []); perPass.get(k)!.push(v); }
      }
    }
    const stats = (xs: number[]) => {
      const s = [...xs].sort((a, b) => a - b);
      return { median: s[Math.floor(s.length / 2)], min: s[0], p25: s[Math.floor(s.length * 0.25)], p90: s[Math.floor(s.length * 0.9)], n: s.length };
    };
    const passes = Object.fromEntries([...perPass].map(([k, v]) => { const st = stats(v); return [k, { median: +st.median.toFixed(4), p25: +st.p25.toFixed(4), min: +st.min.toFixed(4) }]; }));
    const results = { signal, width: W, height: H, gpuMs: gpu.length ? stats(gpu) : null, wallMs: stats(wall), passesMs: passes };
    log(JSON.stringify(results, null, 1));
    out.results = results;
    out.ready = true;
  } else {
    let f = 0;
    let seed = 0; // noise seed, advances every displayed frame (also while paused)
    const pauseBtn = document.querySelector<HTMLButtonElement>('#pause');
    const cutBtn = document.querySelector<HTMLButtonElement>('#cut');
    const hint = document.querySelector<HTMLElement>('#pathinfo');
    let pendingJump = -1; // manual camera cut target (displayed frame), -1 = none
    pauseBtn?.addEventListener('click', () => {
      paused = !paused;
      pauseBtn.textContent = paused ? 'Resume camera' : 'Pause camera';
    });
    cutBtn?.addEventListener('click', () => { pendingJump = f < VIEW_CUT ? VIEW_CUT : 0; });
    addEventListener('keydown', (e) => {
      if (e.code === 'Space') { e.preventDefault(); pauseBtn?.click(); }
      else if (e.key === 'c' || e.key === 'C') cutBtn?.click();
    });
    const tick = () => {
      // manual cut: jump to the other path; history is reset (the stochastic signal keeps updating while paused)
      const jumped = pendingJump >= 0;
      if (jumped) { f = pendingJump; pendingJump = -1; }
      const den = step(f, true, jumped, seed++);
      show(den);
      out.frame = f;
      if (hint) hint.textContent = `path ${f < VIEW_CUT ? 1 : 2}/2 - frame ${f % VIEW_CUT + 1}/${VIEW_CUT}${paused ? ' - camera paused' : ''}`;
      if (f === STOP_AT) {
        device.queue.onSubmittedWorkDone().then(() => { out.ready = true; });
        return;
      }
      // paused: camera holds still, noisy signal still re-rolls every frame
      if (!paused) f = (f + 1) % FRAMES;
      requestAnimationFrame(tick);
    };
    out.ready = STOP_AT < 0;
    tick();
  }
}

main().catch((e) => {
  console.error(e);
  out.error = String(e?.stack ?? e);
  log('ERROR: ' + out.error);
});
