// rooms23.mjs <headless-lib> <out.json> [url]: issue #23 A/B on the two-rooms page (reflections-rooms.html) through window.__t.
// Per view (camera pose): SSR + probes, each denoiser; still: flicker (temporal sigma of luma over 16 frames) and error (RMSE of
// the 16-frame mean against the source's own estimator accumulated in linear HDR); a short scripted arc: error at two poses.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [lib, outFile, url = 'http://127.0.0.1:5227/reflections-rooms.html?manual&notiming'] = process.argv.slice(2);
const { openPage, sleep } = await import(pathToFileURL(lib).href);
const VIEWS = [
  { name: 'left room, floor', pos: [-3.0, 1.6, 3.85], target: [-4.6, 0.3, 0.8] },
  { name: 'left room, low', pos: [-1.3, 0.55, 2.3], target: [-4.2, 0.45, -0.2] },
  { name: 'across both rooms', pos: [6.6, 1.5, 1.9], target: [-4.0, 0.9, -0.4] },
];
const DENS = ['none', 'ffx', 'recurrent', 'svgf', 'recurrent-cov', 'svgf-cov'];
const SOURCES = (process.env.SOURCES ?? 'ssr').split(',');
const ARC = [45, 90];
const { cdp, close } = await openPage(url, { windowSize: '1400,900' });
const ev = (e) => cdp.evalJs(e, true);
const out = { url, rows: [] };
try {
  for (let i = 0; i < 240; i++) { try { if (await ev('!!(window.__t && window.__t.step)')) break; } catch { /* loading */ } await sleep(1000); }
  await ev(`(() => {
    const M = window.__m = { refs: {} };
    M.luma = async () => {
      const img = new Image(); img.src = await __t.capture(); await img.decode();
      const c = new OffscreenCanvas(img.width, img.height); const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, img.width, img.height).data;
      const L = new Float32Array(img.width * img.height);
      for (let i = 0; i < L.length; i++) L[i] = 0.2126 * d[4 * i] + 0.7152 * d[4 * i + 1] + 0.0722 * d[4 * i + 2];
      return L;
    };
    M.err = (L, R) => { let s = 0, b = 0, n = 0; for (let i = 0; i < L.length; i++) { if (R[i] < 1 && L[i] < 1) continue; const d = L[i] - R[i]; s += d * d; b += d; n++; } return { rmse: Math.sqrt(s / n), bias: b / n }; };
    M.arc = (v, k) => { const a = k / 30; return [[v.pos[0] + 0.5 * Math.sin(a), v.pos[1], v.pos[2] + 0.25 * (1 - Math.cos(a))], v.target]; };
    M.base = (src) => __t.setModes({ refl: src, compare: 'none', lights: false, ball: false, probes: 'frozen', helper: false, split: 1 });
    M.set = (den) => __t.setModes(den === 'none' ? { denoise: false, den: 'ffx', acc: false } : { denoise: true, den, acc: false });
    M.ref = async (key, v, k, frames) => { __t.look(...(k === undefined ? [v.pos, v.target] : M.arc(v, k))); __t.setModes({ acc: true }); await __t.step(frames); M.refs[key] = await M.luma(); return true; };
    M.still = async (v, den) => {
      __t.look(v.pos, v.target); M.set(den); await __t.step(64);
      let sum, sq; const N = 16;
      for (let f = 0; f < N; f++) { const L = await M.luma(); if (!sum) { sum = new Float64Array(L.length); sq = new Float64Array(L.length); } for (let i = 0; i < L.length; i++) { sum[i] += L[i]; sq[i] += L[i] * L[i]; } }
      let fl = 0; const mean = new Float32Array(sum.length);
      for (let i = 0; i < sum.length; i++) { const m = sum[i] / N; mean[i] = m; fl += Math.sqrt(Math.max(sq[i] / N - m * m, 0)); }
      const e = M.err(mean, M.refs.still);
      return { flicker: +(fl / sum.length).toFixed(3), error: +e.rmse.toFixed(3), bias: +e.bias.toFixed(3) };
    };
    M.orbit = async (v, den, at) => {
      __t.look(...M.arc(v, 0)); M.set(den);
      let s = 0, b = 0, k = 0;
      for (const stop of at) {
        for (; k < stop; k++) { __t.look(...M.arc(v, k), true); await __t.step(1); }
        __t.look(...M.arc(v, stop), true);
        const e = M.err(await M.luma(), M.refs['o' + stop]); s += e.rmse * e.rmse; b += e.bias; k++;
      }
      return { error: +Math.sqrt(s / at.length).toFixed(3), bias: +(b / at.length).toFixed(3) };
    };
  })()`);
  for (const src of SOURCES) for (const v of VIEWS) {
    const J = JSON.stringify(v), t0 = Date.now();
    await ev(`__m.base('${src}')`);
    await ev(`__m.ref('still', ${J}, undefined, 300)`);
    for (const k of ARC) await ev(`__m.ref('o${k}', ${J}, ${k}, 200)`);
    for (const den of DENS) {
      const s = await ev(`__m.still(${J}, '${den}')`);
      const o = await ev(`__m.orbit(${J}, '${den}', ${JSON.stringify(ARC)})`);
      out.rows.push({ source: src, view: v.name, den, still: s, orbit: o });
      console.log(src.padEnd(7), v.name.padEnd(20), den.padEnd(14), 'still', JSON.stringify(s), 'arc', JSON.stringify(o));
    }
    console.log(`  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  }
} finally { await close(); }
