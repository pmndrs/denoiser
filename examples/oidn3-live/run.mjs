#!/usr/bin/env node
// Headless check of the OIDN 3 live page (Chrome, WebGPU): frame times per view and size, and each
// view's PSNR against the converged reference with the camera still. Starts Vite if needed.
//
//   yarn workspace @pmndrs/denoiser-oidn3 build
//   node examples/oidn3-live/run.mjs [shots=<dir>] [matrix=1]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureVite, openPage, sleep, waitForState } from '../../tools/rt-capture/lib/headless.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const vite = await ensureVite({ root: here, base: 'http://127.0.0.1:5198/' });
const page = await openPage(`${vite.base}?shell=0${opt.matrix ? `&matrix=${opt.matrix}` : ''}`, { windowSize: '1100,1000' });
const js = (code) => page.cdp.evalJs(code, true);
try {
    const r = await waitForState(page.cdp, '__live', { timeoutMs: 120_000 });
    if (r.error) throw new Error(r.error);
    console.log(await js(`document.querySelector('#status').textContent`));

    console.log('\n| ms per frame, camera orbiting | noisy | spatial | temporal | temporal + 2x |\n| --- | ---: | ---: | ---: | ---: |');
    for (const [i, size] of ['640x360', '960x540', '1280x720'].entries()) {
        const row = [];
        for (const view of ['noisy', 'spatial', 'temporal', 'temporal2x']) {
            await js(`Object.assign(__state, { view: '${view}', size: [${size.replace('x', ',')}], orbit: true }); 0`);
            await sleep(i === 0 && view === 'spatial' ? 6000 : 3500);
            const live = JSON.parse(await js(`JSON.stringify(__live)`));
            if (live.error) throw new Error(live.error);
            row.push(live.ms.toFixed(1));
            if (opt.shots && size === '960x540') {
                mkdirSync(opt.shots, { recursive: true });
                const shot = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
                writeFileSync(path.join(opt.shots, `${view}.png`), Buffer.from(shot.data, 'base64'));
            }
        }
        console.log(`| ${size} | ${row.join(' | ')} |`);
    }

    // camera still: each view after 48 frames against 600 accumulated samples
    const psnr = await js(`(async () => {
        __state.size = [960, 540];
        const ref = await __capture('reference', 600);
        const out = {};
        const run = async (name, view, sign) => {
            __state.jitterSign = sign;
            const a = await __capture(view, 48);
            let e = 0;
            for (let i = 0; i < a.length; i++) if (i % 4 !== 3) e += (a[i] - ref[i]) ** 2;
            out[name] = +(10 * Math.log10(255 * 255 / (e / (a.length * 0.75)))).toFixed(2);
        };
        await run('noisy', 'noisy', -1);
        await run('spatial', 'spatial', -1);
        await run('temporal', 'temporal', -1);
        await run('temporal, jitter sign flipped', 'temporal', 1);
        await run('temporal + 2x', 'temporal2x', -1);
        await run('temporal + 2x, jitter sign flipped', 'temporal2x', 1);
        __state.jitterSign = -1;
        return JSON.stringify(out);
    })()`);
    console.log('\nPSNR (dB) against the reference, camera still, 960x540:');
    for (const [k, v] of Object.entries(JSON.parse(psnr))) console.log(`  ${k}: ${v}`);
} finally {
    await page.close();
    await vite.stop();
}
