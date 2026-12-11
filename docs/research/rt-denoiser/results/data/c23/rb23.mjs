// rb23.mjs <headless-lib> <out.json> <plan-json>: drives reflect-bench.html through window.__rb, metrics computed in the page.
// plan: { url, base: {cfg}, groups: [ { name, cfg, still?: {warm, frames}, orbit?: {at: [k...]}, dens: [k...] } ] }
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [lib, outFile, planArg] = process.argv.slice(2);
const { openPage, sleep } = await import(pathToFileURL(lib).href);
const plan = JSON.parse(planArg);
const { cdp, close } = await openPage(plan.url, { windowSize: '1400,900' });
const ev = (e) => cdp.evalJs(e, true);
const out = { plan, rows: [] };
try {
  for (let i = 0; i < 240; i++) { try { if (await ev('!!(window.__rb && window.__rb.ready)')) break; } catch { /* loading */ } await sleep(1000); }
  await ev('__rb.setManual(true)');
  await ev(`(() => {
    const M = window.__m = { refs: {} };
    M.luma = async () => {
      const r = await __rb.step(1, { grab: true });
      const img = new Image(); img.src = r.png; await img.decode();
      const c = new OffscreenCanvas(img.width, img.height); const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, img.width, img.height).data;
      const L = new Float32Array(img.width * img.height);
      for (let i = 0; i < L.length; i++) L[i] = 0.2126 * d[4 * i] + 0.7152 * d[4 * i + 1] + 0.0722 * d[4 * i + 2];
      return L;
    };
    // error against a reference image: RMSE and mean signed error over pixels the reference or the image lights
    M.err = (L, R) => { let s = 0, b = 0, n = 0; for (let i = 0; i < L.length; i++) { if (R[i] < 1 && L[i] < 1) continue; const d = L[i] - R[i]; s += d * d; b += d; n++; } return { rmse: Math.sqrt(s / n), bias: b / n }; };
    // reference = the source's own estimator accumulated in linear HDR at this pose (the bench's '<source>-ref' mode)
    M.ref = async (key, cfg, frames) => { await __rb.configure({ ...cfg, refl: cfg.refl + '-ref' }); await __rb.step(frames); M.refs[key] = await M.luma(); return true; };
    M.contract = async (cfg, refKey, frames) => { await __rb.configure({ ...cfg, refl: cfg.refl + '-covref' }); await __rb.step(frames); const e = M.err(await M.luma(), M.refs[refKey]); return { error: +e.rmse.toFixed(3), bias: +e.bias.toFixed(3) }; };
    M.timing = async (cfg, frames) => { await __rb.configure(cfg); await __rb.step(40); const r = await __rb.step(frames, { timings: true }); /* per pass: [median, 10th percentile, min] ms */ const acc = {}; for (const t of r.times) for (const [den, m] of Object.entries(t)) for (const [k, v] of Object.entries(m)) ((acc[den] ??= {})[k] ??= []).push(v); const med = {}; for (const [den, m] of Object.entries(acc)) { med[den] = {}; for (const [k, v] of Object.entries(m)) { v.sort((x, y) => x - y); med[den][k] = [+v[v.length >> 1].toFixed(3), +v[Math.floor(v.length * 0.1)].toFixed(3), +v[0].toFixed(3)]; } } return med; };
    M.still = async (cfg, refKey, warm, frames) => {
      await __rb.configure(cfg); await __rb.step(warm);
      let sum, sq;
      for (let f = 0; f < frames; f++) {
        const L = await M.luma();
        if (!sum) { sum = new Float64Array(L.length); sq = new Float64Array(L.length); }
        for (let i = 0; i < L.length; i++) { sum[i] += L[i]; sq[i] += L[i] * L[i]; }
      }
      let fl = 0; const mean = new Float32Array(sum.length);
      for (let i = 0; i < sum.length; i++) { const m = sum[i] / frames; mean[i] = m; fl += Math.sqrt(Math.max(sq[i] / frames - m * m, 0)); }
      const e = M.err(mean, M.refs[refKey]);
      // per-frame error too (what one frame looks like, noise included)
      const one = M.err(await M.luma(), M.refs[refKey]);
      const t = __rb.timingsOf();
      return { flicker: +(fl / sum.length).toFixed(3), error: +e.rmse.toFixed(3), bias: +e.bias.toFixed(3), frameError: +one.rmse.toFixed(3), timings: t };
    };
    M.orbit = async (cfg, refKeys, at) => {
      await __rb.configure({ ...cfg, orbit: true, orbitT: 0, orbitHold: false });
      let f = 0, s = 0, b = 0;
      for (let k = 0; k < at.length; k++) {
        if (at[k] - 1 > f) { await __rb.step(at[k] - 1 - f); f = at[k] - 1; }
        const L = await M.luma(); f++;
        const e = M.err(L, M.refs[refKeys[k]]); s += e.rmse * e.rmse; b += e.bias;
      }
      return { error: +Math.sqrt(s / at.length).toFixed(3), bias: +(b / at.length).toFixed(3) };
    };
  })()`);
  for (const g of plan.groups) {
    const cfg = { orbit: false, ...plan.base, ...g.cfg }; // a still group after an orbit group must turn the orbit off
    const t0 = Date.now();
    if (g.still) {
      await ev(`__m.ref('still', ${JSON.stringify(cfg)}, ${g.refFrames ?? 300})`);
      { const r = await ev(`__m.contract(${JSON.stringify(cfg)}, 'still', ${g.refFrames ?? 300})`); out.rows.push({ group: g.name, phase: 'still', den: 'contract', ...r }); console.log(g.name.padEnd(22), 'still', 'contract'.padEnd(14), JSON.stringify(r)); }
      for (const d of g.dens) {
        const r = await ev(`__m.still(${JSON.stringify({ ...cfg, left: d, right: d })}, 'still', ${g.still.warm}, ${g.still.frames})`);
        const tm = r.timings[d]; delete r.timings;
        const ms = tm ? +Object.entries(tm).filter(([k]) => k !== 'total').reduce((a, [, v]) => a + v, 0).toFixed(3) : undefined;
        out.rows.push({ group: g.name, phase: 'still', den: d, ...r, ms, passes: tm });
        console.log(g.name.padEnd(22), 'still', d.padEnd(14), JSON.stringify({ ...r, ms }));
      }
    }
    if (g.timing) for (const d of g.dens) { const r = await ev(`__m.timing(${JSON.stringify({ ...cfg, left: d, right: d })}, ${g.timing.frames})`); out.rows.push({ group: g.name, phase: 'timing', den: d, passes: r }); console.log(g.name.padEnd(22), 'timing', d.padEnd(14), JSON.stringify(r)); }
    if (g.orbit) {
      const keys = [];
      for (const k of g.orbit.at) { const key = 'o' + k; keys.push(key); await ev(`__m.ref('${key}', ${JSON.stringify({ ...cfg, orbit: true, orbitT: k / 60, orbitHold: true })}, ${g.refFrames ?? 200})`); }
      for (const d of g.dens) {
        const r = await ev(`__m.orbit(${JSON.stringify({ ...cfg, left: d, right: d })}, ${JSON.stringify(keys)}, ${JSON.stringify(g.orbit.at)})`);
        out.rows.push({ group: g.name, phase: 'orbit', den: d, ...r });
        console.log(g.name.padEnd(22), 'orbit', d.padEnd(14), JSON.stringify(r));
      }
    }
    console.log(`  (${g.name}: ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  }
} finally { await close(); }
