// The option defaults (#59). The defaults are the tuned behaviour of the package; a change to one must be on purpose:
// update test/defaults.json in the same commit (print the current values with `node test/run.mjs --print-defaults`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clampOf, jitterGuidesOf, mirrorOn, reflVariant, resolveOptions, robustOf, robustOnOf, shResolveOf, stabilizeOf } from '../src/svgf';
import { resolveShadowOptions } from '../src/shadow';
import { shadowTemporalWgsl } from '../src/shaders/shadow';
import { atrousPassSh, despikePassSh, temporalPassSh, variancePassSh } from '../src/shaders/svgf-sh';
import { atrousPass, despikePass, stabilizePass, temporalPass, variancePass } from '../src/shaders/svgf';
import { resolveRecurrent } from '../src/recurrent';
import { DiffuseDenoiser, DiffuseSpecularDenoiser, SpecularDenoiser } from '../src/denoisers';

const current = () => ({ svgf: resolveOptions(), shadow: resolveShadowOptions(), rec: resolveRecurrent() });
if (process.argv.includes('--print-defaults')) console.log(JSON.stringify(current(), null, 1));
const want = JSON.parse(readFileSync(new URL('./defaults.json', import.meta.url), 'utf8'));

test('defaults: SVGF, shadows and recurrent match test/defaults.json', () => {
  const got = JSON.parse(JSON.stringify(current()));
  for (const k of ['svgf', 'shadow', 'rec'] as const) assert.deepEqual(got[k], want[k], `${k} defaults changed`);
});

test('svgf: a given option wins and the rest keep their defaults', () => {
  const d = resolveOptions(), r = resolveOptions({ maxHistory: 32, sigmaLuminance: 2 });
  assert.equal(r.maxHistory, 32);
  assert.equal(r.sigmaLuminance, 2);
  assert.deepEqual({ ...r, maxHistory: d.maxHistory, sigmaLuminance: d.sigmaLuminance }, d);
});

test('svgf: temporalAlpha follows antiLag unless given', () => {
  assert.equal(resolveOptions().temporalAlpha, 0.1);
  assert.equal(resolveOptions({ antiLag: 'off' }).temporalAlpha, 0.2);
  assert.equal(resolveOptions({ antiLag: 'off', temporalAlpha: 0.05 }).temporalAlpha, 0.05);
});

test("svgf: payload 'sh' changes the defaults that depend on it", () => {
  const r = resolveOptions({ payload: 'sh' });
  assert.equal(r.normalTest, 'center');
  assert.equal(r.f16Rounding, 'store');
  assert.equal(r.antiLagChroma, false);
  assert.equal(resolveOptions({ antiLag: 'off' }).antiLagChroma, false);
  assert.equal(resolveOptions({ payload: 'sh', normalTest: 'soft' }).normalTest, 'soft');
});

test('svgf: atrousIterations is a whole number, at least 1', () => {
  assert.equal(resolveOptions({ atrousIterations: 0 }).atrousIterations, 1);
  assert.equal(resolveOptions({ atrousIterations: 3.4 }).atrousIterations, 3);
});

test('svgf: an unknown filter throws', () => {
  assert.throws(() => resolveOptions({ filter: 'nope' } as never), /unknown filter 'nope'/);
});

test('per-signal defaults: firefly clamp', () => {
  const d = resolveOptions();
  assert.equal(clampOf('diffuse', d), 64);
  assert.equal(clampOf('specular', d), 0);
  assert.equal(clampOf('diffuse', resolveOptions({ payload: 'sh' })), 0);
  assert.equal(clampOf('diffuse', resolveOptions({ fireflyClamp: 0 })), 0);
  assert.equal(clampOf('specular', resolveOptions({ fireflyClamp: 8 })), 8);
});

test('fireflyClampWide: off leaves the pass alone, the second look is compiled in only when asked', () => {
  const off = despikePass(['diffuse'], [16]).code;
  assert.equal(despikePass(['diffuse'], [16], { radius: 0, age: 16 }).code, off);
  assert.ok(!off.includes('w1'));
  const young = despikePass(['diffuse'], [16], { radius: 8, age: 16 }).code;
  assert.match(young, /l > lim && age < 16\.0/);
  assert.match(young, /w1 \/= 288\.0/);
  assert.match(despikePass(['diffuse'], [16], { radius: 8, age: 0 }).code, /if \(l > lim\)/);
});

test('firefly clamp for the SH payload: one pass, bindings only for the clamped signals', () => {
  const both = despikePassSh(['diffuse', 'specular'], [16, 0], ['raw', 'enc']);
  const names = both.entries.map((e) => e.name);
  for (const n of ['input0', 'dir0', 'detailN', 'accumPrev0', 'momentsPrev0', 'dst0']) assert.ok(names.includes(n), n);
  assert.ok(!names.some((n) => n.endsWith('1')), 'the unclamped signal gets no bindings');
  assert.match(both.code, /16\.000000 \* sqrt/);
  const enc = despikePassSh(['diffuse'], [8], ['enc']);
  assert.ok(enc.entries.some((e) => e.name === 'shIn0'));
  assert.ok(!enc.entries.some((e) => e.name === 'detailN'));
});

test('jitterGuides: off leaves the passes alone, the anti-lag ring is compiled in only when asked', () => {
  const g = { alphaScale: 0.3, motion: 1 };
  const off = temporalPass(['diffuse']);
  assert.ok(!off.code.includes('spreadTex') && !off.code.includes('antilagFar'));
  const on = temporalPass(['diffuse'], { guides: g });
  assert.ok(on.entries.some((e) => e.name === 'spreadTex'));
  assert.ok(on.code.includes('lam *= 1.0 - js;') && !on.code.includes('antilagFar'));
  const far = temporalPass(['diffuse'], { guides: { ...g, far: 2 } });
  assert.match(far.code, /min\(lam, antilagFar0\(p\)\)/);
  assert.match(far.code, /\* 2, vec2i\(0\)/);
  const sv = { alpha: [0.1], clip: [1], maxHistory: [32] };
  assert.ok(!stabilizePass(['diffuse'], sv).code.includes('antilagFar'));
  assert.ok(stabilizePass(['diffuse'], { ...sv, guides: { ...g, far: 2 } }).code.includes('antilagFar0(p)'));
  assert.equal(resolveOptions({ jitterGuides: 'auto' }).jitterGuides, 'auto');
  assert.equal(resolveOptions({ jitterGuidesAntiLag: 3.4 }).jitterGuidesAntiLag, 3);
});

test("jitterGuides: by default 'auto' for diffuse only; a given value applies to every signal", () => {
  const d = resolveOptions();
  assert.equal(jitterGuidesOf('diffuse', d), 'auto');
  assert.equal(jitterGuidesOf('specular', d), false);
  assert.equal(jitterGuidesOf('diffuse', resolveOptions({ payload: 'sh' })), false);
  assert.equal(jitterGuidesOf('diffuse', resolveOptions({ jitterGuides: false })), false);
  assert.equal(jitterGuidesOf('specular', resolveOptions({ jitterGuides: 'auto' })), 'auto');
});

test('jitterGuides on one signal of two: the other one keeps the tested footprint', () => {
  const g = { alphaScale: 0.3, motion: 1, far: 2 };
  const all = temporalPass(['diffuse', 'specular'], { guides: g, normalTest: 'soft' }).code;
  const one = temporalPass(['diffuse', 'specular'], { guides: { ...g, on: [true, false] }, normalTest: 'soft' }).code;
  assert.ok(!/\brG\b/.test(all) && all.includes('antilagFar1'));
  assert.equal(one.split('let r = rG;').length, 2);
  assert.ok(one.includes('antilagFar0') && !one.includes('antilagFar1'));
  assert.equal(temporalPass(['diffuse'], { guides: { ...g, on: [true] } }).code, temporalPass(['diffuse'], { guides: g }).code);
});

test('per-signal defaults: robust anti-lag', () => {
  const d = resolveOptions();
  assert.equal(robustOnOf('specular', d), true);
  assert.equal(robustOnOf('diffuse', d), false);
  assert.equal(robustOnOf('specular', resolveOptions({ antiLag: 'off' })), false);
  assert.equal(robustOnOf('specular', resolveOptions({ payload: 'sh' })), false);
  assert.equal(robustOnOf('diffuse', resolveOptions({ antiLagRobust: true })), true);
  assert.equal(robustOnOf('specular', resolveOptions({ antiLagRobust: false })), false);
  assert.deepEqual(robustOf('diffuse', d), { temporal: 0.25, persist: 0 });
  assert.deepEqual(robustOf('specular', d), { temporal: 0, persist: 0.15 });
  assert.deepEqual(robustOf('specular', resolveOptions({ antiLagTemporalNoise: 0.5, antiLagPersistence: 0.3 })), { temporal: 0.5, persist: 0.3 });
});

test('per-signal defaults: stabilize', () => {
  const d = resolveOptions();
  assert.equal(stabilizeOf('diffuse', d), true);
  assert.equal(stabilizeOf('specular', d), false);
  assert.equal(stabilizeOf('diffuse', resolveOptions({ payload: 'sh' })), false);
  assert.equal(stabilizeOf('diffuse', resolveOptions({ remodulate: true })), false);
  assert.equal(stabilizeOf('specular', resolveOptions({ stabilize: true })), true);
  assert.equal(stabilizeOf('diffuse', resolveOptions({ stabilize: false })), false);
});

test('per-signal defaults: SH resolve and the specular variants', () => {
  const d = resolveOptions();
  assert.equal(shResolveOf('diffuse', d), 'none');
  assert.equal(shResolveOf('specular', d), 'fused');
  assert.equal(shResolveOf('diffuse', resolveOptions({ resolve: 'fused' })), 'fused');
  assert.equal(mirrorOn('specular', d), false);
  assert.equal(mirrorOn('specular', resolveOptions({ specularMinAlpha: 0.1 })), true);
  assert.equal(mirrorOn('diffuse', resolveOptions({ specularMinAlpha: 0.1 })), false);
  assert.equal(reflVariant('specular', d), false);
  assert.equal(reflVariant('specular', resolveOptions({ reflectionHitTest: true })), true);
  assert.equal(reflVariant('diffuse', resolveOptions({ reflectionHitTest: true })), false);
});

test('shadows: clampSmallSample changes the clamp window only', () => {
  const wgsl = (smallSample?: 'thin' | 'all' | 'mixed', fast = false) => shadowTemporalWgsl(false, true, 2, true, true, undefined, true, true, 0, false, { ...(smallSample ? { smallSample } : {}), ...(fast ? { fast: true } : {}) });
  assert.ok(!wgsl().includes('sigW'));
  for (const k of ['thin', 'all'] as const) {
    const on = wgsl(k).split('\n'), off = new Set(wgsl().split('\n'));
    assert.deepEqual(on.filter((l) => !off.has(l) && !l.trim().startsWith('//')).map((l) => l.trim().split(' ')[1]), ['pW', 'sigW', 'win'], k);
  }
  assert.ok(wgsl('thin').includes('nS < 25.0') && !wgsl('all').includes('nS < 25.0'));
  // 'mixed' is 'all' except for one line, and is 'all' without the uniform-tile flag
  assert.equal(wgsl('mixed'), wgsl('all'));
  const mixed = wgsl('mixed', true).split('\n'), all = wgsl('all', true).split('\n');
  assert.deepEqual(mixed.map((l, i) => (l === all[i] ? '' : l.trim().split(' ')[1])).filter(Boolean), ['sigW']);
  assert.ok(mixed.some((l) => l.includes('uniTile != 0u && nS >= 25.0')));
});

test('shadows: ignoreLoneOccluder only adds the second-smallest tile value', () => {
  const wgsl = (loneOccluder?: boolean) => shadowTemporalWgsl(false, true, 2, true, true, undefined, true, true, 0, false, loneOccluder ? { loneOccluder } : {});
  assert.ok(!wgsl().includes('wgMinG2') && !wgsl().includes('tileG'));
  const on = wgsl(true);
  assert.ok(on.includes('atomicMin(&wgMinG2, max(gOld, gB))') && on.includes('8.0 * bitcast<f32>(tileG)'));
  assert.ok(on.includes('vec2u(tileG, atomicLoad(&wgFlags))') && !on.includes('vec2u(atomicLoad(&wgMinG)'));
});

test('shadows: translucency changes the defaults that depend on it', () => {
  const d = resolveShadowOptions(), t = resolveShadowOptions({ translucency: true });
  assert.deepEqual([d.rotationStep, d.stepTest, d.edgeBox], [0, true, true]);
  assert.deepEqual([t.rotationStep, t.stepTest, t.edgeBox], [0.6180339887, false, false]);
  assert.equal(resolveShadowOptions({ translucency: true, stepTest: true }).stepTest, true);
  const c = resolveShadowOptions({ clampSigma: 0.8, clampFloor: 0.1 });
  assert.deepEqual([c.translucencyClampSigma, c.translucencyClampFloor], [0.8, 0.1]);
  assert.equal(resolveShadowOptions({ clampSigma: 0.8, translucencyClampSigma: 0.2 }).translucencyClampSigma, 0.2);
});

test('recurrent: a given option wins and the rest keep their defaults', () => {
  const d = resolveRecurrent(), r = resolveRecurrent({ maxAccumulatedFrames: 15 });
  assert.equal(r.maxAccumulatedFrames, 15);
  assert.deepEqual({ ...r, maxAccumulatedFrames: d.maxAccumulatedFrames }, d);
});

// The constructors resolve the options before they touch the device, so a bad option fails without a GPU.
test('constructors: bad options throw before the device is used', () => {
  const device = new Proxy({}, { get: (_t, k) => { throw new Error(`device.${String(k)} was read`); } }) as unknown as GPUDevice;
  for (const C of [DiffuseDenoiser, SpecularDenoiser, DiffuseSpecularDenoiser]) {
    assert.throws(() => new C(device, { filter: 'nope' } as never), /unknown filter 'nope'/, C.name);
    assert.throws(() => new C(device, { filter: 'recurrent', payload: 'sh' } as never), /needs filter 'svgf'/, C.name);
    // the coverage input mode (#23): a wrong value, and the SH payload, which has no coverage mode
    assert.throws(() => new C(device, { input: 'nope' } as never), /unknown input 'nope'/, C.name);
    assert.throws(() => new C(device, { input: 'coverage', payload: 'sh' } as never), /input 'coverage' needs payload 'radiance'/, C.name);
  }
  // per signal on the joint denoiser
  assert.throws(() => new DiffuseSpecularDenoiser(device, { specular: { input: 'nope' } } as never), /unknown input 'nope'/);
});

test('svgf: luminanceWeightFloor defaults to 0 (SVGF weight) and is clamped to [0, 1]', () => {
  assert.equal(resolveOptions().luminanceWeightFloor, 0);
  assert.equal(resolveOptions({ luminanceWeightFloor: 0.1 }).luminanceWeightFloor, 0.1);
  assert.equal(resolveOptions({ luminanceWeightFloor: -1 }).luminanceWeightFloor, 0);
  assert.equal(resolveOptions({ luminanceWeightFloor: 7 }).luminanceWeightFloor, 1);
});

test('luminanceWeightFloor: the a-trous weight is max(exp(..), floor), floor 0 is the SVGF weight', () => {
  const code = atrousPass(['diffuse'], { last: false, box: true }).code;
  assert.match(code, /max\(exp\(-abs\(luma\(s\.rgb\) - lc0\) \/ lumDenom0\), P0\.lumFloor\)/);
  assert.match(code, /varRadius: i32, lumFloor: f32/);
});

test('every Params field a pass reads is in the struct it declares (the SH struct swaps fields of the plain one)', () => {
  const ds = ['diffuse', 'specular'] as const, both = [true, true], kinds = [...ds];
  const passes = {
    temporal: temporalPass(kinds), variance: variancePass(kinds), atrous: atrousPass(kinds, { last: false, box: true }),
    temporalSh: temporalPassSh(kinds, ['raw', 'enc']), varianceSh: variancePassSh(kinds), varianceShDetail: variancePassSh(kinds, false, { detail: both }),
    atrousSh: atrousPassSh(kinds, { last: false, box: true }, ['none', 'none']), atrousShLast: atrousPassSh(kinds, { last: true, box: true }, ['fused', 'fused']),
    atrousShX: atrousPassSh(kinds, { last: false, box: true }, ['none', 'none'], false, { youngN: both, detail: both }),
  };
  for (const [name, { code }] of Object.entries(passes)) {
    const struct = /struct Params \{([^}]*)\}/.exec(code)![1];
    const fields = [...struct.matchAll(/(\w+): (f32|i32|u32|vec2i)/g)].map((m) => m[1]);
    assert.equal(new Set(fields).size, fields.length, `${name}: a field twice`);
    for (const [, f] of code.matchAll(/\bP[01]\.(\w+)/g)) assert.ok(fields.includes(f), `${name} reads Params.${f}, which its struct does not have`);
  }
  // float index of lumFloor in the SH struct = where svgf.ts writes it
  const sh = /struct Params \{([^}]*)\}/.exec(passes.atrousSh.code)![1];
  let at = 0, found = -1;
  for (const [, n, ty] of sh.matchAll(/(\w+): (f32|i32|u32|vec2i)/g)) { if (n === 'lumFloor') found = at; at += ty === 'vec2i' ? 2 : 1; }
  assert.equal(found, 30);
});
