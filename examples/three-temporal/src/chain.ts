// three-temporal/chain: a ray-traced signal -> denoiser -> @pmndrs/upscaler, in a three.js raster scene (issue #30).
//
//   scene pass at HALF resolution, under the upscaler's sub-pixel jitter
//     (MRT: env-lit colour, albedo + metalness, packed view normal + roughness, velocity)
//     |- ?signal=shadows      1 ray/pixel to the area light (three-mesh-bvh)      -> raw | ffxShadows() | realtimeShadows()
//     |- ?signal=reflections  three's stochastic SSR of the lit image             -> raw | ffxReflections() | realtimeSpecular()
//     |- compose at render resolution (linear HDR)
//     '- upscale() 2x (FSR3-style temporal, @pmndrs/upscaler) -> ACES -> sRGB
//
// Reprojection is jitter-free: three's velocity is, and the nodes strip the view offset from the projection
// (TemporalDenoiseNode). They hand the jitter itself to the denoiser; only SVGF's diffuse signal uses it (jitterGuides).
//
// View: what goes into the upscaler (the raw signal, a denoiser's output, for shadows also a noise-free signal), or the
// reference: the same frame at display resolution, many samples per pixel, accumulated under a jittered camera while it
// holds still (so edges are anti-aliased like the upscaler's).
//
// window.__t.measure() scores every view against that reference (run-realtime.mjs chain): still camera (error, flicker,
// first frames after a reset) and a moving camera (error at a few poses, each with its own reference).
//   &w=1280&h=720 display size   &manual headless stepping   &nojitter upscaler jitter off   &refFrames=256
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, vec4, uniform, uint, screenCoordinate, pass, mrt, output, diffuseColor, normalView,
  materialMetalness, materialRoughness, packNormalToRGB, unpackRGBToNormal, velocity, getViewPosition,
  convertToTexture, renderOutput, uv, sample,
} from 'three/tsl';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { BVHComputeData, wgslTagFn, rayStruct, rayIntersectionResultStruct } from 'three-mesh-bvh/webgpu';
import { upscale } from '@pmndrs/upscaler';
import { ffxReflections, ffxShadows, realtimeShadows, realtimeSpecular } from 'denoiser/three';
import { mountShell } from '../../_shared/shell';
import {
  type N, LIGHT_C, LIGHT_N, LIGHT_U, LIGHT_V, LIGHT_ASPECT, buildScene, pose, equivalentSphereRadius, blueNoise,
  AccumulateNode, readTexture,
} from './realtime/scene';

mountShell({ id: 'three-temporal-chain' });

const q = new URLSearchParams(location.search);
const W = Number(q.get('w') ?? 1280), H = Number(q.get('h') ?? 720); // display size
const RATIO = 2;
const manual = q.has('manual');
type Signal = 'shadows' | 'reflections';
const signal: Signal = q.get('signal') === 'reflections' ? 'reflections' : 'shadows';
/** What feeds the upscaler; `ref` is the display-resolution reference (no upscaler). */
type View = 'raw' | 'ffx' | 'ffxe' | 'ours' | 'cov' | 'clean' | 'ref';
const VIEWS: Record<Signal, View[]> = { shadows: ['raw', 'ffx', 'ours', 'clean', 'ref'], reflections: ['raw', 'ffx', 'ffxe', 'ours', 'cov', 'ref'] };
/** `?filter=recurrent`: the filter of both realtimeSpecular() views (default: the package's, SVGF). */
const FILTER = q.get('filter') === 'recurrent' ? { filter: 'recurrent' as const } : {};
/** three's SSR writes this ray length for an environment miss (SpecularHelpers.js ENV_RAY_LENGTH). */
const SSR_ENV_RAY_LENGTH = 1e4;
const LABEL: Record<Signal, Record<View, string>> = {
  shadows: {
    raw: '1 ray/pixel, raw', ffx: 'ffxShadows()', ffxe: '', ours: 'realtimeShadows()', cov: '',
    clean: 'noise-free shadow (64 rays/pixel)', ref: 'reference',
  },
  reflections: {
    raw: 'SSR, raw', ffx: 'ffxReflections(), FFX as is', ffxe: 'ffxReflections()', ours: 'realtimeSpecular()',
    cov: 'realtimeSpecular(), coverage input',
    clean: '', ref: 'reference',
  },
};

const statusEl = document.querySelector<HTMLPreElement>('#status')!;
const log = (m: string) => { statusEl.textContent = m; console.log('[chain]', m); };

// Reflections: SSR supplies all specular (scene hits, environment for misses), so the materials' own environment
// specular is switched off, as on shadows.html and in three's SSR example.
if (signal === 'reflections') {
  const indirectSpecular = THREE.PhysicalLightingModel.prototype.indirectSpecular;
  THREE.PhysicalLightingModel.prototype.indirectSpecular = function (this: N, builder: N) {
    builder.context.radiance = builder.context.radiance.mul(0);
    indirectSpecular.call(this, builder);
  };
}

/** Halton(2, 3) point i (1-based) minus 0.5: sub-pixel offsets for the reference's anti-aliasing. */
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; };

/** Display encoding of a linear luminance in code values of 255: ACES (Narkowicz) then sRGB, as the page shows it. */
const encode = (l: number) => {
  const x = Math.max(0, Number.isFinite(l) ? l : 0);
  const a = Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
  return 255 * (a <= 0.0031308 ? 12.92 * a : 1.055 * a ** (1 / 2.4) - 0.055);
};

async function main() {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  canvas.width = W; canvas.height = H;
  if (!navigator.gpu) { log('WebGPU is not available in this browser.'); return; }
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

  const { scene, camera, env, room, knot } = buildScene(W, H);
  scene.updateMatrixWorld(true);
  const bvh = new BVHComputeData(room);
  bvh.update();

  // One ray to a light point: (visibility, occluder distance; 0 when lit). As realtime-shadows.ts.
  const areaShadow1 = wgslTagFn`
    fn areaShadow1( P: vec3f, Nw: vec3f, sky: f32, C: vec3f, U: vec3f, V: vec3f, nL: vec3f, eps: f32, xi: vec2f ) -> vec2f {
      if ( sky > 0.5 ) { return vec2f( 1.0, 0.0 ); }
      let o = P + Nw * eps;
      let toL = C + U * ( xi.x * 2.0 - 1.0 ) + V * ( xi.y * 2.0 - 1.0 ) - o;
      let dist = length( toL );
      let dir = toL / dist;
      if ( dot( Nw, dir ) <= 0.0 || dot( nL, dir ) >= 0.0 ) { return vec2f( 0.0, 0.0 ); }
      let ray = ${rayStruct}( o, dir, dist );
      var hit: ${rayIntersectionResultStruct};
      if ( ${(bvh.fns as N).raycastFirstHit}( ray, &hit ) && hit.dist < dist ) { return vec2f( 0.0, hit.dist ); }
      return vec2f( 1.0, 0.0 );
    }
  ` as N;
  // grid x grid stratified rays: the reference (a new seed per frame) and the noise-free signal (a fixed seed)
  const areaVisibility = wgslTagFn`
    fn areaVisibility( P: vec3f, Nw: vec3f, sky: f32, C: vec3f, U: vec3f, V: vec3f, nL: vec3f, eps: f32, seed: u32, grid: u32 ) -> f32 {
      if ( sky > 0.5 ) { return 1.0; }
      let o = P + Nw * eps;
      var lit = 0.0;
      var s = seed;
      for ( var j = 0u; j < grid; j++ ) {
        for ( var i = 0u; i < grid; i++ ) {
          s = s * 747796405u + 2891336453u;
          var w = ( ( s >> ( ( s >> 28u ) + 4u ) ) ^ s ) * 277803737u;
          let r0 = f32( ( w >> 22u ) ^ w ) / 4294967296.0;
          s = s * 747796405u + 2891336453u;
          w = ( ( s >> ( ( s >> 28u ) + 4u ) ) ^ s ) * 277803737u;
          let r1 = f32( ( w >> 22u ) ^ w ) / 4294967296.0;
          let toL = C + U * ( ( f32( i ) + r0 ) / f32( grid ) * 2.0 - 1.0 ) + V * ( ( f32( j ) + r1 ) / f32( grid ) * 2.0 - 1.0 ) - o;
          let dist = length( toL );
          let dir = toL / dist;
          if ( dot( Nw, dir ) <= 0.0 || dot( nL, dir ) >= 0.0 ) { continue; }
          let ray = ${rayStruct}( o, dir, dist );
          var hit: ${rayIntersectionResultStruct};
          if ( ! ${(bvh.fns as N).raycastFirstHit}( ray, &hit ) || hit.dist >= dist ) { lit += 1.0; }
        }
      }
      return lit / f32( grid * grid );
    }
  ` as N;

  const LIGHT_HALF = 0.3;
  const uLightC = uniform(LIGHT_C.clone());
  const uLightU = uniform(LIGHT_U.clone().multiplyScalar(LIGHT_HALF * LIGHT_ASPECT));
  const uLightV = uniform(LIGHT_V.clone().multiplyScalar(LIGHT_HALF));
  const uLightN = uniform(LIGHT_N.clone());
  const uLightPower = uniform(30);
  const uFrame = uniform(0, 'uint');
  const xiBlue = await blueNoise(uFrame);
  const camWorld = uniform(new THREE.Matrix4());
  camWorld.onFrameUpdate(() => { camera.updateMatrixWorld(); camWorld.value.copy(camera.matrixWorld); });
  const projInv = uniform(camera.projectionMatrixInverse);
  const irradiance = (P: N, N_: N) => {
    const L = uLightC.sub(P);
    const d2 = L.dot(L).max(1e-3);
    const l = L.normalize();
    return uLightPower.mul(N_.dot(l).max(0)).mul(uLightN.dot(l.negate()).max(0)).div(d2);
  };

  /** Scene pass + G-buffer at `scale` of the display size, and the shading helpers on it. */
  function gbuffer(scale: number) {
    const scenePass = pass(scene, camera);
    scenePass.setResolutionScale(scale);
    scenePass.setMRT(mrt({
      output,
      diffuseColor: vec4(diffuseColor.rgb, materialMetalness),
      normal: vec4(packNormalToRGB(normalView), materialRoughness),
      velocity: vec4(velocity as N, 0, 1),
    }));
    const sceneColor = scenePass.getTextureNode('output');
    const dTex = scenePass.getTextureNode('diffuseColor');
    const nTex = scenePass.getTextureNode('normal');
    const depthTex = scenePass.getTextureNode('depth');
    const velTex = scenePass.getTextureNode('velocity');
    const rtt = (node: N) => { const n = convertToTexture(node); n.setResolutionScale(scale); return n; };
    const d = depthTex.sample(uv()).r;
    const Pv = getViewPosition(uv(), d, projInv);
    const s = {
      P: camWorld.mul(vec4(Pv, 1)).xyz,
      N: camWorld.mul(vec4(unpackRGBToNormal(nTex.sample(uv()).rgb), 0)).xyz.normalize(),
      sky: d.greaterThanEqual(0.99999).select(float(1), float(0)),
    };
    const eps = Pv.length().mul(0.002).add(0.004);
    const px = screenCoordinate.xy.floor();
    const pixelSeed = uint(px.x).add(uint(px.y).mul(4099)).mul(uint(1973));
    /** (visibility, occluder distance), 1 blue-noise ray */
    const shadow1 = () => areaShadow1(s.P, s.N, s.sky, uLightC, uLightU, uLightV, uLightN, eps, vec2(xiBlue(0), xiBlue(1)));
    /** grid x grid stratified rays; `fresh`: a new seed per frame */
    const visibility = (grid: number, fresh: boolean) => areaVisibility(s.P, s.N, s.sky, uLightC, uLightU, uLightV, uLightN, eps,
      fresh ? pixelSeed.add(uFrame.mul(7919)).add(uint(12345)) : pixelSeed, uint(grid));
    /** linear HDR colour = env-lit raster colour + the area light's direct diffuse x visibility */
    const lit = (vis: N): N => {
      const albedo = dTex.sample(uv());
      const direct = albedo.rgb.mul(float(1).sub(albedo.a)).mul(irradiance(s.P, s.N)).mul(vis).mul(float(1).sub(s.sky));
      return sceneColor.sample(uv()).rgb.add(direct);
    };
    /** three's stochastic SSR of `litNode` (radiance in .rgb, ray length in .a) */
    const reflect = (litNode: N) => {
      const node = ssr(litNode, depthTex, sample((uvN: N) => unpackRGBToNormal(nTex.sample(uvN).rgb)), {
        stochastic: true, camera, diffuseNode: dTex, metalnessNode: dTex.a, roughnessNode: nTex.a, envImportanceSampling: true,
      } as N) as N;
      node.setEnvMap(env);
      node.maxDistance.value = 4;
      node.thickness.value = 0.05;
      node.environmentIntensity.value = scene.environmentIntensity;
      node.resolutionScale = scale;
      return node;
    };
    const guides = { camera, depth: depthTex, velocity: velTex, normal: nTex, normalSpace: 'view' as const, normalEncoding: 'packed' as const, resolutionScale: scale };
    return { depthTex, velTex, nTex, rtt, shadow1, visibility, lit, reflect, guides };
  }

  // ---- the chain, at render resolution ------------------------------------------------------------
  const C = gbuffer(1 / RATIO);
  const denoisers: { resetHistory(): void }[] = [];
  const keep = <T extends { resetHistory(): void }>(n: T) => { denoisers.push(n); return n; };
  /** render-resolution linear colour per view; nodes are created on first use, so a view only pays for what it shows */
  const composed = new Map<View, N>();
  let compose: (v: View) => N;
  if (signal === 'shadows') {
    const sigRTT = C.rtt(vec4(C.shadow1(), 0, 1));
    const distRTT = C.rtt(vec4(sigRTT.sample(uv()).g, 0, 0, 1));
    compose = (v) => {
      switch (v) {
        case 'raw': return C.lit(sigRTT.sample(uv()).r);
        case 'ffx': return C.lit(keep(ffxShadows(sigRTT, C.guides)).r);
        case 'clean': return C.lit(C.rtt(vec4(C.visibility(8, false), 0, 0, 1)).sample(uv()).r);
        default: return C.lit(keep(realtimeShadows(sigRTT, {
          ...C.guides, hitDistance: distRTT,
          light: () => ({ type: 'sphere', position: [LIGHT_C.x, LIGHT_C.y, LIGHT_C.z], radius: equivalentSphereRadius(LIGHT_HALF) }),
        })).r);
      }
    };
  } else {
    // the lit image SSR reflects uses a noise-free shadow (64 fixed rays), so the only noise in this chain is SSR's
    const base = C.rtt(vec4(C.lit(C.visibility(8, false)), 1));
    const ssrNode = C.reflect(base);
    const mask = ssrNode.a.greaterThan(0).select(float(1), float(0));
    const spec = { ...C.guides, roughness: C.nTex.a };
    // Coverage input (issue #23): the same rays, but a miss carries no radiance. Hits-only radiance and coverage
    // go through the denoiser; the fallback (the environment alone, every ray a miss, denoised on its own) is
    // composited after it.
    const coverage = (): N => {
      const hit = ssrNode.a.greaterThan(0).and(ssrNode.a.lessThan(SSR_ENV_RAY_LENGTH * 0.5)).select(float(1), float(0));
      const sig = C.rtt(vec4(ssrNode.rgb.mul(hit), hit));
      const dist = C.rtt(vec4(ssrNode.a.mul(hit), 0, 0, 1));
      const den = keep(realtimeSpecular(sig, { ...spec, hitDistance: dist, denoiser: { ...FILTER, input: 'coverage' } }));
      const envOnly = C.reflect(base);
      envOnly.maxDistance.value = 1e-4;
      const fallback = keep(realtimeSpecular(envOnly, { ...spec, denoiser: FILTER }));
      return den.rgb.mul(den.coverage).add(fallback.rgb.mul(den.coverage.oneMinus()));
    };
    compose = (v) => {
      switch (v) {
        case 'raw': return base.rgb.add(ssrNode.rgb.mul(mask));
        case 'cov': return base.rgb.add(coverage().mul(mask));
        case 'ffx': return base.rgb.add(keep(ffxReflections(ssrNode, { ...spec, denoiser: { preserveEnergy: false } })).rgb.mul(mask));
        case 'ffxe': return base.rgb.add(keep(ffxReflections(ssrNode, { ...spec, denoiser: { preserveEnergy: true } })).rgb.mul(mask));
        default: return base.rgb.add(keep(realtimeSpecular(ssrNode, { ...spec, denoiser: FILTER })).rgb.mul(mask));
      }
    };
  }
  const composedOf = (v: View) => { let n = composed.get(v); if (!n) { n = compose(v); composed.set(v, n); } return n; };
  // the upscaler's input: its node is swapped per view, so the upscaler keeps running across view changes
  const colorRTT = C.rtt(vec4(0, 0, 0, 1));
  const up = upscale(colorRTT, C.depthTex, C.velTex, camera, { ratio: RATIO, jitter: !q.has('nojitter') }) as N;

  // ---- the reference, at display resolution ---------------------------------------------------------
  const R = gbuffer(1);
  let refAccum: AccumulateNode;
  if (signal === 'shadows') {
    const vis = R.visibility(4, true);
    refAccum = new AccumulateNode(vec4(R.lit(vis), vis));
  } else {
    const base = R.rtt(vec4(R.lit(R.visibility(8, false)), 1));
    const ssrNode = R.reflect(base);
    const mask = ssrNode.a.greaterThan(0).select(float(1), float(0));
    refAccum = new AccumulateNode(vec4(base.rgb.add(ssrNode.rgb.mul(mask)), mask), 1, [ssrNode]);
  }
  refAccum.max = Number(q.get('refFrames') ?? 256);

  // ---- output ---------------------------------------------------------------------------------------
  // What is on screen, linear HDR at display size, in its own texture so measure() can read it back.
  const displayRTT = convertToTexture(vec4(0, 0, 0, 1)) as N;
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = renderOutput(vec4(displayRTT.rgb, 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace) as N;
  let view: View = VIEWS[signal].includes(q.get('view') as View) ? q.get('view') as View : 'ours';
  const resetAll = () => { for (const d of denoisers) d.resetHistory(); up.upscaler?.resetHistory(); };
  const buildOutput = () => {
    if (view === 'ref') displayRTT.node = vec4(refAccum as N);
    else {
      colorRTT.node = vec4(composedOf(view), 1);
      displayRTT.node = vec4(up.rgb, 1);
    }
    pipeline.needsUpdate = true;
  };

  // ---- animation + stepping -------------------------------------------------------------------------
  let t = Number(q.get('t') ?? 0), frame = 0, moving = !q.has('paused'), speed = 1, shot = 0;
  const prevView = new THREE.Matrix4();
  const animate = () => {
    if (moving && view !== 'ref') t += speed / 60;
    pose(camera, shot, t);
    knot.rotation.set(0.4, t * 0.35, 0);
    knot.updateMatrixWorld();
    (bvh as N).updateTransforms();
    if (!prevView.equals(camera.matrixWorld)) refAccum.count.value = 0;
    prevView.copy(camera.matrixWorld);
    // The reference jitters the camera itself (the upscaler is not in its graph) until it has all its frames.
    if (view === 'ref' && refAccum.count.value < refAccum.max) {
      const i = (refAccum.count.value % 64) + 1;
      camera.setViewOffset(W, H, halton(i, 2), halton(i, 3), W, H);
    } else if (view === 'ref' && camera.view?.enabled) camera.clearViewOffset();
    uFrame.value = frame;
  };
  let job: { left: number; done: () => void } | null = null;
  const frames = (n: number) => new Promise<void>((res) => { job = { left: n, done: res }; });
  renderer.setAnimationLoop(() => {
    if (manual && !job) return;
    animate();
    pipeline.render();
    frame++;
    if (job && --job.left === 0) { const d = job.done; job = null; d(); }
  });
  const idle = () => device.queue.onSubmittedWorkDone();

  // ---- UI -------------------------------------------------------------------------------------------
  const cap = document.querySelector<HTMLSpanElement>('#cap-view')!;
  const capRes = document.querySelector<HTMLSpanElement>('#cap-res')!;
  const press = (id: string, v: string) => document.querySelectorAll<HTMLButtonElement>(`${id} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  const setView = (v: View) => {
    if (view === 'ref' && v !== 'ref') { camera.clearViewOffset(); resetAll(); }
    view = v;
    if (v === 'ref') { refAccum.count.value = 0; velocity.setProjectionMatrix(null); }
    press('#seg-view', v);
    buildOutput();
  };
  const setMoving = (on: boolean) => { moving = on; press('#seg-motion', on ? 'on' : 'off'); };
  const setSpeed = (s: number) => { speed = s; press('#seg-speed', String(s)); };
  const cut = () => { shot = 1 - shot; resetAll(); };
  const segView = document.querySelector<HTMLDivElement>('#seg-view')!;
  segView.innerHTML = VIEWS[signal].map((v) => `<button data-v="${v}" aria-pressed="false">${LABEL[signal][v]}</button>`).join('');
  segView.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.v as View)));
  document.querySelectorAll<HTMLButtonElement>('#seg-signal button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.v === signal));
    b.addEventListener('click', () => { if (b.dataset.v !== signal) { q.set('signal', b.dataset.v!); q.delete('view'); location.search = q.toString(); } });
  });
  document.querySelectorAll<HTMLButtonElement>('#seg-motion button').forEach((b) => b.addEventListener('click', () => setMoving(b.dataset.v === 'on')));
  document.querySelectorAll<HTMLButtonElement>('#seg-speed button').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.v))));
  document.querySelector('#cut')!.addEventListener('click', cut);
  setInterval(() => {
    cap.textContent = view === 'ref'
      ? `reference at ${W}x${H}: ${Math.min(refAccum.count.value, refAccum.max)} of ${refAccum.max} frames (camera held still)`
      : `${LABEL[signal][view]} -> upscaler`;
    capRes.textContent = view === 'ref' ? '' : `traced and denoised at ${W / RATIO}x${H / RATIO}, shown at ${W}x${H}`;
  }, 300);
  setMoving(moving); setSpeed(speed); setView(view);

  // ---- test hooks (run-realtime.mjs chain) ----------------------------------------------------------
  const N_ = W * H;
  /** The frame on screen: display-encoded luminance per pixel, and the reference's mask channel (alpha). */
  const grab = async () => {
    await idle();
    const { data } = await readTexture(renderer, displayRTT.renderTarget.texture);
    const lum = new Float32Array(N_), a = new Float32Array(N_);
    for (let i = 0; i < N_; i++) {
      lum[i] = encode(0.2126 * data[4 * i] + 0.7152 * data[4 * i + 1] + 0.0722 * data[4 * i + 2]);
      a[i] = data[4 * i + 3];
    }
    return { lum, a };
  };
  /** Accumulates the reference at the current pose. `mask`: where the signal matters (penumbra / reflecting pixels). */
  const reference = async (nFrames: number) => {
    setMoving(false);
    refAccum.max = nFrames;
    setView('ref');
    await frames(nFrames + 2);
    const { lum, a } = await grab();
    const mask = new Uint8Array(N_);
    let n = 0;
    for (let i = 0; i < N_; i++) { mask[i] = (signal === 'shadows' ? a[i] > 0.02 && a[i] < 0.98 : a[i] > 0.5) ? 1 : 0; n += mask[i]; }
    return { lum, mask, maskPx: n };
  };
  const round = (v: number, d = 3) => +v.toFixed(d);
  /** rms error and mean signed error of `x` against `r` in code values, over the mask and over the whole frame. */
  const errorOf = (x: Float32Array, r: { lum: Float32Array; mask: Uint8Array; maskPx: number }) => {
    let se = 0, sm = 0, bm = 0;
    for (let i = 0; i < N_; i++) { const e = x[i] - r.lum[i]; se += e * e; if (r.mask[i]) { sm += e * e; bm += e; } }
    return { mask: round(Math.sqrt(sm / Math.max(1, r.maskPx))), all: round(Math.sqrt(se / N_)), bias: round(bm / Math.max(1, r.maskPx)) };
  };
  const api = {
    ready: true,
    gpuErrors,
    info: { three: THREE.REVISION, signal, display: [W, H], render: [W / RATIO, H / RATIO], views: VIEWS[signal].filter((v) => v !== 'ref') },
    get frame() { return frame; },
    async step(n: number) { await frames(n); await idle(); },
    setModes(m: { view?: View; moving?: boolean; speed?: number; t?: number }) {
      if (m.view) setView(m.view);
      if (m.moving !== undefined) setMoving(m.moving);
      if (m.speed !== undefined) setSpeed(m.speed);
      if (m.t !== undefined) t = m.t;
    },
    cut,
    async capture(): Promise<string> {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      await frames(1);
      c.getContext('2d')!.drawImage(canvas, 0, 0); // in the frame's own task: the canvas is cleared once it is presented
      await idle();
      return c.toDataURL('image/png');
    },
    /**
     * Still camera at time `t0`: every view from a reset, error at `early` frames, then error and flicker (mean
     * frame-to-frame change over the mask) over `frames` frames after `settle`. All in display code values of 255.
     */
    async still(o: { t0?: number; views?: View[]; settle?: number; frames?: number; refFrames?: number; early?: number[] } = {}) {
      const views = o.views ?? api.info.views, settle = o.settle ?? 64, n = o.frames ?? 32;
      const early = new Set(o.early ?? [1, 2, 4, 8, 16]);
      t = o.t0 ?? 0;
      const ref = await reference(o.refFrames ?? 256);
      const rows: Record<string, unknown> = {};
      for (const v of views) {
        setView(v); resetAll();
        const first: Record<number, number> = {};
        let prev: Float32Array | null = null, em = 0, ea = 0, bias = 0, fl = 0;
        for (let f = 1; f <= settle + n; f++) {
          await frames(1);
          if (f <= settle && !early.has(f)) continue;
          const { lum } = await grab();
          const e = errorOf(lum, ref);
          if (f <= settle) { first[f] = e.mask; continue; }
          em += e.mask ** 2; ea += e.all ** 2; bias += e.bias;
          if (prev) { let d = 0; for (let i = 0; i < N_; i++) if (ref.mask[i]) d += Math.abs(lum[i] - prev[i]); fl += d / Math.max(1, ref.maskPx); }
          prev = lum;
        }
        rows[v] = { error: round(Math.sqrt(em / n)), errorAll: round(Math.sqrt(ea / n)), bias: round(bias / n), flicker: round(fl / (n - 1)), first };
      }
      return { t0: t, maskPx: ref.maskPx, maskShare: round(ref.maskPx / N_, 4), settle, frames: n, refFrames: refAccum.max, rows };
    },
    /**
     * Moving camera: every view runs `frames` frames from a reset at `t0` with the page's orbit at `speed`, and is kept
     * at the `at` frames; then each of those poses gets its own reference. Error over the mask and the whole frame.
     */
    async moving(o: { t0?: number; speed?: number; views?: View[]; frames?: number; at?: number[]; refFrames?: number } = {}) {
      const views = o.views ?? api.info.views, n = o.frames ?? 60, at = o.at ?? [30, 40, 50, 60], t0 = o.t0 ?? 0;
      const kept: Record<string, Float32Array[]> = {};
      const times: number[] = [];
      for (const v of views) {
        setSpeed(o.speed ?? 1); t = t0; setMoving(false);
        setView(v); resetAll();
        setMoving(true);
        kept[v] = [];
        for (let f = 1; f <= n; f++) {
          await frames(1);
          if (!at.includes(f)) continue;
          kept[v].push((await grab()).lum);
          times[kept[v].length - 1] = t;
        }
      }
      setSpeed(1);
      const acc: Record<string, { m: number; a: number; b: number }> = Object.fromEntries(views.map((v) => [v, { m: 0, a: 0, b: 0 }]));
      let maskPx = 0;
      for (let k = 0; k < times.length; k++) {
        t = times[k];
        const ref = await reference(o.refFrames ?? 96);
        maskPx += ref.maskPx;
        for (const v of views) { const e = errorOf(kept[v][k], ref); acc[v].m += e.mask ** 2; acc[v].a += e.all ** 2; acc[v].b += e.bias; }
      }
      const K = times.length;
      const rows = Object.fromEntries(views.map((v) => [v, { error: round(Math.sqrt(acc[v].m / K)), errorAll: round(Math.sqrt(acc[v].a / K)), bias: round(acc[v].b / K) }]));
      return { t0, speed: o.speed ?? 1, frames: n, at, poses: K, maskShare: round(maskPx / K / N_, 4), refFrames: refAccum.max, rows };
    },
  };
  (window as unknown as { __t: typeof api }).__t = api;
  log(`ready - three r${THREE.REVISION}, ${signal}: ${W / RATIO}x${H / RATIO} -> ${W}x${H}${manual ? ' (manual stepping)' : ''}`);
}

main().catch((e) => { log(`ERROR: ${(e as Error).stack ?? e}`); console.error(e); (window as unknown as { __error?: string }).__error = String(e); });
