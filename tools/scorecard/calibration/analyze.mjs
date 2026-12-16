#!/usr/bin/env node
// Agreement between Dennis's blind answers and the scorecard metrics (TRACKS.md gate: each metric used by a gate must
// agree with him on >= 8 of 10 blind pairs, or it gets fixed before it gates anything).
//
//   node tools/scorecard/calibration/analyze.mjs <results.json> [more results.json ...] [--key key.json] [--json out.json]
//
// results.json = the text the bench's "Copy results" button produced ({ answers: [{ pair, metric, leftIs, pick }] }).
// Several files are merged (a later answer for the same pair wins). For every metric and every candidate definition
// of it, a pair "agrees" when the definition prefers the option Dennis picked; a "can't tell" counts as no agreement in
// `agree / answered` (unless the definition itself calls a tie) and is left out of `agree / decided`. PASS = agree / answered >= 0.8 (so 8 of 10).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAG_TOL, LAG_TIE, applyCommonBar, visibleLag } from '../lib/lag.mjs';
import { calmPref } from '../lib/display.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const files = args.filter((a, i) => !a.startsWith('--') && !['--key', '--json'].includes(args[i - 1]));
if (!files.length) { console.error('usage: analyze.mjs <results.json> [...] [--key key.json] [--json out.json]'); process.exit(2); }
const key = JSON.parse(readFileSync(path.resolve(opt('key', path.join(HERE, 'key.json'))), 'utf8'));
const byId = new Map(key.pairs.map((p) => [p.id, p]));
const answers = new Map();
const looseNotes = new Map();   // notes on pairs he didn't answer (results version 2)
for (const f of files) { const r = JSON.parse(readFileSync(f, 'utf8')); for (const a of r.answers ?? []) answers.set(a.pair, a); for (const n of r.notes ?? []) looseNotes.set(n.pair, n); }
const sideOf = (p, leftIs, side) => { const o = (side === 'left') === (leftIs === 'a') ? p.a : p.b; return o.variant; };

// lag against a bar both options share: the better settled level of the pair + tolerance. An option that settles above
// the bar never gets there (lag = the clip length); the option that sets the bar keeps its own lag. Same rule as
// metrics.mjs lagOf (`lag` to the common bar), from the three numbers the key holds per option.
// A lag past the end of the clip he watched counts as the clip length: he saw neither option settle.
const fromSeries = (p) => {
  if (!p.a.lag?.series?.length || !p.b.lag?.series?.length) return null;
  const n = Math.min(p.a.lag.series.length, p.b.lag.series.length);
  const rows = ['a', 'b'].map((k) => ({ id: k, rowKey: 'x', kind: 'ours', rmseSeries: p[k].lag.series.slice(0, n) }));
  applyCommonBar(rows, [{ frame: 0, kind: 'event' }], n);
  // he watched frames clip[0]..clip[1]; the series starts at the event
  const seen = p.frames[1] - (p.a.lag.event ?? 0) + 1;
  return rows.map((r) => ({ lag: r.lag[0].never ? seen : Math.min(seen, r.lag[0].lag), excess: r.lag[0].excess }));
};
const lagToBar = (p) => {
  const s = fromSeries(p);
  if (s) return [s[0].lag, s[1].lag];
  const bar = Math.min(p.a.lag.settled, p.b.lag.settled) * (1 + LAG_TOL), len = p.frames[1] - p.frames[0] + 1;
  const of = (o) => (o.lag.settled > bar || o.lag.lag === null ? len : Math.min(len, o.lag.lag));
  return [of(p.a), of(p.b)];
};
const pairPref = (va, vb, tie) => (Math.abs(va - vb) <= tie ? 'tie' : va < vb ? 'a' : 'b');

// definitions: [name, extractor(optionEntry), better = 'low' | 'high'], or [name, (pair) => 'a' | 'b' | 'tie', 'pair']
// (a 'pair' definition may call a tie; it then agrees with a "can't tell")
const DEFS = {
  calm: [
    ['display error step (frame-to-frame change of out - ref as shown, code values; tie within 10 % or 0.05; needs a key with it)', (p) => calmPref(p.a.calm.dispStep, p.b.calm.dispStep), 'pair'],
    ['boil stride 8 (second difference over 8 frames, chained reprojection)', (o) => o.calm.k8, 'low'],
    ['boil stride 1 (frame to frame)', (o) => o.calm.k1 ?? o.calm.boil, 'low'],
    ['boil stride 8 / reference boil stride 8', (o) => (o.calm.refK8 > 1e-4 ? o.calm.k8 / o.calm.refK8 : null), 'low'],
    ['still sigma at stride 8 (static cameras only)', (o) => o.calm.sigK8, 'low'],
    ['still sigma at stride 1 (static cameras only)', (o) => o.calm.sigK1, 'low'],
    ['error boil (second difference of out - ref)', (o) => o.calm.errBoil, 'low'],
    ['boil / reference boil', (o) => (o.calm.refBoil > 1e-4 ? o.calm.boil / o.calm.refBoil : null), 'low'],
    ['legacy boil (smooth-reference mask)', (o) => o.calm.legacyBoil, 'low'],
    ['still-camera sigma of luma (static cameras only)', (o) => o.calm.sigma, 'low'],
  ],
  detail: [
    ['FLIP', (o) => o.detail.flip, 'low'],
    ['PSNR', (o) => o.detail.psnr, 'high'],
  ],
  lag: [
    ['visible lag (frames until within 2 code values of the better settled level, as shown; tie within 8 frames; needs a key with it)', (p) => visibleLag(p.a.lag?.vis, p.b.lag?.vis)?.pref ?? null, 'pair'],
    ['lag to the common bar (frames until within 10 % of the better settled level; tie within 2 frames)', (p) => pairPref(...lagToBar(p), LAG_TIE), 'pair'],
    ['excess error over the common bar (tie within 1 frame\'s worth; needs a key with error series)', (p) => { const s = fromSeries(p); return s ? pairPref(s[0].excess, s[1].excess, 1) : null; }, 'pair'],
    ['lag to its own settled level (the old definition)', (o) => o.lag.own ?? o.lag.lag, 'low'],
    ['settled error level (tie within 10 %)', (p) => pairPref(p.a.lag.settled, p.b.lag.settled, 0.1 * Math.min(p.a.lag.settled, p.b.lag.settled)), 'pair'],
  ],
};
const out = {};
const lines = ['# Calibration agreement', ''];
for (const metric of ['calm', 'detail', 'lag']) {
  const mine = [...answers.values()].filter((a) => a.metric === metric && byId.has(a.pair));
  lines.push(`## ${metric}: ${mine.length} answered, ${mine.filter((a) => a.pick === 'tie').length} "can't tell"`, '', '| definition | pairs scored | agree / answered | agree / decided | verdict |', '|---|---|---|---|---|');
  out[metric] = {};
  for (const [name, get, better] of DEFS[metric]) {
    let agree = 0, agreeDecided = 0, decided = 0, scored = 0;
    const detail = [];
    for (const a of mine) {
      const p = byId.get(a.pair);
      const left = a.leftIs === 'a' ? 'a' : 'b';
      const chosen = a.pick === 'tie' ? null : a.pick === 'left' ? left : left === 'a' ? 'b' : 'a';
      let va, vb, pref;
      if (better === 'pair') { pref = get(p); if (!pref) continue; }
      else {
        va = get(p.a); vb = get(p.b);
        if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;
        pref = va === vb ? null : (better === 'low' ? (va < vb ? 'a' : 'b') : (va > vb ? 'a' : 'b'));
      }
      scored++;
      if (chosen) decided++;
      const ok = chosen !== null ? pref === chosen : pref === 'tie';
      if (ok) agree++;
      if (ok && chosen) agreeDecided++;
      detail.push({ dis: !!p.dis, cls: p.cls ?? null, pair: a.pair, chosen, metricPrefers: pref, agree: ok, a: va, b: vb, capture: p.capture, signal: p.signal, variants: [p.a.variant, p.b.variant] });
    }
    const rate = scored ? agree / scored : NaN;
    const verdict = !scored ? 'no pairs' : rate >= 0.8 ? 'PASS' : 'FAIL (fix this metric before it gates anything)';
    const dd = detail.filter((x) => x.dis);
    out[metric][name] = { disagreePairs: dd.length, disAgree: dd.filter((x) => x.agree).length, scored, decided, agree, rateAnswered: rate, agreeDecided, rateDecided: decided ? agreeDecided / decided : NaN, verdict, pairs: detail };
    // on pairs the builder chose as 'clear' / 'near' (keys from 2026-12-12 on): the direction test and the tie-band test apart
    const byCls = (c) => { const d = detail.filter((x) => x.cls === c); return d.length ? `${d.filter((x) => x.agree).length} / ${d.length}` : null; };
    if (byCls('clear') || byCls('near')) out[metric][name].byClass = { clear: byCls('clear'), near: byCls('near') };
    lines.push(`| ${name} | ${scored} | ${agree} / ${scored} (${Number.isFinite(rate) ? (rate * 100).toFixed(0) : '–'} %) | ${agreeDecided} / ${decided} | ${verdict}${dd.length ? ` (on the ${dd.length} stride-disagreement pairs: ${dd.filter((x) => x.agree).length})` : ''} |`);
  }
  // disagreements, for fixing the metric
  // the headline definition: the first one this key can score
  const worst = (DEFS[metric].find(([n2]) => out[metric][n2].scored) ?? DEFS[metric][0])[0];
  if (metric === 'calm') { const dis = mine.filter((a) => byId.get(a.pair).dis); lines.push(`Of these, ${dis.length} are pairs where stride 1 and stride 8 disagree on the winner: agree-with-Dennis there is the direct test of which stride matches his eye (see the two stride rows; their counts on those pairs are in the last column).`, ''); }
  const bad = out[metric][worst].pairs.filter((x) => !x.agree);
  if (bad.length) { lines.push('', `Pairs where "${worst}" and Dennis differ (${bad.length}): ${bad.map((x) => `${x.pair} (${x.capture}/${x.signal}: ${x.variants.join(' vs ')}; he chose ${x.chosen ?? "can't tell"})`).join('; ')}`); }
  lines.push('');
}
// trade-off: which side does he weigh more? Calmer = lower display error step (the calm measure that held on unseen pairs;
// boil for keys without it), sharper = lower FLIP. A pair where one option is both, or the calm is level, is no trade-off.
{
  const mine = [...answers.values()].filter((a) => a.metric === 'tradeoff' && byId.has(a.pair));
  let calmer = 0, sharper = 0, tie = 0, none = 0; const det = [];
  for (const a of mine) {
    const p = byId.get(a.pair), left = a.leftIs, chosen = a.pick === 'tie' ? null : a.pick === 'left' ? left : left === 'a' ? 'b' : 'a';
    const calmSide = calmPref(p.a.calm.dispStep, p.b.calm.dispStep) ?? (p.a.calm.boil < p.b.calm.boil ? 'a' : 'b');
    if (calmSide === 'tie' || calmSide === (p.a.detail.flip < p.b.detail.flip ? 'a' : 'b')) { none++; continue; }
    if (!chosen) { tie++; continue; }
    if (chosen === calmSide) calmer++; else sharper++;
    det.push({ pair: a.pair, chose: chosen === calmSide ? 'calmer' : 'sharper', capture: p.capture, signal: p.signal, variants: [p.a.variant, p.b.variant] });
  }
  out.tradeoff = { calmer, sharper, tie, none, pairs: det };
  lines.push(`## trade-off (calmer but blurrier vs sharper but boils): ${mine.length} answered`, '', `He picked the calmer option ${calmer}x, the sharper option ${sharper}x, "can't tell" ${tie}x; ${none} pairs were no trade-off (one option is both calmer and sharper, or the calm is level). This is the weight to give calm vs detail when a change trades one for the other.`, '');
}
// his notes, with left / right turned back into the options (the page randomised the sides per pair)
{
  const noted = [...answers.values(), ...looseNotes.values()].filter((a) => a.note && byId.has(a.pair)).sort((x, y) => x.pair.localeCompare(y.pair));
  out.notes = [];
  if (noted.length) {
    lines.push(`## notes (${noted.length})`, '');
    for (const a of noted) {
      const p = byId.get(a.pair), L = sideOf(p, a.leftIs, 'left'), R = sideOf(p, a.leftIs, 'right');
      const pick = a.pick === undefined ? 'not answered' : a.pick === 'tie' ? "can't tell" : `picked ${a.pick} (${a.pick === 'left' ? L : R})`;
      out.notes.push({ pair: a.pair, metric: a.metric ?? p.metric, capture: p.capture, signal: p.signal, left: L, right: R, pick: a.pick ?? null, note: a.note });
      lines.push(`- **${a.pair}** (${a.metric ?? p.metric}, ${p.capture}/${p.signal}; left = ${L}, right = ${R}; ${pick}): ${a.note.replace(/\s+/g, ' ')}`);
    }
    lines.push('');
  }
}
const unanswered = key.pairs.filter((p) => !answers.has(p.id)).length;
lines.push(`${answers.size} answers merged from ${files.length} file(s); ${unanswered} of ${key.pairs.length} pairs unanswered.`);
console.log(lines.join('\n'));
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
