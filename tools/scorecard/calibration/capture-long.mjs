#!/usr/bin/env node
// Long golden captures for the calm clips (#41): the golden paths are 64 frames, a calm clip needs >= 4 s (128 frames).
// Starts the three-temporal dev server (unless one is up on the port) and runs the golden driver's capture with
// --pathFrames, so the path runs past its registered length. Frames 0..63 are the same poses as the 64-frame capture.
//
//   RT_CAPTURE_DIR=<dir> tools/gpu-lock.sh "<id> long capture" timeout 600 \
//     node tools/scorecard/calibration/capture-long.mjs --scene=G2 --path=occluder [--frames=128] [--start=0] [--count=N]
//         [--referenceSpp=4096] [--name=golden-G2-occluder-128] [--port=5301]
//
// Writes $RT_CAPTURE_DIR/captures/<name> (about 64 MB per frame at 960x540: 8 GB for 128 frames). One GPU job; G2 and G5
// fit the 10-minute cap at 128 frames, G3 / G4 need a lower --referenceSpp or two halves (--start / --count; each half is
// its own capture folder, name it yourself).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ensureVite, REPO_ROOT } from '../../rt-capture/lib/headless.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const scene = opt('scene'), pth = opt('path');
if (!scene || !pth) { console.error('usage: capture-long.mjs --scene=G2 --path=occluder [--frames=128] [--start=0] [--count=N] [--referenceSpp=4096] [--name=...]'); process.exit(2); }
const frames = Number(opt('frames', 128)), start = Number(opt('start', 0)), count = Number(opt('count', frames - start));
const spp = opt('referenceSpp', '4096'), port = opt('port', '5301');
const name = opt('name', `golden-${scene}-${pth}-${frames}`);
const root = path.join(REPO_ROOT, 'examples', 'three-temporal');
const server = await ensureVite({ root, base: `http://127.0.0.1:${port}/` });
try {
  const r = spawnSync(process.execPath, [path.join(root, 'src', 'golden', 'driver.mjs'), 'capture', `--scene=${scene}`, `--path=${pth}`, `--pathFrames=${frames}`,
    `--start=${start}`, `--frames=${count}`, `--referenceSpp=${spp}`, `--referenceSppSpec=${spp}`, `--name=${name}`, `--port=${port}`], { stdio: 'inherit', env: process.env });
  process.exitCode = r.status ?? 1;
} finally { await server.stop(); }
