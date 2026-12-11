// dif23.mjs <headless-lib> <out.json> [base url]: issue #23, diffuse coverage input on the review bench (review.html), still camera.
// Per scene and filter: side A = the filter as shipped, side B = the same with gi.diffuseInput 'coverage'. Diffuse signal only:
// flicker (temporal sigma of luma over 16 frames) and error (RMSE of the 16-frame mean against the bench's reference view).
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [lib, outFile, base = 'http://127.0.0.1:5227/review.html?manual'] = process.argv.slice(2);
const { openPage, sleep } = await import(pathToFileURL(lib).href);
const out = { rows: [] };
for (const scene of (process.env.SCENES ?? 'sponza,corner').split(',')) {
  const { cdp, close } = await openPage(`${base}&scene=${scene}`, { windowSize: '1100,900' });
  const ev = (e) => cdp.evalJs(e, true);
  try {
    for (let i = 0; i < 300; i++) { try { if (await ev('!!(window.__t && window.__t.ready)')) break; } catch { /* loading */ } await sleep(1000); }
    const err = await ev('window.__error ?? (window.__t ? \'\' : \'not ready\')'); if (err) { console.log(scene, 'page error:', err); continue; }
    await ev(`(() => {
      const M = window.__m = {};
      M.luma = async () => {
        const img = new Image(); img.src = await __t.capture(); await img.decode();
        const c = new OffscreenCanvas(img.width, img.height); const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, img.width, img.height).data;
        const L = new Float32Array(img.width * img.height);
        for (let i = 0; i < L.length; i++) L[i] = 0.2126 * d[4 * i] + 0.7152 * d[4 * i + 1] + 0.0722 * d[4 * i + 2];
        return L;
      };
      M.stats = async (view) => {
        __t.setModes({ view }); await __t.step(4);
        let sum, sq; const N = 16;
        for (let f = 0; f < N; f++) { const L = await M.luma(); if (!sum) { sum = new Float64Array(L.length); sq = new Float64Array(L.length); } for (let i = 0; i < L.length; i++) { sum[i] += L[i]; sq[i] += L[i] * L[i]; } }
        let fl = 0, s = 0, b = 0, n = 0;
        for (let i = 0; i < sum.length; i++) { const m = sum[i] / N; fl += Math.sqrt(Math.max(sq[i] / N - m * m, 0)); if (M.ref[i] < 1 && m < 1) continue; const d = m - M.ref[i]; s += d * d; b += d; n++; }
        return { flicker: +(fl / sum.length).toFixed(3), error: +Math.sqrt(s / n).toFixed(3), bias: +(b / n).toFixed(3) };
      };
      M.run = async (filter) => {
        __t.setOption('A', 'gi.filter', filter); __t.setOption('B', 'gi.filter', filter); __t.setOption('B', 'gi.diffuseInput', 'coverage');
        __t.setModes({ signal: 'diffuse', moving: false, view: 'ref' }); __t.reset();
        await __t.step(260); M.ref = await M.luma();
        __t.setModes({ view: 'split' }); await __t.step(64);
        return { A: await M.stats('A'), B: await M.stats('B'), errors: __t.gpuErrors.length };
      };
    })()`);
    for (const f of ['svgf', 'recurrent']) {
      const r = await ev(`__m.run('${f}')`);
      out.rows.push({ scene, filter: f, ...r });
      console.log(scene.padEnd(8), f.padEnd(10), 'default', JSON.stringify(r.A), 'coverage', JSON.stringify(r.B), 'gpu errors', r.errors);
    }
    fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  } finally { await close(); }
}
