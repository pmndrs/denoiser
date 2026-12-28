// OIDN 3 live: a WGSL path tracer at one sample per pixel, denoised every frame by the OIDN 3
// (alpha) filters of @pmndrs/denoiser-oidn3. The integration is the `denoise` calls in `step`.
import { Oidn3SpatialDenoiser, Oidn3TemporalDenoiser, oidn3RequiredLimits } from '@pmndrs/denoiser-oidn3';
import { mountShell, ui } from '../../_shared/shell';
import tracerWGSL from './tracer.wgsl?raw';

type View = 'noisy' | 'spatial' | 'temporal' | 'temporal2x' | 'reference';
const VIEWS: { value: View; label: string }[] = [
  { value: 'noisy', label: 'noisy' },
  { value: 'spatial', label: 'OIDN 3 spatial' },
  { value: 'temporal', label: 'OIDN 3 temporal' },
  { value: 'temporal2x', label: 'temporal + 2x upscale' },
  { value: 'reference', label: 'reference' },
];
const SIZES = [
  [640, 360],
  [960, 540],
  [1280, 720],
];

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
const stage = document.querySelector<HTMLElement>('#stage')!;
const leftBadge = document.querySelector<HTMLElement>('#left-badge')!;
const rightBadge = document.querySelector<HTMLElement>('#right-badge')!;
const statusEl = document.querySelector<HTMLElement>('#status')!;
const problemEl = document.querySelector<HTMLElement>('#problem')!;

const state = {
  view: (params.get('view') as View) ?? 'temporal',
  size: SIZES[Number(params.get('size') ?? 0)] ?? SIZES[0],
  orbit: params.get('orbit') !== '0',
  yaw: 0,
  pitch: 0.05,
  // the temporal filter takes the jitter negated (see the package README); +1 is there to show what a wrong sign costs
  jitterSign: Number(params.get('jitterSign') ?? -1),
};
// read by headless runs
const live: { ready: boolean; error?: string; fps: number; ms: number; kernel?: string } = { ready: false, fps: 0, ms: 0 };
Object.assign(window, { __live: live, __state: state });

const PRESENT = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  return vec4(p[i], 0.0, 1.0);
}
fn aces(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0));
}
fn toSrgb(x: vec3<f32>) -> vec3<f32> {
  return select(1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3(0.0031308));
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  // nearest: the source is the target's size or half of it
  let size = vec2<f32>(textureDimensions(src));
  let c = textureLoad(src, vec2<i32>(pos.xy * size / vec2<f32>(TARGET)), 0).rgb;
  return vec4(toSrgb(aces(max(c, vec3(0.0)))), 1.0);
}`;

// Halton (2, 3), centred: where in the pixel each frame samples
const halton = (i: number, b: number) => {
  let f = 1;
  let r = 0;
  for (; i > 0; i = Math.floor(i / b)) {
    f /= b;
    r += f * (i % b);
  }
  return r;
};
const JITTER = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

type Vec3 = [number, number, number];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** position (w: tan of half the field of view), right (w: aspect), up, forward: 16 floats */
function camera(yaw: number, pitch: number, aspect: number): Float32Array {
  const target: Vec3 = [0, -0.08, 0];
  const d = 4.3;
  const pos: Vec3 = [target[0] + d * Math.sin(yaw) * Math.cos(pitch), target[1] + d * Math.sin(pitch), target[2] + d * Math.cos(yaw) * Math.cos(pitch)];
  const fwd = norm(sub(target, pos));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  return new Float32Array([...pos, 0.3, ...right, aspect, ...up, 0, ...fwd, 0]);
}

/** An error with a heading and advice for whoever opened the page. */
class Problem extends Error {
  constructor(readonly title: string, readonly advice: string, detail = '') {
    super(detail || title);
  }
}
const RETRY = 'Reload the page to try again. If it keeps happening, close other GPU-heavy tabs or try another browser or device.';

/** Replaces the picture with a message. The first problem wins: later errors are usually its consequences. */
function fail(e: unknown): void {
  if (!problemEl.hidden) return;
  const error = e instanceof Error ? e : new Error(String(e));
  live.error ??= error.message;
  console.error(error);
  const [title, advice] = error instanceof Problem ? [error.title, error.advice] : ['The demo stopped because of an error.', RETRY];
  const heading = document.createElement('strong');
  heading.textContent = title;
  const paragraph = (text: string, className = '') => Object.assign(document.createElement('p'), { textContent: text, className });
  problemEl.replaceChildren(heading, paragraph(advice));
  if (error.message !== title) problemEl.append(paragraph(error.message, 'detail'));
  problemEl.hidden = false;
  document.documentElement.classList.add('failed');
}

async function main(): Promise<void> {
  const { bar, panel } = mountShell({ id: 'oidn3-live' });
  // a build on its own site has no other examples to browse
  if (import.meta.env.PROD && !location.pathname.includes('/oidn3-live/')) {
    bar.remove();
    document.documentElement.classList.remove('dn-has-bar');
  }

  if (!navigator.gpu) {
    throw new Problem(
      'This browser does not offer WebGPU, which this demo needs.',
      window.isSecureContext ? 'Open the page in an up-to-date Chrome or Edge on a computer.' : 'WebGPU only works on secure pages: open this one over https.',
    );
  }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    throw new Problem(
      'WebGPU is here, but the browser found no GPU it can use.',
      'Check that hardware acceleration is on in the browser settings and that the graphics driver is up to date, or try another device.',
    );
  }
  // ?matrix=1: the experimental subgroup-matrix kernels, where the browser exposes them
  const matrix = params.get('matrix') === '1';
  const wanted = matrix ? ['chromium-experimental-subgroup-matrix', 'subgroups', 'shader-f16'] : [];
  const device = await adapter.requestDevice({
    requiredLimits: oidn3RequiredLimits(adapter),
    requiredFeatures: wanted.filter((f) => adapter.features.has(f)) as GPUFeatureName[],
  }).catch((e: Error) => {
    throw new Problem('The browser could not start the GPU.', RETRY, e.message);
  });
  void device.lost.then((info) => fail(new Problem('The GPU stopped responding.', RETRY, info.message)));
  device.addEventListener('uncapturederror', (e) => {
    const message = (e as GPUUncapturedErrorEvent).error.message;
    fail(new Problem('The GPU reported an error.', RETRY, message));
  });

  statusEl.textContent = 'loading the OIDN 3 weights (3.6 MB)…';
  const weights = `${import.meta.env.BASE_URL}oidn3/`;
  const tuning = matrix ? { matrix: true } : {};
  const [spatial, temporal] = await Promise.all([
    Oidn3SpatialDenoiser.create(device, { weights: `${weights}rtvsd_col_alb_nrm_i8.tza`, tuning }),
    Oidn3TemporalDenoiser.create(device, { weights: `${weights}rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza`, tuning }),
  ]);
  live.kernel = spatial.kernel;

  // ---- the path tracer --------------------------------------------------------------------
  const module = device.createShaderModule({ code: tracerWGSL });
  const pipelines = (['trace', 'gbufA', 'gbufB'] as const).map((entryPoint) => device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } }));
  const uniforms = device.createBuffer({ size: 160, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const uniformGroups = pipelines.map((p) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }] }));

  interface Targets {
    w: number;
    h: number;
    color: GPUTexture;
    mean: [GPUTexture, GPUTexture];
    diffuse: GPUTexture;
    specular: GPUTexture;
    normal: GPUTexture;
    roughness: GPUTexture;
    depth: GPUTexture;
    motion: GPUTexture;
    albedo: GPUTexture;
    trace: [GPUBindGroup, GPUBindGroup];
    a: GPUBindGroup;
    b: GPUBindGroup;
    read: number;
  }
  const cache = new Map<string, Targets>();
  function targets(w: number, h: number): Targets {
    const key = `${w}x${h}`;
    let t = cache.get(key);
    if (t) return t;
    const tex = (format: GPUTextureFormat) => device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    const view = (texture: GPUTexture, binding: number) => ({ binding, resource: texture.createView() });
    const part = { w, h, color: tex('rgba16float'), mean: [tex('rgba16float'), tex('rgba16float')] as [GPUTexture, GPUTexture], diffuse: tex('rgba16float'), specular: tex('rgba16float'), normal: tex('rgba16float'), roughness: tex('r32float'), depth: tex('r32float'), motion: tex('rgba32float'), albedo: tex('rgba16float') };
    t = {
      ...part,
      trace: [0, 1].map((i) => device.createBindGroup({ layout: pipelines[0].getBindGroupLayout(1), entries: [view(part.mean[i], 0), view(part.mean[1 - i], 1), view(part.color, 2)] })) as [GPUBindGroup, GPUBindGroup],
      a: device.createBindGroup({ layout: pipelines[1].getBindGroupLayout(2), entries: [view(part.diffuse, 0), view(part.specular, 1), view(part.normal, 2), view(part.roughness, 3)] }),
      b: device.createBindGroup({ layout: pipelines[2].getBindGroupLayout(3), entries: [view(part.depth, 0), view(part.motion, 1), view(part.albedo, 2)] }),
      read: 0,
    };
    cache.set(key, t);
    return t;
  }

  // ---- presenting ---------------------------------------------------------------------------
  const context = canvas.getContext('webgpu')!;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format });
  const presenters = new Map<string, GPURenderPipeline>();
  function present(src: GPUTexture, target: GPUTextureView, w: number, h: number, targetFormat: GPUTextureFormat): void {
    const key = `${w}x${h}:${targetFormat}`;
    let pipeline = presenters.get(key);
    if (!pipeline) {
      const m = device.createShaderModule({ code: PRESENT.replace('TARGET', `${w}.0, ${h}.0`) });
      pipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: targetFormat }] } });
      presenters.set(key, pipeline);
    }
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: src.createView() }] }));
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  // ---- one frame ----------------------------------------------------------------------------
  let frame = 0;
  let still = 0; // frames since the picture last changed: the samples in the running mean
  let prevCam: Float32Array | null = null;
  let prevKey = '';
  let shown: GPUTexture | null = null;

  async function step(): Promise<void> {
    const [ow, oh] = state.size;
    const scale = state.view === 'temporal2x' ? 2 : 1;
    const t = targets(ow / scale, oh / scale);
    const cam = camera(state.yaw, state.pitch, ow / oh);
    const key = `${state.view}:${ow}:${state.jitterSign}`;
    const moved = !prevCam || cam.some((v, i) => v !== prevCam![i]);
    const cut = key !== prevKey;
    still = moved || cut ? 0 : still + 1;
    const jitter = JITTER[frame % JITTER.length];

    const data = new ArrayBuffer(160);
    new Uint32Array(data, 0, 4).set([t.w, t.h, frame, still]);
    new Float32Array(data, 16, 16).set(cam);
    new Float32Array(data, 80, 16).set(cut || !prevCam ? cam : prevCam);
    new Float32Array(data, 144, 4).set([jitter[0], jitter[1], state.view === 'reference' ? 1 : 0, 0]);
    device.queue.writeBuffer(uniforms, 0, data);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    const groups = [t.trace[t.read], t.a, t.b];
    const needs = state.view === 'noisy' || state.view === 'reference' ? 1 : 3;
    for (let i = 0; i < needs; i++) {
      pass.setPipeline(pipelines[i]);
      pass.setBindGroup(0, uniformGroups[i]);
      pass.setBindGroup(i + 1, groups[i]);
      pass.dispatchWorkgroups(Math.ceil(t.w / 8), Math.ceil(t.h / 8));
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
    const mean = t.mean[1 - t.read];
    t.read = 1 - t.read;

    // ---- the denoiser calls ----
    if (state.view === 'spatial') {
      shown = await spatial.denoise({ color: t.color, albedo: t.albedo, normal: t.normal });
    } else if (state.view === 'temporal' || state.view === 'temporal2x') {
      shown = await temporal.denoise({
        color: t.color,
        diffuseAlbedo: t.diffuse,
        specularAlbedo: t.specular,
        normal: t.normal,
        roughness: t.roughness,
        depth: t.depth,
        motion: t.motion, // already in pixels
        jitter: [state.jitterSign * jitter[0], state.jitterSign * jitter[1]],
        outputWidth: ow,
        outputHeight: oh,
        resetHistory: cut,
      });
    } else {
      shown = state.view === 'reference' ? mean : t.color;
    }

    if (canvas.width !== ow || canvas.height !== oh) {
      canvas.width = ow;
      canvas.height = oh;
    }
    present(shown, context.getCurrentTexture().createView(), ow, oh, format);
    await device.queue.onSubmittedWorkDone();
    prevCam = cam;
    prevKey = key;
    frame++;
    leftBadge.textContent = state.view === 'reference' ? `${t.w}×${t.h} · ${still + 1} spp` : `${t.w}×${t.h}${scale > 1 ? ` → ${ow}×${oh}` : ''} · 1 spp per frame`;
  }

  // ---- controls -------------------------------------------------------------------------------
  panel.append(
    ui.group('View', ui.segmented({ options: VIEWS, value: state.view, onChange: (v) => (state.view = v as View) }).el),
    ui.group(
      'Output size',
      ui.segmented({ options: SIZES.map(([w, h], i) => ({ value: String(i), label: `${w}×${h}` })), value: String(SIZES.indexOf(state.size)), onChange: (v) => (state.size = SIZES[Number(v)]) }).el,
    ),
    ui.group('Camera', ui.toggle('orbit by itself', state.orbit, (v) => (state.orbit = v)).el, 'drag the picture to orbit'),
  );
  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    state.yaw = Math.max(-0.6, Math.min(0.6, drag.yaw - (e.clientX - drag.x) * 0.005));
    state.pitch = Math.max(-0.2, Math.min(0.45, drag.pitch + (e.clientY - drag.y) * 0.005));
  });
  const release = () => (drag = null);
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  // ---- the loop -------------------------------------------------------------------------------
  let paused = false;
  let phase = 0;
  let last = performance.now();
  const times: number[] = [];
  async function loop(): Promise<void> {
    if (live.error) return;
    if (!paused) {
      const now = performance.now();
      if (state.orbit && !drag) {
        phase += (now - last) / 1000;
        state.yaw = 0.45 * Math.sin(phase * 0.5);
      }
      last = now;
      try {
        await step();
      } catch (e) {
        fail(e);
        return;
      }
      times.push(performance.now() - now);
      if (times.length > 30) times.shift();
      live.ms = times.reduce((a, b) => a + b, 0) / times.length;
      live.fps = 1000 / live.ms;
      rightBadge.textContent = `${live.ms.toFixed(1)} ms · ${live.fps.toFixed(0)} fps`;
    }
    requestAnimationFrame(() => void loop());
  }
  statusEl.textContent = `${adapter.info?.description || adapter.info?.vendor || 'WebGPU'} · ${spatial.kernel === 'dot' ? 'integer' : 'FP32'} kernels${matrix && device.features.has('chromium-experimental-subgroup-matrix' as GPUFeatureName) ? ' · subgroup matrices' : ''}. Times are whole frames: path tracing, filter and display.`;
  live.ready = true;
  void loop();

  // ---- for headless checks: run a view for some frames with the camera still, return the shown picture
  (window as unknown as Record<string, unknown>).__capture = async (view: View, frames: number, yaw = 0.2): Promise<number[]> => {
    paused = true;
    await new Promise((r) => setTimeout(r, 200));
    Object.assign(state, { view, yaw, orbit: false });
    for (let i = 0; i < frames; i++) await step();
    const [w, h] = state.size;
    const target = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    present(shown!, target.createView(), w, h, 'rgba8unorm');
    const bytesPerRow = Math.ceil((w * 4) / 256) * 256;
    const buffer = device.createBuffer({ size: bytesPerRow * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow }, [w, h]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const bytes = new Uint8Array(buffer.getMappedRange());
    const out: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) out.push(bytes[y * bytesPerRow + x]);
    buffer.unmap();
    buffer.destroy();
    target.destroy();
    paused = false;
    return out;
  };
}

main().catch(fail);
