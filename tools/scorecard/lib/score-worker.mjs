// One scoring job (a scene's signal) in a worker thread: run.mjs scores all of them at once after the replays,
// since scoring is plain CPU work and the machine has cores to spare. Receives the job as workerData, posts
// { sc, crop } back (crop = { file, frame, window, labels } or { error }).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { readBuffer, readManifest } from '../../rt-capture/lib/capture.mjs';
import { captureInfo, noisySource, outputSource, scoreSignal } from './metrics.mjs';
import { cropStrip } from './crops.mjs';

const { capDir, frames, signal, sceneId, outDir, settle, flipEvery, tonemap, sources: specs, panelLabels } = workerData;
const m = readManifest(capDir);
if (frames > 0 && m.frames.length > frames) m.frames = m.frames.slice(0, frames);
const info = captureInfo(m);
const sources = specs.map((d) => (d.kind === 'raw' ? noisySource(capDir, m, signal) : outputSource(d.root, d.id, signal)));
const sc = scoreSignal({ capDir, m, info, signal, sources, opts: { settle, flipEvery, ...(tonemap ? { tonemap } : {}) }, log: () => {} });

let crop;
try {
  const frame = Math.min(m.frames.length - 1, Math.max(settle + 2, Math.floor(m.frames.length * 0.6)));
  const panels = specs.map((d, k) => ({ label: panelLabels[k], data: sources[k].get(frame), native: d.native })).filter((p) => p.data && !p.native);
  panels.push({ label: 'reference', data: readBuffer(capDir, frame, signal === 'ao' ? 'ao_ref' : `${signal}_ref`) });
  const cs = cropStrip({ capDir, m, frame, signal, panels });
  const rel = `crops/${sceneId}-${signal}.png`;
  mkdirSync(path.join(outDir, 'crops'), { recursive: true });
  writeFileSync(path.join(outDir, rel), cs.png);
  crop = { signal, file: rel, frame, window: cs.window, labels: cs.labels };
} catch (e) { crop = { error: e.message }; }

parentPort.postMessage({ sc, crop });
