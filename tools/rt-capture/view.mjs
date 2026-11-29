#!/usr/bin/env node
// Serve the jitter bench viewer (view.html): plays the display-resolution frames of two arms side by side.
//   node tools/rt-capture/view.mjs [<dir with outputs/, default $RT_CAPTURE_DIR or C:/dev/sprint-work/jb>] [--port 5240]
// then open http://127.0.0.1:5240/view.html (Chrome; no WebGPU needed).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pi = args.indexOf('--port');
const port = pi < 0 ? '5240' : args[pi + 1];
const dir = args.find((a, i) => !a.startsWith('--') && i !== pi + 1) ?? process.env.RT_CAPTURE_DIR ?? 'C:/dev/sprint-work/jb';
const vite = path.resolve(HERE, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
console.log(`viewer: http://127.0.0.1:${port}/view.html   (outputs from ${path.resolve(dir)})`);
const child = spawn(process.execPath, [vite, HERE, '--port', port, '--strictPort', '--host', '127.0.0.1'], { stdio: 'inherit', env: { ...process.env, RT_CAPTURE_DIR: path.resolve(dir), RT_NO_HMR: '1' } });
child.on('exit', (c) => process.exit(c ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill());
