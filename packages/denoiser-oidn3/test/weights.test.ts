// Where the weights come from: the pinned default URL of each filter, an own URL, or a buffer.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OIDN3_TZA_URL, Oidn3SpatialDenoiser, Oidn3TemporalDenoiser } from '../src/index';
import { loadWeights } from '../src/weights';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Replace fetch; returns the list of URLs asked for. */
function stubFetch(respond: () => Response): string[] {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => { urls.push(url); return respond(); }) as typeof fetch;
  return urls;
}

/** A TZA version 3 file with one int8 tensor `t` of shape [2, 3]. */
function tinyTza(values = [1, -2, 3, -4, 5, -6]): ArrayBuffer {
  const buf = new ArrayBuffer(64), v = new DataView(buf);
  v.setUint16(0, 0x41d7, true);
  v.setUint8(2, 3);
  v.setBigUint64(4, 18n, true);            // table offset
  values.forEach((x, i) => v.setInt8(12 + i, x));
  let p = 18;
  v.setUint32(p, 1, true); p += 4;         // tensor count
  v.setUint16(p, 1, true); p += 2;
  v.setUint8(p++, 't'.charCodeAt(0));
  v.setUint8(p++, 2);                      // dimensions, then the layout characters
  v.setUint32(p, 2, true); v.setUint32(p + 4, 3, true); p += 8;
  v.setUint8(p++, 'o'.charCodeAt(0)); v.setUint8(p++, 'i'.charCodeAt(0));
  v.setUint8(p++, 'b'.charCodeAt(0));
  v.setUint8(p++, 0);                      // not compressed
  v.setBigUint64(p, 12n, true); v.setBigUint64(p + 8, 6n, true);
  return buf;
}

const SPATIAL = 'https://cdn.jsdelivr.net/gh/pmndrs/denoiser-weights@models-v4/tzas/rtvsd_col_alb_nrm_i8.tza';
const TEMPORAL = 'https://cdn.jsdelivr.net/gh/pmndrs/denoiser-weights@models-v4/tzas/rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza';
const device = {} as GPUDevice;            // never reached: the weights load first
const missing = () => new Response(null, { status: 404 });

test('weights: the default URL is pinned to an immutable tag', () => {
  assert.match(DEFAULT_OIDN3_TZA_URL, /@models-v\d+\/tzas$/);
});

test('weights: create() without weights fetches the file of its own filter', async () => {
  const urls = stubFetch(missing);
  await assert.rejects(Oidn3SpatialDenoiser.create(device), { message: `OIDN 3 weights: 404 from ${SPATIAL}` });
  await assert.rejects(Oidn3TemporalDenoiser.create(device), { message: `OIDN 3 weights: 404 from ${TEMPORAL}` });
  await assert.rejects(Oidn3SpatialDenoiser.create(device, { profile: true }), /404/);
  assert.deepEqual(urls, [SPATIAL, TEMPORAL, SPATIAL]);
});

test('weights: a given URL replaces the default', async () => {
  const urls = stubFetch(missing);
  await assert.rejects(Oidn3SpatialDenoiser.create(device, { weights: '/w/a.tza' }), /404 from \/w\/a\.tza/);
  await assert.rejects(Oidn3TemporalDenoiser.create(device, { weights: '/w/b.tza' }), /404 from \/w\/b\.tza/);
  assert.deepEqual(urls, ['/w/a.tza', '/w/b.tza']);
});

test('weights: a fetched file and a buffer parse the same; a buffer does not fetch', async () => {
  const urls = stubFetch(() => new Response(tinyTza()));
  const fetched = await loadWeights('spatial');
  assert.equal(urls.length, 1);
  const given = await loadWeights('spatial', tinyTza());
  assert.equal(urls.length, 1);
  assert.deepEqual(given, fetched);
  assert.deepEqual(given.get('t'), { shape: [2, 3], dtype: 'b', data: Int8Array.of(1, -2, 3, -4, 5, -6) });
});

test('weights: a file that is not TZA version 3 is refused', async () => {
  await assert.rejects(loadWeights('spatial', new ArrayBuffer(16)), /not a TZA file/);
  const v2 = tinyTza();
  new DataView(v2).setUint8(2, 2);
  await assert.rejects(loadWeights('spatial', v2), /expected TZA version 3, got 2/);
});
