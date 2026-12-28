#!/usr/bin/env node
// Turns the shoot-out's recorded frames into one video per capture for the compare page: a 3x3
// grid with the noisy input, the reference and seven denoisers, so the page can show any two of
// them from one video and they can never drift apart. Needs ffmpeg on the PATH.
//
//   node examples/oidn3-compare/export.mjs [work=C:/dev/sprint-work/oidn3/work] [fps=24] [crf=10]
//
// `work` is the work folder of tools/scorecard/shootout-oidn3.sh: captures/<name>-beauty holds the
// noisy and reference frames, outputs/<name>-beauty/<row> each denoiser's. Frames are linear HDR
// float RGB; they are tone mapped like the scorecard does (ACES fit, then sRGB).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const work = opt.work ?? 'C:/dev/sprint-work/oidn3/work';
const fps = Number(opt.fps ?? 24);
const out = path.join(here, 'public');
mkdirSync(out, { recursive: true });

// the grid, row by row
const ARMS = [
    { id: 'noisy', label: 'noisy, 1 sample', file: (c, f) => path.join(work, 'captures', c, f, 'diffuse.f32') },
    { id: 'reference', label: 'reference', file: (c, f) => path.join(work, 'captures', c, f, 'diffuse_ref.f32') },
    ...[
        ['oidn3-temporal', 'OIDN 3 temporal'],
        ['oidn3-spatial', 'OIDN 3 spatial'],
        ['oidn2-base', 'OIDN 2'],
        ['asvgf-final', 'A-SVGF (ours)'],
        ['svgf', 'SVGF'],
        ['recurrent', 'recurrent'],
        ['accumulate', 'accumulate 32'],
    ].map(([id, label]) => ({ id, label, file: (c, f) => path.join(work, 'outputs', c, id, f, 'diffuse.f32') })),
];
const COLS = 3;

// display transform: ACES fit (Narkowicz) and sRGB, as tools/scorecard/lib/metrics.mjs
const LUT = new Uint8Array(4096);
for (let i = 0; i < LUT.length; i++) {
    const x = i / (LUT.length - 1);
    LUT[i] = Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
}
const display = (x) => {
    if (!(x > 0)) return 0;
    const t = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    return LUT[Math.round(Math.min(1, t) * (LUT.length - 1))];
};

const index = [];
for (const capture of readdirSync(path.join(work, 'captures')).filter((d) => d.endsWith('-beauty')).sort()) {
    const meta = JSON.parse(readFileSync(path.join(work, 'captures', capture, 'capture.json'), 'utf8'));
    const { width: w, height: h } = meta;
    const frames = meta.frames.length;
    const rows = Math.ceil(ARMS.length / COLS);
    const missing = ARMS.filter((a) => !existsSync(a.file(capture, 'frame_0000'))).map((a) => a.id);
    const name = capture.replace(/^pt-/, '').replace(/-beauty$/, '');
    const file = `${name}.mp4`;
    const ffmpeg = spawn(
        'ffmpeg',
        ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w * COLS}x${h * rows}`, '-r', String(fps), '-i', '-',
            // every frame a key frame: stepping and looping are exact
            '-c:v', 'libx264', '-preset', 'slow', '-crf', String(opt.crf ?? 10), '-g', '1', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, file)],
        { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const done = new Promise((resolve, reject) => ffmpeg.on('exit', (c) => (c ? reject(new Error(`ffmpeg exited with ${c}`)) : resolve())));
    const grid = Buffer.alloc(w * COLS * h * rows * 3);
    for (let f = 0; f < frames; f++) {
        const dir = `frame_${String(f).padStart(4, '0')}`;
        ARMS.forEach((arm, a) => {
            if (missing.includes(arm.id)) return;
            const raw = readFileSync(arm.file(capture, dir));
            const px = new Float32Array(raw.buffer, raw.byteOffset, w * h * 3);
            const x0 = (a % COLS) * w;
            const y0 = Math.floor(a / COLS) * h;
            for (let y = 0; y < h; y++) {
                let o = ((y0 + y) * w * COLS + x0) * 3;
                for (let i = y * w * 3; i < (y + 1) * w * 3; i++) grid[o++] = display(px[i]);
            }
        });
        if (!ffmpeg.stdin.write(grid)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
    }
    ffmpeg.stdin.end();
    await done;
    index.push({ name, file, width: w, height: h, frames, fps, cols: COLS, arms: ARMS.filter((a) => !missing.includes(a.id)).map((a) => ({ id: a.id, label: a.label, cell: ARMS.indexOf(a) })) });
    console.log(`${file}: ${w}x${h}, ${frames} frames${missing.length ? `, without ${missing.join(', ')}` : ''}`);
}
writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1));
