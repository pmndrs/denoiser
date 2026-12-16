#!/usr/bin/env node
// Detail measures against every answered detail pair (pmndrs/denoiser#41): the same still crops he saw, rebuilt from the
// kept calibration replays. Each measure is scored as it is and with a 10 % tie band. A measure found here counts for
// nothing until it holds on pairs not used here.
//
//   node tools/scorecard/calibration/detail-candidates.mjs --work <dir with outputs/> --captures <dir>[,<dir>] <key.json>:<answers.json> [...]
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readBuffer, readManifest } from '../../rt-capture/lib/capture.mjs';
import { REF_BUFFER, SIG_CH, outputSource } from '../lib/metrics.mjs';
import { lumaTile, meanAbs } from '../lib/display.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1]; };
const sets = args.filter((a, i) => !a.startsWith('--') && !['--work', '--captures'].includes(args[i - 1]));
const work = opt('work'), caps = (opt('captures') ?? '').split(',');
const S = 256, TIE = 0.1;

const blur = (L, s) => {
  const r = Math.ceil(3 * s), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))), n = k.reduce((a, b) => a + b, 0);
  const pass = (A, dx, dy) => { const o = new Float32Array(A.length); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * A[Math.min(S - 1, Math.max(0, y + dy * i)) * S + Math.min(S - 1, Math.max(0, x + dx * i))]; o[y * S + x] = v / n; } return o; };
  return pass(pass(L, 1, 0), 0, 1);
};
const grad = (L) => { const o = new Float32Array(L.length); for (let y = 0; y < S - 1; y++) for (let x = 0; x < S - 1; x++) { const i = y * S + x; o[i] = Math.hypot(L[i + 1] - L[i], L[i + S] - L[i]); } return o; };
const ssimErr = (A, B) => {
  const mul = (x, y) => x.map((v, i) => v * y[i]), a = blur(A, 1.5), b = blur(B, 1.5), aa = blur(mul(A, A), 1.5), bb = blur(mul(B, B), 1.5), ab = blur(mul(A, B), 1.5), c1 = 6.5025, c2 = 58.5225;
  let s = 0; for (let i = 0; i < a.length; i++) s += ((2 * a[i] * b[i] + c1) * (2 * (ab[i] - a[i] * b[i]) + c2)) / ((a[i] ** 2 + b[i] ** 2 + c1) * (aa[i] - a[i] ** 2 + bb[i] - b[i] ** 2 + c2));
  return 1 - s / a.length;
};
const rms = (A, B) => Math.sqrt(A.reduce((s, v, i) => s + (v - B[i]) ** 2, 0) / A.length);
// lower = closer to the reference
const DEFS = {
  'FLIP (today)': (o, r, e) => e.detail.flip,
  'mean |error|, display': (o, r) => meanAbs(o, r),
  'rms error, display': (o, r) => rms(o, r),
  'mean |error| after a 2 px blur': (o, r) => meanAbs(blur(o, 2), blur(r, 2)),
  'mean |error| after a 4 px blur': (o, r) => meanAbs(blur(o, 4), blur(r, 4)),
  'gradient error': (o, r) => meanAbs(grad(o), grad(r)),
  'gradient error after a 1 px blur': (o, r) => meanAbs(grad(blur(o, 1)), grad(blur(r, 1))),
  '1 - SSIM': ssimErr,
  'GMSD': (o,r)=>{const a=grad(blur(o,1)),b=grad(blur(r,1)),g=a.map((v,i)=>(2*v*b[i]+170)/(v*v+b[i]*b[i]+170)),m=g.reduce((s,v)=>s+v,0)/g.length;return Math.sqrt(g.reduce((s,v)=>s+(v-m)**2,0)/g.length);},
  '1 - gradient correlation': (o,r)=>{const a=grad(blur(o,1)),b=grad(blur(r,1)),n=a.length,ma=a.reduce((s,v)=>s+v,0)/n,mb=b.reduce((s,v)=>s+v,0)/n;let x=0,y=0,z=0;for(let i=0;i<n;i++){const p=a[i]-ma,q=b[i]-mb;x+=p*q;y+=p*p;z+=q*q;}return 1-x/Math.sqrt(y*z+1e-9);},
  'extra gradient only (noise)': (o,r)=>{const a=grad(o),b=grad(r);return a.reduce((s,v,i)=>s+Math.max(0,v-b[i]),0)/a.length;},
  'missing gradient only (blur)': (o,r)=>{const a=grad(blur(o,1)),b=grad(blur(r,1));return a.reduce((s,v,i)=>s+Math.max(0,b[i]-v),0)/a.length;},
  '|error| on reference edges': (o,r)=>{const b=grad(blur(r,1)),t=[...b].sort((x,y)=>y-x)[Math.floor(b.length*.1)];let s=0,n=0;b.forEach((v,i)=>{if(v>=t){s+=Math.abs(o[i]-r[i]);n++;}});return s/n;},
  '|error| off reference edges': (o,r)=>{const b=grad(blur(r,1)),t=[...b].sort((x,y)=>y-x)[Math.floor(b.length*.1)];let s=0,n=0;b.forEach((v,i)=>{if(v<t){s+=Math.abs(o[i]-r[i]);n++;}});return s/n;},
  'worst 32 px tile, |error|': (o,r)=>{let w=0;for(let y=0;y<S;y+=32)for(let x=0;x<S;x+=32){let s=0;for(let j=0;j<32;j++)for(let i=0;i<32;i++){const k=(y+j)*S+x+i;s+=Math.abs(o[k]-r[k]);}w=Math.max(w,s/1024);}return w;},
};
const pairs = [];
for (const [k, s] of sets.entries()) {
  const [kf, af] = s.split(/:(?=[^\\/]*[\\/]?.*answers)/), key = JSON.parse(readFileSync(kf, 'utf8'));
  for (const a of JSON.parse(readFileSync(af, 'utf8')).answers.filter((x) => x.metric === 'detail')) {
    const p = key.pairs.find((q) => q.id === a.pair), capDir = caps.map((c) => path.join(c, p.capture)).find((d) => existsSync(d));
    const m = readManifest(capDir), ch = SIG_CH[p.signal], f = p.frames[0];
    const ref = lumaTile(readBuffer(capDir, f, REF_BUFFER[p.signal]), ch, m.width, p.window, S);
    const val = (e) => { const d = outputSource(path.join(work, 'outputs', p.capture), `cal-${e.variant}`, p.signal).get(f); if (!d) throw new Error(`no replay of ${e.variant} on ${p.capture}`); const o = lumaTile(d, ch, m.width, p.window, S); return Object.fromEntries(Object.entries(DEFS).map(([n, g]) => [n, g(o, ref, e)])); };
    pairs.push({ set: k, id: a.pair, chose: a.pick === 'tie' ? 'tie' : (a.pick === 'left') === (a.leftIs === 'a') ? 'a' : 'b', a: val(p.a), b: val(p.b) });
  }
}
console.log(`| measure | right side, of ${pairs.filter((p) => p.chose !== 'tie').length} decided | ${sets.map((_, k) => `set ${k + 1}, 10 % tie band`).join(' | ')} | all | misses (decided) |\n|---|---|${sets.map(() => '---').join('|')}|---|---|`);
for (const n of Object.keys(DEFS)) {
  const side = (p) => (p.a[n] < p.b[n] ? 'a' : 'b'), tied = (p) => (Math.abs(p.a[n] - p.b[n]) / Math.max(p.a[n], p.b[n]) <= TIE ? 'tie' : side(p));
  const dec = pairs.filter((p) => p.chose !== 'tie'), hit = (P) => `${P.filter((p) => tied(p) === p.chose).length} / ${P.length}`;
  console.log(`| ${n} | ${dec.filter((p) => side(p) === p.chose).length} | ${sets.map((_, k) => hit(pairs.filter((p) => p.set === k))).join(' | ')} | ${hit(pairs)} | ${dec.filter((p) => side(p) !== p.chose).map((p) => `${p.set + 1}:${p.id.slice(-2)}`).join(' ')} |`);
}
