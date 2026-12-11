// CoverageFront: the coverage input mode (`input: 'coverage'`, issue #23). Runs before a signal's own filter:
// fills the misses of a hits-only radiance from nearby hits, and denoises coverage on its own with geometry
// weights. Passes and sources: shaders/coverage.ts.
import type { PassTimer } from './common';
import { makeBindGroup, makeLayout, makePipeline, runPass, storageTex, type Res } from './gpu';
import type { GuidePass } from './guides';
import type { PassDef } from './shaders/bindings';
import { covBlurPass, covFillPass, covTemporalPass, CV_ALPHA, CV_DIFFUSE, CV_HAS_HIT, CV_SIZE } from './shaders/coverage';

/** Options of the coverage input mode, shared by both filters. */
export interface CoverageInputOptions {
  /**
   * What `inputs.radiance` holds. 'radiance' (default): a sample at every pixel, misses already filled by the
   * renderer (or 0). 'coverage': rgb is the radiance averaged over the rays that hit, and coverage (the
   * fraction that hit, 0..1) comes in `inputs.coverage` (.r) or, without it, in the radiance's alpha. Misses
   * then never enter the radiance, coverage is denoised separately (geometry weights only), and the renderer
   * composites its fallback after denoising: `rgb · C + (1 − C) · fallback`, with C from the denoiser's
   * `coverage` texture. Radiance payload only. On DiffuseSpecularDenoiser it can be set for both signals or
   * for one (`specular: { input: 'coverage' }`).
   */
  input?: 'radiance' | 'coverage';
  /** Coverage history cap in frames. Default 24. */
  coverageFrames?: number;
  /** Coverage blur radius in pixels at 1080p for roughness 1 (diffuse: everywhere), scaled by √roughness. Default 12. */
  coverageRadius?: number;
}

/** Dispatches per frame of the coverage front end. */
export const COVERAGE_PASSES = 3;

interface Pass { def: PassDef; layout: GPUBindGroupLayout; pipe: GPUComputePipeline }

export class CoverageFront {
  private params: GPUBuffer;
  private passes: Record<'fill' | 'temporal' | 'blur', Pass>;
  private filled?: GPUTexture;
  private hit?: GPUTexture;
  private acc?: GPUTexture;
  private cov: GPUTexture[] = [];
  private cur = 0;
  private width = 0;
  private height = 0;
  private frameIndex = 0;
  private readonly frames: number;
  private readonly radius: number;

  constructor(private device: GPUDevice, private label: string, private kind: 'diffuse' | 'specular', o: CoverageInputOptions) {
    this.frames = Math.max(0, (o.coverageFrames ?? 24) - 1);
    this.radius = Math.max(0, o.coverageRadius ?? 12);
    this.params = device.createBuffer({ label: `${label} coverage params`, size: CV_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const make = (name: string, def: PassDef): Pass => {
      const layout = makeLayout(device, `${label} ${name}`, def.entries.map((e) => e.kind));
      return { def, layout, pipe: makePipeline(device, `${label} ${name}`, def.code, layout) };
    };
    this.passes = { fill: make('cov_fill', covFillPass()), temporal: make('cov_temporal', covTemporalPass()), blur: make('cov_blur', covBlurPass()) };
  }

  configure(width: number, height: number) {
    this.destroyTargets();
    this.width = width;
    this.height = height;
    const tex = (label: string, format: GPUTextureFormat, extra = 0) => this.device.createTexture({
      label: `${this.label} ${label}`, size: [width, height], format, usage: storageTex() | extra,
    });
    this.filled = tex('coverage filled radiance', 'rgba16float');
    this.hit = tex('coverage filled hit distance', 'r32float');
    this.acc = tex('coverage accumulated', 'rgba16float');
    this.cov = [0, 1].map((i) => tex(`coverage ${i}`, 'rgba16float', GPUTextureUsage.COPY_SRC));
    this.cur = 0;
  }

  /** Denoised coverage of the last frame in .r (rgba16float; valid until the next dispatch / configure / dispose). */
  get output(): GPUTexture | undefined { return this.cov[this.cur ^ 1]; }

  private group(p: Pass, res: Record<string, Res>): GPUBindGroup {
    return makeBindGroup(this.device, p.layout, p.def.entries.map((e) => {
      const r = res[e.name];
      if (!r) throw new Error(`${this.label}: no resource for binding '${e.name}'`);
      return r;
    }));
  }

  /**
   * Records the three passes and returns the textures the signal's filter reads instead of the inputs:
   * the filled radiance, and the filled hit distance when one was given.
   */
  encode(enc: GPUCommandEncoder, timer: PassTimer | undefined, gp: GuidePass,
    frame: { radiance: GPUTexture; coverage?: GPUTexture; hitDistance?: GPUTexture },
    motion: GPUTexture, motionZ: GPUTexture | undefined, prefix = ''): { radiance: GPUTexture; hitDistance?: GPUTexture } {
    if (!this.filled) throw new Error(`${this.label}: call configure() before dispatch()`);
    const f = new Float32Array(CV_SIZE / 4);
    const u = new Uint32Array(f.buffer);
    u[0] = (frame.coverage ? 0 : CV_ALPHA) | (frame.hitDistance ? CV_HAS_HIT : 0) | (this.kind === 'diffuse' ? CV_DIFFUSE : 0);
    f[1] = this.frames;
    f[2] = this.radius;
    f[3] = (this.frameIndex * 0.6180339887) % 1;
    f[4] = this.height / 1080;
    this.device.queue.writeBuffer(this.params, 0, f);

    const gx = Math.ceil(this.width / 8), gy = Math.ceil(this.height / 8);
    const shared: Record<string, Res> = { F: gp.frame, CP: this.params, geoCur: gp.geoCur };
    const run = (name: string, p: Pass, res: Record<string, Res>) => runPass(enc, timer, prefix + name, p.pipe, this.group(p, { ...shared, ...res }), gx, gy);
    const c = this.cur;
    run('cov_fill', this.passes.fill, {
      radTex: frame.radiance, covTex: frame.coverage ?? gp.dummy, hitTex: frame.hitDistance ?? gp.dummy,
      covPrev: this.cov[c ^ 1], outRad: this.filled, outHit: this.hit!,
    });
    run('cov_temporal', this.passes.temporal, {
      geoPrev: gp.geoPrev, motionTex: motion, motionZTex: motionZ ?? gp.dummy, src: this.filled, histPrev: this.cov[c ^ 1], outAcc: this.acc!,
    });
    run('cov_blur', this.passes.blur, { acc: this.acc!, outCov: this.cov[c] });
    return { radiance: this.filled, hitDistance: frame.hitDistance ? this.hit : undefined };
  }

  /** Call once per frame after encode(). */
  endFrame() {
    this.cur ^= 1;
    this.frameIndex++;
  }

  private destroyTargets() {
    for (const t of [this.filled, this.hit, this.acc, ...this.cov]) t?.destroy();
    this.filled = this.hit = this.acc = undefined;
    this.cov = [];
  }

  dispose() {
    this.destroyTargets();
    this.params.destroy();
  }
}
