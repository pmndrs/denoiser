// Track S phase 2 cost bench (phase 3 copy) (Windows; after results/data/s/bench.mjs, TASKS rule 11 protocol): the test bed's
// mode=bench at 1080p (preset=full), N frames after 20 warm-up, one configuration per page, a throwaway warm-up page
// first, rounds alternate order. Run under tools/gpu-lock.sh with the test bed's Vite server on BASE (:5304).
//   node bench-win.mjs <rounds> <n> <out.jsonl>
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
const TB = 'C:/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser/examples/realtime-denoiser';
const rounds = Number(process.argv[2] ?? 3), N = Number(process.argv[3] ?? 200), OUT = process.argv[4] ?? 'C:/dev/sprint-work/s3/bench.jsonl';
const PAGES = JSON.parse(process.env.PAGES ?? 'null') ?? [
  ['shadows default', 'denoiser=shadows', 'orbit'],
  ['shadows uniformFastPath', 'denoiser=shadows&sh.uniformFastPath=true', 'orbit'],
  ['ffx-shadows', 'denoiser=ffx-shadows', 'orbit'],
  ['shadows default', 'denoiser=shadows', 'thin'],
  ['shadows uniformFastPath', 'denoiser=shadows&sh.uniformFastPath=true', 'thin'],
  ['ffx-shadows', 'denoiser=ffx-shadows', 'thin'],
];
const json = 'C:/dev/sprint-work/s3/bench-tmp.json';
function page(extra, path, n) {
  const q = `signal=shadows&mode=bench&preset=full&path=${path}&n=${n}&${extra}`;
  if (existsSync(json)) unlinkSync(json);
  spawnSync(process.execPath, ['run-headless.mjs', `--json=${json}`, q], { cwd: TB, env: { ...process.env, BASE: process.env.BASE ?? 'http://127.0.0.1:5304/' }, encoding: 'utf8' });
  try { return JSON.parse(readFileSync(json, 'utf8'))[0].results; } catch { return null; }
}
const w = page('denoiser=shadows', 'orbit', 40);
console.log('adapter', w?.adapter);
for (let k = 0; k < rounds; k++) {
  const order = k % 2 ? [...PAGES].reverse() : PAGES;
  for (const [label, extra, path] of order) {
    const r = page(extra, path, N);
    const res = r ? Object.values(r.results?.shadows ?? {})[0] : null;
    const rec = { round: k + 1, label, extra, path, n: N, adapter: r?.adapter, gpuMs: res?.gpuMs ?? null, passesMs: res?.passesMs ?? null, wallMs: res?.wallMs ?? null, at: new Date().toISOString() };
    appendFileSync(OUT, JSON.stringify(rec) + '\n');
    console.log(`r${k + 1} ${label} (${path}): median ${res?.gpuMs?.median} min ${res?.gpuMs?.min} ${JSON.stringify(res?.passesMs)}`);
  }
}
