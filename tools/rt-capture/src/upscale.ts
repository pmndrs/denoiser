// Upscale stage of the jitter bench (issue #51): one denoiser arm's render-resolution frames -> remodulate -> @pmndrs/upscaler
// (temporal path, its own jitter sequence) -> display-resolution frames, written for the scorer (jitter-edges-display.mjs) and the viewer
// (view.html). The same page mode also turns a display-resolution reference capture into the same layout, so it is one more arm.
//
//   ?mode=upscale&capture=<name>&input=<what>&output=<folder>[&guides=<capture>][&ratio=2][&exposure=1][&png=1][&frames=N][&<upscaler setting>=<value>]
//
//   input   output:<capture>/<arm>      outputs/<capture>/<arm>/frame_NNNN/diffuse.f32 (a replay or a native output)
//           capture:<capture>:<buffer>  a 3-channel buffer of a capture with the same frames (diffuse = raw, diffuse_ref, diffuse_phase_ref)
//           display:<capture>[,<capture>...]  display-resolution reference capture(s) (`beauty_ref_a` / `_b`, pathtracer shootout-dref): no upscaler,
//                                       frame of pose p is written as frame p (a still: every frame is pose 0, written once as frame 1); also
//                                       writes lum_a.f32 / lum_b.f32, the two independent halves (lum.f32 and the PNG are their mean)
//   &stage=render: no upscaler; writes the upscaler's INPUT (the arm x albedo, or the arm alone with &remodulate=0), each render pixel
//   repeated, so the viewer can show the denoiser's own output next to the upscaled one. Upscaler settings are query keys too, e.g.
//   &detectShadingChanges=false, &lockThinFeatures=false, &sharpness=0, &debugView=7 (its debug pictures: 2 disocclusion, 4 history age,
//   5 locks, 7 shading change, 8 reactivity).
//   capture (or guides=<capture>, e.g. its centre-guide twin) supplies albedo, viewz, motion and camera.jitter. Colour = diffuse x albedo (the demodulated signal remodulated by the guide).
//
// Writes outputs/<capture>/<output>/frame_NNNN/lum.f32 (display res, 1 channel, Rec. 709 luminance of the linear output) and beauty.png
// (exposure, clamp, sRGB; for looking at), and up.json. Frame 0 is skipped: the upscaler's sequence starts at phase 1 after configure(), and
// the capture's frame f was traced at phase f, so feeding it frames 1.. keeps both in step (checked every frame against camera.jitter).
import { CaptureClient, frameDir, type CaptureManifest } from './format';
import { readTexture } from './gpu-readback';
import { loadManifest } from './replay';

declare const __RT_UPSCALER_CORE__: string | null;

interface CoreLike {
  settings: Record<string, unknown>;
  configure(c: Record<string, unknown>): void;
  prepare(): Promise<void>;
  beginFrame(): { x: number; y: number } | null;
  dispatch(inputs: Record<string, unknown>, camera: { near: number; far: number; perspective: boolean }): void;
  readonly output: GPUTexture;
  readonly jitterPhaseCount: number;
  dispose(): void;
}

export interface UpscaleSummary { capture: string; input: string; outputDir: string; frames: number; width: number; height: number; settings?: Record<string, unknown> }

const srgb = (v: number) => { const c = Math.min(1, Math.max(0, v)); return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)); };

export async function upscaleFromQuery(device: GPUDevice, q: URLSearchParams, opts: { log?: (s: string) => void; onFrame?: (i: number) => void } = {}): Promise<UpscaleSummary> {
  const log = opts.log ?? (() => {});
  const capture = q.get('capture');
  const input = q.get('input');
  const output = q.get('output');
  if (!capture || !input || !output) throw new Error('upscale: needs capture, input and output');
  const ratio = Number(q.get('ratio') ?? 2);
  const exposure = Number(q.get('exposure') ?? 1);
  const png = q.get('png') !== '0';
  const client = new CaptureClient();
  const guides = q.get('guides') ?? capture;
  const m: CaptureManifest = await loadManifest(guides, client);
  const W = m.width, H = m.height, N = W * H;
  const DW = Math.round(W * ratio), DH = Math.round(H * ratio), DN = DW * DH;
  const F = Math.min(m.frames.length, Number(q.get('frames') ?? m.frames.length));
  const outDir = `outputs/${capture}/${output}`;
  await client.rm(outDir);
  const canvas = png ? new OffscreenCanvas(DW, DH) : null;
  const ctx = canvas?.getContext('2d') ?? null;
  const pending: Promise<unknown>[] = [];

  /** Writes one display-resolution frame (rgb, linear) as lum.f32 + beauty.png. */
  const lumOf = (rgb: Float32Array) => {
    const lum = new Float32Array(DN);
    for (let i = 0; i < DN; i++) { const l = 0.2126 * rgb[3 * i] + 0.7152 * rgb[3 * i + 1] + 0.0722 * rgb[3 * i + 2]; lum[i] = Number.isFinite(l) ? l : 0; }
    return lum;
  };
  const write = async (f: number, rgb: Float32Array, halves?: Float32Array[]) => {
    pending.push(client.put(`${outDir}/${frameDir(f)}/lum.f32`, lumOf(rgb).buffer as ArrayBuffer));
    halves?.forEach((h, k) => pending.push(client.put(`${outDir}/${frameDir(f)}/lum_${'ab'[k]}.f32`, lumOf(h).buffer as ArrayBuffer)));
    if (canvas && ctx) {
      const img = ctx.createImageData(DW, DH);
      for (let i = 0; i < DN; i++) {
        img.data[4 * i] = srgb(rgb[3 * i] * exposure); img.data[4 * i + 1] = srgb(rgb[3 * i + 1] * exposure); img.data[4 * i + 2] = srgb(rgb[3 * i + 2] * exposure); img.data[4 * i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      pending.push(client.put(`${outDir}/${frameDir(f)}/beauty.png`, blob));
    }
    if (pending.length > 16) { await Promise.all(pending); pending.length = 0; }
    opts.onFrame?.(f);
  };

  const srcOf = (f: number): string => {
    if (input.startsWith('output:')) return `outputs/${input.slice(7)}/${frameDir(f)}/diffuse.f32`;
    if (input.startsWith('capture:')) { const [c, b] = input.slice(8).split(':'); return `captures/${c}/${frameDir(f)}/${b}.f32`; }
    throw new Error(`upscale: input=${input}: output:<capture>/<arm> | capture:<capture>:<buffer> | display:<capture>`);
  };
  const written: number[] = [];
  let settings: Record<string, unknown> | undefined;
  const still = m.frames.every((fr) => fr.camera.view.every((v, i) => Math.abs(v - m.frames[0].camera.view[i]) < 1e-9));

  if (input.startsWith('display:')) {
    for (const name of input.slice(8).split(',')) {
      const d = await loadManifest(name, client);
      if (d.width !== DW || d.height !== DH) throw new Error(`upscale: ${name} is ${d.width}x${d.height}, display is ${DW}x${DH}`);
      const first = Number((d as unknown as { pt?: { firstPose?: number } }).pt?.firstPose ?? 0);
      for (let i = 0; i < d.frames.length; i++) {
        const f = still ? 1 : Number((d.frames[i] as { pose?: number }).pose ?? first + i);
        if (f >= F) continue;
        const [a, b] = await Promise.all(['a', 'b'].map((h) => client.getF32(`captures/${name}/${frameDir(i)}/beauty_ref_${h}.f32`, 3 * DN)));
        const mean = new Float32Array(3 * DN);
        for (let k = 0; k < mean.length; k++) mean[k] = 0.5 * (a[k] + b[k]);
        await write(f, mean, [a, b]);
        written.push(f);
        if (still) break;
      }
    }
  } else if (q.get('stage') === 'render') {
    // the upscaler's input itself, for looking at: each render pixel repeated ratio x ratio times, no filtering
    const rem = q.get('remodulate') !== '0';
    for (let f = 1; f < F; f++) {
      const [d, a] = await Promise.all([client.getF32(srcOf(f), 3 * N), rem ? client.getF32(`captures/${guides}/${frameDir(f)}/albedo.f32`, 3 * N) : null]);
      const rgb = new Float32Array(3 * DN);
      for (let Y = 0; Y < DH; Y++) for (let X = 0; X < DW; X++) {
        const i = Math.floor(Y / ratio) * W + Math.floor(X / ratio), o = 3 * (Y * DW + X);
        for (let c = 0; c < 3; c++) rgb[o + c] = d[3 * i + c] * (a ? a[3 * i + c] : 1);
      }
      await write(f, rgb);
      written.push(f);
    }
  } else {
    if (typeof __RT_UPSCALER_CORE__ !== 'string') throw new Error('upscale: @pmndrs/upscaler/core (>= 0.6) not found; set RT_UPSCALER_DIR to its package folder');
    // Float16Array (Chrome 135+) is not in this repo's TypeScript lib yet
    const F16 = (globalThis as unknown as { Float16Array?: new (n: number) => Float32Array<ArrayBuffer> }).Float16Array;
    if (!F16) throw new Error('upscale: this browser has no Float16Array');
    const { UpscalerCore } = (await import(/* @vite-ignore */ __RT_UPSCALER_CORE__)) as { UpscalerCore: new (o: { device: GPUDevice }) => CoreLike };
    const up = new UpscalerCore({ device });
    up.configure({ displayWidth: DW, displayHeight: DH, renderWidth: W, renderHeight: H, path: 'temporal', depthMode: 'linear', jitter: true });
    await up.prepare();
    for (const k of Object.keys(up.settings)) {
      const v = q.get(k);
      if (v === null) continue;
      up.settings[k] = typeof up.settings[k] === 'boolean' ? v === 'true' || v === '1' : Number(v);
    }
    settings = { ...up.settings, jitterPhases: up.jitterPhaseCount };
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    const color = device.createTexture({ label: 'upscale color', size: [W, H], format: 'rgba16float', usage });
    const velocity = device.createTexture({ label: 'upscale velocity', size: [W, H], format: 'rgba16float', usage });
    const depth = device.createTexture({ label: 'upscale viewz', size: [W, H], format: 'r32float', usage });
    const src = srcOf;
    const c16 = new F16(4 * N), v16 = new F16(4 * N);
    for (let f = 1; f < F; f++) {
      const cam = m.frames[f].camera;
      const j = up.beginFrame();
      if (!j || Math.abs(j.x - cam.jitter[0]) > 1e-6 || Math.abs(j.y - cam.jitter[1]) > 1e-6) {
        throw new Error(`upscale: frame ${f} was traced at jitter [${cam.jitter}] but the upscaler is at [${j?.x}, ${j?.y}]`);
      }
      const [d, a, vz, mo] = await Promise.all([
        client.getF32(src(f), 3 * N), client.getF32(`captures/${guides}/${frameDir(f)}/albedo.f32`, 3 * N),
        client.getF32(`captures/${guides}/${frameDir(f)}/viewz.f32`, N), client.getF32(`captures/${guides}/${frameDir(f)}/motion.f32`, 2 * N),
      ]);
      for (let i = 0; i < N; i++) {
        for (let c = 0; c < 3; c++) { const v = d[3 * i + c] * a[3 * i + c]; c16[4 * i + c] = Number.isFinite(v) ? Math.min(v, 65000) : 0; }
        c16[4 * i + 3] = 1;
        v16[4 * i] = mo[2 * i]; v16[4 * i + 1] = mo[2 * i + 1];
      }
      device.queue.writeTexture({ texture: color }, c16, { bytesPerRow: W * 8, rowsPerImage: H }, [W, H]);
      device.queue.writeTexture({ texture: velocity }, v16, { bytesPerRow: W * 8, rowsPerImage: H }, [W, H]);
      device.queue.writeTexture({ texture: depth }, vz as Float32Array<ArrayBuffer>, { bytesPerRow: W * 4, rowsPerImage: H }, [W, H]);
      up.dispatch({ color, depth, velocity, reset: f === 1, deltaTime: 1 / 60 }, { near: cam.near, far: cam.far, perspective: true });
      await write(f, await readTexture(device, up.output, 3));
      written.push(f);
      if (f % 16 === 0) log(`frame ${f}`);
    }
    up.dispose();
    for (const t of [color, velocity, depth]) t.destroy();
  }
  await Promise.all(pending);
  await client.put(`${outDir}/up.json`, JSON.stringify({ capture, guides, input, ratio, width: DW, height: DH, renderWidth: W, renderHeight: H, exposure, still, frames: written, ...(settings ? { upscaler: settings } : {}) }, null, 1));
  const summary: UpscaleSummary = { capture, input, outputDir: outDir, frames: written.length, width: DW, height: DH, ...(settings ? { settings } : {}) };
  log(JSON.stringify(summary));
  return summary;
}
