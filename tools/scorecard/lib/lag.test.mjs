// node --test tools/scorecard/lib/lag.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCommonBar, lagOwn, visibleLag } from './lag.mjs';
import { evaluateGates } from './report.mjs';

test('visible lag: the faster option wins, close lags tie, an option above the shared level never settles', () => {
  const fast = decay(32, 30, 4, 1.5), slow = decay(32, 30, 4, 8), high = decay(32, 30, 9, 1.5);
  const v = visibleLag(fast, slow);
  assert.equal(v.pref, 'a'); assert.ok(v.b - v.a > 8);
  assert.equal(visibleLag(fast, decay(32, 30, 4, 2.5)).pref, 'tie');
  const n = visibleLag(fast, high);
  assert.equal(n.b, 32); assert.equal(n.pref, 'a');
  assert.equal(visibleLag(fast.slice(0, 5), slow), null);
});

const ev = [{ frame: 0, kind: 'start' }];
/** error that decays from `start` to `level` with time constant `tau` frames */
const decay = (n, start, level, tau) => Array.from({ length: n }, (_, t) => level + (start - level) * Math.exp(-t / tau));
const row = (id, series, extra = {}) => ({ id, rowKey: id, kind: 'ours', rmseSeries: series, ...extra });

test('own lag: a flat series has no lag, however bad its level', () => {
  assert.equal(lagOwn(new Array(32).fill(0.5), ev, 32)[0].lag, 0);
});

test('common bar: the row that never gets good is "never", not 0', () => {
  const rows = [row('good', decay(32, 0.2, 0.02, 2)), row('flat-bad', new Array(32).fill(0.06))];
  applyCommonBar(rows, ev, 32);
  const [good, bad] = rows.map((r) => r.lag[0]);
  assert.equal(bad.own, 0);
  assert.equal(bad.never, true);
  assert.equal(bad.lag, null);
  assert.equal(good.never, false);
  assert.ok(good.lag >= 4 && good.lag <= 12, `lag ${good.lag}`);
  assert.equal(good.barRow, 'good');
  assert.ok(bad.excess > good.excess);
});

test('common bar: a slower row at the same level has the larger lag and excess', () => {
  const rows = [row('fast', decay(48, 0.2, 0.02, 1.5)), row('slow', decay(48, 0.2, 0.02, 6))];
  applyCommonBar(rows, ev, 48);
  assert.ok(rows[1].lag[0].lag > rows[0].lag[0].lag + 2);
  assert.ok(rows[1].lag[0].excess > rows[0].lag[0].excess);
});

test('one noisy late frame does not move the knee', () => {
  const s = decay(40, 0.2, 0.02, 2);
  const spiky = s.slice(); spiky[30] = 0.05;
  const rows = [row('clean', s), row('spiky', spiky)];
  applyCommonBar(rows, ev, 40);
  assert.equal(rows[1].lag[0].lag, rows[0].lag[0].lag);
});

test('raw and baseline rows do not set the bar; applying twice changes nothing', () => {
  const rows = [row('raw', new Array(32).fill(0.001), { rowKey: 'raw', kind: 'baseline' }), row('ours', decay(32, 0.2, 0.02, 2))];
  applyCommonBar(rows, ev, 32);
  assert.equal(rows[1].lag[0].barRow, 'ours');
  const once = JSON.stringify(rows);
  applyCommonBar(rows, ev, 32);
  assert.equal(JSON.stringify(rows), once);
});

test('two events: each window has its own bar; a short window gives no lag', () => {
  const events = [{ frame: 0, kind: 'start' }, { frame: 32, kind: 'light' }];
  const rows = [row('a', [...decay(32, 0.2, 0.02, 2), ...decay(8, 0.3, 0.04, 2)])];
  applyCommonBar(rows, events, 40);
  assert.equal(rows[0].lag.length, 2);
  assert.equal(rows[0].lag[1].lag, null);
  assert.equal(rows[0].lag[1].note, 'window too short');
});

test('visible bar and the "not worse" gates: a tie passes, a clear loss fails, missing outputs are n/a', async () => {
  const { applyVisibleBar } = await import('./lag.mjs');
  const { evaluateGates } = await import('./report.mjs');
  const row = (rowKey, dispStep, visSeries) => ({ rowKey, label: rowKey, kind: rowKey, calm: { dispStep }, visSeries, lag: [{ kind: 'start' }] });
  const gates = [{ name: 'c', signal: 's', metric: 'calm.dispStep', op: 'not worse', vs: 'native' }, { name: 'l', signal: 's', metric: 'lag.0.vis', op: 'not worse', vs: 'native' }];
  const events = [{ kind: 'start', frame: 0 }];
  const run = (rows) => { applyVisibleBar(rows, events, 32); return evaluateGates(gates, { events, frames: 32, signals: { s: { rows } } }, {}).map((g) => g.pass); };
  const fast = decay(32, 30, 4, 1.5), slow = decay(32, 30, 4, 8);
  assert.deepEqual(run([row('ours', 1.05, fast), row('native', 1, fast)]), [true, true]);
  assert.deepEqual(run([row('ours', 1.5, slow), row('native', 1, fast)]), [false, false]);
  assert.deepEqual(run([row('ours', 1.5, slow), row('native', 2, slow), row('native', 1, fast)]), [false, false], 'against the best native, not any');
  assert.deepEqual(run([row('ours', 1, fast), row('native', undefined, undefined)]), [null, null]);
  const r = [row('ours', 1, decay(32, 30, 9, 1.5)), row('native', 1, fast)]; applyVisibleBar(r, events, 32);
  assert.equal(r[0].lag[0].visNever, true); assert.equal(r[1].lag[0].visNever, false);
});

test('display step: masked pixels and frames without outputs do not count', async () => {
  const { displayTracker } = await import('./display.mjs');
  const t = displayTracker(), ref = Float32Array.of(0, 0);
  t.push(Float32Array.of(1, 99), ref, Uint8Array.of(1, 0)); t.push(Float32Array.of(3, 0), ref, Uint8Array.of(1, 1));
  assert.equal(t.errorStep, 2); assert.deepEqual(t.series, [1, 1.5]);
  t.gap(); t.push(Float32Array.of(50, 50), ref); assert.equal(t.errorStep, 2);
});

test('a gate with a target GPU decides only on that GPU', () => {
  const g = [{ name: 'cost', signal: 'visibility', metric: 'cost.gpuMs', op: '<=', vs: 0.6, gpu: 'apple' }];
  const scene = { signals: { visibility: { rows: [{ rowKey: 'ours' }] } } };
  const on = (gpu) => evaluateGates(g, scene, { cost: { gpu, rows: { 'ours-shadows': { gpuMs: 0.7, wallMs: 1 } } } })[0];
  assert.equal(on('apple metal-3').pass, false); assert.equal(on('apple metal-3').watch, undefined);
  assert.equal(on('NVIDIA GeForce RTX 3060 Laptop GPU').watch, true);
});
