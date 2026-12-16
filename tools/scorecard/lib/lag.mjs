// Lag after an event (start, reset, light change), from a row's per-frame error series (RMSE on tonemapped values).
//
// Two numbers per event:
//   own  = frames until the error is back within 10 % of the row's OWN settled level (mean of the last quarter of the
//          window to the next event). The first definition. In the blind A/B (pmndrs/denoiser#43) it agreed with Dennis
//          on 4 of 10 pairs: a row that never gets good settles "at once", and one noisy late frame gives lag 37 of 39.
//   lag  = frames until the error is within 10 % of a bar every row of the table shares: the best settled level among
//          the denoised rows (raw and accumulate do not set it). A row that settles above the bar never gets there
//          (lag null, never true). The knee is read on a 3-frame median, so one noisy frame does not move it.
//   excess = sum over the window of max(0, error / bar - 1): how many frames' worth of extra error the row showed on the
//          way (and after, if it settles above the bar). 0 = at the bar from the first frame.
// Compare two lags as a tie when they are within LAG_TIE frames (he could not tell such pairs apart).
export const LAG_TOL = 0.1;
export const LAG_TIE = 2;
// Visible lag (found on the second A/B set, pmndrs/denoiser#41; 10 of 10 on the third, unseen; the lag gates use it): the same
// idea on what the judge sees. Input: per option, mean |output - reference| of the crop per frame from the event, in
// display code values (lib/display.mjs). lag = frames until the option stays within VIS_JND code values of the better
// settled level of the two (window length when it never does). A tie when the lags are within VIS_TIE frames (1/3 s at
// 24 fps): on the second set this agreed with 8 of 10 answers, the relative-error lag above with 4.
export const VIS_JND = 2;
export const VIS_TIE = 8;
export function visibleLag(a, b, jnd = VIS_JND, tie = VIS_TIE) {
  const n = Math.min(a?.length ?? 0, b?.length ?? 0);
  if (n < MIN_WINDOW) return null;
  const A = a.slice(0, n), B = b.slice(0, n);
  if (![...A, ...B].every((x) => Number.isFinite(x))) return null;
  const floor = Math.min(settledOf(A), settledOf(B));
  const la = kneeOf(A, floor + jnd), lb = kneeOf(B, floor + jnd);
  return { a: la, b: lb, n, floor, dropA: A[0] - settledOf(A), dropB: B[0] - settledOf(B), pref: Math.abs(la - lb) <= tie ? 'tie' : la < lb ? 'a' : 'b' };
}
const MIN_WINDOW = 12;
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const med3 = (w) => w.map((x, i) => { const a = w[Math.max(0, i - 1)], c = w[Math.min(w.length - 1, i + 1)]; return Math.max(Math.min(a, x), Math.min(Math.max(a, x), c)); });
const windowOf = (series, events, k, nFrames) => (series ?? []).slice(events[k].frame, k + 1 < events.length ? events[k + 1].frame : nFrames);
const usable = (win) => win.length >= MIN_WINDOW && win.every((x) => Number.isFinite(x));
const settledOf = (win) => mean(win.slice(-Math.max(3, Math.floor(win.length / 4))));
/** frames until `win` stays at or under `lim`; win.length when its last frame is still above */
const kneeOf = (win, lim) => { let t = win.length; while (t > 0 && win[t - 1] <= lim) t--; return t; };

/** adds `vis` to every row's lag entries: frames until the visible error (`visSeries`) stays within VIS_JND code values of
 *  the best settled level among the denoised rows; `visNever` when it does not inside the window. Run after applyCommonBar. */
export function applyVisibleBar(rows, events, nFrames) {
  events.forEach((_, k) => {
    const wins = rows.map((r) => windowOf(r.visSeries, events, k, nFrames));
    const floors = rows.flatMap((r, i) => (r.rowKey !== 'raw' && r.kind !== 'baseline' && usable(wins[i]) ? [settledOf(wins[i])] : []));
    if (!floors.length) return;
    const floor = Math.min(...floors);
    rows.forEach((r, i) => { if (!r.lag?.[k] || !usable(wins[i])) return; const t = kneeOf(wins[i], floor + VIS_JND); Object.assign(r.lag[k], { vis: t, visNever: t >= wins[i].length, visFloor: floor }); });
  });
  return rows;
}
/** visibleLag of two rows in the window of event k */
export const visibleLagAt = (a, b, events, k, nFrames) => visibleLag(windowOf(a.visSeries, events, k, nFrames), windowOf(b.visSeries, events, k, nFrames));

/** lag against the row's own settled level (unfiltered series, as first defined) */
export function lagOwn(series, events, nFrames, tol = LAG_TOL) {
  return events.map((ev, k) => {
    const win = windowOf(series, events, k, nFrames);
    if (!usable(win)) return { ...ev, lag: null, settled: null, note: 'window too short' };
    const settled = settledOf(win), t = kneeOf(win, settled * (1 + tol));
    return { ...ev, lag: t >= win.length ? null : t, settled, start: win[0], note: t >= win.length ? 'never within tolerance' : undefined };
  });
}

/** rows = one table's rows ({ rowKey, kind, rmseSeries, lag }); rewrites every row's `lag` in place (idempotent). */
export function applyCommonBar(rows, events, nFrames, tol = LAG_TOL) {
  const setsBar = (r) => r.rowKey !== 'raw' && r.kind !== 'baseline';
  const wins = rows.map((r) => events.map((_, k) => windowOf(r.rmseSeries, events, k, nFrames)));
  const out = rows.map(() => []);
  events.forEach((ev, k) => {
    let bar = Infinity, barRow = null;
    rows.forEach((r, i) => { const w = wins[i][k]; if (setsBar(r) && usable(w) && settledOf(w) < bar) { bar = settledOf(w); barRow = r.id ?? r.rowKey; } });
    rows.forEach((r, i) => {
      const win = wins[i][k];
      if (!usable(win) || !Number.isFinite(bar)) { out[i].push({ ...ev, lag: null, own: null, settled: null, note: 'window too short' }); return; }
      const settled = settledOf(win), ownT = kneeOf(win, settled * (1 + tol)), t = kneeOf(med3(win), bar * (1 + tol));
      const never = t >= win.length;
      out[i].push({ ...ev, lag: never ? null : t, never, own: ownT >= win.length ? null : ownT, settled, start: win[0], bar, barRow,
        excess: win.reduce((s, x) => s + Math.max(0, x / bar - 1), 0), window: win.length, note: never ? 'never reaches the bar' : undefined });
    });
  });
  rows.forEach((r, i) => { if (r.rmseSeries) r.lag = out[i]; });
  return rows;
}
