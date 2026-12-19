#!/usr/bin/env node
// Byte-identical replay check (#59): did a change alter what the real-time denoisers write?
// Replays two small synthetic captures (generated here, nothing to download) through a fixed list of option sets and
// compares a hash of every output file with a baseline recorded on the same machine. A refactor, or an option that
// is off by default, must leave every hash unchanged; a change that is meant to alter the output shows where.
//
//   git switch main            && tools/gpu-lock.sh "<id> replay check" timeout 600 node tools/rt-capture/replay-check.mjs --record
//   git switch <your branch>   && tools/gpu-lock.sh "<id> replay check" timeout 600 node tools/rt-capture/replay-check.mjs
//
//   --record          write the baseline instead of comparing
//   --baseline <f>    baseline file (default <data dir>/outputs/replay-check.json; the data dir is $RT_CAPTURE_DIR or
//                     tools/rt-capture, gitignored). Give a path outside the worktree to compare two worktrees.
//   --only <text>     only the sets whose name contains <text>
//   --port <n>        dev-server port (default 5236)
//
// Hashes are of float outputs from the GPU, so a baseline is only valid for the machine, browser and driver that
// recorded it (the file names the adapter, and a different one is an error, not a difference). Needs WebGPU, so it
// is a local pre-merge step and not a CI job. Exit 1 on a difference, 2 on a setup problem.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CAPTURES_DIR, OUTPUTS_DIR, TOOL_DIR } from './lib/capture.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const RECORD = args.includes('--record');
const BASELINE = path.resolve(opt('baseline', path.join(OUTPUTS_DIR, 'replay-check.json')));
const ONLY = opt('only');
const PORT = opt('port', '5236');

// 192 x 192, 12 frames, camera cut at frame 8 (so the reset path runs); the second one with sub-pixel jitter.
const CAPTURES = [
  { name: 'replay-check', gen: ['--size', '192', '--frames', '12', '--cut', '8'] },
  { name: 'replay-check-jitter', gen: ['--size', '192', '--frames', '12', '--cut', '8', '--jitter'] },
];
// name, capture, denoiser entry (src/denoisers.ts), settings. Add a set when a new option or signal lands.
const SETS = [
  ['svgf-auto defaults', 'replay-check', 'svgf-auto', ''],
  ['ffx-reflections', 'replay-check', 'ffx-reflections', ''],
  ['ffx-reflections preserveEnergy', 'replay-check', 'ffx-reflections', 'preserveEnergy=1'],
  ['ffx-reflections as FFX', 'replay-check', 'ffx-reflections', 'preserveEnergy=0&tsf=0.7'],
  ['ffx-reflections tsf 0.7', 'replay-check', 'ffx-reflections', 'tsf=0.7'],
  ['svgf-auto fireflyClamp 0', 'replay-check', 'svgf-auto', 'fireflyClamp=0'],
  ['svgf (antiLag off)', 'replay-check', 'svgf', ''],
  ['svgf-auto jittered', 'replay-check-jitter', 'svgf-auto', ''],
  // the defaults before 2026-12-17 (issue #69), spelled out
  ['svgf-auto old defaults', 'replay-check', 'svgf-auto', 'jitterGuides=false&fireflyClampWide=0'],
  ['svgf-auto old defaults, jittered', 'replay-check-jitter', 'svgf-auto', 'jitterGuides=false&fireflyClampWide=0'],
  ['svgf-auto jitterGuides auto + wide clamp, jittered', 'replay-check-jitter', 'svgf-auto', 'jitterGuides=auto&fireflyClampWide=8&fireflyClampWideAge=0'],
  ['svgf-auto jitterGuides', 'replay-check-jitter', 'svgf-auto', 'jitterGuides=true&jitterGuidesAntiLag=0'],
  ['svgf-auto jitterGuides, anti-lag ring', 'replay-check-jitter', 'svgf-auto', 'jitterGuides=true'],
  // 'auto' must equal the set above on the jittered capture and 'svgf-auto defaults' on the other one. A value given
  // applies to both signals; the default is 'auto' for diffuse only
  ['svgf-auto jitterGuides auto, jittered', 'replay-check-jitter', 'svgf-auto', 'jitterGuides=auto'],
  ['svgf-auto jitterGuides auto, no jitter', 'replay-check', 'svgf-auto', 'jitterGuides=auto'],
  ['recurrent', 'replay-check', 'recurrent', ''],
  ['shadows', 'replay-check', 'shadows', ''],
  ['shadows jittered', 'replay-check-jitter', 'shadows', ''],
  ['shadows clampSmallSample all', 'replay-check', 'shadows', 'sh.clampSmallSample=all'],
  ['shadows clampSmallSample off', 'replay-check', 'shadows', 'sh.clampSmallSample=false'],
  ['shadows ignoreLoneOccluder off', 'replay-check', 'shadows', 'sh.ignoreLoneOccluder=false'],
  ['shadows clampSmallSample thin', 'replay-check', 'shadows', 'sh.clampSmallSample=thin'],
].map(([name, capture, denoiser, settings], k) => ({ name, capture, denoiser, settings, output: `rc${String(k).padStart(2, '0')}-${denoiser}` }))
  .filter((s) => !ONLY || s.name.includes(ONLY));
// The diffuse signal of the jittered synthetic capture does not react to jitterGuides (only specular does): check a change
// to it on a path-traced jitter capture as well.
// Not covered: the synthetic capture has no SH payload and no AO / SO signal (svgf-sh, the occlusion entries).

const die = (msg) => { console.error(msg); process.exit(2); };
const node = (script, a, env = {}) => spawnSync(process.execPath, [path.join(TOOL_DIR, script), ...a], { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 28 });

for (const c of CAPTURES) {
  const r = node('gen-synthetic.mjs', ['--name', c.name, '--out', CAPTURES_DIR, ...c.gen]);
  if (r.status !== 0) die(`gen-synthetic ${c.name} failed:\n${r.stdout}${r.stderr}`);
}
for (const s of SETS) rmSync(path.join(OUTPUTS_DIR, s.capture, s.output), { recursive: true, force: true });

mkdirSync(OUTPUTS_DIR, { recursive: true });
const runsJson = path.join(OUTPUTS_DIR, 'replay-check-runs.json');
const queries = SETS.map((s) => `capture=${s.capture}&denoiser=${s.denoiser}&output=${s.output}&timestamps=0${s.settings ? `&${s.settings}` : ''}`);
const run = node('run-headless.mjs', ['--serve', `--json=${runsJson}`, ...queries], { BASE: `http://127.0.0.1:${PORT}/` });
if (run.status !== 0) die(`replay failed:\n${run.stdout}${run.stderr}`);
const runs = JSON.parse(readFileSync(runsJson, 'utf8'));

// every output file but the ones that hold timings
const SKIP = new Set(['run.json', 'timings.csv']);
const walk = (dir, rel = '') => readdirSync(dir).sort().flatMap((n) => {
  const p = path.join(dir, n), r = rel ? `${rel}/${n}` : n;
  return statSync(p).isDirectory() ? walk(p, r) : SKIP.has(n) ? [] : [r];
});
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);
// GPU and browser of a run, from its run.json (written last, so a folder without one is an unfinished replay)
const adapterOf = (dir) => {
  const j = JSON.parse(readFileSync(path.join(dir, 'run.json'), 'utf8'));
  return `${j.gpu?.description ?? j.gpu?.vendor ?? 'unknown GPU'}, ${/(?:Headless)?Chrome\/[\d.]+/.exec(j.os ?? '')?.[0] ?? 'unknown browser'}`;
};

const now = { adapter: null, sets: {} };
for (const [k, s] of SETS.entries()) {
  const dir = path.join(OUTPUTS_DIR, s.capture, s.output);
  if (runs[k]?.error || !existsSync(path.join(dir, 'run.json'))) die(`${s.name}: no finished outputs in ${dir} (${runs[k]?.error ?? 'run.json missing: was another page replaying into the same folder?'})`);
  const files = walk(dir);
  if (!files.length) die(`${s.name}: the replay wrote no files`);
  now.adapter ??= adapterOf(dir);
  now.sets[s.name] = Object.fromEntries(files.map((f) => [f, sha(path.join(dir, f))]));
}

const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', cwd: TOOL_DIR }).stdout?.trim() ?? '';
const dirty = (spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8', cwd: TOOL_DIR }).stdout ?? '').trim() !== '';
if (RECORD) {
  mkdirSync(path.dirname(BASELINE), { recursive: true });
  const prev = existsSync(BASELINE) && ONLY ? JSON.parse(readFileSync(BASELINE, 'utf8')) : { sets: {} };
  writeFileSync(BASELINE, JSON.stringify({ commit: head + (dirty ? '+changes' : ''), date: new Date().toISOString(), adapter: now.adapter, sets: { ...prev.sets, ...now.sets } }, null, 1));
  console.log(`recorded ${Object.keys(now.sets).length} sets at ${head}${dirty ? ' (with uncommitted changes)' : ''} -> ${BASELINE}`);
  process.exit(0);
}

if (!existsSync(BASELINE)) die(`no baseline at ${BASELINE}: run with --record on the base commit first`);
const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
if (base.adapter !== now.adapter) die(`the baseline is from another GPU / browser (${base.adapter}; now ${now.adapter}): record it again on this machine`);
console.log(`baseline ${base.commit} (${base.date}); now ${head}${dirty ? '+changes' : ''}`);
let bad = 0;
for (const s of SETS) {
  const a = base.sets[s.name], b = now.sets[s.name];
  if (!a) { bad++; console.log(`MISSING  ${s.name}: not in the baseline (record it)`); continue; }
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const diff = names.filter((f) => a[f] !== b[f]);
  if (!diff.length) { console.log(`same     ${s.name} (${names.length} files)`); continue; }
  bad++;
  // files are frame_NNNN/<signal>.f32: say which signals changed and from which frame
  const bySignal = new Map();
  for (const f of diff) { const sig = path.basename(f); if (!bySignal.has(sig)) bySignal.set(sig, []); bySignal.get(sig).push(path.dirname(f)); }
  console.log(`DIFFERS  ${s.name}: ${diff.length} of ${names.length} files; ${[...bySignal].map(([sig, fr]) => `${sig} from ${fr[0]} (${fr.length} frames)`).join(', ')}`);
}
console.log(bad ? `\n${bad} of ${SETS.length} sets differ from the baseline` : `\nall ${SETS.length} sets are byte-identical to the baseline`);
process.exit(bad ? 1 : 0);
