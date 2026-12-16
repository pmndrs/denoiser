// Cost (TRACKS.md number 5): per-pass GPU ms and wall ms per frame at 1080p, in the test bed (examples/realtime-denoiser,
// mode=bench) under steady load. Steady matters: timing single dispatches with gaps between them, warm-up or not, lets the GPU
// clock down, and the same shadow pass read 2.2, 6.9 or 15.8 ms where steady load gives 1.53 +- 0.01 (RTX 3060 laptop, 2026-12-16).
// "GPU ms" = sum of the denoiser's timestamp-query passes (`total`); "wall ms" = dispatch -> queue idle.
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { replayQueries } from './replay.mjs';

const median = (xs) => { const v = xs.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : NaN; };
/** capture signal names -> test bed ones */
const BED = { visibility: 'shadows' };

/** samples the NVIDIA clock once a second while it runs; stop() gives the median over the samples with the GPU busy, or null */
function clockLog(dir) {
  const file = path.join(dir, 'clock.csv');
  mkdirSync(dir, { recursive: true });
  const fd = openSync(file, 'w');
  const p = spawn('nvidia-smi', ['--query-gpu=clocks.gr,utilization.gpu', '--format=csv,noheader,nounits', '-l', '1'], { stdio: ['ignore', fd, 'ignore'] });
  p.on('error', () => {});   // no nvidia-smi (Mac): no clock
  return () => {
    p.kill(); closeSync(fd);
    const busy = readFileSync(file, 'utf8').split('\n').map((l) => l.split(',').map(Number)).filter(([, u]) => u >= 20);
    try { rmSync(file); } catch { /* still held by the killed process: left in the work dir */ }
    return busy.length ? median(busy.map(([c]) => c)) : null;
  };
}

/**
 * costRows: [{ id, denoiser, signals, label }]; returns { rows: { [id]: {...} }, clockMHz }.
 * The caller holds the GPU lock and has waited for a quiet GPU.
 */
export function measureCost({ costRows, base, outDir, rounds = 3, frames = 200, log = console.log }) {
  const query = (row, n) => `mode=bench&preset=full&path=orbit&n=${n}&signal=${row.signals.map((s) => BED[s] ?? s).join(',')}&denoiser=${row.denoiser}${row.signals.length > 1 ? '&joint=1' : ''}`;
  const runs = new Map(costRows.map((r) => [r.id, []]));
  replayQueries([query(costRows[0], 40)], { base, captureDir: outDir, log });   // first page after a pause: thrown away
  const stop = clockLog(outDir);
  for (let k = 0; k < rounds; k++) {
    const order = k % 2 ? [...costRows].reverse() : costRows;
    const res = replayQueries(order.map((r) => query(r, frames)), { base, captureDir: outDir, log });
    order.forEach((r, i) => { const x = Object.values(Object.values(res[i]?.results ?? {})[0] ?? {})[0]; if (x) runs.get(r.id).push(x); });
  }
  const clockMHz = stop(), out = {};
  for (const row of costRows) {
    const rs = runs.get(row.id), gpu = rs.map((r) => r.gpuMs?.median).filter(Number.isFinite);
    const head = { label: row.label, denoiser: row.denoiser, signals: row.signals };
    if (!gpu.length) { out[row.id] = { ...head, skipped: rs.length ? 'no GPU timestamps' : 'bench failed' }; log(`  cost ${row.id}: ${out[row.id].skipped}`); continue; }
    const passes = Object.fromEntries(Object.keys(rs[0].passesMs).map((p) => [p, median(rs.map((r) => r.passesMs[p]))]));
    out[row.id] = { ...head, gpuMs: median(gpu), wallMs: median(rs.map((r) => r.wallMs.median)), gpuRounds: gpu, passes, width: 1920, height: 1080, rounds: gpu.length };
    log(`  cost ${row.id}: GPU ${out[row.id].gpuMs.toFixed(3)} ms, wall ${out[row.id].wallMs.toFixed(2)} ms (rounds ${gpu.join(' / ')})`);
  }
  return { rows: out, clockMHz };
}
