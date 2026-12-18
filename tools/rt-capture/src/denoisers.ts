// THE denoiser registry of the project (single source of truth): the replay page here
// AND the test bed (examples/realtime-denoiser, live and capture modes) both run the
// entries below, so a denoiser registers once and runs everywhere. Add one with
// registerDenoiser(); single-signal TemporalDenoisers wrap with perSignal(). A joint
// denoiser (e.g. diffuse + specular in one dispatch) implements ReplayDenoiser directly
// and returns both outputs. Inputs follow the TemporalDenoiser API shapes (DiffuseInputs /
// SpecularInputs / ShadowInputs); signal names are the capture's (`visibility` = the test
// bed's `shadows`).
//
//   passthrough        the noisy input, unchanged (the "noisy" baseline through the same path)
//   accumulate         reprojected running mean (our analogue of native REFERENCE; M0 sanity)
//   accumulate-static  running mean without reprojection (static-camera captures)
//   accumulate-32      capped accumulation, 32 frames, 2.5D depth test (the test bed's
//                      baseline row; needs viewz + motion_z); `maxFrames` overrides
//   accumulate-8       the same, 8 frames
//   svgf               denoiser/realtime SVGF with antiLag 'off' (pinned; the package default is
//                      'auto' since 2026-10-25), diffuse + specular (DiffuseSpecularDenoiser,
//                      dispatchBoth; a single requested signal runs that signal's class); the paper
//                      filter's other choices pinned too: youngNormalPower 0 (q18), normalTest 'center'
//                      (q31), f16Rounding 'store' (q25); svgf-diffuse / svgf-specular the same
//   svgf-auto          the same with A-SVGF anti-lag 'auto' (renderer-free gradients)
//   svgf-diffuse       DiffuseDenoiser alone;  svgf-specular  SpecularDenoiser alone
//   (svgf settings from the URL: see svgfOptions(); antiLag 'gradient' needs renderer
//   gradient samples that neither the test bed nor the captures provide)
//   recurrent          denoiser/realtime recurrent blur (SPEC §5) for diffuse AND specular in shared
//                      dispatches (= DiffuseSpecularDenoiser({ filter: 'recurrent' }) since 2026-10-25;
//                      dispatchBoth; a single requested signal runs that signal's class with the same options)
//   recurrent-svgfspec recurrent diffuse + SVGF (antiLag 'auto') specular, two pipelines (the explicit
//                      hybrid; until 2026-10-25 what `filter: 'recurrent'` meant on the joint class)
//   recurrent-diffuse  DiffuseDenoiser alone;  recurrent-specular  SpecularDenoiser alone
//   (recurrent settings from the URL: see recurrentOptions(); the output texture rotates
//   between internal buffers, valid until the next dispatch)
//   shadows            denoiser/realtime ShadowDenoiser (visibility; provisional, SPEC v0 §7): the
//                      light comes from the frame's `lights` (test bed / per-frame extras) or the
//                      manifest's; settings `sh.<option>=v` (see shadowOptions())
//   shadows-translucent  ShadowDenoiser({ translucency: true }) (SPEC v0.3 §7.10, M8; provisional): on shadow-rgb
//                      the coloured shadow v̂·τ̂ (rgba16float, v̂ in alpha), and on visibility the opaque v̂ of the
//                      same instance (exactly the `shadows` output when there is no transmittance); `tr.hit=none`
//                      drops translucent_dist; sh.<option> settings as `shadows`
//   ffx-shadows        @pmndrs/denoiser-ffx FfxShadowDenoiser (visibility)
//   ffx-reflections    @pmndrs/denoiser-ffx FfxReflectionDenoiser (specular)
//   occlusion-*        AO / SO (derived signals `ao` / `so`): src/occlusion-entries.ts
//   svgf-sh            denoiser/realtime SVGF with the directional payload (M7, payload 'sh') on the v1
//                      signals sh-diffuse / sh-specular: filters with shGuides() (normal_geom), fused resolve
//                      at the shading normal; settings: svgf ones + m7.sharpen, m7.maxRatio, m7.fadeR,
//                      m7.detailPow (m7.guard / enc / ratio / lightSharp / detailStride / truncate: removed in phase 3)
//   svgf-sh-auto       the same with antiLag 'auto'
//                      (the fused diffuse resolve sharpens by default, shSharpen 0.75: score vsShRef with &refS=0.75)
//   v1 signals         sh-diffuse / sh-specular / shadow-rgb baselines (svgf-plain, svgf-plain-smooth,
//                      shadows-lumt, ffx-shadows-lumt; passthrough / accumulate* extended): src/v1-entries.ts
//
// Settings come from the replay page's URL (?denoiser=accumulate&maxFrames=64 ...).
// The SVGF, occlusion and shadow entries throw on a setting that is not one of their options (since 2026-11-29: a typo
// or a removed option used to be ignored silently, so the replay measured the defaults).
import type { TemporalDenoiser } from '../../../packages/denoiser-core/src/temporal';
// relative source import: works from any page without a package alias or a built dist
import { FfxReflectionDenoiser, FfxShadowDenoiser, Gi1Denoiser } from '../../../packages/denoiser-ffx/src/index';
import { AccumulateDenoiser } from './accumulate';
import { EmaAccumulateDenoiser } from './accumulate-ema';
import { DiffuseDenoiser, DiffuseSpecularDenoiser, SpecularDenoiser } from '../../../packages/denoiser-realtime/src/index';
import type { DiffuseSpecularDenoiserOptions, RecurrentOptions, SpecularSvgfOptions } from '../../../packages/denoiser-realtime/src/index';
import { ShadowDenoiser } from '../../../packages/denoiser-realtime/src/index';
import type { ShadowDenoiserOptions, ShadowLight } from '../../../packages/denoiser-realtime/src/index';
import { shGuides, type DenoiserEntry, type ReplayDenoiser, type ReplayFrame } from './replay';
import type { CaptureLight, SignalName } from './format';
import { registerOcclusionDenoisers } from './occlusion-entries';
import { registerV1Denoisers } from './v1-entries';

export const DENOISERS = new Map<string, DenoiserEntry>();

export function registerDenoiser(entry: DenoiserEntry): void {
  DENOISERS.set(entry.id, entry);
}

/**
 * Wrap a factory of single-signal TemporalDenoisers: one instance per signal, fed the
 * signal's inputs in the TemporalDenoiser API shape (DiffuseInputs / SpecularInputs /
 * ShadowInputs), the shared guides and the camera.
 */
export function perSignal(
  make: (device: GPUDevice, signal: SignalName, settings: Record<string, string>) => TemporalDenoiser<object>,
): DenoiserEntry['create'] {
  return (device, { width, height, signals, settings }) => {
    const dens = new Map(signals.map((s) => {
      const d = make(device, s, settings);
      d.configure({ width, height });
      return [s, d] as const;
    }));
    const den: ReplayDenoiser = {
      signals,
      dispatch(frame: ReplayFrame) {
        const out: Partial<Record<SignalName, GPUTexture>> = {};
        for (const [s, d] of dens) {
          const inputs = frame.inputs[s];
          if (!inputs) throw new Error(`capture has no ${s} input`);
          out[s] = d.dispatch(inputs, frame.guides, frame.camera);
        }
        return out;
      },
      resetHistory() { for (const d of dens.values()) d.resetHistory(); },
      inspect() {
        // @internal debug textures: recurrent / shadows 'history', SVGF 'accum' (classes without debugTexture: none)
        const o: Record<string, GPUTexture | undefined> = {};
        for (const [s, d] of dens) {
          const dbg = (d as { debugTexture?: (n: string) => GPUTexture | undefined }).debugTexture;
          if (!dbg) continue;
          const n = d.name.startsWith('svgf') ? 'accum' : 'history';
          o[`${s}/${n}`] = dbg.call(d, n);
        }
        return o;
      },
      gpuTimings() {
        const m = new Map<string, number>();
        for (const [s, d] of dens) for (const [k, v] of d.gpuTimings ?? []) m.set(dens.size > 1 ? `${s}/${k}` : k, v);
        return m;
      },
      dispose() { for (const d of dens.values()) d.dispose(); },
    };
    return den;
  };
}

/** Returns the noisy input itself. */
class Passthrough implements TemporalDenoiser<{ radiance?: GPUTexture; visibility?: GPUTexture }> {
  readonly name = 'passthrough';
  constructor(readonly device: GPUDevice) {}
  configure() {}
  dispatch(inputs: { radiance?: GPUTexture; visibility?: GPUTexture }) {
    const t = inputs.radiance ?? inputs.visibility;
    if (!t) throw new Error('passthrough: no input');
    return t;
  }
  resetHistory() {}
  dispose() {}
}

const num = (s: Record<string, string>, k: string) => (s[k] !== undefined ? Number(s[k]) : undefined);
const ALL: SignalName[] = ['diffuse', 'specular', 'visibility'];

registerDenoiser({
  id: 'passthrough', description: 'noisy input, unchanged', signals: ALL,
  create: perSignal((device) => new Passthrough(device)),
});
registerDenoiser({
  id: 'accumulate', description: 'reprojected running mean (reference accumulation, analogue of native REFERENCE)', signals: ALL,
  create: perSignal((device, _s, st) => new AccumulateDenoiser(device, { reproject: true, maxFrames: num(st, 'maxFrames'), depthTolerance: num(st, 'depthTolerance') })),
});
registerDenoiser({
  id: 'accumulate-static', description: 'running mean without reprojection', signals: ALL,
  create: perSignal((device, _s, st) => new AccumulateDenoiser(device, { reproject: false, maxFrames: num(st, 'maxFrames') })),
});
registerDenoiser({
  id: 'accumulate-32', description: 'capped temporal accumulation (32 frames, no clamp, 2.5D depth test; test-bed baseline)', signals: ALL,
  create: perSignal((device, _s, st) => new EmaAccumulateDenoiser(device, { maxFrames: num(st, 'maxFrames') ?? 32 })),
});
registerDenoiser({
  id: 'accumulate-8', description: 'capped temporal accumulation (8 frames, no clamp, 2.5D depth test)', signals: ALL,
  create: perSignal((device, _s, st) => new EmaAccumulateDenoiser(device, { maxFrames: num(st, 'maxFrames') ?? 8 })),
});
registerDenoiser({
  id: 'ffx-shadows', description: '@pmndrs/denoiser-ffx FfxShadowDenoiser (FidelityFX 1.x port)', signals: ['visibility'],
  create: perSignal((device, _s, st) => new FfxShadowDenoiser(device, {
    ...(st.depthSimilaritySigma ? { depthSimilaritySigma: Number(st.depthSimilaritySigma) } : {}),
  })),
});
registerDenoiser({
  id: 'ffx-reflections', description: '@pmndrs/denoiser-ffx FfxReflectionDenoiser (FidelityFX 1.x port)', signals: ['specular'],
  create: perSignal((device, _s, st) => new FfxReflectionDenoiser(device, {
    ...(st.stats ? { currentFrameStatistics: st.stats === 'current' } : {}),
    ...(st.tsf ? { temporalStabilityFactor: Number(st.tsf) } : {}),
    ...(st.preserveEnergy ? { preserveEnergy: st.preserveEnergy !== '0' && st.preserveEnergy !== 'false' } : {}),
  })),
});

// ---- denoiser/realtime (packages/denoiser-realtime) --------------------------------

/**
 * How a replay setting sets each SVGF option: 'num', 'str' or 'bool' (0 / false / off = false); null = not settable by a
 * plain key (the entry sets it, or a prefixed key such as m7.sharpen). Every current SpecularSvgfOptions key, checked
 * against the options type both ways by the compiler.
 */
const SVGF_SETTINGS = {
  filter: null, temporalAlpha: 'num', maxHistory: 'num', historyFilter: 'str', planeDistance: 'num', normalThreshold: 'num',
  atrousIterations: 'num', kernel: 'str', sigmaDepth: 'num', sigmaNormal: 'num', sigmaLuminance: 'num', luminanceVariance: 'str',
  varianceRampFrames: 'num', spatialVarianceRadius: 'num', youngNormalPower: 'num', antiLag: 'str', antiLagNoiseFloor: 'num',
  antiLagRadius: 'num', antiLagChroma: 'bool', antiLagGain: 'num', antiLagRobust: 'bool', antiLagTemporalNoise: 'num',
  antiLagPersistence: 'num', remodulate: null, timestamps: 'bool', payload: null, resolve: null, shDetailNormalPower: null,
  shSharpen: null, shPingPacking: null, f16Rounding: 'str', historyFallback: 'str', normalTest: 'str', normalSoftThreshold: 'num',
  normalSoftHistory: 'num', historyNormal: 'str', antiLagHistoryScale: 'bool', youngHistoryFeedback: 'num', fireflyClamp: 'num', fireflyClampWide: 'num', fireflyClampWideAge: 'num', jitterHistory: 'bool', jitterGuides: 'auto', jitterGuidesAntiLag: 'num', jitterGuidesAlpha: 'num', jitterGuidesNormal: 'num', jitterGuidesMotion: 'num', stabilize: 'bool', stabilizeAlpha: 'num',
  stabilizeClip: 'num', stabilizeAntiLagGain: 'num', shMaxRatio: null, shFadeRoughness: null,
  specularHistoryScale: 'num', specularHistoryCurve: 'num', lobeFraction: 'num', radiusScale: 'num', reflectionReprojection: 'str',
  reflectionHitTest: 'bool', specularMinAlpha: 'num', specularMirrorHistory: 'num', luminanceWeightFloor: 'num',
} satisfies Record<keyof SpecularSvgfOptions, 'num' | 'str' | 'bool' | 'auto' | null>;
/** Every SpecularSvgfOptions key (OcclusionDenoiser's `o.<option>` check). */
export const SVGF_OPTION_KEYS: readonly string[] = Object.keys(SVGF_SETTINGS);
const OFF = ['0', 'false', 'off'];

/**
 * SVGF options from replay / test-bed settings (outputs stay demodulated). Keys starting with one of `prefixes` belong to
 * the caller (e.g. `d.` / `s.` of the joint entry); any other key that is not a settable SVGF option throws (a typo, or an
 * option removed in phase 3), so a settings file can't silently measure the defaults.
 */
export function svgfOptions(st: Record<string, string>, defaults: SpecularSvgfOptions = {}, prefixes: readonly string[] = []): SpecularSvgfOptions {
  const o: Record<string, unknown> = { ...defaults };
  const unknown: string[] = [];
  for (const [k, v] of Object.entries(st)) {
    if (prefixes.some((p) => k.startsWith(p))) continue;
    const kind = Object.hasOwn(SVGF_SETTINGS, k) ? SVGF_SETTINGS[k as keyof typeof SVGF_SETTINGS] : undefined;
    if (!kind) { unknown.push(k); continue; }
    o[k] = kind === 'num' ? Number(v) : kind === 'bool' ? !OFF.includes(v) : kind === 'auto' ? (v === 'auto' ? v : !OFF.includes(v)) : v;
  }
  if (unknown.length) {
    throw new Error(`svgf: unknown setting ${unknown.join(', ')} (not an SVGF option a setting can set here; the ones removed in phase 3 are listed in docs/research/rt-denoiser/tracks/d.md, "Removed in phase 3")`);
  }
  // timestamps: the package default is off since track D's D5; replays keep per-pass GPU times unless `timestamps=0`
  o.timestamps = st.timestamps !== undefined ? !OFF.includes(st.timestamps) : (o.timestamps ?? true);
  return o as SpecularSvgfOptions;
}

/**
 * Joint diffuse + specular SVGF: DiffuseSpecularDenoiser.dispatchBoth() when both signals
 * are requested; a single requested signal falls back to that signal's class.
 */
function svgfJoint(defaults: SpecularSvgfOptions): DenoiserEntry['create'] {
  return (device, ctx) => {
    const opts: SpecularSvgfOptions & { diffuse?: SpecularSvgfOptions; specular?: SpecularSvgfOptions } = svgfOptions(ctx.settings, defaults, ['d.', 's.']);
    // per-signal SVGF settings `d.<key>` / `s.<key>` (joint pipeline only; e.g. s.normalSoftHistory=1)
    const pre = (p: string) => Object.fromEntries(Object.entries(ctx.settings).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(p.length), v]));
    const dSt = pre('d.'), sSt = pre('s.');
    if (Object.keys(dSt).length) opts.diffuse = svgfOptions(dSt);
    if (Object.keys(sSt).length) opts.specular = svgfOptions(sSt);
    if (!(ctx.signals.includes('diffuse') && ctx.signals.includes('specular'))) {
      // single signal (the test bed creates one instance per signal): fold that signal's d. / s. settings in
      const { diffuse: dO, specular: sO, ...shared } = opts;
      return perSignal((d, s) => (s === 'diffuse' ? new DiffuseDenoiser(d, { ...shared, ...dO }) : new SpecularDenoiser(d, { ...shared, ...sO })))(device, ctx);
    }
    const den = new DiffuseSpecularDenoiser(device, opts);
    den.configure({ width: ctx.width, height: ctx.height });
    return {
      signals: ['diffuse', 'specular'],
      dispatch(frame: ReplayFrame) {
        const { diffuse, specular } = frame.inputs;
        if (!diffuse || !specular) throw new Error('svgf: capture needs diffuse and specular');
        return den.dispatchBoth({ diffuse, specular }, frame.guides, frame.camera);
      },
      resetHistory() { den.resetHistory(); },
      gpuTimings() { return new Map(den.gpuTimings ?? []); },
      dispose() { den.dispose(); },
    };
  };
}

/**
 * The plain SVGF ids (`svgf`, `svgf-diffuse`, `svgf-specular`, the M7 `svgf-plain*` baselines, `occlusion-svgf`): the
 * package defaults that changed since M1 are pinned to their M1 values, so these ids keep meaning "the paper's SVGF"
 * (antiLagChroma needs antiLag 'auto', so it is off here anyway). URL settings still override.
 */
export const SVGF_PINNED: SpecularSvgfOptions = { antiLag: 'off', youngNormalPower: 0, normalTest: 'center', f16Rounding: 'store', stabilize: false, antiLagRobust: false, jitterGuides: false, fireflyClampWide: 0 };

registerDenoiser({
  id: 'svgf', description: 'denoiser/realtime SVGF (diffuse + specular, joint dispatch)', signals: ['diffuse', 'specular'],
  create: svgfJoint(SVGF_PINNED), // pinned: package defaults are 'auto' (q02), youngNormalPower 16 (q18), normalTest 'soft' (q31), f16Rounding 'nearest' (q25), diffuse stabilize and antiLagRobust on (phase 3)
});
registerDenoiser({
  id: 'svgf-auto', description: "denoiser/realtime A-SVGF (antiLag 'auto'), diffuse + specular", signals: ['diffuse', 'specular'],
  create: svgfJoint({ antiLag: 'auto' }),
});
registerDenoiser({
  id: 'svgf-diffuse', description: 'denoiser/realtime SVGF DiffuseDenoiser', signals: ['diffuse'],
  create: perSignal((device, _s, st) => new DiffuseDenoiser(device, svgfOptions(st, SVGF_PINNED))),
});
registerDenoiser({
  id: 'svgf-specular', description: 'denoiser/realtime SVGF SpecularDenoiser (needs roughness)', signals: ['specular'],
  create: perSignal((device, _s, st) => new SpecularDenoiser(device, svgfOptions(st, SVGF_PINNED))),
});

/**
 * Recurrent options from replay / test-bed settings: `r.<option>=v` (any RecurrentOptions
 * key, numbers or true/false), `t.<tune>=v` (RecurrentTune), and per signal `d.<option>` /
 * `s.<option>` (diffuse / specular only). Outputs stay demodulated.
 */
export function recurrentOptions(st: Record<string, string>, signal?: 'diffuse' | 'specular'): RecurrentOptions {
  // numbers, true / false, other strings as is (e.g. r.historyFix=spatial)
  const val = (v: string) => (v === 'true' ? true : v === 'false' ? false : Number.isNaN(Number(v)) ? v : Number(v));
  const o: Record<string, unknown> = { filter: 'recurrent' };
  const tune: Record<string, unknown> = {};
  const own = signal === 'diffuse' ? 'd.' : signal === 'specular' ? 's.' : null;
  for (const [k, v] of Object.entries(st)) {
    if (k.startsWith('r.') || (own && k.startsWith(own))) o[k.slice(2)] = val(v);
    else if (k.startsWith('t.')) tune[k.slice(2)] = val(v);
  }
  if (Object.keys(tune).length) o.tune = tune;
  return o as unknown as RecurrentOptions;
}

/** Joint recurrent (both signals in shared dispatches unless `specular` says otherwise). */
function recurrentJoint(specular: (st: Record<string, string>) => DiffuseSpecularDenoiserOptions['specular']): DenoiserEntry['create'] {
  return (device, ctx) => {
    const st = ctx.settings;
    const spec = specular(st);
    if (!(ctx.signals.includes('diffuse') && ctx.signals.includes('specular'))) {
      return perSignal((d, s) => (s === 'diffuse'
        ? new DiffuseDenoiser(d, recurrentOptions(st, 'diffuse'))
        : new SpecularDenoiser(d, { ...recurrentOptions(st), ...spec } as RecurrentOptions)))(device, ctx);
    }
    const den = new DiffuseSpecularDenoiser(device, { ...recurrentOptions(st), diffuse: recurrentOptions(st, 'diffuse'), specular: spec });
    den.configure({ width: ctx.width, height: ctx.height });
    return {
      signals: ['diffuse', 'specular'],
      dispatch(frame: ReplayFrame) {
        const { diffuse, specular: sp } = frame.inputs;
        if (!diffuse || !sp) throw new Error('recurrent: capture needs diffuse and specular');
        return den.dispatchBoth({ diffuse, specular: sp }, frame.guides, frame.camera);
      },
      resetHistory() { den.resetHistory(); },
      gpuTimings() { return new Map(den.gpuTimings ?? []); },
      dispose() { den.dispose(); },
    };
  };
}

registerDenoiser({
  id: 'recurrent', description: 'denoiser/realtime recurrent blur, diffuse + specular in shared dispatches (provisional)', signals: ['diffuse', 'specular'],
  create: recurrentJoint((st) => recurrentOptions(st, 'specular')),
});
registerDenoiser({
  id: 'recurrent-svgfspec', description: "recurrent diffuse + SVGF (antiLag 'auto') specular", signals: ['diffuse', 'specular'],
  // r. / t. / d. keys are the recurrent diffuse's (recurrentOptions); plain keys the SVGF specular's
  create: recurrentJoint((st) => ({ ...svgfOptions(st, { antiLag: 'auto' }, ['r.', 't.', 'd.']), filter: 'svgf' }) as DiffuseSpecularDenoiserOptions['specular']),
});
registerDenoiser({
  id: 'recurrent-diffuse', description: 'denoiser/realtime recurrent DiffuseDenoiser (provisional)', signals: ['diffuse'],
  create: perSignal((device, _s, st) => new DiffuseDenoiser(device, recurrentOptions(st, 'diffuse'))),
});
registerDenoiser({
  id: 'recurrent-specular', description: 'denoiser/realtime recurrent SpecularDenoiser (provisional, needs roughness)', signals: ['specular'],
  create: perSignal((device, _s, st) => new SpecularDenoiser(device, recurrentOptions(st, 'specular'))),
});

// ---- shadows (denoiser/realtime ShadowDenoiser) -------------------------------------

/**
 * ShadowDenoiser options from settings: `sh.<option>=v` (numbers, true/false, other strings as is). Input
 * switches for experiments: `sh.light=none` (no light: noise-driven radius),
 * `sh.light=directional` (the sphere light handed over as a directional light toward its
 * centre from the world origin, angular radius asin(R / |position|) x `sh.dirScale`, default
 * 1: tests the directional code path on sphere-lit images), `sh.hit=none` (drop the
 * occluder distance) and `sh.noHistory=true` (reset the history before every frame: the no-history
 * first-frame control of results/SHADOWS-MOTION.md).
 */
const SHADOW_INPUT_KEYS = new Set(['sh.light', 'sh.hit', 'sh.dirScale', 'sh.noHistory']);
/**
 * Every current ShadowDenoiser option, checked against the options type both ways by the compiler (not taken from
 * resolveShadowOptions(): its result also holds the internal constants of the options removed in phase 3).
 */
const SHADOW_OPTION_KEYS = {
  maxHistory: true, clampSigma: true, clampFloor: true, clampGeometry: true, antiLagGain: true, youngMean: true,
  planeDistance: true, radiusScale: true, minRadius: true, maxRadius: true, uniformSnap: true, snapHardPx: true,
  rotationStep: true, stabilize: true, stabilizeBox: true, stabilizeAntiLag: true, spatialPasses: true, noiseBlend: true, noiseCap: true,
  noiseCapSettled: true, stepTest: true, edgeBox: true, normalThreshold: true, normalTest: true, terminatorAnalytic: true,
  floorE: true, horizonSnap: true, lightMotion: true, backfacePass: true, translucency: true, translucencyEpsilon: true,
  translucencyHistory: true, translucencyClampSigma: true, translucencyClampFloor: true, translucencyOwnGate: true,
  translucencyPath: true, light: true, timestamps: true, f16Rounding: true, antiLagSignificance: true, ignoreLoneOccluder: true, clampSmallSample: true,
  stabilizeBoxSigma: true, uniformFastPath: true,
} satisfies Record<keyof ShadowDenoiserOptions, true>;
/** Throws on a `sh.<name>` that is neither an input switch nor a current option (a typo, or removed in track S phase 3). */
export function shadowOptions(st: Record<string, string>): ShadowDenoiserOptions {
  const o: Record<string, unknown> = {};
  const unknown: string[] = [];
  for (const [k, v] of Object.entries(st)) {
    if (SHADOW_INPUT_KEYS.has(k) || !k.startsWith('sh.')) continue;
    if (!Object.hasOwn(SHADOW_OPTION_KEYS, k.slice(3))) { unknown.push(k); continue; }
    o[k.slice(3)] = v === 'true' ? true : v === 'false' ? false : Number.isNaN(Number(v)) ? v : Number(v);
  }
  if (unknown.length) {
    throw new Error(`shadows: unknown setting ${unknown.join(', ')} (not a ShadowDenoiser option; removed ones are listed in docs/research/rt-denoiser/tracks/s.md, "Removed in phase 3")`);
  }
  return o as ShadowDenoiserOptions;
}

/** The shadow light (CAPTURE-FORMAT `lights`, `shadow: true`) as a ShadowLight. */
export function shadowLightOf(lights: readonly CaptureLight[] | undefined): ShadowLight | undefined {
  const l = lights?.find((x) => x.shadow) ?? lights?.[0];
  if (l?.type === 'sphere' && l.position) return { type: 'sphere', position: l.position, radius: l.radius ?? 0 };
  if (l?.type === 'directional' && l.direction) return { type: 'directional', direction: l.direction, angularRadius: l.angularRadius ?? 0 };
  return undefined;
}

registerDenoiser({
  id: 'shadows', description: 'denoiser/realtime ShadowDenoiser (penumbra-sized, provisional)', signals: ['visibility'],
  create: (device, ctx) => {
    const den = new ShadowDenoiser(device, shadowOptions(ctx.settings));
    den.configure({ width: ctx.width, height: ctx.height });
    const noLight = ctx.settings['sh.light'] === 'none';
    const asDirectional = ctx.settings['sh.light'] === 'directional';
    const dirScale = Number(ctx.settings['sh.dirScale'] ?? 1);
    const noHit = ctx.settings['sh.hit'] === 'none';
    const noHistory = ctx.settings['sh.noHistory'] === 'true';
    return {
      signals: ['visibility'],
      dispatch(frame: ReplayFrame) {
        const inp = frame.inputs.visibility;
        if (!inp) throw new Error('shadows: capture has no visibility input');
        if (noHistory) den.resetHistory();
        // per-frame lights (test bed extras, CAPTURE-FORMAT v1 proposal) before the capture's
        let light = noLight ? undefined
          : shadowLightOf(frame.meta?.lights as CaptureLight[] | undefined) ?? shadowLightOf(frame.manifest.lights);
        if (asDirectional && light?.type === 'sphere') {
          const [x, y, z] = light.position;
          const d = Math.hypot(x, y, z);
          light = { type: 'directional', direction: [x / d, y / d, z / d], angularRadius: Math.asin(Math.min(light.radius / d, 1)) * dirScale };
        }
        return {
          visibility: den.dispatch({
            visibility: inp.visibility, ...(inp.hitDistance && !noHit ? { hitDistance: inp.hitDistance } : {}),
            ...(light ? { light } : {}),
          }, frame.guides, frame.camera),
        };
      },
      resetHistory() { den.resetHistory(); },
      inspect() { return { 'visibility/history': den.debugTexture('history') }; },
      gpuTimings() { return new Map(den.gpuTimings ?? []); },
      dispose() { den.dispose(); },
    };
  },
});

registerDenoiser({
  id: 'shadows-translucent', description: 'denoiser/realtime ShadowDenoiser with translucency (M8, coloured shadows, provisional)', signals: ['shadow-rgb', 'visibility'],
  create: (device, ctx) => {
    const den = new ShadowDenoiser(device, { ...shadowOptions(ctx.settings), translucency: true });
    den.configure({ width: ctx.width, height: ctx.height });
    const noTrHit = ctx.settings['tr.hit'] === 'none';
    const rgb = ctx.signals.includes('shadow-rgb');
    return {
      signals: ctx.signals,
      dispatch(frame: ReplayFrame) {
        const inp = rgb ? frame.inputs['shadow-rgb'] : frame.inputs.visibility;
        if (!inp) throw new Error(`shadows-translucent: capture has no ${rgb ? 'shadow-rgb' : 'visibility'} input`);
        const light = shadowLightOf(frame.meta?.lights as CaptureLight[] | undefined) ?? shadowLightOf(frame.manifest.lights);
        const tr = rgb ? frame.inputs['shadow-rgb']! : undefined;
        const out = den.dispatch({
          visibility: inp.visibility, ...(inp.hitDistance ? { hitDistance: inp.hitDistance } : {}), ...(light ? { light } : {}),
          ...(tr ? { translucency: tr.translucency } : {}), ...(tr?.translucencyHitDistance && !noTrHit ? { translucencyHitDistance: tr.translucencyHitDistance } : {}),
        }, frame.guides, frame.camera);
        // visibility: the opaque v̂ in r32float (wide path), else the output (alpha = v̂; scalar readers take .r = v̂ τ̂_r)
        const vis = den.debugTexture('visibility') ?? out;
        return { ...(rgb ? { 'shadow-rgb': out } : {}), ...(ctx.signals.includes('visibility') ? { visibility: vis } : {}) };
      },
      resetHistory() { den.resetHistory(); },
      gpuTimings() { return new Map(den.gpuTimings ?? []); },
      dispose() { den.dispose(); },
    };
  },
});

// ---- occlusion (signals ao / so, T5): src/occlusion-entries.ts --------------------------
registerOcclusionDenoisers({ register: registerDenoiser, perSignal, recurrentOptions, svgfOptions, svgfOptionKeys: SVGF_OPTION_KEYS });

// ---- CAPTURE-FORMAT v1 signals (sh-diffuse, sh-specular, shadow-rgb): src/v1-entries.ts -------------
registerV1Denoisers({ register: registerDenoiser, get: (id) => DENOISERS.get(id), svgfOptions, recurrentOptions, shadowOptions, shadowLightOf, svgfPinned: SVGF_PINNED });

// ---- M7: SVGF with the SH payload (owner m7-sh) ----------------------------------------------
const M7_KEYS = new Set(['m7.sharpen', 'm7.maxRatio', 'm7.fadeR', 'm7.detailPow']);
function shOptions(st: Record<string, string>, defaults: SpecularSvgfOptions): SpecularSvgfOptions {
  const bad = Object.keys(st).filter((k) => k.startsWith('m7.') && !M7_KEYS.has(k));
  if (bad.length) throw new Error(`svgf-sh: unknown setting ${bad.join(', ')} (have ${[...M7_KEYS].join(', ')}; m7.guard / enc / ratio / lightSharp / detailStride / truncate were removed in phase 3)`);
  const o: SpecularSvgfOptions = { ...svgfOptions(st, defaults, ['m7.']), payload: 'sh', resolve: 'fused' };
  if (st['m7.sharpen'] !== undefined) o.shSharpen = Number(st['m7.sharpen']);
  if (st['m7.maxRatio'] !== undefined) o.shMaxRatio = Number(st['m7.maxRatio']);
  if (st['m7.fadeR'] !== undefined) o.shFadeRoughness = Number(st['m7.fadeR']);
  if (st['m7.detailPow'] !== undefined) o.shDetailNormalPower = Number(st['m7.detailPow']);   // review target 5
  return o;
}
function svgfSh(defaults: SpecularSvgfOptions): DenoiserEntry['create'] {
  return (device, ctx) => {
    const opts = shOptions(ctx.settings, defaults);
    const both = ctx.signals.includes('sh-diffuse') && ctx.signals.includes('sh-specular');
    const joint = both ? new DiffuseSpecularDenoiser(device, opts) : undefined;
    const dens = new Map(ctx.signals.map((s) => [s, joint ?? (s === 'sh-diffuse' ? new DiffuseDenoiser(device, opts) : new SpecularDenoiser(device, opts))] as const));
    for (const d of new Set(dens.values())) d.configure({ width: ctx.width, height: ctx.height });
    const input = (frame: ReplayFrame, s: 'sh-diffuse' | 'sh-specular') => {
      const i = frame.inputs[s];
      if (!i) throw new Error(`svgf-sh: no ${s} input (capture / scene without v1 buffers?)`);
      return { radiance: i.radiance, direction: i.direction, ...(i.hitDistance ? { hitDistance: i.hitDistance } : {}) };
    };
    return {
      signals: ctx.signals,
      dispatch(frame: ReplayFrame) {
        const g = shGuides(frame);
        if (joint) {
          const r = joint.dispatchBoth({ diffuse: input(frame, 'sh-diffuse'), specular: input(frame, 'sh-specular') as never }, g, frame.camera);
          return { 'sh-diffuse': r.diffuse, 'sh-specular': r.specular };
        }
        const out: Partial<Record<SignalName, GPUTexture>> = {};
        for (const [s, d] of dens) out[s] = (d as DiffuseDenoiser).dispatch(input(frame, s as 'sh-diffuse' | 'sh-specular') as never, g, frame.camera);
        return out;
      },
      resetHistory() { for (const d of new Set(dens.values())) d.resetHistory(); },
      gpuTimings() {
        const m = new Map<string, number>();
        for (const [s, d] of dens) for (const [k, v] of d.gpuTimings ?? []) m.set(dens.size > 1 && !joint ? `${s}/${k}` : k, v);
        return m;
      },
      dispose() { for (const d of new Set(dens.values())) d.dispose(); },
    };
  };
}
registerDenoiser({
  id: 'svgf-sh', description: "denoiser/realtime SVGF (antiLag 'off'), SH payload (M7): filter normal = normal_geom, fused resolve at the shading normal", signals: ['sh-diffuse', 'sh-specular'],
  create: svgfSh({ antiLag: 'off', youngNormalPower: 0, shSharpen: 0.75 }), // pinned: package defaults are 'auto', 16 and 1 (T5)
});
registerDenoiser({
  id: 'svgf-sh-auto', description: "denoiser/realtime A-SVGF (antiLag 'auto'), SH payload (M7)", signals: ['sh-diffuse', 'sh-specular'],
  create: svgfSh({ antiLag: 'auto' }),
});

// ---- AMD GI-1.0 port (packages/denoiser-ffx Gi1Denoiser), diffuse only (denoiser shoot-out) ----
registerDenoiser({
  id: 'gi1', description: "@pmndrs/denoiser-ffx Gi1Denoiser (AMD GI-1.0 port), diffuse; port defaults (historyClamp 'neighbourhood'); settings gi1.historyClamp, gi1.probeSize", signals: ['diffuse'],
  create: perSignal((device, _s, st) => new Gi1Denoiser(device, {
    ...(st['gi1.historyClamp'] ? { historyClamp: st['gi1.historyClamp'] as 'neighbourhood' | 'none' } : {}),
    ...(st['gi1.probeSize'] ? { probeSize: Number(st['gi1.probeSize']) } : {}),
  }) as never),
});
registerDenoiser({
  id: 'gi1-capsaicin', description: "Gi1Denoiser with Capsaicin's own history (historyClamp 'none')", signals: ['diffuse'],
  create: perSignal((device) => new Gi1Denoiser(device, { historyClamp: 'none' }) as never),
});
