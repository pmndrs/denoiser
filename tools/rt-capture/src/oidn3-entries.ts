// OIDN 3 (alpha) on the replay page: the experimental WebGPU port in packages/denoiser-oidn3
// (docs/specs/oidn3.md), as offline entries next to the OIDN 2 baseline (src/oidn-entries.ts).
//
//   oidn3-spatial   RTViewportSpatialDenoise: one frame at a time, no history (color, albedo, normal)
//   oidn3-temporal  RTViewportTemporalDenoiseUpscale at 1x: keeps its own history (color, diffuse and
//                   specular albedo, normal, roughness, depth, motion); the capture's jitter is passed on
//
// Both take a full beauty frame, so they run on the `diffuse` signal of a derived beauty capture
// (tools/scorecard/shootout-beauty.mjs: diffuse = diffuse * albedo + specular * f0 + emission).
// From the capture: albedo -> (diffuse) albedo, f0 -> specular albedo (0 without one), roughness
// (1 without one), depth = -viewz, motion (NDC delta, current - previous) with motion_z.
//
// Like OIDN 2 here, the filter runs on its own GPUDevice: per frame the inputs are read back from
// the replay device, uploaded, denoised, and the result is written back. `diffuse/total` is the
// GPU time of the filter's passes (timestamp queries) when the device has them, else the wall time
// of the awaited denoise; the copies between devices are not in it. Frame 0 includes compiling.
import { Oidn3SpatialDenoiser, Oidn3TemporalDenoiser, oidn3RequiredLimits } from '../../../packages/denoiser-oidn3/src/index';
import { readTextures } from './gpu-readback';
import type { DenoiserEntry, ReplayDenoiser, ReplayFrame } from './replay';

const WEIGHTS = { spatial: '/oidn3/rtvsd_col_alb_nrm_i8.tza', temporal: '/oidn3/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza' };

function createOidn3(temporal: boolean): DenoiserEntry['create'] {
  return (device, ctx) => {
    const { width: W, height: H } = ctx;
    const N = W * H;
    // `oidn3.jitterSign=1` keeps the capture's sign (a check of the convention; -1 is right)
    const jitterSign = Number(ctx.settings['oidn3.jitterSign'] ?? -1);
    let own: GPUDevice | undefined;
    let spatial: Oidn3SpatialDenoiser | undefined;
    let filter: Oidn3TemporalDenoiser | undefined;
    let ready: Promise<void> | undefined;
    let result: GPUTexture | undefined;
    let ms = NaN;
    let timed = false;
    let kernel = '';
    const inputs: Record<string, GPUTexture> = {};

    async function init() {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) throw new Error('oidn3: WebGPU adapter unavailable');
      timed = adapter.features.has('timestamp-query');
      own = await adapter.requestDevice({
        requiredFeatures: timed ? ['timestamp-query'] : [],
        requiredLimits: oidn3RequiredLimits(adapter),
        label: 'rt-capture oidn3',
      });
      const options = { weights: temporal ? WEIGHTS.temporal : WEIGHTS.spatial, profile: timed };
      if (temporal) {
        filter = await Oidn3TemporalDenoiser.create(own, options);
        await filter.setSize(W, H);
      } else {
        spatial = await Oidn3SpatialDenoiser.create(own, options);
        await spatial.setSize(W, H);
      }
      kernel = (temporal ? filter! : spatial!).kernel;
      result = device.createTexture({
        label: 'oidn3 result', size: [W, H], format: 'rgba32float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
      });
    }

    /** Upload `ch` channels per pixel as rgba32float on the filter's device. */
    const upload = (name: string, data: Float32Array | undefined, ch: number, fill = 0) => {
      const rgba = new Float32Array(N * 4);
      for (let i = 0; i < N; i++) {
        for (let c = 0; c < 3; c++) rgba[4 * i + c] = data ? (c < ch ? data[ch * i + c] : ch === 1 ? data[i] : 0) : fill;
        rgba[4 * i + 3] = 1;
      }
      inputs[name] ??= own!.createTexture({
        label: `oidn3 ${name}`, size: [W, H], format: 'rgba32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      own!.queue.writeTexture({ texture: inputs[name] }, rgba, { bytesPerRow: W * 16, rowsPerImage: H }, [W, H]);
      return inputs[name];
    };

    async function run(frame: ReplayFrame) {
      await (ready ??= init());
      const color = frame.inputs.diffuse?.radiance;
      const t = frame.textures;
      if (!color) throw new Error('oidn3: capture has no diffuse (beauty) input');
      if (!t.albedo) throw new Error('oidn3: capture has no albedo buffer');
      const names = ['albedo', ...(temporal ? ['f0', 'roughness', 'viewz', 'motion', 'motion_z'] : [])].filter((n) => t[n]);
      if (temporal && !(t.viewz && t.motion)) throw new Error('oidn3-temporal: capture needs viewz and motion');
      const channels: Record<string, number> = { albedo: 3, f0: 3, roughness: 1, viewz: 1, motion: 2, motion_z: 1 };
      const data = await readTextures(device, [
        { texture: color, channels: 3 },
        { texture: frame.guides.normal, channels: 3 },
        ...names.map((n) => ({ texture: t[n], channels: channels[n] })),
      ]);
      const got = Object.fromEntries(names.map((n, i) => [n, data[2 + i]])) as Record<string, Float32Array | undefined>;
      const base = { color: upload('color', data[0], 3), normal: upload('normal', data[1], 3) };
      let out: GPUTexture;
      let den: Oidn3SpatialDenoiser | Oidn3TemporalDenoiser;
      if (temporal) {
        // depth: positive and linear. motion.z: the depth the point had then minus its depth now.
        const depth = got.viewz!.map((z) => -z);
        const motion = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
          motion[3 * i] = got.motion![2 * i];
          motion[3 * i + 1] = got.motion![2 * i + 1];
          motion[3 * i + 2] = got.motion_z ? -got.motion_z[i] : 0;
        }
        const j = frame.camera.jitter ?? [0, 0];
        const all = {
          ...base,
          diffuseAlbedo: upload('diffuseAlbedo', got.albedo, 3),
          specularAlbedo: upload('specularAlbedo', got.f0, 3, 0),
          roughness: upload('roughness', got.roughness, 1, 1),
          depth: upload('depth', depth, 1),
          motion: upload('motion', motion, 3),
        };
        await own!.queue.onSubmittedWorkDone();
        const t0 = performance.now();
        den = filter!;
        // NDC delta (+y up) to the pixel offset of the previous position; the capture's jitter has the opposite sign
        out = await filter!.denoise({ ...all, motionScale: [-0.5 * W, 0.5 * H], jitter: [jitterSign * j[0], jitterSign * j[1]], resetHistory: frame.reset });
        await own!.queue.onSubmittedWorkDone();
        ms = performance.now() - t0;
      } else {
        const albedo = upload('albedo', got.albedo, 3);
        await own!.queue.onSubmittedWorkDone();
        const t0 = performance.now();
        den = spatial!;
        out = await spatial!.denoise({ ...base, albedo });
        await own!.queue.onSubmittedWorkDone();
        ms = performance.now() - t0;
      }
      if (timed && den.lastProfile.length) ms = den.lastProfile.reduce((a, p) => a + p.ms, 0);
      const [o] = await readTextures(own!, [{ texture: out, channels: 4 }]);
      device.queue.writeTexture({ texture: result! }, o as Float32Array<ArrayBuffer>, { bytesPerRow: W * 16, rowsPerImage: H }, [W, H]);
      return { diffuse: result! };
    }

    const den: ReplayDenoiser = {
      signals: ctx.signals.filter((s) => s === 'diffuse'),
      dispatch() { throw new Error('oidn3: offline denoiser (async); replay-only via tools/rt-capture replay()'); },
      dispatchAsync: run,
      resetHistory() { filter?.reset(); },
      gpuTimings() { return new Map([['diffuse/total', ms]]); },
      info() {
        return {
          runtime: 'packages/denoiser-oidn3 (WebGPU port of the OIDN 3 alpha)', filter: temporal ? 'RTViewportTemporalDenoiseUpscale (1x)' : 'RTViewportSpatialDenoise',
          kernel, timing: timed ? 'gpu passes (timestamp queries)' : 'wall',
        };
      },
      dispose() {
        for (const tex of Object.values(inputs)) tex.destroy();
        result?.destroy();
        own?.destroy();
      },
    };
    return den;
  };
}

export function registerOidn3Denoisers(register: (e: DenoiserEntry) => void): void {
  register({
    id: 'oidn3-spatial', offline: true, signals: ['diffuse'],
    description: 'OIDN 3 alpha spatial filter (WebGPU port), single frame, on a beauty capture',
    create: createOidn3(false),
  });
  register({
    id: 'oidn3-temporal', offline: true, signals: ['diffuse'],
    description: 'OIDN 3 alpha temporal filter (WebGPU port) at 1x, with history, on a beauty capture',
    create: createOidn3(true),
  });
}
