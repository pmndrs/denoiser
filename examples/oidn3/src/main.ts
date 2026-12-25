// OIDN 3 (alpha) viewport denoisers next to the OIDN 2 networks, on one GPUDevice.
//
// The page shows one noisy path-traced frame through each single-frame denoiser. "Run benchmark"
// (or ?bench=1, for run.mjs) measures every scene and sample count against its converged
// reference, and warm frame times at 512x512, 1280x720 and 1920x1080. "Run temporal benchmark"
// (?bench=temporal) runs the temporal denoise + upscale filter on a capture sequence, see
// temporal.ts. ?bench=all does both. Results land on window.__oidn3.
import { TiledEngine } from 'denoiser';
import { WgslRuntime } from 'denoiser/wgsl';
import { Oidn3SpatialDenoiser } from '@pmndrs/denoiser-oidn3';
import { ensureWebGPU, demoFooter } from '../../_shared/chrome';
import { mountShell, ui } from '../../_shared/shell';
import { benchTemporal } from './temporal';

const { panel } = mountShell({ id: 'oidn3' });
const params = new URLSearchParams(location.search);
const statusEl = document.querySelector<HTMLElement>('#status')!;
const viewsEl = document.querySelector<HTMLElement>('#views')!;
const tablesEl = document.querySelector<HTMLElement>('#tables')!;
const status = (m: string) => { statusEl.textContent = m; console.log(m); };
const F16 = (globalThis as unknown as { Float16Array: Float32ArrayConstructor }).Float16Array;

const SCENES = ['spheres', 'eiffel'];
const SPP = [1, 2, 4, 8, 16];
const SIZES: [number, number][] = [[512, 512], [1280, 720], [1920, 1080]];
// The OIDN 2 models that take the same inputs (HDR color + albedo + normal)
const OIDN2 = [
  { id: 'oidn2-small', label: 'OIDN 2 small', model: 'rt_hdr_alb_nrm_small' },
  { id: 'oidn2', label: 'OIDN 2', model: 'rt_hdr_alb_nrm' },
  { id: 'oidn2-large', label: 'OIDN 2 large', model: 'rt_hdr_calb_cnrm_large' },
];

interface Img { w: number; h: number; rgb: Float32Array }
interface Arm { id: string; label: string; run(inputs: Inputs): Promise<GPUTexture> }
interface Inputs { color: GPUTexture; albedo: GPUTexture; normal: GPUTexture }

const state: { ready: boolean; error?: string; adapter?: string; quality: unknown[]; speed: unknown[]; temporal?: unknown } =
  { ready: false, quality: [], speed: [] };
(window as unknown as { __oidn3: typeof state }).__oidn3 = state;

// ---- images -----------------------------------------------------------------

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toSrgb = (v: number) => {
  const x = Math.min(Math.max(v, 0), 1);
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
};

const cache = new Map<string, Promise<Img>>();
/** A scene PNG as float RGB: 'linear' decodes sRGB, 'normal' maps to [-1, 1], 'srgb' keeps the display values. */
function loadPng(url: string, kind: 'linear' | 'normal' | 'srgb'): Promise<Img> {
  const key = `${url}:${kind}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' });
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const px = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const rgb = new Float32Array(bitmap.width * bitmap.height * 3);
      for (let i = 0; i < bitmap.width * bitmap.height; i++)
        for (let c = 0; c < 3; c++) {
          const v = px[i * 4 + c] / 255;
          rgb[i * 3 + c] = kind === 'linear' ? toLinear(v) : kind === 'normal' ? v * 2 - 1 : v;
        }
      return { w: bitmap.width, h: bitmap.height, rgb };
    })();
    cache.set(key, p);
  }
  return p;
}

/** Repeat an image to another size (for timing at sizes we have no render for). */
function tile(img: Img, w: number, h: number): Img {
  if (img.w === w && img.h === h) return img;
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((y % img.h) * img.w + (x % img.w)) * 3;
      rgb.set(img.rgb.subarray(s, s + 3), (y * w + x) * 3);
    }
  return { w, h, rgb };
}

function toTexture(device: GPUDevice, img: Img): GPUTexture {
  const half = new F16(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    half[i * 4] = img.rgb[i * 3];
    half[i * 4 + 1] = img.rgb[i * 3 + 1];
    half[i * 4 + 2] = img.rgb[i * 3 + 2];
    half[i * 4 + 3] = 1;
  }
  const tex = device.createTexture({
    size: [img.w, img.h], format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: tex }, half as unknown as BufferSource, { bytesPerRow: img.w * 8 }, [img.w, img.h]);
  return tex;
}

async function readTexture(device: GPUDevice, tex: GPUTexture): Promise<Img> {
  const { width: w, height: h } = tex;
  const bpr = Math.ceil((w * 8) / 256) * 256;
  const buf = device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const mapped = buf.getMappedRange();
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const row = new F16(mapped, y * bpr, w * 4);
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = row[x * 4 + c];
  }
  buf.unmap();
  buf.destroy();
  return { w, h, rgb };
}

/** PSNR in display space (sRGB, clamped) of a linear image against an sRGB reference. */
function psnr(linear: Img, reference: Img): number {
  let se = 0;
  for (let i = 0; i < linear.rgb.length; i++) se += (toSrgb(linear.rgb[i]) - reference.rgb[i]) ** 2;
  return 10 * Math.log10(linear.rgb.length / se);
}

function draw(canvas: HTMLCanvasElement, img: Img, linear: boolean) {
  canvas.width = img.w;
  canvas.height = img.h;
  const data = new ImageData(img.w, img.h);
  for (let i = 0; i < img.w * img.h; i++) {
    for (let c = 0; c < 3; c++) {
      const v = img.rgb[i * 3 + c];
      data.data[i * 4 + c] = Math.round((linear ? toSrgb(v) : v) * 255);
    }
    data.data[i * 4 + 3] = 255;
  }
  canvas.getContext('2d')!.putImageData(data, 0, 0);
}

// ---- denoisers --------------------------------------------------------------

let device: GPUDevice;
const arms: Arm[] = [];

async function setup() {
  status('Loading weights and compiling…');
  // OIDN 2 on the hand-written WGSL runtime; its device (adapter max limits) serves both
  const runtime = new WgslRuntime({ tzaUrl: '/tzas' });
  const outputs = new Map<string, GPUTexture>();
  const output = (id: string, w: number, h: number) => {
    let t = outputs.get(id);
    if (!t || t.width !== w || t.height !== h) {
      t?.destroy();
      t = device.createTexture({ size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC });
      outputs.set(id, t);
    }
    return t;
  };
  const oidn2: Arm[] = [];
  for (const m of OIDN2) {
    const engine = await TiledEngine.load(runtime, { name: m.model, channels: 9, precision: 'fp16' });
    device ??= engine.device;
    oidn2.push({
      id: m.id, label: m.label,
      run: async (inputs) => {
        const out = output(m.id, inputs.color.width, inputs.color.height);
        await engine.denoiseTextures(inputs, { hdr: true, srgb: false, outputTexture: out });
        return out;
      },
    });
  }

  const oidn3 = await Oidn3SpatialDenoiser.create(device, { weights: '/oidn3/rtvsd_col_alb_nrm_i8.tza', tuning: new URLSearchParams(location.search).get('matrix') === '1' ? { matrix: true } : {} });
  arms.push({
    id: 'oidn3', label: 'OIDN 3 spatial',
    run: async (inputs) => {
      const out = await oidn3.denoise(inputs);
      await device.queue.onSubmittedWorkDone();
      return out;
    },
  }, ...oidn2);
  state.adapter = device.adapterInfo?.description || device.adapterInfo?.device || '';
}

async function sceneInputs(scene: string, spp: number, size?: [number, number]) {
  const base = `/scenes/${scene}`;
  let [color, albedo, normal, reference] = await Promise.all([
    loadPng(`${base}/spp${spp}.png`, 'linear'), loadPng(`${base}/albedo.png`, 'linear'),
    loadPng(`${base}/normal.png`, 'normal'), loadPng(`${base}/reference.png`, 'srgb'),
  ]);
  if (size) [color, albedo, normal] = [color, albedo, normal].map((i) => tile(i, size[0], size[1]));
  const inputs: Inputs = { color: toTexture(device, color), albedo: toTexture(device, albedo), normal: toTexture(device, normal) };
  return { inputs, color, reference, destroy: () => Object.values(inputs).forEach((t) => t.destroy()) };
}

// ---- interactive view -------------------------------------------------------

const view = { scene: 'spheres', spp: 4 };
const figures = new Map<string, { canvas: HTMLCanvasElement; caption: HTMLElement }>();
function figure(id: string) {
  let f = figures.get(id);
  if (!f) {
    const el = document.createElement('figure');
    const canvas = document.createElement('canvas');
    const caption = document.createElement('figcaption');
    el.append(canvas, caption);
    viewsEl.append(el);
    f = { canvas, caption };
    figures.set(id, f);
  }
  return f;
}

let busy = false;
async function show() {
  if (busy) return;
  busy = true;
  try {
    const s = await sceneInputs(view.scene, view.spp);
    const noisy = figure('noisy');
    draw(noisy.canvas, s.color, true);
    noisy.caption.innerHTML = `<b>Noisy</b>, ${view.spp} spp<br>${psnr(s.color, s.reference).toFixed(2)} dB`;
    for (const arm of arms) {
      await arm.run(s.inputs); // warm up: pipelines for this size
      const t0 = performance.now();
      const out = await arm.run(s.inputs);
      const ms = performance.now() - t0;
      const img = await readTexture(device, out);
      const f = figure(arm.id);
      draw(f.canvas, img, true);
      f.caption.innerHTML = `<b>${arm.label}</b><br>${psnr(img, s.reference).toFixed(2)} dB, ${ms.toFixed(1)} ms`;
    }
    const ref = figure('reference');
    draw(ref.canvas, s.reference, false);
    ref.caption.innerHTML = '<b>Reference</b><br>converged render';
    s.destroy();
    status(`${state.adapter} · PSNR against the reference, in display space. Times are one warm frame at ${s.color.w}×${s.color.h}.`);
  } finally {
    busy = false;
  }
}

// ---- benchmark --------------------------------------------------------------

function table(title: string, head: string[], rows: (string | number)[][]) {
  const h = document.createElement('h3');
  h.textContent = title;
  const t = document.createElement('table');
  t.innerHTML = `<tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr>` +
    rows.map((r) => `<tr>${r.map((c) => `<td>${typeof c === 'number' ? c.toFixed(2) : c}</td>`).join('')}</tr>`).join('');
  tablesEl.append(h, t);
}

async function temporalBench(rounds: number) {
  state.temporal = await benchTemporal({ device, arms, readTexture, status, table }, {
    rounds,
    frames: Number(params.get('frames') ?? 16),
    warmup: 4,
    double: params.get('double') ?? 'oidn3-bench-1024',
    full: params.get('capture') ?? 'oidn3-bench-512',
    half: params.get('half') ?? 'oidn3-bench-256',
    halfJitter: params.get('halfJitter') ?? 'oidn3-bench-256-jitter',
  });
  status('Temporal benchmark done.');
}

async function bench(rounds: number) {
  state.quality = [];
  state.speed = [];

  // Quality: PSNR against the converged reference
  const qRows: (string | number)[][] = [];
  for (const scene of SCENES)
    for (const spp of SPP) {
      status(`Quality: ${scene}, ${spp} spp…`);
      const s = await sceneInputs(scene, spp);
      const row: Record<string, number> = { noisy: psnr(s.color, s.reference) };
      for (const arm of arms) row[arm.id] = psnr(await readTexture(device, await arm.run(s.inputs)), s.reference);
      s.destroy();
      state.quality.push({ scene, spp, psnr: row });
      qRows.push([`${scene}, ${spp} spp`, row.noisy, ...arms.map((a) => row[a.id])]);
    }
  table('Quality: PSNR (dB) against the converged reference', ['', 'noisy', ...arms.map((a) => a.label)], qRows);

  // Speed: warm frames, one of each denoiser per round so they share whatever else the GPU is doing
  const sRows: (string | number)[][] = [];
  for (const size of SIZES) {
    status(`Speed: ${size[0]}×${size[1]}…`);
    const s = await sceneInputs('spheres', 4, size);
    const times = new Map<string, number[]>(arms.map((a) => [a.id, []]));
    const cold: Record<string, number> = {};
    for (const arm of arms) {
      const t0 = performance.now();
      await arm.run(s.inputs);
      cold[arm.id] = performance.now() - t0;
      await arm.run(s.inputs);
    }
    for (let r = 0; r < rounds; r++)
      for (const arm of arms) {
        const t0 = performance.now();
        await arm.run(s.inputs);
        times.get(arm.id)!.push(performance.now() - t0);
      }
    s.destroy();
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    const row = Object.fromEntries(arms.map((a) => [a.id, { median: median(times.get(a.id)!), min: Math.min(...times.get(a.id)!), cold: cold[a.id] }]));
    state.speed.push({ width: size[0], height: size[1], ms: row });
    sRows.push([`${size[0]}×${size[1]}`, ...arms.map((a) => row[a.id].median)]);
  }
  table(`Speed: ms per frame, median of ${rounds} (${state.adapter})`, ['', ...arms.map((a) => a.label)], sRows);
  status('Benchmark done.');
}

// ---- page -------------------------------------------------------------------

async function main() {
  if (!(await ensureWebGPU())) return;
  await setup();
  panel.append(
    ui.group('Scene', ui.segmented({
      options: SCENES.map((s) => ({ value: s, label: s })), value: view.scene,
      onChange: (v: string) => { view.scene = v; void show(); },
    }).el),
    ui.group('Samples', ui.segmented({
      options: SPP.map((s) => ({ value: String(s), label: String(s) })), value: String(view.spp),
      onChange: (v: string) => { view.spp = Number(v); void show(); },
    }).el, 'per pixel'),
  );
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('button.run')];
  const click = (id: string, run: () => Promise<void>) => {
    document.querySelector<HTMLButtonElement>(id)!.onclick = async () => {
      buttons.forEach((b) => (b.disabled = true));
      tablesEl.textContent = '';
      try { await run(); } catch (err) { status(`Error: ${(err as Error).message}`); } finally { buttons.forEach((b) => (b.disabled = false)); }
    };
  };
  click('#bench', () => bench(10));
  click('#bench-temporal', () => temporalBench(10));
  const mode = params.get('bench');
  if (mode) {
    const rounds = Number(params.get('rounds') ?? 10);
    if (mode !== 'temporal') await bench(rounds);
    if (mode === 'temporal' || mode === 'all') await temporalBench(rounds);
  } else {
    await show();
  }
  state.ready = true;
}

demoFooter('oidn3');
main().catch((err) => {
  state.error = String(err?.stack ?? err);
  status(`Error: ${err?.message ?? err}`);
});
