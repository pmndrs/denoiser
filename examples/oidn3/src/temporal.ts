// Benchmark of the OIDN 3 temporal denoise + upscale filter on a capture sequence
// (docs/research/rt-denoiser/CAPTURE-FORMAT.md), next to the single-frame denoisers.
//
// Captures come from `node tools/rt-capture/gen-synthetic.mjs` (see ../README.md) and are served
// under /captures.
import { Oidn3TemporalDenoiser } from '@pmndrs/denoiser-oidn3';
import type { Oidn3TemporalInputs } from '@pmndrs/denoiser-oidn3';

const JITTER_SIGN = Number(new URLSearchParams(location.search).get('jitterSign') ?? -1);
const F16 = (globalThis as unknown as { Float16Array: Float32ArrayConstructor }).Float16Array;

export interface SpatialArm {
  id: string;
  label: string;
  run(inputs: { color: GPUTexture; albedo: GPUTexture; normal: GPUTexture }): Promise<GPUTexture>;
}
interface Img { w: number; h: number; rgb: Float32Array }
export interface TemporalHost {
  device: GPUDevice;
  arms: SpatialArm[];
  readTexture(device: GPUDevice, tex: GPUTexture): Promise<Img>;
  status(message: string): void;
  table(title: string, head: string[], rows: (string | number)[][]): void;
}

/** The buffers of one capture frame, as the OIDN 3 temporal filter takes them. */
interface Frame {
  w: number;
  h: number;
  color: Float32Array;
  diffuseAlbedo: Float32Array;
  specularAlbedo: Float32Array;
  normal: Float32Array;
  roughness: Float32Array;
  depth: Float32Array;
  motion: Float32Array;
  reference: Float32Array;
  jitter: [number, number];
  motionScale: [number, number];
}

const CHANNELS = { color: 3, diffuseAlbedo: 3, specularAlbedo: 3, normal: 3, roughness: 1, depth: 1, motion: 3 } as const;
type Buffer = keyof typeof CHANNELS;

async function loadFrame(capture: string, index: number): Promise<Frame> {
  const base = `/captures/${capture}`;
  const manifest = await (await fetch(`${base}/capture.json`)).json();
  const { width: w, height: h } = manifest;
  const buf = async (name: string) => {
    const r = await fetch(`${base}/frame_${String(index).padStart(4, '0')}/${name}.f32`);
    if (!r.ok) throw new Error(`capture ${capture}: no ${name} for frame ${index} (run gen-synthetic, see examples/oidn3/README.md)`);
    return new Float32Array(await r.arrayBuffer());
  };
  const [diffuse, specular, albedo, f0, normal, roughness, viewz, motion2, motionZ, diffuseRef, specularRef] = await Promise.all(
    ['diffuse', 'specular', 'albedo', 'f0', 'normal', 'roughness', 'viewz', 'motion', 'motion_z', 'diffuse_ref', 'specular_ref'].map(buf),
  );
  const n = w * h;
  const color = new Float32Array(n * 3);
  const reference = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    color[i] = diffuse[i] * albedo[i] + specular[i] * f0[i];
    reference[i] = diffuseRef[i] * albedo[i] + specularRef[i] * f0[i];
  }
  // The capture's motion is an NDC delta (current - previous, +y up) and its view z is negative in
  // front of the camera. OIDN 3 wants the pixel offset to the previous position (motionScale below),
  // positive linear depth, and the depth the point had then minus its depth now.
  const depth = viewz.map((z) => -z);
  const motion = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    motion[i * 3] = motion2[i * 2];
    motion[i * 3 + 1] = motion2[i * 2 + 1];
    motion[i * 3 + 2] = -motionZ[i];
  }
  // The capture's jitter moves the sample off the pixel centre; OIDN 3's is the offset from an
  // output pixel back to the input sample grid: the opposite sign. (?jitterSign=1 runs the other
  // convention, to show the difference.)
  const j = manifest.frames[index].camera.jitter ?? [0, 0];
  return {
    w, h, color, diffuseAlbedo: albedo, specularAlbedo: f0, normal, roughness, depth, motion, reference,
    jitter: [JITTER_SIGN * j[0], JITTER_SIGN * j[1]],
    motionScale: [-0.5 * w, 0.5 * h],
  };
}

/**
 * The reference of a frame from a capture rendered at twice the resolution, 2x2 box filtered: an
 * anti-aliased ground truth. (The captures' own references are one sample at each pixel centre.)
 */
async function loadSupersampled(capture: string, index: number): Promise<Float32Array> {
  const base = `/captures/${capture}`;
  const { width: w, height: h } = await (await fetch(`${base}/capture.json`)).json();
  const buf = async (name: string) => {
    const r = await fetch(`${base}/frame_${String(index).padStart(4, '0')}/${name}.f32`);
    if (!r.ok) throw new Error(`capture ${capture}: no ${name} for frame ${index} (run gen-synthetic, see examples/oidn3/README.md)`);
    return new Float32Array(await r.arrayBuffer());
  };
  const [albedo, f0, diffuse, specular] = await Promise.all(['albedo', 'f0', 'diffuse_ref', 'specular_ref'].map(buf));
  const W = w / 2, H = h / 2;
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, o = ((y >> 1) * W + (x >> 1)) * 3;
      for (let c = 0; c < 3; c++) out[o + c] += 0.25 * (diffuse[i + c] * albedo[i + c] + specular[i + c] * f0[i + c]);
    }
  return out;
}

/** Repeat a frame to another size (for timing at sizes we have no capture for). */
function tile(f: Frame, w: number, h: number): Frame {
  const out = { ...f, w, h } as Frame;
  for (const [name, c] of Object.entries(CHANNELS) as [Buffer, number][]) {
    const src = f[name];
    const dst = new Float32Array(w * h * c);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const s = ((y % f.h) * f.w + (x % f.w)) * c;
        for (let k = 0; k < c; k++) dst[(y * w + x) * c + k] = src[s + k];
      }
    out[name] = dst;
  }
  return out;
}

function texture(device: GPUDevice, data: Float32Array, w: number, h: number, channels: number, float32: boolean): GPUTexture {
  // depth and motion keep full precision; the rest fits half floats
  const rgba = new (float32 ? Float32Array : F16)(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < channels; c++) rgba[i * 4 + c] = data[i * channels + c];
    rgba[i * 4 + 3] = 1;
  }
  const tex = device.createTexture({
    size: [w, h], format: float32 ? 'rgba32float' : 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: tex }, rgba as unknown as BufferSource, { bytesPerRow: w * (float32 ? 16 : 8) }, [w, h]);
  return tex;
}

function upload(device: GPUDevice, f: Frame) {
  const t = {} as Record<Buffer, GPUTexture>;
  for (const [name, c] of Object.entries(CHANNELS) as [Buffer, number][])
    t[name] = texture(device, f[name], f.w, f.h, c, name === 'depth' || name === 'motion');
  const temporal: Oidn3TemporalInputs = { ...t, jitter: f.jitter, motionScale: f.motionScale };
  const spatial = { color: t.color, albedo: t.diffuseAlbedo, normal: t.normal };
  return { temporal, spatial, destroy: () => Object.values(t).forEach((x) => x.destroy()) };
}

// HDR error metric: tonemapped x / (1 + x), gamma 2.2 (as examples/eval)
const tm = (v: number) => Math.pow(Math.max(v, 0) / (1 + Math.max(v, 0)), 1 / 2.2);
/** Tonemapped error image, its PSNR, and how much the error changed since the previous frame. */
function score(rgb: Float32Array, reference: Float32Array, previous?: Float32Array) {
  const error = new Float32Array(rgb.length);
  let se = 0;
  let change = 0;
  for (let i = 0; i < rgb.length; i++) {
    const e = tm(rgb[i]) - tm(reference[i]);
    error[i] = e;
    se += e * e;
    if (previous) change += Math.abs(e - previous[i]);
  }
  return { error, psnr: 10 * Math.log10(rgb.length / se), flicker: previous ? change / rgb.length : NaN };
}

/** 2x bilinear upscale (pixel centres aligned). */
function upscale2(rgb: Float32Array, w: number, h: number): Float32Array {
  const W = w * 2, H = h * 2;
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(Math.max((y + 0.5) / 2 - 0.5, 0), h - 1);
    const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, h - 1), fy = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = Math.min(Math.max((x + 0.5) / 2 - 0.5, 0), w - 1);
      const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, w - 1), fx = sx - x0;
      for (let c = 0; c < 3; c++) {
        const a = rgb[(y0 * w + x0) * 3 + c] * (1 - fx) + rgb[(y0 * w + x1) * 3 + c] * fx;
        const b = rgb[(y1 * w + x0) * 3 + c] * (1 - fx) + rgb[(y1 * w + x1) * 3 + c] * fx;
        out[(y * W + x) * 3 + c] = a * (1 - fy) + b * fy;
      }
    }
  }
  return out;
}

interface Tally { psnr: number[]; psnrAA: number[]; flicker: number[]; previous?: Float32Array }
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export interface TemporalOptions {
  rounds: number;
  frames: number;
  /** captures: twice the resolution (for the anti-aliased reference), full, half, half with jitter */
  double: string;
  full: string;
  half: string;
  halfJitter: string;
  /** frames to skip in the averages while the history fills */
  warmup: number;
}

export async function benchTemporal(host: TemporalHost, o: TemporalOptions) {
  const { device, arms, status, table } = host;
  const temporal = await Oidn3TemporalDenoiser.create(device, { weights: '/oidn3/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza', tuning: new URLSearchParams(location.search).get('matrix') === '1' ? { matrix: true } : {} });
  const read = async (tex: GPUTexture) => (await host.readTexture(device, tex)).rgb;
  const result: { quality?: unknown; upscale?: unknown; speed: unknown[] } = { speed: [] };
  const T = { id: 'oidn3-temporal', label: 'OIDN 3 temporal' };
  // PSNR against the point-sampled reference (one sample at each pixel centre) and against the
  // anti-aliased one; flicker = mean change of the error image from one frame to the next
  const HEAD = ['', 'point-sampled ref', 'anti-aliased ref, first frame', `anti-aliased ref, frames ${o.warmup + 1}+`, 'flicker ×1000'];

  // ---- quality at 1x: every denoiser on the same frames
  {
    const ids = ['noisy', T.id, ...arms.map((a) => a.id)];
    const tally = new Map<string, Tally>(ids.map((id) => [id, { psnr: [], psnrAA: [], flicker: [] }]));
    const add = (id: string, rgb: Float32Array, reference: Float32Array, antialiased: Float32Array) => {
      const t = tally.get(id)!;
      t.psnr.push(score(rgb, reference).psnr);
      const s = score(rgb, antialiased, t.previous);
      t.previous = s.error;
      t.psnrAA.push(s.psnr);
      t.flicker.push(s.flicker);
    };
    temporal.reset();
    let size = '';
    for (let i = 0; i < o.frames; i++) {
      status(`Temporal quality: frame ${i + 1} of ${o.frames}…`);
      const [f, aa] = await Promise.all([loadFrame(o.full, i), loadSupersampled(o.double, i)]);
      size = `${f.w}×${f.h}`;
      const t = upload(device, f);
      add('noisy', f.color, f.reference, aa);
      add(T.id, await read(await temporal.denoise(t.temporal)), f.reference, aa);
      for (const arm of arms) add(arm.id, await read(await arm.run(t.spatial)), f.reference, aa);
      t.destroy();
    }
    const labels = ['noisy', T.label, ...arms.map((a) => a.label)];
    const rows = ids.map((id, k) => {
      const t = tally.get(id)!;
      return [labels[k], mean(t.psnr.slice(o.warmup)), t.psnrAA[0], mean(t.psnrAA.slice(o.warmup)), 1000 * mean(t.flicker.slice(o.warmup))];
    });
    table(`Sequence (${size}, ${o.frames} frames): PSNR (dB)`, HEAD, rows);
    result.quality = { size, frames: o.frames, warmup: o.warmup, arms: Object.fromEntries(ids.map((id) => [id, { psnr: tally.get(id)!.psnr, psnrAA: tally.get(id)!.psnrAA, flicker: tally.get(id)!.flicker }])) };
  }

  // ---- 2x upscale: half resolution (jittered) in, against the full resolution reference.
  // The single-frame denoisers run on the unjittered half resolution frames and are upscaled bilinearly.
  {
    const ids = [T.id, ...arms.map((a) => a.id)];
    const tally = new Map<string, Tally>(ids.map((id) => [id, { psnr: [], psnrAA: [], flicker: [] }]));
    const add = (id: string, rgb: Float32Array, reference: Float32Array, antialiased: Float32Array) => {
      const t = tally.get(id)!;
      t.psnr.push(score(rgb, reference).psnr);
      const s = score(rgb, antialiased, t.previous);
      t.previous = s.error;
      t.psnrAA.push(s.psnr);
      t.flicker.push(s.flicker);
    };
    temporal.reset();
    let size = '';
    for (let i = 0; i < o.frames; i++) {
      status(`Temporal upscale: frame ${i + 1} of ${o.frames}…`);
      const [full, half, jittered, aa] = await Promise.all([loadFrame(o.full, i), loadFrame(o.half, i), loadFrame(o.halfJitter, i), loadSupersampled(o.double, i)]);
      size = `${half.w}×${half.h} → ${full.w}×${full.h}`;
      const tj = upload(device, jittered);
      add(T.id, await read(await temporal.denoise({ ...tj.temporal, outputWidth: full.w, outputHeight: full.h })), full.reference, aa);
      tj.destroy();
      const th = upload(device, half);
      for (const arm of arms) add(arm.id, upscale2(await read(await arm.run(th.spatial)), half.w, half.h), full.reference, aa);
      th.destroy();
    }
    const labels = [`${T.label} (2x)`, ...arms.map((a) => `${a.label} + bilinear`)];
    const rows = ids.map((id, k) => {
      const t = tally.get(id)!;
      return [labels[k], mean(t.psnr.slice(o.warmup)), t.psnrAA[0], mean(t.psnrAA.slice(o.warmup)), 1000 * mean(t.flicker.slice(o.warmup))];
    });
    table(`2x upscale (${size}): PSNR (dB) at the output resolution`, HEAD, rows);
    result.upscale = { size, frames: o.frames, warmup: o.warmup, arms: Object.fromEntries(ids.map((id) => [id, { psnr: tally.get(id)!.psnr, psnrAA: tally.get(id)!.psnrAA, flicker: tally.get(id)!.flicker }])) };
  }

  // ---- speed: warm frames, one of each per round so they share whatever else the GPU is doing
  {
    const base = await loadFrame(o.full, 0);
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    const rows: (string | number)[][] = [];
    const SIZES: [number, number][] = [[512, 512], [1280, 720], [1920, 1080]];
    for (const [w, h] of SIZES) {
      status(`Temporal speed: ${w}×${h}…`);
      const full = upload(device, tile(base, w, h));
      const half = upload(device, tile(base, w / 2, h / 2));
      // a second instance for the upscaling arm, so neither rebuilds between rounds
      const upscaler = await Oidn3TemporalDenoiser.create(device, { weights: '/oidn3/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza', tuning: new URLSearchParams(location.search).get('matrix') === '1' ? { matrix: true } : {} });
      const runs: { id: string; run: () => Promise<unknown> }[] = [
        { id: T.id, run: () => temporal.denoise(full.temporal) },
        { id: `${T.id}-2x`, run: () => upscaler.denoise({ ...half.temporal, outputWidth: w, outputHeight: h }) },
        ...arms.map((a) => ({ id: a.id, run: () => a.run(full.spatial) })),
      ];
      const timed = async (run: () => Promise<unknown>) => {
        const t0 = performance.now();
        await run();
        await device.queue.onSubmittedWorkDone();
        return performance.now() - t0;
      };
      const times = new Map<string, number[]>(runs.map((r) => [r.id, []]));
      for (const r of runs) { await timed(r.run); await timed(r.run); }
      for (let k = 0; k < o.rounds; k++) for (const r of runs) times.get(r.id)!.push(await timed(r.run));
      full.destroy();
      half.destroy();
      upscaler.dispose();
      const ms = Object.fromEntries(runs.map((r) => [r.id, { median: median(times.get(r.id)!), min: Math.min(...times.get(r.id)!) }]));
      result.speed.push({ width: w, height: h, ms });
      rows.push([`${w}×${h}`, ...runs.map((r) => ms[r.id].median)]);
    }
    table(`Speed at the output size: ms per frame, median of ${o.rounds}`, ['output', T.label, `${T.label}, 2x upscale`, ...arms.map((a) => a.label)], rows);
  }
  temporal.dispose();
  return result;
}
