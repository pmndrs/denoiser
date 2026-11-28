// P3-DR: the replay half of a fast scorecard run, so the GPU part fits the 10-minute cap on its own; score afterwards
// without the GPU: `node tools/scorecard/run.mjs --fast --skip-replay --keep --work <work> --scenes-file ... --rows-file ...`.
// Queries are built exactly as tools/scorecard/run.mjs builds them (output folder `<row>--<id>` when the row has settings).
//   RT_REALTIME_SRC=<frozen src> tools/gpu-lock.sh "P3-DR ..." timeout 600 node replay.mjs --work <dir> --scenes-file f --rows-file f --rows a,b [--scenes x,y] [--frames 48]
// <dir> must already hold captures/<capture> links (a scorecard work dir kept with --keep).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const REPO = path.resolve(import.meta.dirname, '../../../../../../..');
const scenes = JSON.parse(readFileSync(opt('scenes-file'), 'utf8')).scenes.filter((s) => s.fast && (!opt('scenes') || opt('scenes').split(',').includes(s.id)));
const rowsAll = JSON.parse(readFileSync(opt('rows-file'), 'utf8'));
const rows = opt('rows').split(',');
const frames = Number(opt('frames', 48));
const parse = (spec) => { const i = spec.indexOf('?'); return i < 0 ? { id: spec, settings: '' } : { id: spec.slice(0, i), settings: spec.slice(i + 1) }; };
const queries = [];
for (const s of scenes) {
  const needs = new Map();
  for (const sig of s.signals) for (const r of rows) {
    const raw = rowsAll[r]?.denoiser?.[sig];
    if (!raw) continue;
    const p = parse(raw), folder = p.settings ? `${r.replace(/[^A-Za-z0-9_.-]/g, '_')}--${p.id}` : p.id;
    if (!needs.has(folder)) needs.set(folder, { ...p, folder, signals: new Set() });
    needs.get(folder).signals.add(sig);
  }
  for (const d of needs.values()) queries.push(`mode=replay&capture=${s.capture}&denoiser=${d.id}&signals=${[...d.signals].join(',')}&output=${d.folder}&frames=${frames}${d.settings ? `&${d.settings}` : ''}`);
}
console.log(`${queries.length} replays`);
const t0 = Date.now();
const r = spawnSync(process.execPath, [path.join(REPO, 'examples/realtime-denoiser/run-headless.mjs'), '--serve', ...queries], {
  encoding: 'utf8', maxBuffer: 1 << 28, cwd: REPO,
  env: { ...process.env, BASE: process.env.BASE ?? 'http://127.0.0.1:5305/', RT_CAPTURE_DIR: opt('work') },
});
const ok = (r.stdout ?? '').split('\n').filter((l) => l.startsWith('{"ready":true')).length;
const adapter = (r.stdout ?? '').match(/"adapter":\s*"([^"]+)"/)?.[1] ?? (r.stdout ?? '').match(/NVIDIA[^"\n]*/)?.[0];
console.log(`${ok}/${queries.length} ok in ${((Date.now() - t0) / 1000).toFixed(0)} s; adapter: ${adapter ?? 'see stdout'}; exit ${r.status}`);
if (ok !== queries.length) console.log((r.stdout ?? '').split('\n').filter((l) => /error|ready":false|unknown/i.test(l)).slice(0, 8).join('\n'), r.stderr?.slice(-2000));
