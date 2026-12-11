// wb23.mjs <headless-lib> <out.json> [url]: issue #23 on the workbench (workbench.html), hallway scene, still camera.
// One pane, specular view, three's tracer; per denoiser: flicker (temporal sigma of luma over 16 frames, taken 4 frames apart)
// and mean luma. The workbench has no accumulated reference, so there is no error column.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [lib, outFile, url = 'http://127.0.0.1:5227/workbench.html'] = process.argv.slice(2);
const { openPage, sleep } = await import(pathToFileURL(lib).href);
const SCENES = (process.env.SCENES ?? 'Space Ship Hallway').split('|');
const VIEWS = (process.env.VIEWS ?? 'specular,beauty').split(',');
const DENS = ['raw', 'ffx', 'recurrent', 'svgf', 'recurrent-cov', 'svgf-cov'];
const { cdp, close } = await openPage(url, { windowSize: '1400,900' });
const ev = (e) => cdp.evalJs(e, true);
const out = { url, rows: [] };
try {
  for (let i = 0; i < 300; i++) { try { if (await ev('!!(window.__wb && window.__wb.ready)')) break; } catch { /* loading */ } await sleep(1000); }
  if (!(await ev('!!(window.__wb && window.__wb.ready)'))) throw new Error('workbench not ready: ' + await ev('document.body.innerText.slice(0, 600)'));
  await ev(`(() => {
    const M = window.__m = {};
    const raf = () => new Promise((r) => requestAnimationFrame(r));
    M.wait = async (n) => { for (let i = 0; i < n; i++) await raf(); };
    const c2 = new OffscreenCanvas(1, 1); let x;
    M.luma = async () => {
      await raf();
      const c = __wb.panes.A.canvas ?? document.querySelector('canvas.pane');
      if (c2.width !== c.width) { c2.width = c.width; c2.height = c.height; x = c2.getContext('2d', { willReadFrequently: true }); }
      x.drawImage(c, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      const L = new Float32Array(c.width * c.height);
      for (let i = 0; i < L.length; i++) L[i] = 0.2126 * d[4 * i] + 0.7152 * d[4 * i + 1] + 0.0722 * d[4 * i + 2];
      return L;
    };
    M.setup = async (scene, view) => {
      if (__wb.ui.scene !== scene) { __wb.ui.scene = scene; await __wb.setScene(scene); }
      Object.assign(__wb.ui, { show: 'A', animate: false, orbit: false, cards: false });
      __wb.shared.view = view; __wb.layout?.(); __wb.rebuildAll(); await M.wait(30);
      return [__wb.panes.A.canvas?.width, __wb.panes.A.canvas?.height];
    };
    M.run = async (spec) => {
      __wb.set('A', { tracer: 'three', spec, diff: 'svgf', aoDenoise: 'svgf', resolve: 'fsr', table: 'ssr' });
      await M.wait(150);
      let sum, sq; const N = 16;
      for (let f = 0; f < N; f++) { const L = await M.luma(); if (!sum) { sum = new Float64Array(L.length); sq = new Float64Array(L.length); } for (let i = 0; i < L.length; i++) { sum[i] += L[i]; sq[i] += L[i] * L[i]; } await M.wait(3); }
      let fl = 0, m = 0;
      for (let i = 0; i < sum.length; i++) { const a = sum[i] / N; m += a; fl += Math.sqrt(Math.max(sq[i] / N - a * a, 0)); }
      return { flicker: +(fl / sum.length).toFixed(3), mean: +(m / sum.length).toFixed(2), gpuErrors: __wb.gpuErrors.length };
    };
  })()`);
  for (const scene of SCENES) for (const view of VIEWS) {
    console.log(scene, view, 'canvas', JSON.stringify(await ev(`__m.setup(${JSON.stringify(scene)}, '${view}')`)));
    for (const d of DENS) {
      const r = await ev(`__m.run('${d}')`);
      if (process.env.SHOTS) { const u = await ev(`__wb.panes.A.canvas.toDataURL('image/jpeg', 0.9)`); fs.writeFileSync(`${process.env.SHOTS}/wb-${view}-${d}.jpg`, Buffer.from(u.split(',')[1], 'base64')); }
      out.rows.push({ scene, view, den: d, ...r });
      console.log(scene.padEnd(20), view.padEnd(9), d.padEnd(14), JSON.stringify(r));
      fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
    }
  }
  const errs = await ev('__wb.gpuErrors.slice(0, 3)');
  if (errs.length) console.log('gpu errors:', errs.join(' | ').slice(0, 600));
} finally { await close(); }
