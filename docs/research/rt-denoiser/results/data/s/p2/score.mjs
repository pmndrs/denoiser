// Scorecard metrics (tools/scorecard/lib/metrics.mjs, no GPU) on short replays: FLIP, calm per region (stride 1 and 8),
// bias, for the visibility outputs of golden-G2-occluder in this scratch folder.
//   node score.mjs <frames> <row,...>
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const R = 'file:///C:/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser/tools/';
const { readManifest } = await import(R + 'rt-capture/lib/capture.mjs');
const { captureInfo, noisySource, outputSource, scoreSignal } = await import(R + 'scorecard/lib/metrics.mjs');
const [frames, rows] = process.argv.slice(2);
const capDir = 'C:/dev/sprint-work/s/captures/golden-G2-occluder';
const m = readManifest(capDir);
m.frames = m.frames.slice(0, Number(frames));
const outRoot = 'C:/dev/sprint-work/s/outputs/golden-G2-occluder';
const sources = [noisySource(capDir, m, 'visibility'), ...rows.split(',').map((r) => outputSource(outRoot, r, 'visibility'))];
const sc = scoreSignal({ capDir, m, info: captureInfo(m), signal: 'visibility', sources, opts: { tonemap: 'aces' } });
const f = (x) => (Number.isFinite(x) ? x.toFixed(4) : String(x));
const g = (c) => (c ? `${f(c.boil)} x${f(c.ratio)} p99 ${f(c.p99)}` : '-');
console.log('row            FLIP    psnr    static boil (x ref)   moving boil (x ref)   s8 static   s8 moving   bias');
for (const [id, r] of Object.entries(sc.rows)) {
  const s8 = r.calm.strided?.[8];
  console.log(`${id.padEnd(14)} ${f(r.detail.flip)}  ${r.detail.psnrPooled.toFixed(2)}   ${g(r.calm.static).padEnd(30)}  ${g(r.calm.moving).padEnd(30)}  ${f(s8?.static?.boil)}      ${f(s8?.moving?.boil)}      ${f(r.bias.levels)}`);
}
writeFileSync(path.join('C:/dev/sprint-work/s', `score-${rows.replace(/,/g, '_')}.json`), JSON.stringify({ reference: sc.reference, rows: Object.fromEntries(Object.entries(sc.rows).map(([k, v]) => [k, { ...v, rmseSeries: undefined }])) }, null, 1));
