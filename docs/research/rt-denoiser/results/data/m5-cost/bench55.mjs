#!/usr/bin/env node
// Issue #55 cost bench on the M5 Pro. Copy of docs/research/rt-denoiser/results/data/d/tools/bench.mjs with:
// this checkout's test bed, a GPU-utilization + thermal check before every page, and a hard 600 s cap.
//   BASE=http://127.0.0.1:5220/ node bench55.mjs <pages.json> <rounds> <out.jsonl> [n]
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const T0 = Date.now(), CAP = Number(process.env.CAP_S ?? 600) * 1000;
setTimeout(() => { console.log('OVER CAP'); process.exit(4); }, CAP).unref();
const TB = '/Users/dex/Developer/Denoiser/examples/realtime-denoiser';
const PAGES = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const rounds = Number(process.argv[3] ?? 4), OUT = process.argv[4], N = Number(process.argv[5] ?? 200);
const tmp = path.join(os.tmpdir(), `b55-${process.pid}.json`);
const gpuUtil = () => { const s = execFileSync('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], { encoding: 'utf8' }); const m = s.match(/"Device Utilization %"=(\d+)/); return m ? +m[1] : -1; };
const therm = () => { const s = execFileSync('pmset', ['-g', 'therm'], { encoding: 'utf8' }); return /No (thermal|performance) warning level has been recorded[\s\S]*No (thermal|performance) warning/.test(s) ? 'ok' : s.replace(/\s+/g, ' ').trim(); };
const onAC = () => /AC Power/.test(execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' }));
function busy() {
  const out = execFileSync('ps', ['-axo', 'pid=,ppid=,pcpu=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const ps = out.split('\n').filter(Boolean).map((l) => { const m = l.trim().match(/^(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/); return m && { pid: +m[1], ppid: +m[2], cpu: +m[3], cmd: m[4] }; }).filter(Boolean);
  const who = ps.filter((p) => /Google Chrome/.test(p.cmd) && /--headless/.test(p.cmd) && !/Helper/.test(p.cmd)).map((p) => `headless:${p.pid}`);
  const g = gpuUtil(); if (g > 5) who.push(`gpu ${g}%`);
  if (!onAC()) who.push('battery');
  return who;
}
async function waitQuiet() {
  for (let w = 0; ; w += 5) {
    const b = busy();
    if (!b.length) { await new Promise((r) => setTimeout(r, 1500)); if (!busy().length) return w; }
    if (w % 60 === 0) console.log(`  waiting for quiet (${b.join(' ')})`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
function page(signal, id, extra, warm) {
  const q = `signal=${signal}&mode=bench&preset=full&path=orbit&n=${warm ? 40 : N}&denoiser=${id}${extra ? '&' + extra : ''}`;
  if (existsSync(tmp)) unlinkSync(tmp);
  const left = Math.max(1000, CAP - (Date.now() - T0));
  spawnSync(process.execPath, ['run-headless.mjs', `--json=${tmp}`, q], { cwd: TB, env: process.env, encoding: 'utf8', timeout: left });
  if (warm) return {};
  try { const j = JSON.parse(readFileSync(tmp, 'utf8'))[0].results; return { q, res: j.results[signal.split(",")[0]][id] }; } catch { return { q, res: null }; }
}
for (let k = 0; k < rounds; k++) {
  const order = k % 2 ? [...PAGES].reverse() : PAGES;
  await waitQuiet();
  page(order[0][1], order[0][2], order[0][3], true);
  for (const [label, signal, id, extra] of order) {
    const waited = await waitQuiet();
    const t = new Date().toISOString(), thermBefore = therm();
    const { q, res } = page(signal, id, extra, false);
    const thermAfter = therm();
    appendFileSync(OUT, JSON.stringify({ round: k, label, q, t, waited, thermBefore, thermAfter, res }) + '\n');
    console.log(`round ${k} ${label}: gpu ${res?.gpuMs?.median ?? '-'} wall ${res?.wallMs?.median ?? '-'} therm ${thermAfter} t+${((Date.now() - T0) / 1000).toFixed(0)}s`);
  }
}
console.log(`done in ${((Date.now() - T0) / 1000).toFixed(0)} s`);
