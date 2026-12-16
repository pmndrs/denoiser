// Display-space measures for the blind A/B calibration (pmndrs/denoiser#41): what the judge sees is the tonemapped
// 8-bit crop, so these work on the luma of renderTile()'s output, in code values (0..255).
//
//   contentOf   how much there is to look at in a crop (the second A/B set had near-blank crops he could not judge)
//   errorStep   calm (the scorecard's gate; 8 of 10 on unseen pairs): mean |e_t - e_(t-1)| with e = output - reference, per pixel and frame
//   errorSeries lag input (visible lag, the scorecard's gate; 10 of 10 on unseen pairs): mean |output - reference| per frame (see lib/lag.mjs visibleLag)
import { oetf, renderTile } from './crops.mjs';

/** luma (code values) of a crop of `data`, rendered as the sheets show it */
export function lumaTile(data, ch, W, win, size) {
  const t = renderTile(data, ch, W, win, size), L = new Float32Array(size * size);
  for (let i = 0; i < L.length; i++) L[i] = 0.2126 * t[3 * i] + 0.7152 * t[3 * i + 1] + 0.0722 * t[3 * i + 2];
  return L;
}

/** luma (code values) of a whole frame, the same display transform as lumaTile */
export function lumaFrame(data, ch, N) {
  const L = new Float32Array(N), code = (v) => { const x = ch === 3 ? (v > 0 && Number.isFinite(v) ? v / (1 + v) : 0) : Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0; return Math.max(0, Math.min(255, Math.round(oetf(x)))); };
  for (let i = 0; i < N; i++) L[i] = ch === 3 ? 0.2126 * code(data[3 * i]) + 0.7152 * code(data[3 * i + 1]) + 0.0722 * code(data[3 * i + 2]) : code(data[i]);
  return L;
}

/** edge = fraction of pixels whose luma differs from the right + lower neighbour by more than 12 code values */
export function contentOf(L, size) {
  let m = 0; for (const x of L) m += x; m /= L.length;
  let v = 0; for (const x of L) v += (x - m) ** 2;
  let e = 0, n = 0;
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const i = y * size + x; n++; if (Math.abs(L[i] - L[i + 1]) + Math.abs(L[i] - L[i + size]) > 12) e++; }
  return { mean: m, std: Math.sqrt(v / L.length), edge: e / n };
}
/** A crop with nothing to compare in it: flat (luma sigma under 6 code values) and without edges (under 1 % of pixels).
 *  The four blank crops of the second set measured sigma 1.5 to 1.7 and edge 0.001; the flattest crop he judged, 12 and 0.066. */
export const MIN_STD = 6, MIN_EDGE = 0.01;
export const isBlank = (c) => c.std < MIN_STD && c.edge < MIN_EDGE;

export const meanAbs = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/** Running display measures of one output over a clip: push(outLuma, refLuma) per frame, in order. `mask` (a pixel counts
 *  when non-zero, in this frame and the one before) and `calm` (does this frame's step count) are for whole frames. */
export function displayTracker() {
  let prevErr = null, prevMask = null, step = 0, n = 0;
  const series = [];
  return {
    push(o, r, mask = null, calm = true) {
      const e = new Float32Array(o.length); let s = 0, c = 0;
      for (let i = 0; i < o.length; i++) { e[i] = o[i] - r[i]; if (!mask || mask[i]) { s += Math.abs(e[i]); c++; } }
      series.push(c ? s / c : NaN);
      if (prevErr && calm) {
        let d = 0, k = 0;
        for (let i = 0; i < e.length; i++) if ((!mask || mask[i]) && (!prevMask || prevMask[i])) { d += Math.abs(e[i] - prevErr[i]); k++; }
        if (k) { step += d / k; n++; }
      }
      prevErr = e; prevMask = mask;
    },
    /** a frame without an output: no error, and no step across the gap */
    gap() { series.push(NaN); prevErr = prevMask = null; },
    /** mean |e_t - e_(t-1)|, code values */
    get errorStep() { return n ? step / n : null; },
    /** mean |output - reference| per pushed frame, code values */
    series,
  };
}

/** Calm from the error step: a tie when the two are within 10 % of each other or within 0.05 code values. The absolute part
 *  is for the 256 px crops of the A/B; pass 0 for a whole frame, where sky and flat walls pull every step down. */
export const CALM_TIE_REL = 0.1, CALM_TIE_ABS = 0.05;
export function calmPref(a, b, abs = CALM_TIE_ABS) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const d = Math.abs(a - b);
  return d <= abs || d / Math.max(a, b, 1e-9) <= CALM_TIE_REL ? 'tie' : a < b ? 'a' : 'b';
}
