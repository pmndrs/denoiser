#!/usr/bin/env node
// Headless run of the OIDN 3 vs OIDN 2 benchmark page (Chrome, WebGPU). Starts Vite if needed.
//
//   yarn build:lib && yarn workspace @pmndrs/denoiser-oidn3 build
//   node examples/oidn3/run.mjs [rounds=10] [out=<file.json>] [bench=1|temporal|all] [frames=16] [matrix=1]
//
// Prints the quality (PSNR vs converged reference) and speed tables as markdown.
// bench=temporal runs the temporal filter on capture sequences; make them first:
//   node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-1024 --size 1024 --frames 16
//   node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-512 --size 512 --frames 16
//   node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-256 --size 256 --frames 16
//   node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-256-jitter --size 256 --frames 16 --jitter
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureVite, openPage, waitForState } from '../../tools/rt-capture/lib/headless.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const vite = await ensureVite({ root: here, base: 'http://127.0.0.1:5197/' });
const page = await openPage(`${vite.base}?bench=${opt.bench ?? 1}&rounds=${opt.rounds ?? 10}&frames=${opt.frames ?? 16}${opt.jitterSign ? `&jitterSign=${opt.jitterSign}` : ''}${opt.matrix ? `&matrix=${opt.matrix}` : ''}`);
let r;
try {
    r = await waitForState(page.cdp, '__oidn3', { timeoutMs: 9 * 60_000 });
} finally {
    await page.close();
    await vite.stop();
}
if (r.error) {
    console.error(r.error);
    process.exit(1);
}
if (opt.out) writeFileSync(opt.out, JSON.stringify(r, null, 2));

const row = (cells) => `| ${cells.join(' | ')} |`;
console.log(`Adapter: ${r.adapter}\n`);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
if (r.temporal) {
    for (const [title, q] of [['Sequence', r.temporal.quality], ['2x upscale', r.temporal.upscale]]) {
        console.log(row([`${title}, ${q.size}: PSNR (dB)`, 'point-sampled ref', 'anti-aliased ref, first frame', `anti-aliased ref, frames ${q.warmup + 1}+`, 'flicker x1000']));
        console.log(row(['---', '---:', '---:', '---:', '---:']));
        for (const [id, a] of Object.entries(q.arms))
            console.log(row([id, mean(a.psnr.slice(q.warmup)).toFixed(2), a.psnrAA[0].toFixed(2), mean(a.psnrAA.slice(q.warmup)).toFixed(2), (1000 * mean(a.flicker.slice(q.warmup))).toFixed(2)]));
        console.log();
    }
    const ids = Object.keys(r.temporal.speed[0].ms);
    console.log(row(['ms / frame (median), output size', ...ids]));
    console.log(row(['---', ...ids.map(() => '---:')]));
    for (const s of r.temporal.speed) console.log(row([`${s.width}x${s.height}`, ...ids.map((a) => s.ms[a].median.toFixed(1))]));
    console.log();
}
if (!r.speed.length) process.exit(0);
const arms = Object.keys(r.speed[0].ms);
console.log(row(['PSNR (dB)', 'noisy', ...arms]));
console.log(row(['---', '---:', ...arms.map(() => '---:')]));
for (const q of r.quality) console.log(row([`${q.scene}, ${q.spp} spp`, q.psnr.noisy.toFixed(2), ...arms.map((a) => q.psnr[a].toFixed(2))]));
console.log();
console.log(row(['ms / frame (median)', ...arms]));
console.log(row(['---', ...arms.map(() => '---:')]));
for (const s of r.speed) console.log(row([`${s.width}x${s.height}`, ...arms.map((a) => s.ms[a].median.toFixed(1))]));
