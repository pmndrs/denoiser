# SPEC v0.7: our real-time denoisers (`denoiser/realtime`)

_v0.7, 2026-10-26 (night), spec author (RULES.md rule 8: may not see NRD code; writes our design).
Status: **reviewed** for the §12 items 1–16 (Dennis: items 1–14 on 2026-10-25, every item as
recommended; items 15–16 on 2026-10-26, decisions page q18 (a) / q19 (a)); six proposals are open
(§12 items 17–22 = decisions page q23–q28). Every review target (1–8 and D) has a results doc (§0.4).
The algorithms stay provisional, scored on four scenes (test bed, the three.js corner, Sponza, Bistro; §13)._

**Changelog**
- **v0.6 → v0.7 (2026-10-26, night):** the text catches up with review targets 3, 5, 6 and 8 and the M5 Pro
  re-time; nothing new is designed here, and every default below was checked against the committed code
  (`git show HEAD:`; the code is the authority, mismatches go to TASKS). **Defaults that changed** (config level,
  rule 9 passed, applied under Dennis's standing "go with the recommendation"): recurrent `normalThreshold: 0.95` +
  `normalTest: 'relative'` + `virtualHitTest: true` (f649a50; `OcclusionDenoiser`'s recurrent mode keeps 0 /
  `'center'` / false; §3.2, §5.6, D6); SVGF `payload: 'sh'` `youngNormalPower: 16` and `shSharpen: 1` (ebdfea8; registry
  `svgf-sh` pins the old 0 / 0.75; §4.4, §8.5). **Corrected:** C-1 / C-6 now say what the code does and T8 measured:
  the filters ignore `FrameCamera.jitter`, reconstruct and reproject at the pixel centre, and the history
  accumulates across jitter phases (§1.1, §3.1, §3.2). **New options, default off, measured:** SVGF `antiLagChroma`
  (passes rule 9, open q26) and `antiLagGain` (fails on boil; §4.6), `historyFallback` and `normalTest` (fail on the
  real scenes; §3.2, §4.2), shadows `normalThreshold` / `normalTest` (pass, too small to propose; §7.4), SH
  `shDetailNormalPower` (fails the still-view boil clause, open q27) and `shDetailNormalStride` (dead end; §8.5).
  **Measured, nothing built:** the upscaler's `shadingChange` guide is no input for `antiLag: 'gradient'` (§4.6);
  camera jitter needs no denoiser change, only jitter-free motion (§1.1). **Re-timed on the M5 Pro**
  (REMEASURE-2026-10-26, at f649a50): joint A-SVGF default **4.40 ms**, exactly the top of the 4 ms ± 10 % guide;
  recurrent **4.06**; shadows **0.62 / 0.72** (`orbit` / `thin`); AO + SO **2.89 / 2.54**; the costs of q23–q26 (§0.2,
  §0.3, §10.3). **Open proposals** (§12 items 17–22 = q23–q28; 20–22 new): `antiLagChroma` (q26),
  `shDetailNormalPower: 16` for the SH payload (q27), the recurrent filter with a plain normal test (q28). New §0.4:
  review-target coverage. Evidence keys T3, T5, T6, T8, RM26 (below).
- **v0.5 → v0.6 (2026-10-26, evening):** the text catches up with the code and the measurements of
  2026-10-26; nothing new is designed here, and every default named below was checked against
  `packages/denoiser-realtime/src` (the code is the authority; mismatches go to TASKS). **Defaults that
  changed:** SVGF `youngNormalPower: 16` for the radiance payload, 0 kept for `payload: 'sh'` and
  `OcclusionDenoiser` (q18 (a), d168f7e; §4.4, item 15); recurrent `historyFix: 'spatial'` (q19 (a),
  5ad7831) with `historyFixDense: 4` + `historyFixDenseCap: 'mip'` (bc30575, rule 9 passed, applied under
  Dennis's standing "go with the recommendation"; §5.8, D7, item 16, whose option letters now match the
  decisions page); shadows `backfacePass: true` + `snapHardPx: 2` (q21 (a), cc8f1e7; §7.4–7.5, item 5);
  rule 9's boil clause as amended by q20 (a) (§13). **New options, default off, measured:** SVGF specular
  `reflectionHitTest` / `reflectionReprojection` (§4.7; fail rule 9 on boil and cost), shadows `stepTest`,
  `edgeBox`, `terminatorAnalytic`, `noiseCap` / `noiseCapSettled` (q22 (b): stays an option) and the
  `rotationStep: 0` evidence (§7.4–7.5), `f16Rounding` on every filter (§3.8). **Open proposals**
  (§12 items 17–19): shadows `stepTest` + `edgeBox` + `rotationStep: 0` (q23), `terminatorAnalytic` (q24),
  `f16Rounding: 'nearest'` for the SVGF and recurrent pipelines (q25). **New evidence:** the 7-path
  4096-spp gaps (E-1b) in §0.2 / §12 items 1–2; Sponza and Bistro as scoring scenes (§0.2, §12 item 7,
  §13); native round 3 (REBLUR at its best settings, locked-clock cost at HEAD, probes P6 / P7; §0.2,
  §7.10.3, §8.5.5, §10.3) and round 2's SIGMA checks; reflection motion against an analytic oracle
  (§4.7, §5.6); target D's long holds (no drift; Metal's truncating f16 stores, §3.8); the upscaler-guides
  verdict (not adopted, §3.2); the T1b reveal paths and cut-frame fix (§5.8). §13 gains the new
  evaluation tools (motion-compensated boil, edge sharpness, the shadow region scorer, reveal paths, the
  reflection oracle, long-hold loops, exact-ground-truth disocclusion). §0, §9, §10, §11 refreshed.
- **v0.4 → v0.5 (2026-10-26):** the text catches up with what was built and measured since v0.4;
  nothing new is designed here. **§7 (shadows) rewritten as built** (v2.2 at 255a06a: the v2.1 reset
  fix, the v2.2 output stabilization, `uniformSnap: 'change'`, `antiLagGain`, `clampGeometry`;
  option names and defaults from `src/shadow.ts`), with a short history (§7.0) in place of the
  v0.1 / v0.2 delta tables; the radius formula now matches the code (TASKS). **§7.10 (M8) and §8.5
  (M7) marked built**, each with a v0.5 table of deviations from the v0.3 spec (results/M8.md §7,
  results/M7.md §8) and the measured cost and memory. **E-1** (4096-spp references,
  results/E1-high-reference.md) quoted in §0.2 and §12 items 1–2 next to the 256-spp gaps (no
  decision flips). **T1** (recovery after cuts and disocclusions, results/T1-recovery.md): SVGF
  options `youngNormalPower`, `spatialHistoryWeight`, `youngLuminanceWeight` (§4.3–4.5), recurrent
  `historyFix: 'spatial'` / `historyFixRadius` (§5.8), recovery numbers in §0.2 / §13, and two new
  review items (§12 items 15–16: `youngNormalPower: 16` as a default, proposed, awaiting Dennis and a
  quiet-GPU cost check; `historyFix: 'spatial'` for the recurrent filter). §4.5 / §4.6 show
  `antiLag: 'auto'` as the SVGF default (and `OcclusionDenoiser` inheriting it after the reverted
  `'off'` flip). §9, §10.3, §11 updated to match.
- **v0.3 → v0.4 (2026-10-25, late night):** Dennis decided every §12 item as recommended.
  §12 marks each one; §0.1 / §0.3 are the short form. Applied in code: SVGF `antiLag: 'auto'`
  default (M7 agent), shadows `uniformSnap: 'change'` default and `antiLag` → `antiLagGain` (M8
  agent), `OcclusionDenoiser` default `'svgf'`, `DiffuseSpecularDenoiser({ filter: 'recurrent' })`
  = recurrent for both signals, recurrent `antiLag` → `historyAntiLag` (both renames keep the old
  name as a deprecated alias that warns once per instance). §0.2 / §10.3 carry the native results
  (native/results/PHASE4-5.md): same-GPU locked-clock cost ours / native 1.00–1.39× diffuse +
  specular, 1.12× shadows, 1.12–1.48× occlusion; quality ahead of native NRD at its default
  settings on every comparable signal, with an integration issue not ruled out. PLAN §8's targets as
  decided: ≤ 2× native binding, 4 ms on the M5 Pro a guide ± 10 %, ~140 B/px accepted, shadows
  ~0.75 ms. §7 gets a short v2.1 / v2.2 note (full rewrite still pending).
- **v0.2 → v0.3 (2026-10-25, late night):** two milestones specified, nothing built.
  **M7 SH/SG directional variants** (§8.5 rewritten, decisions M7-1…M7-14): an L1 payload (Y with
  4 coefficients, Co / Cg as L0, after the public Snowdrop / AC Shadows recipe) in a per-sample
  encoding of ours that is exact at the filter's normal, filtered by SVGF with unchanged weights,
  plus a resolve step (L1 with a value-preserving ringing guard, optional sharpening, and a ratio
  SG resolve for specular). **M8 translucent shadows** (new §7.10, decisions M8-1…M8-10): an RGB
  transmittance channel riding on `ShadowDenoiser` v2.2, accumulated only over samples that reach
  the light past opaque geometry, so that `v̂ · τ̂` is the mean of `v · T`; multiplicative
  (order-independent) layers per the Tomb Raider talk. §0.1 / §0.3, §7.9, §9, §10.3, §11 and §12
  (items 10–14 appended) updated. §7 still describes shadows v2; v2.1 / v2.2 are in
  results/M4.md §11–12 (TASKS has the fold-in item) and §7.10 builds on v2.2's pass list.
- **v0.1 → v0.2 (2026-10-25, night):** folds in everything measured since v0.1, each change in
  its section as a **v0.2** note (old → new → evidence): recurrent specular as built (§5.6
  rewritten: curvature-corrected virtual motion, no virtual candidate in stabilization, clamp
  always on with a confidence-widened window, roughness-centred anti-lag) and the recurrent
  budget work (§5.1, §5.4, §5.9–5.12: tap counts, recurrent-only reprojection, bilinear diffuse
  stabilization history); shadows v2 (§7: noise-radius blend, fresh-pixel 5×5 mean,
  `uniformSnap: 'change'`, the constants' rationale); occlusion as built (§8 rewritten: filters,
  radii, fast-ĥ virtual reprojection for SO, r32float per signal, no pre-blur, SVGF as an
  occlusion filter); A-SVGF anti-lag v2 (§4.6: noise floor from ΣK², per-signal k, one
  reprojection per stratum, f16 state, 4 iterations, `spatialVarianceRadius`, `antiLagVersion`).
  **Rankings now use pooled PSNR** (PSNR of the mean MSE; the per-frame mean is kept in brackets
  for continuity) and every headline number is re-quoted on it. §0 and §10 carry the latest ms and
  B/px. §0.2 states the central finding: on the test bed SVGF / A-SVGF beats the recurrent filter
  on diffuse, specular and occlusion; recurrent is the memory-lean option; the native comparison
  on test-bed captures is still pending. §12 is one review list, ordered by how much each item
  blocks, merged with TASKS "Questions for Dennis" (which now points here).
- v0 → v0.1 (2026-10-25): the text now describes what was built and measured: M1
  (SVGF / A-SVGF), M2 (recurrent diffuse), M4 (shadows). Each measured deviation sits in its
  section as a **v0.1** note: old value → new value, the number, the results doc. §7
  (shadows) is rewritten as built. §10 has measured memory and ms against PLAN §8. §12
  (review list) is rewritten; its short form is §0. Recurrent specular (§5.6) stays as
  designed because T3 is implementing it now. Occlusion (§8, M5), SH/SG (M7) and
  translucent shadows (M8) are not built.
- v0 (2026-10-24): first version, written before any code.

This is our algorithm, written from [sources/](sources/) and the papers they cite. Every
pass and constant is traced in [PROVENANCE.md](PROVENANCE.md). Rules that shaped it:

- **RTG II ch. 49 listings are not used.** `sources/reblur.md` transcribes several formulas
  from the chapter's numbered listings (49-2, 49-4, 49-7, 49-8, 49-9). Because those
  listings may mirror NRD code, this spec designs its own functions from the chapter's
  **prose** properties instead, and says so at each place. Formulas from public talk slides
  (GTC 2020, Metro 2019) are used where cited.
- Names: no ReBLUR / ReLAX / SIGMA / NRD in our API or pass names (rule 6). Our two filter
  families are called **`svgf`** and **`recurrent`**.
- Priorities: performance > quality > fidelity to NRD (PLAN §1).

How to read: `D1`…`D16` are the decisions for the 16 open items in
[sources/reblur.md §7](sources/reblur.md) (same numbering). `C-`, `F-`, `S-`, `R-`, `SH-`,
`O-` number our other decisions (core, front end, SVGF, recurrent, shadows, occlusion);
`M7-` and `M8-` the v0.3 decisions for directional payloads and translucent shadows (note: the
shadows' `SH-` prefix predates M7 and means "shadow", not spherical harmonics).
**"Tune: [a, b]"** marks a guess with the range to sweep on captures; the first value is
the default. Everything in "our design" is ours to change.

Evidence keys for v0.1 / v0.2 / v0.5 notes: **M1** = [results/M1.md](results/M1.md), **M2-M3** =
[results/M2-M3.md](results/M2-M3.md), **M4** = [results/M4.md](results/M4.md), **M5** =
[results/M5.md](results/M5.md), **M7** = [results/M7.md](results/M7.md), **M8** =
[results/M8.md](results/M8.md), **E-1** = [results/E1-high-reference.md](results/E1-high-reference.md),
**T1** = [results/T1-recovery.md](results/T1-recovery.md), **README** = `packages/denoiser-realtime/README.md`, **TASKS** =
the implementers' "Found along the way" reports. v0.6 adds: **E-1b** =
[results/E1b-high-reference.md](results/E1b-high-reference.md), **BS** =
[results/scenes-bistro-sponza.md](results/scenes-bistro-sponza.md), **SL** =
[results/SHADOWS-LOOK.md](results/SHADOWS-LOOK.md), **SM** = [results/SHADOWS-MOTION.md](results/SHADOWS-MOTION.md),
**RM** = [results/REFLECTION-MOTION.md](results/REFLECTION-MOTION.md), **T1b** =
[results/T1b-spatial-repair.md](results/T1b-spatial-repair.md), **DL** =
[results/DISTANCE-LONG.md](results/DISTANCE-LONG.md), **UG** = [results/UPSCALER-GUIDES.md](results/UPSCALER-GUIDES.md),
**R2** / **R3** = [native/results/ROUND2.md](native/results/ROUND2.md) / [ROUND3.md](native/results/ROUND3.md).
v0.7 adds: **T3** = [results/T3-light-changes.md](results/T3-light-changes.md), **T5** =
[results/T5-normal-detail.md](results/T5-normal-detail.md), **T6** = [results/T6-boundaries.md](results/T6-boundaries.md),
**T8** = [results/T8-jitter.md](results/T8-jitter.md), **RM26** = [results/REMEASURE-2026-10-26.md](results/REMEASURE-2026-10-26.md).
"Test bed" = `examples/realtime-denoiser` at
1920×1080, 7 stress paths, 96 frames, blue-noise sampling, 256-spp references, tonemapped
demodulated values (scalars: clamped to [0, 1]). "Dev page" = the package's synthetic scene
(direct point lights, exact truth + injected noise). All ms are Apple M5 Pro, 1080p.

**Evaluation method:** §13 (what the references are, the reference-noise ceiling, OIDN as a baseline not a reference).

**Metric (v0.2).** Denoisers are ranked on **pooled PSNR**: 10·log10(1 / mean squared error
over every frame and scored pixel) (CAPTURE-FORMAT "Metrics for replay outputs"; M1 §11, M4 §9).
The old headline, the mean of per-frame dB, let near-empty frames score up to 120 dB (shadows on
`pan`). Where both exist this spec gives "pooled (per-frame mean)". Region numbers (penumbra,
disoccluded, contact, roughness bins) were always pooled. Deltas from tuning sweeps done before
the switch (most of M1 §4, M4 §3, the T2/T3 sweeps) are per-frame means and are marked so; they
record why a value was chosen at the time. The pooled re-score changed no 7-path ranking of
filters; the one decision it flipped is shadows' uniform snap (§7.4; per path, specular `pan`
recurrent vs SVGF swapped, M1 §11).

---

## 0. For the review (read first)

### 0.1 State of each part

| part | SPEC | built | status (v0.7) |
|---|---|---|---|
| shared temporal core | §3 | yes, used by every filter | v0.1 notes (Catmull-Rom gating C-8, anti-lag window and detector C-10/C-10b); the recurrent filter uses a cheaper reprojection (§5.1); our per-tap tests beat the upscaler's disocclusion mask against exact ground truth (§3.2 v0.6); **v0.7:** reconstruction and reprojection at the pixel centre, `FrameCamera.jitter` unread (C-1 / C-6 corrected; T8: correct, no artefact with jitter-free motion); T6's boundary options measured (§3.2 v0.7); `f16Rounding` on every filter (§3.8, default `'store'`; `'nearest'` for SVGF / recurrent proposed, item 19) |
| SVGF / A-SVGF | §4 | yes (M1), anti-lag v2 | **the default filter for every radiance and occlusion signal, `antiLag: 'auto'` by default** (items 1–2); **`youngNormalPower: 16` by default** for the radiance payload since d168f7e (item 15, q18 (a)) and for `payload: 'sh'` since ebdfea8 (T5); options measured: specular `reflectionHitTest` / `reflectionReprojection` (§4.7, fail rule 9), `historyFallback` / `normalTest` (§3.2, §4.2, fail on the real scenes), `antiLagGain` (§4.6, fails on boil), **`antiLagChroma`** (§4.6, passes, item 20 = q26) |
| recurrent diffuse | §5 | yes (M2) | opt-in, memory-lean; not the default (item 1); history fix **`'spatial'` + `historyFixDense: 4` (`'mip'` cap)** by default since 2026-10-26 (§5.8, item 16, q19 (a) and bc30575); **per-tap normal test `normalThreshold: 0.95` + `normalTest: 'relative'` by default since f649a50** (T6, config level; §3.2 v0.7, D6); a plain normal test is item 22 (q28) |
| recurrent specular | §5.6 | yes (M3) | opt-in; `filter: 'recurrent'` on the joint class = recurrent for both signals (item 1); **`virtualHitTest: true` by default since f649a50** removes the clean-mirror duplicates; the far image still leads by 5.3 px (a virtual-distance error, TASKS; §5.6 v0.7) |
| shadows | §7 | yes (M4, v2.2) | provisional; §7 describes v2.2 as built with the 2026-10-26 defaults `snapHardPx: 2` + `backfacePass: true` (item 5 follow-up, q21 (a)); `noiseCap` stays an option (q22 (b)); `stepTest` + `edgeBox` + `rotationStep: 0` (item 17, q23) and `terminatorAnalytic` (item 18, q24) are open proposals, default off; T6's `normalThreshold` / `normalTest` options pass but are too small to propose (§7.4) |
| occlusion | §8 | yes (M5) | default filter `'svgf'` (item 1) with SVGF's `antiLag: 'auto'` (item 2; `'off'` tried and reverted) and `youngNormalPower: 0` (unmeasured there); the recurrent mode inherits the history-fix defaults but **keeps the pre-T6 history tests** (`normalThreshold: 0`, `'center'`, `virtualHitTest: false`; unmeasured there); AO curve kept (item 6); Bistro AO boil from SVGF's normal-test resets is open (§8 v0.7) |
| TSL nodes, real-scene pages | — | yes (M6) | outside this spec; the corner scene, **Sponza and Bistro** are scoring scenes (item 7; §13); the pages stay local (decided) |
| SH/SG directional | §8.5 | yes (M7, SVGF) | provisional; items 10–12 decided; **v0.7 (T5):** `shSharpen: 1` and `youngNormalPower: 16` by default (ebdfea8); calm but flat on normal maps and below plain on held-out grooves; `shDetailNormalPower: 16` is item 21 (q27); specular SH does not pay (experimental); native P6: ours +3.3 … +4.2 dB over native's best readout (§8.5.5) |
| translucent shadows | §7.10 | yes (M8) | provisional (results/M8.md); items 13–14 decided; native P7 measured: ours +4.2 … +5.0 dB over SIGMA's translucency mode (§7.10.3) |

### 0.2 Where we stand

Test bed, 1080p, 7 paths × 96 frames, **pooled PSNR** in dB (per-frame mean in brackets
where it was reported); GPU ms on the M5 Pro at 1080p; internal memory in bytes per pixel.

**Diffuse + specular** (M1 §11–12, M2-M3 §2 and §4; quality re-run in one page and "bench" ms re-measured on one bench in [REMEASURE-2026-10-25](results/REMEASURE-2026-10-25.md) §2, package at 7782074):

| filter | diffuse PSNR | specular PSNR | joint ms | B/px |
|---|---|---|---|---|
| SVGF, `antiLag: 'off'` (package default until 2026-10-25) | 38.88 (39.00) | 33.46 (34.09) | **4.00** bench / 4.02 dev page | 132 |
| A-SVGF, `antiLag: 'auto'` (v2; **package default** since 2026-10-25) | **39.12** | **35.04** | 4.23 bench | 140 |
| recurrent, both signals in shared dispatches (= `{ filter: 'recurrent' }` since 2026-10-25) | 38.26 (38.44) | 34.10 (34.41) | **3.99** bench / 4.44 dev page (4.05 with `blurTaps: 4`, dev page) | **105.5** |
| explicit mix `{ filter: 'recurrent', specular: { filter: 'svgf', antiLag: 'auto' } }` (what `filter: 'recurrent'` meant until 2026-10-25) | 38.26 | 35.04 (= A-SVGF's, bit-identical) | 4.79 bench (anti-lag v2; v1 on the dev page: 5.98) | ≈ 138 |

**v0.6: what today's defaults change in this table.** The rows were measured with `youngNormalPower: 0` and the
recurrent `'mips'` history fix. (1) A-SVGF with **`youngNormalPower: 16`** (the default since d168f7e): diffuse
38.500 → 38.501 dB on the same 7 paths (T1 §5.1; 4096 spp: +0.003 on `orbit` / `light` / `glossy`, E-1b §2), specular
byte-identical; real scene +0.22 … +0.32 dB, young-pixel boil −15 … −22 %. Its cost was not re-timed on the M5 Pro
bench (T1's bench was contended); on the RTX it is +0.31 ms steady (+5 %, R3 §2), which on the M5 Pro would put the
default near 4.4 ms, the edge of the 4 ms ± 10 % guide (v0.7: re-timed, 4.40 ms; table below). (2) Recurrent with the **`'spatial'` +
`historyFixDense: 4`** default: vs `'mips'` +0.12 diffuse / +0.07 specular (T1 §5.2, 256 spp), then dense 4 vs
`'spatial'` +0.12 diffuse / +0.005 specular (T1b §4.1; 4096 spp on five paths); against 4096-spp references the
recurrent deficit to A-SVGF stays about 2 dB on diffuse. Memory 104 B/px (no depth atlas); single-signal cost
`'mips'` 2.09 / `'spatial'` 2.04 / + dense 4 2.17 ms (`orbit` diffuse, T1b §5), joint not re-timed.

**v0.7: the shipped defaults re-timed on one M5 Pro bench** (RM26, package at f649a50, 9 clean runs per configuration,
median of run medians; a desktop video call that slowed 104 pages was cut out, LESSONS):

| configuration (joint diffuse + specular, `orbit`, 1080p) | median ms | fastest frame | what changed since the table above |
|---|---|---|---|
| **A-SVGF `'auto'`, shipped** (`youngNormalPower: 16`) | **4.40** | 4.19 | `youngNormalPower: 16` **+0.28 ms (+6.8 %)**, all in the five à-trous passes (RTX: +0.31, +5 %) |
| A-SVGF `'auto'`, `youngNormalPower: 0` (the 10-25 default) | 4.12 | 3.95 | 10-25 read 4.23 / 3.94 |
| SVGF `'off'` (registry `svgf`) | 3.86 | 3.66 | 10-25 read 4.00 / 3.68 |
| **recurrent, shipped** (`'spatial'` + dense 4 + T6 normal test + `virtualHitTest`) | **4.06** | 3.94 | history fix +0.17 ms over `'mips'` (3.89); T6 options +0.02 |
| recurrent, `'mips'`, T6 off (= the 10-25 configuration) | 3.86 | 3.73 | 10-25 read 3.99 / 3.73 |
| A-SVGF shipped + `f16Rounding: 'nearest'` (q25) | 4.40 | 4.22 | free |
| A-SVGF shipped + `antiLagChroma` (q26) | 4.55 | 4.36 | +0.15 ms (+3.4 %) |

The fastest frames reproduce 10-25's to ±0.02 ms; the medians read 2.6–3.5 % lower (no clean run landed in the slow
clock state this time), so compare today's rows with each other. **The shipped default sits exactly at the top of the
4 ms ± 10 % guide** (4 of 9 runs 4.42–4.47); the recurrent default is 0.34 ms cheaper. Quality of the recurrent
defaults after T6 (vs the same filter without the new tests): test bed 1080p diffuse / specular +0.007 / +0.010 dB
(normal test) and specular +0.061 (`virtualHitTest`), 4096 spp +0.014 / +0.015 / −0.001, real captures +0.007 / +0.033 /
+0.023 (§3.2, §5.6).

**Occlusion** (M5; A-SVGF row re-measured with anti-lag **v2** in [REMEASURE-2026-10-25](results/REMEASURE-2026-10-25.md) §3, where SVGF and recurrent reproduced M5 exactly; ms = fastest frame of the solo bench, "both" = joint `dispatchBoth` on the same bench, whose medians are 2.62 / 2.89 / 3.10):

| filter | AO PSNR | SO PSNR | ms AO / SO / both | B/px AO / both |
|---|---|---|---|---|
| recurrent occlusion-only mode (`OcclusionDenoiser` default until 2026-10-25) | 38.02 | 37.37 | **1.32 / 1.32 / 2.27** | **57.5 / 73.5** |
| SVGF on ĥ, `antiLag: 'off'` (the cheaper option) | 38.93 | 38.76 | 1.37 / 1.92 / 2.54 | 84 / 148 |
| A-SVGF `auto` on ĥ (v2; **`OcclusionDenoiser` default** since 2026-10-25: `'svgf'` + SVGF's default anti-lag) | **39.03** | **39.68** | 1.67 / 1.61 / 2.75 | 88 / 156 |
| recurrent radiance output's alpha ("free" AO/SO) | 35.15 | 35.47 | 0 extra | 0 extra |

v0.6: the recurrent rows ran `'mips'`; the default `'spatial'` + `historyFixDense: 4` adds AO +0.14 / SO +0.06 (T1)
and AO +0.29 / SO +0.11 more (T1b §4.1), memory AO 56 / AO + SO 72 B/px. The SVGF rows keep `youngNormalPower: 0`
(still the occlusion default). The occlusion rows also run `f16Rounding: 'store'`; `'nearest'` adds AO +0.19 dB
(+0.42 at 4096 spp), FLIP −17 % (DL §6; item 19). **v0.7, re-timed (RM26):** AO + SO joint, A-SVGF default **2.89 ms**
median (fastest 2.75), recurrent default **2.54** (2.45; `'spatial'` + dense 4, T6 tests off); the 10-25 medians were
3.10 / 2.62 (recurrent then `'mips'`, no same-session arm, so read its delta as unmeasured).

**Shadows** (§7): **the shipped defaults** (v2.2 + `uniformSnap: 'change'` + `snapHardPx: 2` + `backfacePass`, since
cc8f1e7) score **38.49** dB pooled, penumbra **29.39**, FLIP **0.0124**, flicker 0.0024, tPSNR 41.09 at 1080p (SL
"Rule-9 A/B", reproduced to the last digit in SM); before q21 (v2.2 + `'change'`) 38.38 / 29.37 / 0.0132; with
`uniformSnap: true` (the M4 §12 rows) 38.22 / 29.16 / 0.0131. FFX shadows 31.20 / 23.50 / 0.0379 / 0.0053. Ahead on
every path. Cost **0.62 ms `orbit` / 0.72 ms `thin`** (v0.7, RM26: 9 clean runs, medians, every run in the fast clock
state; q21 costs nothing measurable; M4 §12.6's fastest runs read 0.55–0.72), 48 B/px. Real captures (11, 960×540):
28.86 dB, FLIP 0.0313 (FFX 24.56 / 0.0730). Earlier versions (v2 37.11, v2.1 38.12) and what each changed: §7.0. Open
proposals (items 17–18): `stepTest` + `edgeBox` + `rotationStep: 0` 38.56 / real 29.29, motion-compensated boil −15 %,
**0.64 / 0.74 ms** (+2.4 / +2.8 %, still under 0.75 on `thin`; v0.6 quoted 0.77–0.78 from other benches);
`terminatorAnalytic` 39.96 / real 29.49, **0.60 ms** (−0.02).

**Against 4096-spp references (E-1, E-1b; v0.6: 7 paths for every signal).** The 256-spp references add their own
variance to every MSE (σ²_256, measured within ±5 %), which keeps every ranking but compresses gaps. Same pages
against 4096-spp references, all 7 paths (diffuse / specular: E-1's five + `thin` / `cut` from E-1b §1.3; occlusion /
shadows: E-1 §6), gap to the best arm, 256 → 4096 spp:

| signal | arm vs best (A-SVGF `auto` / shadows v2.2) | gap @256 | gap @4096 |
|---|---|---|---|
| diffuse | SVGF `'off'` | −0.24 | **−0.86** |
| diffuse | recurrent | −0.86 | **−2.39** |
| specular | recurrent | −0.94 | **−1.81** |
| specular | SVGF `'off'` | −1.59 | **−2.63** |
| AO | SVGF `'off'` / recurrent | −0.10 / −1.01 | −0.23 / **−2.33** |
| SO | SVGF `'off'` / recurrent | −0.92 / −2.31 | −1.00 / −2.53 |
| shadows | v2.1 / FFX | −0.09 / −7.02 | −0.11 / −7.47 |

(v0.5 quoted E-1's five paths for diffuse / specular: −0.93 / −2.51 / −1.91 / −2.81; `thin`, whose reference is the
noisiest, pulls every 7-path gap in.) No ranking changes on any signal, path or pair, at 256 or 4096 spp. Diffuse and
AO gaps widen 2.5–3.6×, specular ~2×, shadows and SO barely move (their references were already clean). The 256-spp
ceilings (PSNR of σ²_256) are diffuse 41.7, specular 36.9, AO 42.2, SO / shadows 49 dB (§13). **`thin`'s diffuse
reference is noisy even at 4096 spp** (floor 41.4 dB, ceiling 44.4; its variance falls only ×9 from 256 to 4096 spp,
×31 elsewhere): A-SVGF measures 41.93 there but 45.6 dB "true" (MSE − σ²_4096), so a close call on `thin` diffuse
needs the "true" column or a 16k-spp reference (E-1b §1.1).

**Recovery after a cut and in newly visible regions (T1, v0.5).** Frames after a camera cut until
the output stays within 0.5 dB of its settled level (`t1-cut`, 32 frames each side): SVGF `auto`
diffuse **4**, specular **0**, shadows **4**; native NRD at its defaults recovers to a level 3–5 dB
below ours (RELAX diffuse 32–33 dB vs 36–38). Pooled over the 8 frames after the cut: diffuse 37.57
(recurrent 37.22), specular 36.48 (35.93), shadows 36.87 (FFX 32.33). Young pixels (fewer than 8
frames of valid history) on `t1-pan`: diffuse SVGF `auto` 35.80 vs recurrent 34.02, revealed
boundaries 32.76 vs 28.95; recurrent is 1.5–2 dB under SVGF on young pixels and 3–4 dB at
boundaries. One visible deficiency in the shipped default: SVGF diffuse is blotchy on curved
surfaces for ~5 frames after a cut (PSNR and FLIP barely see it; §4.4 v0.5, item 15). **v0.6:** that is what
`youngNormalPower: 16`, now the default, removes on frames 0–2. The recurrent filter's `'spatial'` fix lost the
single frame after a cut (1080p, 4096 spp: diffuse −1.91 dB vs the mips) because every tap is A = 0 there; with the
default `historyFixDense: 4` the cut frame beats the mips on every signal (diffuse +0.46, specular +0.16, AO +2.84,
SO +0.08 dB; T1b). On the new reveal paths (static camera, a panel uncovering a patterned wall in narrow / wide
strips or one wide reveal, then a hold; scored on fixed revealed pixel sets) the spatial repair beats the mips by
+0.5 / +3.0 / +4.0 dB on the first frame; 16 frames after a wide reveal recurrent is still ~2 dB under A-SVGF (its
settled level, not the repair).

**Against native NRD** (NRD v4.18.0 at its **default settings**, fed our captures through its public
API; everything on one RTX 3060 Laptop GPU; [native/results/PHASE4-5.md](native/results/PHASE4-5.md)).
Pooled PSNR, mean over the 8 standard captures:

| signal | ours | native |
|---|---|---|
| diffuse | `svgf-auto` 37.80, `svgf` 37.69, `recurrent` 36.57 | RELAX 34.68, REBLUR 33.63 |
| specular | `svgf-auto` 34.24, `svgf` 33.58, `recurrent` 32.78 | RELAX 29.73, REBLUR 29.69 |
| shadows (penumbra) | `shadows` 35.62 (26.69) | SIGMA 22.04 (12.51); plain `accumulate` 23.67 (15.50) |

The real-scene captures (`three-orbit` / `three-pan`) rank the same way (diffuse ours 39.8–40.4 vs
RELAX 37.6 / 38.7; shadows 30.9 / 31.1 vs SIGMA 24.9 / 25.8). AO is not comparable yet (native
normalizes on its own curve, P3). **Caveat:** SIGMA scoring below plain accumulation points to an
input-convention problem in the harness rather than a real quality gap; light size, jitter units and
the specular hit-distance / roughness conventions (P2) were probed without closing any gap, but a
native integration issue is not ruled out. Cost, same GPU, clocks locked at 1200 / 7001 MHz,
`std1080-orbit`: diffuse + specular `svgf` 5.35 ms, `recurrent` 5.48, `svgf-auto` 6.09, the explicit
mix 7.47 vs REBLUR 5.38 (RELAX 7.24): **1.00–1.39×**; shadows 1.07 vs SIGMA 0.96: **1.12×**; AO + SO
`occlusion-recurrent` 3.76, `-svgf` 4.15, `-svgf-auto` 4.95 vs REBLUR occlusion 3.36: **1.12–1.48×**.

**v0.6: native at its best settings, rounds 2–3** (R2, R3; same GPU, NRD v4.18.0). REBLUR's hit-distance
normalization defaults are scale-dependent: a one-at-a-time sweep of its parameters (A, B, C) found every capture
improving as A shrinks, flat below 0.03. At one fixed setting for all captures (diffuse A = 0.01; specular
(0.1, 0.1, 1)), pooled PSNR:

| signal | ours `svgf-auto` (std set / `three-orbit` / `three-pan`) | REBLUR at its best | REBLUR defaults | RELAX defaults |
|---|---|---|---|---|
| diffuse | **37.80 / 39.83 / 40.39** | 35.84 / 37.49 / 38.10 | 33.63 / 32.93 / 33.18 | 34.68 / 37.59 / 38.73 |
| specular | **34.24 / 45.33 / 47.58** | 30.40 / 40.64 / 43.61 | 29.69 / 39.91 / 41.65 | 29.73 / 41.41 / 42.67 |

So round 2's "REBLUR diffuse 5 dB below RELAX on the real scene" was mostly the default normalization; at its best
REBLUR passes RELAX on 6 of 8 standard captures, and **ours stays +2.0 dB (standard set) / +2.3 dB (real scene)
ahead on diffuse and ~4 dB on specular**. Rankings don't change. **SIGMA** (R2's black-box checks, one convention at a
time: penumbra input recomputed on the CPU, light size × 0.5…16, viewZ sign, stabilization settings, jitter units,
debug layers): on a frozen camera and scene its static penumbrae still boil at 0.22 against the reference's 0.005;
the harness builder reads it as a short-history design (its public settings default to ~5 stabilized frames), not a
harness bug, with medium confidence; a known-good SIGMA integration to compare against is the one thing missing.
Directional and translucent variants (P6, P7, R3 §3): ours `svgf-sh-auto` +3.3 / +4.2 dB over native's best SH readout
(`v1-bumpy` / `v1-bounce`; native keeps 0.14–0.34 of the bump detail energy, ours 0.44), `shadows-translucent`
+4.2 … +5.0 dB over SIGMA's better translucency mode with 0.5–0.6× its chroma error and 3–5× less static-penumbra
boil. **Cost at HEAD** (R3 §2, `9b20263`, locked 1200 / 7151 MHz, median of frames 1–7, 3 runs; "steady" = frames
4–7): `svgf` 5.33 ms **0.99×** REBLUR, `svgf-auto` 6.35 / steady 6.04 **1.14×**, with `youngNormalPower: 16` steady 6.35
**1.20×**; `shadows` (v2.2 + `'change'`) 1.15 **1.19×** SIGMA (the stabilization pass, +0.075 ms); AO + SO
`occlusion-svgf` 4.12 **1.23×**, `-svgf-auto` 4.59 **1.37×** REBLUR occlusion; `svgf-sh-auto` 1.68× REBLUR-SH (1.13× RELAX-SH);
`shadows-translucent` 1.54–1.61× SIGMA translucency. The recurrent configurations, the q21 shadows defaults and
`historyFixDense` (workgroup memory, occupancy) are re-timed in native round 4 (TASKS).

**Sponza and Bistro (v0.6, BS).** Six moving captures (orbit / pan / move per scene, 48 frames, 960×540, per-pose
converged references; a sun of angular radius 0.02 rad plus a local sphere light), replayed with the corner and the
standard captures at one pinned commit. **The rankings agree on every signal, in order**: diffuse and specular
`svgf-auto` > `svgf` > `recurrent` (specular > FFX), shadows ours > FFX by +3.3 … +4.6 dB, AO SVGF > recurrent (by
4–5 dB here, 1.8 corner, 1.0 test bed). These scenes are 7–9 dB harder on diffuse (heavy-tailed sun bounce, fine
façade detail). New there: **SVGF boils on heavy-tailed GI** (diffuse boil 1.7× / 2.3× the reference's own on Sponza /
Bistro, AO 1.9× / 2.7×, while the corner and the test bed stay under it; recurrent is calm but −0.6 … −1.1 dB diffuse);
**our static-penumbra boil is 8–23 % above FFX's under the wide sun penumbrae** (at +3.7 … +5.2 dB static-penumbra
PSNR; `rotationStep: 0` takes 6–14 % off it, item 17); and **a small moving local light (`bistro-move`)** made both
shadow denoisers lose to the raw 1-ray input (ours 22.69, FFX 19.65, raw 24.42), through the spatial filter, not lag
(SL §B): the q21 defaults score 22.98, `noiseCap` 24.73, `stepTest` +0.47. No default moved on this evidence alone.

**Motion, reflections and long holds (v0.6).** *Shadows* (SM, eight motion-separation captures with one mover each
and a frozen control): boil is the same frozen and moving except while the light moves (anti-lag restarts); the
"ripple" behind a moving hard occluder was trailing, removed by the q21 defaults and the `edgeBox` option; the
remaining blur is spatial and present before any history (the noise-sized kernel at clean steps, the terminator
kernel, the 1-px floor at contacts, where we are still below the raw input). *Reflections* (RM, an analytic oracle of
mirror images): the shipped A-SVGF keeps mirror reflections within 0.1–0.2 px of the oracle under camera motion (the
R-8 cap leaves ~1 frame of history), leaves 3–6 px trails where parallax is zero (a reflected object moving, a mirror
turning) and ~1 px drag on glossy mirrors; plain SVGF drags 24–28 px and duplicates; the recurrent filter's virtual
motion leads the oracle by 5.6 px with duplicate images (§5.6 v0.6). *Long holds* (DL, ≥ 378 frames, 2016 on the knot,
test bed, corner and Bistro): **no signal's image drifts**; Metal's truncating f16 stores leave a −0.2 … −0.7 %
brightness plateau on every rgba16float history (§3.8), shadows' g saturates −5 … −7 % in rarely occluded pixels
(invisible), recurrent's re-blurred ĥ plateaus +12 … +34 % high in contacts.

**Light changes, normal maps, boundaries and jitter (v0.7).** *Light changes* (T3, fixed camera and geometry, a light
that steps, changes hue at constant luminance, fades, jumps, or moves out of view): the shipped A-SVGF reacts to
brightness but is **blind to colour** (its gradient is luminance only, S2 §3.1), and with anti-lag on it runs α_min 0.1,
so an old tint lingers **longer than with `'off'`** (21 vs 10 frames diffuse, 17 vs 10 specular); recurrent 32 / 40
frames. Moderate brightness steps take 8 frames on diffuse (λ is relative), 4 on specular; constant-light pixels boil
+25 … 38 % during an event (λ leaks through the reconstruction); shadows switch at once. `antiLagChroma` fixes the tint
lag (21 → 8 / 17 → 4 frames, transition +3.8 / +3.3 dB) and is level everywhere else (item 20). *Normal-mapped detail*
(T5, 4096-spp references, held-out normal maps): the shipped plain A-SVGF keeps 47–66 % of the bump contrast under camera
motion and its bump region boils at 1.2–4.5× the reference's (diffuse; specular 1.5–3.6×): sparkle. The SH payload is
calm but keeps 62–73 % and loses to plain on held-out grooves (−1.4 dB orbit, −3.6 still); `shDetailNormalPower: 16`
beats plain under motion on every pattern (+1.0 … +4.6 dB) but adds still-view shimmer (item 21); recurrent washes bumps
out (6–32 %). *Boundaries* (T6, a reference-labelled ≤ 2 px band at silhouettes, creases and contacts): shipped defaults
score 2.2–7.9 dB below the whole frame there with signed bias ≤ 0.003, so nothing bleeds systematically; what is left is
noise and smoothing in a narrow band. Two test-bed wins (SVGF without its 3×3 fallback, a relaxed SVGF normal test) lose
on Bistro / Sponza; the recurrent filter's missing normal test let a moving object's contact keep the object's history
(3.9 % of the wrong-surface pixels), fixed by its new default (§3.2). *Jitter* (T8, Halton 8 on `thin` / `glossy`, holds
and a 0.29 px/frame pan, each against references at its own sample positions): with jitter-free motion no shipped
default shows an artefact (settled brightness within 0.07 %, edge fluctuation 0.87–1.03× the jittered reference's own,
no double edges); motion that includes the jitter delta (three's raw `velocity` under a jittered projection) makes
shadows boil +24 … 104 %, so the renderer contract now says motion must be jitter-free (§1.1).

**Against PLAN §8:**

Targets as decided 2026-10-25 (§12 items 3–4 and the shadows target):

| target | measured (v0.7) | status |
|---|---|---|
| **≤ 2× native on the same GPU** (binding) | locked clocks at HEAD (R3): diffuse + specular 0.99× (`svgf`) – 1.20× (`svgf-auto` with `youngNormalPower: 16`, steady) REBLUR, round 1: recurrent 1.02×, explicit mix 1.39×; shadows 1.19× SIGMA; AO + SO 1.23–1.37× REBLUR occlusion; SH diffuse 1.68× REBLUR-SH; translucent shadows 1.54–1.61×. Projected with RM26's M5 Pro deltas (round 4 measures): recurrent ≈ 1.07×, shadows with q23 ≈ 1.22×, A-SVGF with q26 ≈ 1.24× | **met** by every configuration measured and projected; recurrent with `historyFixDense` and the q21 shadows defaults re-timed in round 4 |
| diffuse + specular: 4 ms on the M5 Pro at 1080p, a guide ± 10 % | RM26 (f649a50, medians): A-SVGF default **4.40** (min 4.19), recurrent default **4.06**, SVGF `'off'` 3.86, A-SVGF `youngNormalPower: 0` 4.12; + q25 4.40, + q26 4.55; explicit mix 4.79 (10-25 bench) | **default exactly at the edge** of the guide (median = 4.40); recurrent and `'off'` within; q26 on top would sit 14 % over; the mix 20 % over |
| shadows ~0.75 ms (was ≤ 0.6) | RM26: shipped (q21) **0.62 `orbit` / 0.72 `thin`**; q23 0.64 / 0.74; q24 0.60 (M4 fastest runs 0.55–0.72) | met, also with q23 (v0.6's 0.77–0.78 for q23 came from other benches) |
| memory: ~140 B/px accepted for the SVGF default (was ≤ 100) | A-SVGF 140, SVGF 132, recurrent 104 (`'spatial'`; 105.5 with `'mips'`; 92 with half-res fast history, not built); shadows 48 | met; recurrent is the lean option |
| quality within ~0.5 dB of native | ours ahead of native NRD **at its best settings** on every comparable signal: diffuse +2.0 (std set) / +2.3 dB (real scene) over REBLUR A = 0.01, specular ~+4 dB, SH diffuse +3.3…4.2, translucent shadows +4.2…5.0 (R3) | met; SIGMA's opaque score reads as a design difference (R2, medium confidence); judge any close call against high-spp references (0.5 dB at 256 spp ≈ 1.5 dB on diffuse, E-1) |

**The central finding, plainly.** On our test bed SVGF / A-SVGF beats the recurrent filter on
every signal: diffuse (A-SVGF auto 39.12 vs recurrent 38.26 dB; recurrent loses all 7 paths to
A-SVGF auto, `glossy` by 0.01 dB, and 6 of 7 to plain SVGF), specular (35.04 vs 34.10; recurrent
wins only `glossy`, +0.17 dB) and occlusion (SVGF wins every path for both signals: AO +0.91,
SO +1.39 dB). Recurrent is the leaner option (105.5 vs 132–140 B/px for diffuse + specular, 57.5
vs 84 for AO) and flickers least on static views, but it is not faster for diffuse + specular
(3.99 vs 4.00–4.23 ms on the test-bed bench; 4.44 on the dev page). **v0.5:** against 4096-spp
references the gaps are 2–3× wider (E-1 / E-1b, 7 paths: recurrent vs A-SVGF `auto` diffuse −2.39 dB,
specular −1.81, AO −2.33; table above). The gap looks structural, not a tuning gap: about 20 knobs moved
recurrent specular and the occlusion mode by ≤ ±0.2 dB (M2-M3 §5, M5 §4), and SVGF's
variance-guided luminance weight keeps beating the recurrent blur's fixed tolerances. Two things
could still change the ranking: **native NRD on the test-bed captures** (pending; the only native
comparison so far is a synthetic plane) and **a real scene** (M6, in progress; every default was
tuned on the scene it is scored on). Shadows are the clear win: 5.9 dB pooled over FFX shadows at
the same cost. **Update (v0.4):** both have now been measured. The real scene (M6) keeps the
ranking, and native NRD at its default settings scores below all of our filters on our captures
(above); Dennis decided item 1 as recommended (SVGF default, recurrent opt-in), to be re-checked if a
fixed native integration or the new scenes change the picture. **Update (v0.6):** both re-checks came in and keep the
picture. Sponza and Bistro rank the filters exactly as the test bed (recurrent's AO gap grows to 4–5 dB), and native
NRD at its best settings stays 2 dB (diffuse) to 4 dB (specular) under `svgf-auto`. Against 4096-spp references on
all 7 paths, recurrent trails A-SVGF `auto` by 2.39 dB diffuse and 1.81 specular. The one place SVGF looks worse on
the new scenes is temporal: it boils above the reference on heavy-tailed GI (TASKS). **Update (v0.7):** the review
targets add no reason to revisit item 1. The recurrent filter is now 0.34 ms cheaper than the shipped A-SVGF on the
M5 Pro (4.06 vs 4.40 ms: the two defaults' flips moved them apart), but it is also the slowest to follow a colour change
(32 / 40 frames), washes normal-map bumps out, and its plain-normal-test variant gains real-scene PSNR only with extra
boil (item 22). A-SVGF's weak spots found by the targets (colour lag, bump sparkle, Bistro AO boil) have options or
open leads of their own (items 20–21, TASKS).

Sources: M1 §11–12, M2-M3 §2–4, M4 §10–12, M5 headline and §5, [REMEASURE-2026-10-25](results/REMEASURE-2026-10-25.md), E-1, T1; v0.6: E-1b, BS, SL, SM, RM, T1b, DL, UG, R2, R3; v0.7: T3, T5, T6, T8, RM26. Benches differ: "bench" = test-bed
solo bench (`orbit`, uncontended; REMEASURE: median over 9 runs of each run's 200-frame median,
M1: median of 100 frames); "dev page" = the package's synthetic scene (min of 400 frames); M4 and M5
report the fastest clock state. For SVGF they agree within a few % (joint 4.00 vs 4.02 ms); the
recurrent filter reads 11 % higher on the dev page (4.44 vs 3.99), so compare filters on one bench.

### 0.3 Decided (short; options and evidence in §12)

**Dennis decided every item as recommended on 2026-10-25** (decisions page q01–q17; TASKS
"Questions for Dennis" points here). Items 1–14 are closed (re-checks are noted); items 15–16 (added in
v0.5) were decided on 2026-10-26 with q18–q22 (below); items 17–22 (q23–q28) are open.

1. **Default filter per signal** (q01): SVGF for diffuse, specular and occlusion; recurrent is the
   opt-in, memory-lean filter; `DiffuseSpecularDenoiser({ filter: 'recurrent' })` = recurrent for
   both signals (the hybrid stays reachable explicitly). Re-check if a fixed native integration
   changes the ranking.
2. **SVGF `antiLag` default** (q02): `'auto'` (v2), occlusion included (an `'off'` occlusion default was reverted, §12 item 2).
3. **Cost target** (q03): ≤ 2× native on the same GPU is binding (met: 1.00–1.48×); 4 ms on the
   M5 Pro is a guide ± 10 %. v0.7 (RM26): the shipped A-SVGF default reads 4.40 ms, the top of that guide;
   recurrent 4.06.
4. **Memory** (q04): ~140 B/px accepted for the SVGF default; recurrent is the ≤ 100 B/px option.
5. **Shadows uniform snap** (q06): `'change'` by default, still a setting. Shadows cost target
   ~0.75 ms (q05).
6. **AO curve** (q07): keep the rational curve; choose the AO scale `a` after the real scenes and
   P3, whose data is now in [native/results/PHASE4-5.md](native/results/PHASE4-5.md).
7. **Scenes** (q08): the test bed plus the three.js real scene; Bistro / Sponza joined on 2026-10-26 (BS: every
   ranking agrees).
8. **API** (q11): as is (`remodulate` + caller factor, `dispatchBoth`, the occlusion API,
   `'gradient'` experimental, shadows standalone); the overloaded `antiLag` booleans / numbers are
   renamed (q10): recurrent `historyAntiLag`, shadows `antiLagGain`, old names deprecated aliases.
9. **Listing policy:** keep, by caution (decided earlier, RULES §2).
10. **M7 colour payload** (q12): YCoCg with chroma as L0 by default, `'sh-rgb'` opt-in.
11. **M7 resolve location** (q13): diffuse returns the SH, specular resolves in the last pass; both
    modes on both signals.
12. **M7 scope** (q14): SVGF only.
13. **M8 output** (q15): one rgba16float `(v̂·τ̂ rgb, v̂)`.
14. **M8 storage limit** (q16): the adapter's extra storage texture when offered, a packed history
    otherwise.

Also decided: the realtime example pages stay local (`deployed: false`, q09); the captures are kept
(q17).

**Decided 2026-10-26 (decisions page q18–q22):**

15. **SVGF `youngNormalPower: 16`** (q18 (a)): the default for the radiance payload since d168f7e, after the RTX
    locked-clock check (+0.31 ms, +5 %, R3; M5 Pro +0.28 ms, +6.8 %, RM26); `OcclusionDenoiser` keeps 0 (unmeasured
    there); both values documented. Registry: `svgf`, `svgf-diffuse`, `svgf-specular`, `svgf-plain*` pin 0 (they keep
    their meaning), `svgf-auto` follows the package default. v0.7: `payload: 'sh'` follows since ebdfea8 (below).
16. **Recurrent `historyFix: 'spatial'`** (q19 (a)): the default since 5ad7831, `'mips'` an option. Its cut-frame loss
    was fixed by `historyFixDense: 4` + `historyFixDenseCap: 'mip'`, defaults since bc30575 (rule 9 passed; applied under
    Dennis's standing "go with the recommendation" for config defaults, as the follow-up q19 asked for).
- **Rule 9's boil clause** (q20 (a)): a boil increase counts only if the result ends above both the clean (4096-spp)
  reference's own boil and the shipped default's boil in that region; flicker unchanged; prefer motion-compensated
  boil on orbit / moving-occluder sequences (§13).
- **Shadows `backfacePass: true` + `snapHardPx: 2`** (q21 (a), cc8f1e7; item 5's follow-up). **`noiseCap`** stays an
  option (q22 (b)); a variant without its boil stays with the shadows owner.

**Applied 2026-10-26 night (config level, every rule-9 clause that can run passed; Dennis's standing "go with the
recommendation"; reported here):**

- **Recurrent `normalThreshold: 0.95` + `normalTest: 'relative'` + `virtualHitTest: true`** (f649a50; T6 §6–7): the
  per-tap normal test removes the floor-contact ghost behind a moving object, the hit test the clean-mirror
  duplicates. `OcclusionDenoiser`'s recurrent mode keeps 0 / `'center'` / false (unmeasured there). Byte check on
  `std540-object`: the new default equals the explicit options.
- **SVGF `payload: 'sh'`: `youngNormalPower: 16` and `shSharpen: 1`** (ebdfea8; T5 §5): neutral on normal maps and
  the plain flip's young-pixel gain elsewhere (+0.26 ms, +8 %), and +0.06 … +0.08 bump contrast for free. Registry
  `svgf-sh` pins the old values (`'off'`, 0, 0.75); `svgf-sh-auto` follows the package. Byte check on `v1-bumpy`.

**Decided 2026-10-27 (Dennis, decisions page; applied d2f3a0f (shadows) / bfd20b2 (SVGF, recurrent), docs in the commit after bfd20b2; folding into this
section pending):** 17 (a), 18 (a) with `horizonSnap`, 19 (a), 20 (a), 21 and 22 no default change (decisions page (b)); also q29 (a) shadows `floorE: 0.05`,
q30 (b) `lightMotion` stays an option, q31 (a) SVGF `normalTest: 'soft'` (§12 note).
**Open (v0.7, §12 items 17–22 = decisions page q23–q28):** 17. shadows `stepTest` + `edgeBox` + `rotationStep: 0` as
defaults (q23; passes rule 9, changes the look; +0.02 ms). 18. shadows `terminatorAnalytic` (q24; +1.47 dB at 1080p,
fails the boil clause on one region of one capture, trusts the renderer's horizon rule and light direction).
19. `f16Rounding: 'nearest'` for the SVGF and recurrent pipelines, shadows staying `'store'` (q25; passes rule 9,
outputs 0.2–0.5 % brighter on Metal; free on the M5 Pro). 20. SVGF `antiLagChroma: true` (q26; passes rule 9 with one
by-construction exception; fixes the tint lag after a colour change; +0.15 ms joint, which puts the default at 4.55).
21. `shDetailNormalPower: 16` for `payload: 'sh'` (q27; crisper bumps, fails the still-view flicker / boil clauses).
22. the recurrent filter with a plain per-tap normal test (q28; +0.3 … +0.4 dB on the real scenes, fails the boil
clause on two captures).

### 0.4 Review-target coverage (v0.7)

The review targets of [sources/nrd-review-targets.md](sources/nrd-review-targets.md) (observable quality targets, no
technique prescribed) and target D (distance information over long histories, Dennis 2026-10-26). Each was reproduced
on the shipped defaults before any option was built, and every option went through rule 9.

| target | results doc | reproduced on the shipped defaults | defaults moved | open (decision / lead) |
|---|---|---|---|---|
| 1. newly visible regions, camera cuts | [T1](results/T1-recovery.md), [T1b](results/T1b-spatial-repair.md) | SVGF diffuse blotchy on curved surfaces for ~5 frames after a cut; recurrent 1.5–2 dB under SVGF on young pixels, its spatial fix lost the cut frame | SVGF `youngNormalPower: 16` (q18), recurrent `historyFix: 'spatial'` (q19) + `historyFixDense: 4` | none for Dennis; recurrent still ~2 dB under A-SVGF 16 frames after a wide reveal (settled level) |
| 2. moving reflections, glossy detail | [RM](results/REFLECTION-MOTION.md), [T6 §7](results/T6-boundaries.md) | A-SVGF within 0.1–0.2 px of an oracle under camera motion, 3–6 px trails at zero parallax; recurrent virtual motion: duplicates and a leading far image | recurrent `virtualHitTest: true` (config, f649a50) | SVGF `reflectionHitTest` / `'dual'` fail rule 9 (options); recurrent far image still 5.3 px ahead (virtual distance, TASKS); native P8 |
| 3. light changes on stationary geometry | [T3](results/T3-light-changes.md) | A-SVGF blind to colour (tint lingers 21 / 17 frames, longer than `'off'`); λ leaks into constant-light pixels (+25 … 38 % boil); recurrent 32 / 40 frames | none | **q26** `antiLagChroma` (item 20); leads: λ confinement, motion-gated `antiLagGain`, recurrent chroma detector |
| 4. stable soft and coloured shadows | [SM](results/SHADOWS-MOTION.md), [SL](results/SHADOWS-LOOK.md), M8 / R3 (colour) | boil is the same frozen and moving (kernel rotation, anti-lag restarts); the hard-occluder "ripple" was trailing; blur is spatial; static-penumbra boil 8–23 % above FFX under wide sun penumbrae | shadows `snapHardPx: 2` + `backfacePass` (q21) | **q23** (item 17), **q24** (item 18); contacts under hard lights, recovery after a light stops, slow g learning (TASKS). Coloured shadows: M8's tint and P7's +4.2 … 5.0 dB over native stand; not re-measured for stability |
| 5. normal-mapped diffuse and specular detail | [T5](results/T5-normal-detail.md) | plain A-SVGF sparkles (bump boil 1.2–4.5× the reference's) and keeps 47–66 % of the contrast under motion; SH calm but flat, loses on held-out grooves; recurrent washes bumps out | SH `shSharpen: 1` + `youngNormalPower: 16` (config, ebdfea8) | **q27** `shDetailNormalPower: 16` (item 21); leads: plain specular sparkle, recurrent bump wash, SH anti-lag directional blind spot |
| 6. silhouettes, thin objects, boundaries | [T6](results/T6-boundaries.md) | boundary band 2.2–7.9 dB below the frame, bias ≤ 0.003 (no bleeding); recurrent / shadows kept a moving object's history at its contact (3.7–3.9 % of wrong-surface pixels) | recurrent `normalThreshold: 0.95` + `normalTest: 'relative'` (config, f649a50) | **q28** recurrent plain normal test (item 22); Bistro AO / diffuse boil from SVGF's normal-test resets (TASKS) |
| 7. convergence without loss of brightness or detail | [DL](results/DISTANCE-LONG.md) | no drift over ≥ 378-frame holds; Metal's truncating f16 stores leave a −0.2 … −0.7 % brightness plateau; Bistro shadows settle better after a walk than from a reset (slow g learning) | none | **q25** `f16Rounding: 'nearest'` (item 19); RTX long-hold repeat (round 4) |
| 8. camera jitter, sub-pixel motion | [T8](results/T8-jitter.md) | no artefact with jitter-free motion (brightness within 0.07 %, fluctuation 0.87–1.03× the jittered reference's); motion carrying the jitter delta makes shadows boil +24 … 104 % | none (docs: the renderer guide requires jitter-free motion; C-1 / C-6 corrected) | none |
| D. distance information over long histories | [DL](results/DISTANCE-LONG.md), [RM](results/REFLECTION-MOTION.md) (item c) | no image drifts; shadows' g decays 5–7 % in rarely occluded pixels (invisible); recurrent's re-blurred ĥ plateaus +12 … 34 % in contacts; SVGF specular's lack of hit distance is harmless on mirrors under camera motion | none | q25 (item 19); recurrent unblurred ĥ (TASKS, low priority) |

---

## 1. Conventions and inputs

### 1.1 Spaces (from [CAPTURE-FORMAT.md](CAPTURE-FORMAT.md) and `temporal.ts`)

| quantity | convention |
|---|---|
| world / view | three.js: right-handed, +y up, camera looks down −z; **viewZ < 0 in front** |
| linear depth (ours) | `d = −viewZ > 0`. All shader math uses `d`. Sky: `viewZ = −far` or `depth` = far plane value → pixel is **sky**: skipped by every pass, output 0 |
| pixel / uv | pixel `p = (px, py)`, x right, y down, row 0 top; `uv = (p + 0.5)/size` |
| NDC | `ndc = (2·uv.x − 1, 1 − 2·uv.y)`, +y up |
| jitter `j` | pixels, x right / y down; the renderer's sample position is `uv_s = (p + 0.5 + j)/size` (CAPTURE-FORMAT). **v0.7: informational for these filters**: `FrameCamera.jitter` is accepted and never read (C-1) |
| motion `m` | NDC delta of the surface point, **current − previous, both through the unjittered projection** (no jitter delta; three's `velocity` with `setProjectionMatrix(unjittered)`). The filters use `uv_prev = uv + (−0.5·m.x, +0.5·m.y)` from the pixel centre (C-6) |
| motion z `mz` (optional) | `viewZprev − viewZ` (both negative in front) → `d_prev = d − mz` |
| roughness | perceptual `r`; GGX `α = r²` |
| matrices | column-major (three `Matrix4.elements`); projection `P` **unjittered** |

**C-1 Position reconstruction.** View-space position of pixel `p` with depth `d`, using the
**pixel-centre** NDC `ndc = ndc(uv)`, `uv = (p + 0.5)/size`, and the unjittered `P`; the jitter is ignored:

```
perspective (P[15] == 0):  Xv = ( d·(ndc.x + P[8]) / P[0],  d·(ndc.y + P[9]) / P[5],  −d )
orthographic (P[15] == 1): Xv = ( (ndc.x − P[12]) / P[0],  (ndc.y − P[13]) / P[5],  −d )
```

**v0.7 correction (T8 §2; TASKS "SPEC C-1 / C-6 vs code").** v0–v0.6 wrote C-1 and C-6 with the jittered sample
position `uv_s = (p + 0.5 + j)/size`. No filter was built that way: SVGF and the shared core (`common.ts`
`reproject`, `uvOf(p)`), the recurrent passes ("pixel centre; jitter ignored") and shadows all reconstruct and
reproject at the pixel centre and never read `FrameCamera.jitter`. The text now says what the code does, because that
is what T8 measured as correct: each pixel's history accumulates the samples of every jitter phase that landed in it
(the pixel-area average a TAA resolve also integrates), while this frame's input and guides keep their own sample
position. With Halton 8 jitter and jitter-free motion, every shipped default keeps settled brightness within 0.07 %,
fluctuates at silhouettes 0.87–1.03× as much as the jittered reference itself, shows no double edges and nothing
motion-specific on a 0.29 px/frame pan; glossy specular comes out ~5 % softer against the pixel-area reference, the
1-px footprint that averaging across phases implies. Compensating the jitter (resampling the history at sub-pixel
offsets) was measured as a loss on the FFX denoisers (2026-10-15, `exp/jitter-study`: it blurs), and loosening the
history tests moved the jittered outputs by ≤ 0.3 dB (the plane test already accepts sub-pixel flips), so nothing is
built. **Renderer contract:** motion must be jitter-free (table above); three's raw `velocity` under a jittered
projection adds the jitter delta, which T8 measured as shadows boil +24 … 104 % and glossy specular 10 % softer
(`docs/site/guides/realtime-denoisers.mdx` now says so).

Camera-relative world position `X = Rc · Xv`, with `Rc` the upper 3×3 of `inverse(view)`
(world-space offsets from the camera; world `X_w = X + camPos`). Host code computes
`Rc`, `Rc_prev`, `camPos`, `camPos_prev`, `Δcam = camPos − camPos_prev`, and
`R_prev` = upper 3×3 of `prevView` once per frame. The view distance is `‖X‖`.

**C-2 Depth source.** `guides.viewZ` when given (exact). Otherwise linearize `guides.depth`
with `P` (handles `reversedDepth`). Device depth and viewZ are both in the capture; the
replay passes `viewZ`.

**C-3 Previous depth.** With `guides.motionZ`: `d_prev = d − mz`. Without it (static-world
assumption, exact for camera-only motion): `d_prev = −(prevView · (X_w, 1)).z`. Objects
that move in depth without `motionZ` may fail the disocclusion test and lose history
(documented limitation, no artifact).

### 1.2 Inputs per frame

| input | where | used by |
|---|---|---|
| `guides.depth` / `guides.viewZ`, `guides.normal` (world, unit), `guides.motion`, `guides.motionZ?` | `FrameGuides` | all |
| `guides.roughness` | `FrameGuides` | specular; diffuse treats r = 1 |
| `guides.albedo`, demodulation factor | `FrameGuides.albedo`; per-signal `inputs.demodulation` texture | only for remodulated output (`remodulate: true`) |
| radiance (rgb), `hitDistance` | `DiffuseInputs`, `SpecularInputs` (`DiffuseSpecularInputs` for both) | diffuse / specular |
| `visibility`, `hitDistance` (occluder distance), light | `ShadowInputs` (+ `light`, built) | shadows |
| camera | `FrameCamera` (current + previous view, unjittered projection, jitter, near/far, position) | all |
| reset | `resetHistory()` or capture `frame.reset` | all |

**v0.1: API as built** (v0 proposed `FrameGuides.f0?`, `inputDemodulated` and
`output: 'demodulated' | 'remodulated'`):
- Inputs are always demodulated (captures are). No in-denoiser demodulation, so no `f0`.
- `remodulate: boolean` (default `false`). When true, the last pass multiplies by
  `inputs.demodulation` (the factor the caller divided by; diffuse falls back to
  `guides.albedo`). The caller owns E(f0, r, NoV), so the denoiser needs no specular term.
  `remodulate: true` without a factor texture is an explicit error. (TASKS, svgf deviation 7.)
- `ShadowInputs.light?: ShadowLight` (`{ type: 'sphere', position, radius } | { type:
  'directional', direction, angularRadius }`, the capture's `lights` fields), additive in
  `denoiser-core` (faade1e).
- Diffuse + specular: `DiffuseSpecularDenoiser.dispatchBoth()` returns `{ diffuse, specular }`;
  `dispatch()` returns diffuse so the class still conforms to `TemporalDenoiser`.
- `FrameGuides.viewZ?` and `FrameGuides.motionZ?` (2.5D) are additive too.

**C-4 Hit distance input.** World units, primary segment excluded. `0` means **miss**
(ray escaped) and is treated as `h = ∞`. The capture format also uses 0 for "lobe not
sampled"; v0 assumes every pixel traces both lobes (our test bed does), so 0 is always a
miss. If probabilistic lobe selection is ever used, "not sampled" needs its own value
(proposed: negative), and the pre-blur fills those pixels from neighbours.
**v0.1:** diffuse `hitDistance` is optional in `recurrent`. Without it ĥ = 1 everywhere, so
the contact clamp (D1b, R-5) and the AO output are off. `svgf` ignores hit distance (**v0.6:** except for specular
with the `reflectionHitTest` / `reflectionReprojection` options, §4.7, which read it raw, 0 = miss).

### 1.3 Internal guide texture `G` (both families)

**C-5.** A `prepare` pass packs the current guides once into `G` (`rg32uint`, 8 B/px), the
same layout every later pass reads (one load per tap instead of three textures in caller
formats). `G_prev` is last frame's `G` (ping-pong, 2 × 8 B).

```
G.x = bitcast<u32>(d)            // f32 linear depth; 0 = sky
G.y = oct normal (2 × 12 bits, signed octahedral) | roughness (8 bits, unorm of perceptual r)
```

Octahedral encoding: Cigolle et al., "A Survey of Efficient Representations for Independent
Unit Vectors", JCGT 3(2), 2014. 12 bits per component is well under 0.1° error.

**v0.1:** the prepass also writes a **depth-slope** texture (`r32uint`, 2 × f16, current
frame only, 4 B/px): per axis, the one-sided depth difference with the smaller magnitude.
SVGF's depth weight (S-3) reads it at the centre instead of 4 neighbour loads per pass. A
pipeline with no SVGF signal skips it: prepass 0.18 → 0.10 ms (commit 25c80aa). Shadows
pack their own `G` pair inside their temporal pass (§7) instead of sharing this prepass.
**v0.2:** shadows have no roughness, so their `G` carries the accumulated noise estimate E in
the 8-bit roughness slot (§7.5); its previous value comes with the reprojection taps.

---

## 2. Front end (signal preparation)

Runs per tap wherever a pass reads a raw input (pre-blur in `recurrent`, temporal
accumulation in `svgf`), so it costs no dispatch.

**F-1 Sanitize.** Non-finite → 0. Negative → 0. Clamp each channel to `maxRadiance`
(default 1e4 in demodulated units, leaving fp16 headroom for sums). Tune: [1e3, 6e4]. This is a safety
clamp, not the firefly filter (D9).

**F-2 Demodulation** (only when `inputDemodulated = false`; captures arrive demodulated).
**v0.1: not built.** Inputs must arrive demodulated and remodulation multiplies by the
caller's factor texture (§1.2). The definitions below stay as the reference for what a
caller should divide by:

- Diffuse: `c_d = L_d / max(ρ, 1e-3)` per channel (SVGF §3 "Reconstruction"; floor from
  Zimmer 2015 §3).
- Specular: `c_s = L_s / max(E, 1e-3)` per channel, with `E(f0, r, NdotV)` = the split-sum
  term (Karis 2013 Eq. 7–8) in Karis 2014's analytic mobile approximation, f90 = 1, exactly
  as written in CAPTURE-FORMAT §"Specular demodulation term" (`NdotV = clamp(n·v, 1e-4, 1)`,
  `v = normalize(−X)`). Chosen because it is public, LUT-free (one less texture and
  binding) and is the term our captures already use.
- Remodulation (when `output = 'remodulated'`) multiplies by the same `ρ` / `E`, fused into
  the last pass.

**F-3 Hit-distance normalization (D5a).** Our curve. The stored, filtered quantity is

```
ĥ = h / (h + h_scale(d)),      h_scale(d) = a + b·d,      miss (h = ∞) → ĥ = 1
h = h_scale(d) · ĥ / (1 − ĥ)   (inverse, ĥ clamped to ≤ 0.999)
```

with `a = hitDistanceScale` (default **1.0** world unit; tune: [0.25, 5]) and
`b = hitDistanceViewScale` (default **0.05**; tune: [0, 0.2]). Rationale:

- Rational instead of `saturate(h/h_max)` (GTC20 s.9): it never clips, so far reflection
  distances survive for virtual motion (mirrors need them), fp16 resolves ratios up to
  ~2000·h_scale, and `ĥ` stays in [0,1] for linear filtering.
- `ĥ` doubles as occlusion: its denoised mean is an AO/SO value with a `1/(1 + h/h_scale)`
  distance falloff (GTC20 s.9 "normalized hit distance = AO/SO"; the falloff shape is ours).
  At `h = h_scale`, `ĥ = 0.5`.
- `b·d` keeps the scale proportional to the screen footprint at distance (a 1-unit scale
  is meaningless 200 units away). Roughness does not enter (the rational curve removes the
  precision reason NRD-style curves would need it for).
- Same curve for diffuse and specular, so one `h_scale` per pixel.

Denormalizing a **filtered** `ĥ` gives a hit distance biased toward near hits (a harmonic
-like mean). That is the conservative direction for radius and contact hardening.

**F-4 Firefly handling.** Three layers, none of which removes energy in the main path
(RTG2 §49.5.1: redistribute, don't suppress):
1. F-1 safety clamp.
2. Pre-blur redistributes outliers over its kernel (recurrent) / à-trous does (svgf).
3. Rank-based anti-firefly on the accumulated signal in the history-fix pass (D9).

---

## 3. Shared temporal core

Used by both families. One WGSL module (`temporal-core.wgsl`) with these functions.

### 3.1 Reprojection (C-6)

Per pixel with `d > 0`:
1. `uv_prev = uv + (−0.5·m.x, +0.5·m.y)` from the pixel centre `uv` (v0.7: jitter ignored, C-1); `d_prev` from C-3.
2. `Xp = Xv_prev(uv_prev, d_prev)` with `prevProjection` (C-1 formulas): the current surface
   point in **previous view space**. All disocclusion math happens in this one frame
   (resolves D6b: no mixing of camera-relative frames).
3. Normal in previous view space: `np = R_prev · n`.
4. Off-screen (`uv_prev` outside [0,1]²) → every tap invalid.

### 3.2 Per-tap plane-distance test (C-7, D6)

For a previous-frame texel `t` (decoded from `G_prev`: `d_t`, `n_t`):

```
P_t   = Xv_prev(uv(t), d_t)                      // texel centre, prevProjection
n̄     = normalize(np + R_prev · n_t)             // pairwise-averaged normal (RTG2 p.831 prose)
δ_t   = |dot(P_t − Xp, n̄)| / ‖Xp‖
valid = inside(t) ∧ d_t > 0 ∧ dot(n, n_t) > 0 ∧ δ_t < τ ∧ [svgf; recurrent since v0.7: dot(n, n_t) > cosN]
```

- `τ = disocclusionThreshold`, default **0.01** (1 %), tune: [0.005, 0.015] (RTG2 p.831
  "around 0.5–1.5 %").
- `dot(n, n_t) > 0` rejects backfacing taps (RTG2 p.832).
- Plane distance (not a depth ratio) keeps grazing surfaces valid: neighbours on a tilted
  plane lie on the plane (RTG2 §49.6; Metro s.59).
- Previous texels are reconstructed at their **centres**, like the current pixel (C-1 v0.7). The
  sub-pixel error is far below τ at any normal angle the plane test accepts. **v0.7 (T8 §5):** checked
  with Halton 8 jitter: accepting every tap (`planeDistance: 1`, `normalThreshold: 0`) moved the
  outputs at silhouettes by ≤ 0.3 dB, so there are no false rejections to revisit.
- `svgf` adds the paper's normal test, `cosN = 0.95` (A-SVGF code `TemporalAccumulation.frag`),
  tune: [0.8, 0.98]. `recurrent` didn't (RTG2 uses plane distance + backfacing only); **v0.7: it does,
  `normalThreshold: 0.95` with `normalTest: 'relative'`, by default since f649a50** (below); shadows
  keep plane + backface (an option, §7.4).

**v0.6: the tests against exact ground truth** (UG; test bed re-traced at t − 1, Bistro / Sponza by BVH ray casts). A
pixel is "wrong-surface" when it was hidden at t − 1 and no texel of the same object lies in the 3×3 around its true
reprojection. At 1080p our tests miss **0.00 %** of those (SVGF) and **0.12–0.13 %** (recurrent, shadows: plane test
only), with 99.3–99.9 % precision. Three findings, all open in TASKS: (1) the missing normal test costs recurrent /
shadows 3.7–3.9 % of the revealed pixels at a moving object's contact on `object`; (2) on dense real geometry SVGF's
normal test rejects the same surface (reset precision 39.7 % pooled on Bistro / Sponza vs 88.6 % for the plane test
alone): needless resets; (3) SVGF's 3×3 fallback (S-1 v0.1) keeps history up to 1.5 px away and is the whole of its
interior misses (16.5 ‰ vs 0.1 ‰ without it); switching it off gains +0.07 … +0.34 dB on the disoccluded region of
every path, `thin` included (an option to build and A/B). **Not adopted: an external disocclusion guide.**
`@pmndrs/upscaler`'s graded mask (MIT) misses 14 % (1080p) / 21 % (960×540) / 41 % (`thin`) of wrong-surface pixels:
it is computed from dilated depth and motion, which shifts it one pixel onto the occluder; its precision is 84–92 %,
and with no `motion_z` it fires on objects moving in depth (124 k false resets on `sponza-move`). Real scenes: ours
69.6 / 88.6 % recall / precision, the mask 61.3 / 38.6 %. A shared mask would not remove our per-tap tests either
(they weight the custom bilinear, C-8), so the optional `guides.disocclusion` input was not built.

**v0.7: the three findings answered** (T6 §3–6; options a7ef4a8, every default byte-identical; scored on the test bed
at 1080p, 4096-spp references and the 9 real captures, now with a reference-labelled **boundary** region: receivers
within 2 px of a silhouette, crease or contact of the exact G-buffer, §13).

| option (filters) | what | measured | outcome |
|---|---|---|---|
| `normalThreshold` (recurrent, shadows; SVGF had it) + **`normalTest: 'relative'`** (SVGF, recurrent, shadows; our design) | the per-tap normal test; `'relative'` relaxes its threshold to min(cosN, lowest normal cosine between the pixel and its 3×3 same-surface neighbours − 0.02), floored at the backface test. "Same surface" = screen-space depth continuity, so no normal enters it; computed only where a tap failed the full threshold, byte-identical to testing everywhere (320 files) | recurrent at a moving object's contact: wrong-surface misses 3.92 % → 0.34 % (`object`); test bed diffuse / specular +0.007 / +0.010 dB, boundary-young +0.18 … +0.20, 4096 spp +0.014 / +0.015, real +0.007 / +0.033, boil −0.8 … +0.6 %, cost +0.9 % | **recurrent default since f649a50** (with cosN 0.95; config level). Shadows: passes (+0.004 / +0.010 dB) at +5.8 % cost, too small to propose (§7.4) |
| plain `normalThreshold` 0.8 / 0.95 (recurrent, shadows) | the full test without `'relative'` | recurrent real captures +0.29 … +0.44 dB, FLIP −1.6 … −2.8 % (its spatial repair rebuilds reset pixels from same-normal neighbours), but the extra resets boil like young pixels above the reference on `bistro-orbit` / `bistro-pan` (diffuse) and `sponza-orbit` (specular); shadows lose on the test bed (`orbit` −0.25 dB) | **item 22 (q28)** for recurrent; not for shadows |
| SVGF `normalTest: 'relative'` / lower `normalThreshold` | relax SVGF's cos 0.95 on dense real geometry | reset precision on Bistro / Sponza 39.7 % → 86.5 %, Bistro boil −30 … −38 %, but real AO −1.01 dB (`bistro-orbit` −1.59), specular −0.35 (−1.13), FLIP +4 … +8 %: the rejected history was shaded at another normal | **fails rule 9**; cos 0.95 stays. The "needless" resets are not needless for normal-dependent signals |
| SVGF `historyFallback: '3x3' \| 'off' \| 'strict'` | S-1's 3×3 fallback (S1 §4.1), none (A-SVGF code), or none plus a restart below half the bilinear weight (ours) | `'off'`: interior misses 16.5 ‰ → 0.04 ‰, test bed disoccluded +0.14 / +0.18 / +0.51 / +0.29 dB (diffuse / specular / AO / SO), AO at 4096 spp +0.16 (disoccluded +1.66); real scenes diffuse −0.09, AO −0.10, AO boil +6 … +9 % above both floors on four Bistro / Sponza captures (there the fallback rescues pixels whose 2×2 taps failed the normal test). `'strict'`: real diffuse −0.35 dB, boil +17 % | **fails rule 9**; `'3x3'` stays (§4.2) |

Found on the way: shipped A-SVGF AO boils at 2.6× the reference's level on `bistro-orbit` (diffuse 2.1×) because of those
normal-test resets; candidates that keep the normal discrimination (a history weight from normal agreement instead of
a hard reset; the geometric normal as the test's input) are open in TASKS. The boundary band itself (shipped defaults,
1080p): 2.2–7.9 dB below the whole frame (shadows 29.97 vs 37.87, specular 31.06 vs 34.99) with signed bias ≤ 0.003
for every filter: no systematic bleeding, only noise and smoothing in a narrow band.

### 3.3 History fetch (C-8)

Bilinear footprint: `f = uv_prev·size − 0.5`, `t0 = floor(f)`, `w = f − t0`; taps
`t0 + {(0,0),(1,0),(0,1),(1,1)}` with bilinear weights `b_i`.

- **Custom-weighted bilinear** (GTC20 s.27–30, RTG2 p.832): `H = Σ b_i v_i H_i / Σ b_i v_i`,
  `v_i ∈ {0,1}` from C-7. History exists if **any** `v_i = 1` (RTG2 §49.7). Guard: use
  `max(b_i, 1e-3)` so a valid tap with a tiny bilinear weight still counts.
- **Catmull-Rom** (RTG2 §49.7) when **all 16** texels of the 4×4 footprint (`t0 − 1 … t0 + 2`)
  are valid (D6c: we run the plane test on all 16; their `G_prev` values come from 16
  `textureLoad`s or 8 `textureGather`s, 2 components each). Evaluate with the 9-tap
  bilinear decomposition (Sigg & Hadwiger, *GPU Gems 2* ch. 20) on a linear sampler (history
  textures are `rgba16float`, filterable). Then clamp per channel to [min, max] of the 4
  inner texels and to ≥ 0 (no ringing, no negatives; our addition).
- Per-signal option `catmullRom`: `recurrent` **on** (RTG2), `svgf` **off** (paper uses
  bilinear; its history is already the smooth à-trous output).
- Scalar per-pixel history (A, moments) always uses the custom-weighted bilinear.

**v0.1 (all three filters): Catmull-Rom is gated on the 4 inner taps, not 16.** When all 4
taps of the bilinear footprint pass C-7, evaluate the 5-fetch Catmull-Rom (bilinear taps,
Jimenez 2016) and clamp it per channel to the 4 taps' [min, max]. The clamp removes the
ringing an invalid outer ring could cause, so the 16 plane tests buy nothing measurable for
their cost. Measured use of the option: `svgf` off (`historyFilter: 'catmull-rom'`: +0.03 …
+0.07 dB, slightly more flicker); `recurrent` on, in temporal and stabilization; shadows on
(+0.65 dB on `orbit`, M4 §3: repeated bilinear resampling blurs sharp penumbrae). Recurrent
specular's virtual history stays bilinear (Catmull-Rom +0.04 dB for 0.13 ms, commit 25c80aa).
Sources: TASKS (svgf 3, recurrent 8), M4 §7.2.
**v0.2:** recurrent stabilization uses Catmull-Rom for specular only; diffuse and the occlusion
kinds read their stabilization history bilinearly (identical PSNR, −0.08 ms; §5.11). The
occlusion kinds' r32float histories are unfilterable, so their temporal Catmull-Rom takes 16
`textureLoad`s (§8.2). The recurrent filter also uses a cheaper C-6/C-7 (current normal only,
no pairwise average; §5.1 v0.2).

### 3.4 History length A (C-9, D14)

`A` = frames accumulated in the output **minus one** (0 = current frame only).

```
A_hist = valid ? min(A_prev_reprojected, A_cap) : −1
A      = A_hist + 1                     // 0 after a disocclusion
out    = lerp(H, C, 1/(1 + A))          // RTG2 Eq. 49.1; exact running mean (GTC20 s.26)
```

- `A_cap = maxAccumulatedFrames`, default **31** (so `1/(1+A)` ≥ 1/32), tune: [15, 63]
  (RTG2 Fig. 49-3: up to 64; GTC20: up to 32).
- Fractional A is allowed (anti-lag reduces it, A-SVGF sets `A = 1/α − 1`).
- Storage: `recurrent` packs A into the `data` texture (§5.12); `svgf` stores it in the
  history colour's alpha (A-SVGF code layout). fp16 represents every integer ≤ 2048 exactly.
- A ↔ α conversions in f32; `α = 1/(1 + max(A, 0))`.

### 3.5 Anti-lag without renderer help (C-10, D11) — our design

Lighting changes that motion vectors don't see (moving lights, moving shadows, toggles).
A-SVGF's gradients need the renderer's cooperation (§4.6); this one doesn't. It is the
"clamp toward a faster history" idea (RTG2 p.830; RTG2 p.824 for ReLAX) made concrete:

- A **fast history** per signal, accumulated in the same reprojection step with a short cap
  `A_fast` (default **3** → α ≥ 1/4; tune: [2, 7]). To fit the storage budget it keeps
  **luminance and ĥ only** (4 scalars for diffuse + specular, one `rgba16float`):
  `F = (lum_d, ĥ_d, lum_s, ĥ_s)`.
- In the history-fix pass (after accumulation), per signal, with `L_s` = luminance of the
  slow (accumulated) value, and `μ_f`, `σ_f` = mean and std of fast luminance over the 3×3
  neighbourhood (geometry-valid neighbours only, same plane test as the blur's w_geom):

```
lo = μ_f − γ·σ_f,  hi = μ_f + γ·σ_f                  γ = antiLagSigma, default 2.0, tune [1, 3]
L_c  = clamp(L_s, lo, hi)
C_s ← C_s · (L_c / max(L_s, 1e-6))                     // luminance clamp, keeps chroma
e    = |L_s − L_c| / (max(L_s, L_c) + ε_L)             // relative excess, ε_L = 1e-3
c_I  = saturate(1 − e / e_max)                         e_max = 0.5, tune [0.2, 1]
```

  The same for `ĥ` (no relative division, ĥ is already in [0,1]):
  `e_h = |ĥ_s − clamp(ĥ_s, μ_h ± γ·σ_h)|`, `c_H = saturate(1 − e_h / 0.2)` (tune [0.1, 0.4]).
- **Combine (D11d):** `c = min(c_I, c_H)` (the more alarmed detector wins).
  **Reduce A:** `A ← lerp(min(A, A_fast), A, c)`. Accumulation continues from the reduced A
  next frame (RTG2 §49.11 behaviour).
- Only where `A > A_fast` (below that, slow ≈ fast).
- Applies to both signals in `recurrent`. In `svgf` the A-SVGF gradient path is the anti-lag
  (S-7); this core anti-lag is an option there (`antiLag: 'fast'`), default off for M1.

**v0.1: what was built and why (recurrent; TASKS recurrent 1, 2, 9).**

- **Window = standard error, γ = 1** (v0: γ = 2 spreads). `lo/hi = μ_f ∓ γ·σ_f/√N`, with N =
  the number of geometry-valid pixels in the 3×3 (centre included), for luminance and ĥ.
  Why: a window of γσ around the fast EMA can only move the slow value as fast as the fast
  EMA moves, minus a γσ offset. The standard error of the 3×3 mean is the noise of μ_f
  itself. Test bed +0.37 dB mean; dev-page light switch 29.0 → 34.3 dB 12 frames after.
  `antiLagStandardError: false` restores v0.
- **C-10b current-frame detector** (new, in R2 temporal, before accumulation). The 3×3 mean
  μ of this frame's **pre-blurred** luminance and ĥ (geometry-valid pixels, N ≥ 4) is
  compared with the reprojected history `H` in standard errors `se` of that mean:

  ```
  r_I = |μ_l − lum(H)| / (3·se_l + 0.02·max(lum(H), μ_l) + 1e-4)
  r_H = |μ_h − H.ĥ|    / (3·se_h + 0.05)
  A   ← lerp(min(A, A_fast), A, saturate(2 − max(r_I, r_H)))
  ```

  It fires on the first frame of a change, where the fast history (C-10) still lags by its
  own EMA. Dev-page light switch +2–3 dB over C-10 alone; test bed ±0.03 dB (no cost on
  static content). The floor is `A_fast`, not 0: shortening to 0 cost 1.4–1.8 dB on static
  scenes (blur bleeding at A = 0). Options `antiLagCurrentSigma` (3, 0 = off),
  `antiLagCurrentHitTolerance` (0.05).
- **Neighbourhood validity** in C-10, C-10b, the anti-firefly (D9) and stabilization (R7) =
  plane distance at `τ_g(A = 0)` = 2 %, no normal test (cost).
- In `svgf` the `'fast'` option was **not built**; `antiLag: 'auto'` (S-7b, our renderer-free
  gradient) took its place.
- **v0.2:** for specular, C-10 and C-10b centre their window on `lerp(own value, 3×3 mean,
  f_r(α))` and C-10b's floor is `A_fast·f_r(α)` (§5.6); the occlusion kinds run both detectors
  on ĥ alone and C-10 clamps the slow ĥ itself (§8.2). A-SVGF's `'auto'` got its own fix (v2,
  §4.6).

### 3.6 History repair from mips (C-11)

Defined with the recurrent pipeline (§5.8a, D7); usable by `svgf` as an experiment
(default off there: the paper's spatial-variance fallback covers fresh pixels).
**v0.1:** recurrent only; not built for `svgf` (its disoccluded-pixel PSNR is already within
0.1 dB of its overall PSNR, M1 §8.7).

### 3.7 Reset (C-12)

`resetHistory()`, a capture's `reset: true`, the first frame after `configure`, and a size
change all set a uniform `historyValid = 0` for one frame. Every history read then counts
as invalid (A = 0 everywhere, fast and stabilization histories ignored). No texture clears
are needed; outputs are written in full every frame.

### 3.8 f16 store rounding (`f16Rounding`, v0.6) — our design

WebGPU leaves the rounding of a value written to an f16 storage texture to the implementation. Chrome on Metal
(M5 Pro) **truncates toward zero**, while `pack2x16float` rounds to nearest (LESSONS). A history re-stored every frame
then loses about ½ ulp per store, and an exponential history of weight α carries about that loss / α as a steady bias:
DL measured a **−0.2 … −0.7 % brightness plateau** on every rgba16float history (SVGF α 0.1 → ~0.2 %; recurrent
α = 1/32 with ~5 stores in its loop → ~0.7 %), reached within one history length and then constant. A value re-stored
without new information loses up to a whole ulp per frame until it reaches a fixed point: shadows' g in rarely
occluded pixels settles 5–7 % low after 300–600 frames (§7.2), and lit histories stuck at 1 − 1 ulp can't return
to 1. None of it drifts (DL §3.1) and none of it is visible; it is a bias, and on shadows it cancels part of v2.2's
bright penumbra bias.

**Option `f16Rounding: 'store' | 'nearest'`** (73358ce; SVGF, recurrent, shadows, and the occlusion normalizer through
`OcclusionDenoiser`'s options): `'nearest'` rewrites each pass's WGSL so every `textureStore` into an f16 storage
texture stores `unpack2x16float(pack2x16float(v))` (clamped to the finite f16 range): the value is rounded to
nearest-even first, so the platform's store can't round again. `'store'` (the default) leaves the WGSL untouched:
default pipelines are byte-identical by construction (and 160 replay files were compared). A no-op on a GPU whose f16
stores already round to nearest (to be confirmed on the RTX, native round 4).

Rule-9 A/B (DL §6; 7 paths at 1080p, 4096-spp references on `orbit` / `light` / `glossy`, 6 real captures, cost within
noise):

| signal (filter) | Δ pooled 256 spp | Δ 4096 spp | Δ FLIP | verdict |
|---|---|---|---|---|
| diffuse (A-SVGF) | **+0.070** | **+0.217** | −4.3 % | passes |
| specular (A-SVGF) | +0.018 | +0.021 | −1.4 % | passes |
| AO / SO (A-SVGF on ĥ) | **+0.188** / −0.001 | AO **+0.420** | −17.0 % / −4.2 % | passes |
| diffuse / specular (recurrent) | +0.128 / +0.026 | – | −10.2 % / −2.7 % | passes |
| shadows (v2.2) | **−0.048** (`thin` −0.14) | – | +0.5 % | no flip: loses on all 7 paths for no gain |

**Proposed** (item 19, q25, open): `'nearest'` as the default of the SVGF and recurrent pipelines (`DiffuseDenoiser`,
`SpecularDenoiser`, `DiffuseSpecularDenoiser`, `OcclusionDenoiser` `'svgf'` and `'recurrent'`); `ShadowDenoiser` keeps
`'store'`. It changes the look slightly (outputs 0.2–0.5 % brighter on Metal). The code default is `'store'`
everywhere today.

---

## 4. Family 1: SVGF + A-SVGF (M1)

Defined by Schied et al. 2017 (SVGF, "S1") and 2018 (A-SVGF, "S2"), the authors' BSD-3
code ("S3", `svgf/asvgf_zip/`), and the upgrade list in
[sources/ssgi-svgf-review.md](sources/ssgi-svgf-review.md). The structure is the paper's and
the ssgiDev port's; this section fixes parameters. Diffuse and specular run in the **same
dispatches** (two signals per thread).

### 4.1 Pass list

| # | pass | in | out | storage textures |
|---|---|---|---|---|
| S0 | `prepare` | guides | `G` | 1 |
| S1 | `temporal` | inputs (front end F-1/F-2), `G`, `G_prev`, `hist_prev` ×2, `moments_prev` ×2 | `accum` ×2 (rgb, A), `moments` ×2 | 4 |
| S2 | `variance` | `accum` ×2, `moments` ×2, `G` | `V` ×2 (rgb, σ) | 2 |
| S3 | `atrous` k = 0 | `V` ×2, `G` | `hist_new` ×2 (rgb, A): next frame's colour history and k = 1's input | 2 |
| S4–S7 | `atrous` k = 1…4 | ping-pong | last one writes the output (remodulated if asked) | 2 |
| (A-SVGF) G1 | `gradientProject` | `G_prev`, `G`, camera | `gradientRequests` (storage **buffer**, atomics) | 0 |
| (A-SVGF) G2 | `gradientCreate` | requests, inputs, `lum_prev` | `grad` ping (rgba32f, 1/3 res) ×2, `lum_cur` | 3 |
| (A-SVGF) G3–G7 | `gradientAtrous` ×5 | `grad` ping-pong | filtered gradient | 2 |

Totals: **8 dispatches** for diffuse + specular, **15** with A-SVGF (G1 runs between the
renderer's primary-visibility pass and its shading pass, see S-8). All ≤ 4 storage textures.

**v0.1: pass list as built** (`src/svgf.ts`, `src/shaders/svgf.ts`, `src/shaders/gradient.ts`):

| pass | what | notes |
|---|---|---|
| `prepass` | `G` pair + depth slope (§1.3) | shared by both signals |
| `gradient_create` | per 3×3 stratum: (δ, Δ, var δ, valid), (mean l, var l, z, ∣∇z∣) | anti-lag only; 9×9 workgroups, one pixel per thread, shared-memory reduction (2.5× faster than a thread per stratum) |
| `gradient_atrous_0..4` | S2 reconstruction at stratum resolution | anti-lag only |
| `gradient_lambda` | λ, max over 3×3 strata, written once at 1/3 resolution | anti-lag only |
| `temporal` | as S-1 | |
| `variance` | as S-2 | |
| `atrous_0..4` | as S-3; the last writes the output | iteration 0 also writes the history only with `feedback: true` |

8 dispatches without anti-lag, 15 with it. There is no in-denoiser G1: in `'gradient'` mode
the renderer forward-projects and re-shades (S-8 as built). `DiffuseSpecularDenoiser` runs both
signals per thread in every pass (v0 §4.1) unless their structural options differ (`kernel`,
`atrousIterations`, `feedback`, `antiLag`, `gradientIterations`); then it builds two
pipelines. Joint vs two single-signal denoisers: 4.20 vs 5.1 ms (M1 §6).
**v0.2:** anti-lag v2 has 4 gradient à-trous passes, so **14 dispatches** with anti-lag (v1:
15); `antiLagVersion` is a structural option too. Joint cost on the test-bed bench: 3.99 ms
`'off'`, 4.24 ms `'auto'` v2 (M1 §12.4).

### 4.2 S-1 Temporal accumulation (S1 §4.1, S3)

- Reprojection, per-tap validity (C-7 with `cosN`), custom-weighted bilinear (C-8). No 3×3
  fallback (S3 omits it; tune later if foliage-like content suffers).
- `α_c = max(α_min, 1/(1+A))`, `A` per C-9 with `A_cap = 63` (S3 caps at 64 frames).
  `α_min = 0.2` (S1 p.5); **0.1 when A-SVGF is on** (S2 p.10).
- Moments of luminance `l = dot(c, (0.2126, 0.7152, 0.0722))`: `m = (l, l²)`,
  `α_m = max(α_mom, 1/(1+A))`, `α_mom` default **= α_min** (S1 §4.2 accumulates moments "the
  same way"), tune: [α_min, 0.6] (0.6 is S3's choice).
- Formats: `accum`/`hist` `rgba16float` (alpha = A), `moments` **`rg32float`** (review
  upgrade; l² overflows fp16).
- Specular (T1.3): surface reprojection only in M1, with
  `α_c = max(α_min, 1/(1 + min(A, A_spec)))`, `A_spec` from R-8 (§5.6). Virtual motion is M3.

**v0.1 (S-1 as built):**
- **3×3 fallback kept** (v0 dropped it, following S3). When no 2×2 tap has weight > 0.01,
  the 3×3 texels around the reprojected point that pass C-7 are averaged with equal weights
  (S1 §4.1, for thin geometry). Not measured separately; it is the paper's behaviour.
  (TASKS svgf 4.) **v0.6:** measured against exact ground truth (UG §4): the fallback is the whole of SVGF's
  interior disocclusion misses, and with it off (scratch copy) the disoccluded region gains +0.07 … +0.34 dB on
  every path at 960×540, `thin` included, flicker unchanged, total +0.004 … +0.035 dB. Not built as an option yet
  (TASKS); still the default behaviour. **v0.7:** built as `historyFallback: '3x3'` (default) | `'off'` | `'strict'`
  (T6 §4, §3.2 v0.7): the test-bed win holds at 1080p and 4096 spp, but on Bistro / Sponza the fallback rescues pixels
  whose 2×2 taps failed the normal test on dense, normal-mapped geometry, and switching it off adds AO boil above both
  floors (+6 … +9 %, four captures; pooled AO −0.10 dB). Fails rule 9; the fallback stays, `'off'` is an option for
  renderers without such geometry. With `payload: 'sh'` the option throws (radiance only).
- `historyFilter` option: `'bilinear'` (default) or `'catmull-rom'` with the 4-tap gating of
  C-8 v0.1 (+0.03 … +0.07 dB, slightly more flicker, so off). (TASKS svgf 3.)
- `A_cap`: `maxHistory = 64` frames including the current one (= A 63), as v0.
- **α_min is shared by both signals.** M1 §4 measured that with `antiLag: 'off'` diffuse wants
  0.1 (+1.2 dB) while specular must stay 0.2 (0.1 costs −1.5 dB mean, −2.8 dB on `orbit`:
  ghosting of view-dependent reflections). A per-signal α_min is non-structural (free) and
  recommended, **not applied yet** (TASKS). With `antiLag: 'auto'`, α_min ≤ 0.1 is inert: λ
  keeps 1/n ≥ ~0.1 everywhere (0.05 and 0.1 give identical output within 0.02 dB), so even
  static regions never pass ~10 frames of history. Open in TASKS (λ noise floor).
- **v0.2:** the inertness was anti-lag v1's noise floor (§4.6 v0.2). With v2, static diffuse
  regions keep 32–64 frames, so α_min acts again, but lower values don't pay: diffuse α_min
  0.05 / 0.03 / 0.02 cost −0.01 … −0.12 dB, specular −0.7 dB (view-dependent lag) (M1 §12.5).
  **Keep 0.1 for both signals with `'auto'`.** The `'off'` recommendation (diffuse 0.1, specular
  0.2; per-frame mean) is unchanged and still not applied (review item 2).

### 4.3 S-2 Variance (S1 §4.2, S3 `EstimateVariance.frag`)

```
σ²_t = max(0, m2 − m1²)
if A < 3:                                         // fewer than 4 frames (S1 p.5)
    σ²_s = spatial estimate (7×7 if A = 0, else 5×5; S3)
           weights: w_z(q) · max(0, n·n_q)^128     (w_z as in S-3, offset in pixels)
           σ²_s = Σw·m2_q / Σw − (Σw·m1_q / Σw)²  (each neighbour's own moments; S3's quirk not copied)
    σ²_s *= 1 + 3·(1 − (A + 1)/4)                  // S3 boost
    σ²   = lerp(σ²_s, σ²_t, saturate(A / 3))       // smooth ramp (review: keep ssgiDev's ramp)
else σ² = σ²_t
V = (accum.rgb, sqrt(σ²))
```

**S-2a.** `V` stores the **standard deviation** in alpha, not the variance, so `rgba16float`
holds HDR values (σ ~ l, while σ² ~ l² overflows fp16). Every consumer squares it in f32.
Our deviation; numerically the paper's quantity.

**v0.1:** the spatial estimate's weights are the à-trous geometry weights of S-3 (depth ×
normal; for specular also the lobe cutoff, roughness and radius terms), not a separate
`n^128`. The specular `variance` pass costs 0.66 ms (0.95 with anti-lag) vs 0.23 ms for
diffuse, the largest single specular pass. Not profiled (TASKS).

**v0.2: `spatialVarianceRadius`** (new option; the cap on the spatial window's radius, S-2's
3 = 7×7 at A = 0, 2 = 5×5 after). Cause of the specular cost: under camera motion many specular
pixels have A < 3 (short histories from R-8 and anti-lag) and take the wide spatial path.
Default **3** (S-2 unchanged), except **1 (3×3) for specular when anti-lag v2 is on**: +0.07 dB
pooled specular, variance 1.10 → 0.51 ms joint (radius 3 / 2 / 1 / 0: 34.97 / 34.99 / 35.04 /
31.49 dB); diffuse keeps 3 (radius 1 or 2: −0.01 … −0.03 dB) (M1 §12.5). `'off'` with specular radius 1 is +0.03 dB
and cheaper but not applied, so `'off'` stays bit-identical to M1 (review item 2).

**v0.5: `spatialHistoryWeight`** (T1 §5.3; option, default 0 = off, bit-identical): in the
young-history spatial estimate each neighbour is also weighted by its own history length (capped at
this many frames), so a young pixel next to valid history borrows from it (inverse-variance weighting
of n-sample means; our design from S1 §4.2). Measured **null** (`t1-pan` young diffuse 35.79 vs
35.80, specular 34.30 vs 34.32; `t1-cut` frames 0–7 37.59 vs 37.57): the à-trous passes do the work,
the pre-filter's weights hardly matter. Kept as an option, not A/B'd further.

### 4.4 S-3 À-trous (S1 §4.3–4.4, Dammertz 2010)

Iteration `k = 0…K−1`, step `s = 2^k`, `K = 5` (S1; tune [4, 5], ssgiDev used 4). Kernel:
B3-spline 5×5, `h = [1/16, 1/4, 3/8, 1/4, 1/16]` outer product (S1 Eq. 1). Option
`kernel: '3x3-box'` (S2 §4, cheaper).

```
q   = 1/d                                               // affine in screen space for planes, like S1's clip depth
w_z = exp(−|q_p − q_t| / (σ_z·|∇q_p · Δ| + ε_q))        σ_z = 1, ε_q = 1e-3·q_p,  Δ = tap offset in pixels
w_n = max(0, n_p·n_t)^σ_n                               σ_n = 128
w_l = exp(−|l_p − l_t| / (σ_l·sqrt(g3x3(σ²)_p) + ε_l))   σ_l = 4, ε_l = 1e-4
[specular only] w_r = 1 − smoothstep(0.01, 0.1, |r_p − r_t|)    (RTG1 ch. 32 Eq. 14)
w   = w_z·w_n·w_l·w_r
C'  = Σ h·w·C_t / Σ h·w           σ²' = Σ h²·w²·σ²_t / (Σ h·w)²     (centre tap included, w = 1)
```

- **∇q** (review upgrade: gradient-scaled depth weight; no derivatives in compute): per axis,
  the one-sided difference of `q` to the left/right (up/down) neighbour with the **smaller**
  magnitude (doesn't straddle silhouettes). Computed from `G` at the centre pixel of each
  pass (4 extra loads), no texture.
- `g3x3` = 3×3 Gaussian `[1,2,1]⊗[1,2,1]/16` of σ² (review upgrade from box; S1 Fig. 5).
- Sky taps: weight 0. NaN guard: weights that are NaN → 0 (S3).
- **Feedback:** iteration 0's output is next frame's colour history (S1 p.5; review: default
  on). Its alpha carries A through from `accum`. Moments history = the unfiltered integrated
  moments.
- The ssgiDev 25 % blend toward a 4-neighbour min/max clamp is kept as an option
  (`neighbourClamp`, default off; measure).
- Remodulation (if asked) fuses into the last iteration (S3).

**v0.1 (S-3 as built; TASKS svgf 1, 6; M1 §4):**

| item | v0 | v0.1 | evidence |
|---|---|---|---|
| kernel | B3 5×5 | **3×3 box** (A-SVGF's); `kernel: '5x5'` kept | 5×5 buys ≤ +0.15 dB (+0.09 svgf, +0.14 auto) for +2 ms per signal (0.65 vs 0.28 ms per iteration); M1 §4 |
| feedback | on (paper) | **off**: next frame's colour history is the temporal output `accum`, not à-trous iteration 0 | +0.6 … +2.6 dB diffuse on all 7 paths, FLIP −24 … −44 %, energy loss −3.5 → −1.2 %, specular +0.1 … +0.8 dB, flicker unchanged, slightly cheaper; M1 §4. With feedback a static view *loses* PSNR over time (`cut`, frames 48 → 59: 39.2 → 36.8 dB) |
| specular normal weight | `max(0, n·n_t)^128` | **lobe cutoff**: `w_n = saturate(1 − θ/(θ_L(α) + 1°))`, with θ/θ0 computed as `sqrt((1 − cos)/(1 − cos θ0))` (no acos per tap); `specularNormalWeight: 'power'` restores v0 | +0.65 dB (TASKS svgf 6). The power form ignores roughness |
| specular radius weight | — | `w *= 1 − smoothstep(10r, 70r, ∣Δp∣)` (RTG1 ch. 32 Eq. 15, r perceptual, Δp in px); `radiusScale` (1; 0 = off) | from the source; not measured in isolation |
| variance prefilter | 3×3 Gaussian of σ² | the 3×3 Gaussian over this iteration's inner taps (exact at stride 1, wider at larger strides) | saves 8 loads per pixel per iteration; our approximation |
| `neighbourClamp` | option | **not built** | — |
| `luminanceVariance: 'mean'` | — | experiment: the accumulated mean's variance drives w_l | lost 0.7–2 dB (LESSONS); off |
| `luminanceWeightFloor` | — | our design: `w_l = max(exp(−∣ΔL∣ / (σ_l √var)), floor)`, default 0 = the paper's weight; a luminance step down-weights a tap but never cuts it off | requested by pmndrs/pathtracer#27 (multiple-scattering plane of a media split reads −1…−3 % low through the hard cut); A/B in that repo's `bench/results/v77-media/`; off |

Iterations stay at K = 5: 4 saves 0.3 ms per signal but loses up to 0.26 dB and raises
diffuse flicker 15–56 % (M1 §4).

**v0.5: young-pixel weights (T1 §4–5).** After a camera cut SVGF's diffuse output is blotchy on
curved surfaces for ~5 frames: low-frequency mottling the size of the à-trous footprint, gone by
frame ~8. Cause: σ_n = 128 makes a tap 18° away on a sphere weigh 0.001, so a young pixel's footprint
stops within a few pixels and the 1-spp noise left after the 7×7 spatial variance pre-filter survives
(LESSONS). Two options, both default off with byte-identical default WGSL and replay outputs (T1 §6):

| option | what (our design; lead ML25 p.36, fresh pixels get more spatial support, faded out) | measured | status |
|---|---|---|---|
| `youngNormalPower` (v0.5: default 0 = off; **v0.6: default 16** for the radiance payload, 0 for `payload: 'sh'` and `OcclusionDenoiser`; **v0.7: 16 for `payload: 'sh'` too**, ebdfea8) | normal edge-stop exponent (the power form: diffuse, or specular with `specularNormalWeight: 'power'`) of a pixel on its first frame, ramping geometrically to `sigmaNormal` (128) over `varianceRampFrames` (4): `σ_n(n) = exp2(lerp(log2 s, log2 128, t))`. Creases (n·n′ ≤ 0) still stop. The specular lobe cutoff is untouched, so specular output is byte-identical | 1080p, 7 paths, diffuse pooled 38.500 → 38.501 (16) / 38.499 (8), disoccluded +0.02, FLIP and flicker ±0; 14 captures 37.91 → 37.96, test bed −0.02 … +0.12, **real scene +0.22 … +0.32 dB, young-pixel boil −15 … −22 %** (A-SVGF's anti-lag pulls n < 4 on old pixels there too, so settled pixels gain +0.17 … +0.31); removes most blotches on frames 0–2 (the ramp ends at n = 4); single frame after the cut −0.08 dB (16) / −0.2 (8). Cost within noise (contended bench, normalized per page; T1 §5.5) | **meets rule 9** (also at 4096 spp: E-1b §2, pooled +0.003, disoccluded +0.06, worst path `light` −0.010, frame after a cut −0.14); **default 16 since d168f7e** (Dennis q18 (a); RTX locked-clock cost +0.31 ms steady, +5 %, all in the five à-trous passes, R3 §2) |
| `youngLuminanceWeight` (default 1 = off) | luminance edge-stop of young pixels scaled by `lerp(k, 1, t)` over `varianceRampFrames` | k = 0 / 0.25 on `t1-cut`: diffuse frames 0–7 37.54 / 37.56 (base 37.57), **specular 35.89 / 36.15 (base 36.48)**; `t1-pan` young diffuse −0.25 / −0.14; the blotches unchanged (which is how the cause was narrowed to the normal weight) | rejected, kept as an option |

**v0.6:** `resolveOptions` sets `youngNormalPower` to 16 unless the caller gives a value or `payload: 'sh'` (0);
`OcclusionDenoiser`'s SVGF base sets 0. Both values stay documented options (Dennis: "notes to both paths"); 0 is
the previous behaviour.
**v0.7:** `resolveOptions` sets 16 for both payloads (ebdfea8); only `OcclusionDenoiser` pins 0. Until T5 the SH
à-trous never read the option (an explicit value was silently dropped); it now reads the centre's history length from
the accumulated payload. T5 §5: on normal-mapped captures ±0.02 dB and identical boil (SH filters with the smooth normal,
so the young-pixel normal weight is 1 on flat bumpy geometry); on the 7 standard paths in SH mode the plain flip's
pattern, pooled +0.00 … +0.024 dB, disoccluded +0.04 … +0.10, tPSNR up to +0.09 at 4096 spp; cost +0.26 ms (+8 %, one
SH signal at 1080p). Rule 9's real-scene part cannot run for SH (no capture has SH inputs); it passes every clause that
can. Registry `svgf-sh` pins 0, `svgf-sh-auto` follows. M5 Pro cost of the radiance default: +0.28 ms joint (+6.8 %,
RM26).

Open leads (TASKS "T1 follow-ups"): `youngNormalPower` on `OcclusionDenoiser`'s SVGF (unmeasured); a
diffuse-only `varianceRampFrames: 8` (`t1-cut` band at frame 2 instead of 4, +0.19 dB frames 0–7,
but specular −0.27 / −0.15, so per signal) needs the full A/B.

### 4.5 Parameters at a glance

| parameter | default | source | tune |
|---|---|---|---|
| α_min | 0.2 (0.1 with A-SVGF) | S1 p.5, S2 p.10 | `'off'`: per signal recommended (S-1 v0.1); `'auto'`: keep 0.1 (v0.2) |
| α_mom | = α_min | S1 §4.2 | [α_min, 0.6] |
| A_cap | 63 | S3 | — |
| plane τ / cosN | 0.01 / 0.95 | RTG2 p.831 / S3 | [0.005, 0.015] / [0.8, 0.98] |
| spatial variance below | A < 3 | S1 p.5 | — |
| `spatialVarianceRadius` | 3 (7×7 / 5×5); **1 for specular with anti-lag v2** (v0.2) | S3; M1 §12.5 | measured |
| K, kernel | 5, **3×3 box** (v0.1; v0: B3 5×5) | S2 §4; M1 §4 | measured: keep |
| feedback | **off** (v0.1; v0: on) | M1 §4 | measured: keep |
| σ_z, σ_n, σ_l | 1, 128 (diffuse; specular uses the lobe cutoff), 4 | S1 p.5 | — |
| anti-lag | **`'auto'`** v2 (since 64a1123, review item 2 decided; v0.1–v0.3: `'off'`); `OcclusionDenoiser`'s SVGF inherits it (`'off'` was its default for a day and was reverted, §8.3) | §4.6 | decided |
| anti-lag v2 (`antiLagVersion` 2, default) | noise floor k: diffuse 8 since 2026-12-01 (was 2; 2 with the SH payload and for AO; results/JITTER-NATIVE-BENCH.md), specular 1 (`antiLagNoiseFloor` −1); `gradientIterations` 4; λ max radius 1 | §4.6 v0.2; M1 §12 | measured |
| `varianceRampFrames` | 4 (spatial → temporal variance hand-over; also the young-pixel ramps below) | S1 p.5 | diffuse-only 8: a lead (§4.4 v0.5) |
| `spatialHistoryWeight` (v0.5) | 0 = off | T1 §5.3 | null |
| `youngNormalPower` (v0.5) | **16** (radiance payload since d168f7e, item 15 decided; `payload: 'sh'` since ebdfea8, T5); 0 for occlusion | T1 §5.1, E-1b §2, R3 §2, T5 §5 | meets rule 9 |
| `youngLuminanceWeight` (v0.5) | 1 = off | T1 §5.4 | loss |
| `f16Rounding` (v0.6) | `'store'`; `'nearest'` proposed (item 19) | DL §6, §3.8 | meets rule 9 |
| `reflectionHitTest`, `reflectionReprojection` (v0.6, specular) | false, `'surface'` | RM, §4.7 | fail rule 9 (boil, cost) |
| `historyFallback` (v0.7) | `'3x3'` (`'off'`, `'strict'`) | T6 §4, §3.2 v0.7, S-1 | `'off'` fails rule 9 on real-scene AO boil |
| `normalTest` (v0.7) | `'center'` (`'relative'`) | T6 §5, §3.2 v0.7 | `'relative'` fails rule 9 (real AO −1.0 dB) |
| `antiLagChroma` (v0.7, `'auto'` v2) | false; **true proposed** (item 20, q26) | T3 §4.1, §6, §4.6 v0.7 | meets rule 9 (one by-construction exception) |
| `antiLagGain` (v0.7, per signal, `'auto'` v2) | 1 | T3 §4.2, §6, §4.6 v0.7 | fails rule 9 (still-view boil) |

### 4.6 S-7/S-8 A-SVGF: gradient-driven α (S2 §3, S3)

**Renderer contract (S-8).** Gradients need the renderer to re-shade a few previous-frame
surface samples with this frame's lighting and the *same random numbers* (S2 §3.1). Our
denoiser can't do that, so A-SVGF mode is opt-in (`antiLag: 'gradient'`) and requires:

1. The renderer exposes its primary visibility (G-buffer) before shading, so G1 can run
   between the two (the test bed's analytic tracer can split its pass).
2. For every pixel `p` that G1 selected, the renderer shades **the previous frame's surface
   point** of the recorded previous pixel `p_old` (re-derived from that pixel's previous
   primary ray, or the renderer's own stored position), with **`p_old`'s previous-frame RNG
   seed** and current lighting, and writes that result as `p`'s sample (it is a valid sample
   for `p`, S2 p.7).
3. Static-world forward projection only in v0 (we have backward motion only); moving objects
   just don't get gradient samples.

**G1 `gradientProject`** (S3 `GradientForwardProject`): one thread per 3×3 stratum of the
**previous** frame. Pick a pixel in it with a hash of (stratum index, frame) (S3 uses TEA;
any good integer hash, e.g. PCG, Jarzynski & Olano JCGT 2020). Reconstruct its world point
from `G_prev` and the previous camera, project with the current camera, skip if off-screen,
and accept if the current `G` at the landing pixel passes the plane test (C-7) and
`dot(n, n_old) > 0.9` (S3). Then `atomicCompareExchangeWeak(requests[stratum_cur], 0, code)`
(first writer wins; S2 p.7). `code = 0x80000000 | (p_old.y·W + p_old.x) << 4 | slot`, `slot`
= position inside the current stratum (0…8). Requests buffer: `array<atomic<u32>>`,
`⌈W/3⌉·⌈H/3⌉` entries, cleared each frame (a `clearBuffer`).

**G2 `gradientCreate`** (S3 `CreateGradientSamples`), one thread per current stratum:
- If a request exists: `l_cur` = luminance of the (remodulated, see below) sample at the
  requested pixel, `l_old = lum_prev[p_old]`; write `g1 = (Δ = max(l_cur, l_old), δ = l_cur − l_old, 1, 0)`.
  Else `g1 = 0` (S2 §3.4: empty strata add zero to both, the ratio cancels density).
- `g2 = (mean l, var l, q, ∇q)` over the stratum's 9 pixels (for the filter's weights).
- Also write `lum_cur[p]` for all 9 pixels (next frame's `lum_prev`; `r32float` ping-pong).
- **S-7a one gradient for both signals:** `l` = luminance of the remodulated sum
  `c_d·ρ + c_s·E` (S2's path-tracer variant didn't split signals either, p.9). Both signals'
  α use the same λ.

**G3–G7 `gradientAtrous`** (S2 §3.4, S3 `AtrousGradient`): 5 iterations at stratum
resolution, 3×3 box, steps 1, 2, 4, 8, 16; weights `w_z` as S-3 (offset scaled by 3 px per
stratum) × `exp(−(Δl/σ)²)` with `σ = 3·sqrt(g3x3(var))` (S3's Gaussian form, used for the
gradient only). Filters (Δ, δ) and propagates `var` like S-3.

**In S1 (temporal):** `λ = max over the (2r+1)² strata around p's stratum of
min(1, |δ̂| / Δ̂)` (0 where Δ̂ < 1e-4), `r = 1` (S2 p.9: 3×3 safety max; S3 uses 2; tune
[1, 2]). **Clamp λ ≤ 1** (S2 Eq. 14; S3's missing clamp is a known bug, not copied).
`α_c ← lerp(α_c, 1, λ)`, `α_m ← lerp(α_m, 1, λ)`, `A ← min(1/α_c − 1, A_cap)` (S3).
Gradient strata 3×3 (S2 p.12: ≤ 11 % of samples recycled).

**Without the contract:** plain SVGF (α_min 0.2), or the core fast-history anti-lag (C-10)
as an experiment.

**v0.1: anti-lag as built (TASKS svgf 5; M1 §4; README).** `antiLag: 'off' | 'auto' |
'gradient'`, default **`'off'`** (v0.1; **`'auto'` since v0.4**, 64a1123).

- **S-7b `'auto'` (our design, replaces C-10's `'fast'` in svgf).** No renderer work. Per 3×3
  stratum: `δ = mean(l_cur) − mean(l_hist)`, `Δ = max(both)`, over the stratum's pixels with
  valid history, where `l_hist` is the luminance of the reprojected **temporally accumulated**
  history (before à-trous) and `l_cur` the noisy input; `var δ` = the variance of the
  current mean. Then S2's 5-iteration reconstruction and `λ = max(0, |δ̂| − k·σ_δ̂) / Δ̂`, k =
  2 (`antiLagNoiseFloor`), so static noise doesn't read as change. Unlike renderer gradients,
  it keeps firing until the history has caught up: dev-page light switch above 35 dB after 3
  frames vs ~8 for plain SVGF and slower for `'gradient'`. Test bed (feedback off, 7 paths,
  v1): +0.25 / +1.50 dB pooled diffuse / specular (+0.27 / +1.23 per-frame mean), lower FLIP and
  flicker, light-flip recovery ~3 vs ~9 frames; cost +2.1 ms joint on the 8-frame replay
  (4.20 → 6.31 ms; +1.6 ms on the bench, 3.99 → 5.61). v0.2 replaces the noise floor and the
  passes (below).
- **S-8 `'gradient'` contract as built.** The renderer does the forward projection and the
  re-shading and supplies `inputs.gradient`: one texel per 3×3 stratum (`⌈W/3⌉ × ⌈H/3⌉`,
  rgba32float/rgba16float), r = luminance of the forward-projected sample as shaded last
  frame, g = the same sample re-shaded this frame with the same random numbers, b > 0 =
  valid. The denoiser only reconstructs (no G1 pass, no requests buffer). The test bed
  doesn't produce these samples yet (TASKS), so `'gradient'` is measured on the dev page only.
- **Per signal, not one shared gradient** (v0 S-7a used the remodulated sum): inputs are
  demodulated and the remodulation factors are optional, so each signal gets its own λ.
- **Default `'off'`** is the orchestrator's call (performance first: SVGF stays near the 4 ms
  budget). M1 recommended `'auto'` on quality. Review item 2.
- Budget preset (not built): `'auto'` for specular only takes most of the gain (+1.23 vs
  +0.27 dB) but needs two pipelines, because `antiLag` is structural.

**v0.2: anti-lag v2** (`antiLagVersion: 2`, the default since 5eb75d4 + f16ffcd; `1` keeps the
M1 passes bit-identical; `'off'` is unchanged to 4 decimals). Root cause of v1's history cap
(M1 §12.1, readback of n and λ on a static `light` view): λ > 0 on ~85 % of static pixels, n
p50 ≈ 13, never ≥ 32. Two mechanisms: (1) the noise floor was ~4.5× too low, because S3's
variance propagation `Σw²·var/(Σw)²` assumes independent taps, and after the first iteration
neighbouring strata share inputs (over 5 equal-weight iterations it shrinks var by 9⁵ while
the composite kernel averages only ~2900 strata), so k = 2 acted like k ≈ 0.45; (2) a persistent
small λ caps n at 1/√λ through the `n = 1/α` compounding (fixed point of n·(1 + λn) = n + 1).

| item | v0.1 (v1) | v0.2 (v2, built) | evidence (pooled, 7 paths) |
|---|---|---|---|
| noise floor σ_δ̂ | S3's propagation of var through the 5 iterations | **var(δ̂) = (linearly filtered per-stratum var δ) × ΣK²**, ΣK² ≈ 1/(4πv) with v the per-axis spatial variance of the composite kernel, tracked through the iterations as a weighted mixture (taps' v + this iteration's offset spread), clamped ≤ 1. Our design (central-limit Gaussian approximation; variances of convolved kernels add) | λ = 0 on 88–93 % of static diffuse pixels (v1 7–18 %); static diffuse n p50 36–43 (v1 13) |
| floor k (`antiLagNoiseFloor`) | 2 for both | **diffuse 2, specular 1** (−1 = per signal) | diffuse k 1 or 2 equal (39.12); specular k 1 vs 2: +0.11 dB (it keeps detecting real view-dependent drift under camera motion) |
| compounding n = 1/α | yes | kept: once noise no longer triggers λ, it only shortens history where a drift persists | without compounding (n capped at 1/λ): specular 34.41, lags |
| gradient samples | per pixel: reprojection per pixel, stratum reduction in 9×9 workgroups | **one thread and one reprojection per 3×3 stratum**; the stratum's history mean = 9 bilinear samples folded into 2 hardware-bilinear taps per axis (Sigg & Hadwiger tap folding; assumes uniform motion inside a stratum) | same PSNR; create 0.57 → 0.28 ms |
| gradient state | 4 × rgba32float + r32float at 1/9 res, ~7.6 B/px per signal | **8 × f16 in one rgba32uint** (σ, not var, for f16 range) ping-pong + λ r32float: **4 B/px per signal** | one 16-byte load per tap |
| reconstruction iterations (`gradientIterations`) | 5 (S2) | **4** | 4 = 5 within ±0.01 dB; 3: −0.04 diffuse |
| young-history variance (S-2) | 7×7 / 5×5 | **`spatialVarianceRadius` 1 for specular with v2** (§4.3) | +0.07 dB specular; variance 1.10 → 0.51 ms |
| α_min with `'auto'` | inert | acts, keep 0.1 (§4.2) | lower costs up to −0.12 / −0.7 dB |

Result (M1 §12.3–12.4): diffuse 39.12 (v1 39.13, `'off'` 38.88), specular **35.04** (v1 34.96,
`'off'` 33.46); every specular path ≥ v1; FLIP 0.033 / 0.046 vs `'off'` 0.036 / 0.051; light-flip
recovery 4 / 3 frames (`'off'` 5 / 8). Joint cost on the uncontended bench **4.24 ms vs `'off'`
3.99** (v1 5.61): gradient chain 1.27 → 0.50 ms, variance 1.10 → 0.51. `'gradient'` (renderer
samples) runs the same v2 reconstruction, unmeasured (no producer on the test bed). A shared
gradient for both signals was not built: after these levers it could save ~0.2 ms at most and
would lose the per-signal floor. Whether `'auto'` becomes the default is review item 2.
**v0.4:** decided, `'auto'` is the default (64a1123). **v0.5:** against 4096-spp references its gain
over `'off'` is +0.93 dB diffuse and +2.81 dB specular (5 paths; +0.27 / +1.69 at 256 spp, E-1 §6):
the +0.25 ms buys more than the 256-spp numbers said. **v0.6:** on all 7 paths (E-1b §1.3) +0.86 diffuse / +2.63
specular at 4096 spp (+0.24 / +1.59 at 256).

**v0.7: light changes on stationary geometry** (T3; test-bed paths `lc-step` brightness + blue tint, `lc-hue` hue at
constant Rec. 709 luminance, `lc-fade` 16-frame ramps, `lc-jump` the light moved, `lc-emitter` an emitter sliding out of
view, all with onset 24 and return 56 on a fixed camera; scored by onset / held / return windows, the old-appearance
fraction r_t, frames to < 10 % old (t10), ramp lag, and boil on pixels whose reference is bit-identical throughout).
What `'auto'` does, measured:

- **Blind to colour.** δ is luminance only (S2 §3.1, and S-7b copies it), so a hue change at constant luminance never
  shortens the history, and since `'auto'` runs α_min 0.1 instead of `'off'`'s 0.2 the old tint lingers **longer than
  without anti-lag**: lc-hue t10 21 vs 10 frames (diffuse), 17 vs 10 (specular).
- **λ is relative.** A light that changes a pixel's indirect light by 20 % drops ~30 % of the history per frame: lc-step
  diffuse 8 frames (`'off'` 9–10), specular 4 (`'off'` 9–11; its relative changes are larger and its floor is k = 1);
  fades lag 3.5 frames (diffuse), the off-screen emitter's glow 2.2. Onset and return behave alike.
- **λ leaks into constant-light pixels.** The 4-iteration reconstruction (up to 24 px) and the 3×3 max over strata
  carry λ into pixels whose light does not change: their boil rises +38 % (lc-step) / +25 % (lc-jump) in the 8 frames
  after an event (still below `'off'`'s constant boil). `antiLagRadius: 0` only trims it (+23 %) and slows the
  reaction. Open in TASKS (our idea: confine λ to pixels whose own 3×3 change agrees in sign).

**Options** (062361a; `'auto'` v2 only, compiled in when set, default WGSL of every gradient pass and the default
replays byte-identical; both throw with `payload: 'sh'`):

| option | what | measured | rule 9 |
|---|---|---|---|
| `antiLagChroma: true` (structural) | `gradient_create` also writes each stratum's YCoCg chroma change (δCo, δCg of the current mean vs the reprojected accumulated history) and the current means' spread; the à-trous passes filter them with the luminance weights; λ takes max over Y, Co, Cg of max(0, \|δ̂_c\| − kσ̂_c) / Δ̂ (Δ̂ the luminance normalizer). Our design; parallel: ML25 p.34–35 computes a history confidence over all YCoCg channels | lc-hue t10 **21 → 8 frames** (diffuse), **17 → 4** (specular), transition window +3.8 / +3.3 dB, FLIP −22 / −32 %; 1080p 7 paths +0.002 / +0.009 dB, FLIP ±0.0 / −0.2 %, flicker equal; 4096 spp −0.001 / +0.009; 11 real captures +0.000 / +0.001, boil ≤ +1.1 % in every region. Cost +0.06 … +0.11 ms per signal (T3), **+0.15 ms joint (+3.4 %, 4.40 → 4.55 ms; RM26)**. Memory: two rg32uint ping-pong textures per signal at stratum resolution (≈ 1.8 B/px per signal by the allocation in `src/svgf.ts`; T3 §4.1 says +4 B/px: TASKS) | **passes**, with one by-construction exception: on lc-hue's constant-light pixels boil rises +44 % in the event windows, i.e. a colour change now gets the brightness-event leak above. **Item 20 (q26)** |
| `antiLagGain: g` (per signal, not structural) | λ = min(1, g · max(0, \|δ̂\| − kσ̂) / Δ̂), baked into the shared λ pass per signal | g = 2: every reaction faster (lc-step diffuse 8 → 5 frames, specular 4 → 1), specular under camera motion +0.41 dB (1080p, FLIP −6.5 %; 4096-spp `glossy` +0.80) | **fails**: still-view boil (4096-spp `light` specular +49 % settled, `three-knot-static` +38 %, quiet-window static boil +17 / +37 %), real-scene diffuse −0.09 dB; g = 1.5 halves both sides and still fails. A gain gated by camera motion is a lead (TASKS) |

**Not usable: the upscaler's `shadingChange` guide as the `'gradient'` input** (T3 §5, measured with a CPU port of
`@pmndrs/upscaler`'s pass, nothing built). It is luminance only (0 % of the lc-hue change detected even on the clean
reference), its floors ignore 1-frame ramps (0 % on the fade), and behind a temporal denoiser it sees only what the
denoiser already let through, one frame late: on the shipped default's output it fired once, on 11 % of the changed
pixels of the step, and never on the return, the lamp switch or the hue; on 1-spp input it fires on 13 % of static
pixels every frame. `'gradient'` wants a signed per-stratum luminance pair at 1/3 resolution; the guide is a gated
0..1 response at 1/2. `'auto'` already acts on the onset frame. `'gradient'` still has no producer.

### 4.7 Specular reflection tracking (v0.6; options, default off)

**What the default does** (RM, test bed reflect build: plane / convex / concave / rippled mirrors, grazing floors,
camera-, reflected-object- and reflector-only motion, an independent CPU oracle of the markers' mirror images). SVGF
specular reprojects with surface motion and reads no hit distance, but R-8's parallax cap (§5.6, used by S-1) leaves a
near-mirror ~1 frame of history whenever the camera moves, so A-SVGF keeps mirror images within **0.1–0.2 px** of the
oracle on every camera path, with no duplicates. Where parallax is zero (a reflected object moving in front of a still
camera, a turning mirror) the cap admits a long history and only the anti-lag gradient cuts it, a few frames late:
**3–6 px trails** (ROI 4.9 dB under the clean input on a plane mirror). On glossy mirrors (r 0.1–0.2) the near image
drags 0.7–1.6 px, the far image 2.5 px at r 0.1. Plain SVGF (`'off'`) drags 24–28 px and shows a second image.

**Options** (409be4f, 222bec2; the specular temporal pass only, compiled in when set; both read `inputs.hitDistance`,
0 = miss, and store the frame's 3×3 mean hit distance and spread in the specular moments, rg32float → rgba32float,
+8 B/px):

| option | what | source | measured (RM §5–6) |
|---|---|---|---|
| `reflectionHitTest: true` | drop a history tap whose stored hit distance h_prev differs from this frame's h by more than (0.1 + 0.4 r)·max(h, h_prev) + max(this frame's 3×3 spread, ½ the tap's stored spread) | our design: SVGF §4.1's per-tap consistency test applied to the reflected surface; the tolerance took three measured steps (no spread term: −2.5 … −3.4 dB on held mirrors; this frame's spread alone: −0.5 … −0.7 dB on `light`'s mirrors) | zero-parallax trails 6.1 → 3.3 px, moving-object ROI +3.1 / +1.4 dB (plane / ball), turning mirror +1.3; ±0.02 dB elsewhere; 7 paths +0.01 dB |
| `reflectionReprojection: 'virtual'` | history fetched at X + v̂·h̄·F_dom/(1 + 2κh̄) (h̄ the 3×3 mean hit distance, κ as R-9), its taps plane- and hit-tested; surface history where they fail or past a concave focus | Stachowiak 2015; FidelityFX 1.x hit-position reprojection (MIT, our port); R-9 | loses 4–7 dB on the glossy near image: measured option only |
| `reflectionReprojection: 'dual'` | both candidates, weights 1/(1 + d²), d = (luma(history) − μ)/(σ + 0.05μ) over this frame's 3×3 input, faded out between r 0.1 and 0.2 | Eto et al. 2023 §2.4.2 (after Stachowiak 2018); weights and fade ours | glossy drag fixed (r 0.1: lag −0.69 → +0.08 px, far image 2.5 → 0.6 px, ROI +2.8 / +3.4 dB); with the hit test 7 paths **+0.08 dB** (4096 spp on three; near-mirror bin +0.7 … +1.2 dB on 5 paths, FLIP −1 … −3 %), disoccluded −0.15 … −0.17 on `pan` / `object`; without the fade −2 … −8 dB on rough surfaces |

**Rule 9: neither passes.** Boil +16 % on the two real-scene captures with a moving object (SSR input: the hit test
drops exactly the history that hid SSR noise there; pooled −0.04 dB) and cost: specular alone at 1080p +14.5 %
(hit test, +0.38 ms, temporal 0.38 → 0.72) / +31 % (`'dual'` + hit test, +0.82 ms). Default WGSL of every SVGF pass and a
`std540-orbit` replay are byte-identical. They stay opt-in: `reflectionHitTest` for scenes where reflected objects or
mirrors move, `'dual'` for glossy mirrors under camera motion (README item open in TASKS).

---
## 5. Family 2: recurrent blur (M2 diffuse, M3 specular) — opt-in; below SVGF on the test bed (review item 1, decided)

Pipeline shape from RTG II ch. 49 §49.5 (Fig. 49-3) and GTC 2020: the **post-blur output
is next frame's history** (the recurrent loop, RTG2 §49.3), and a separate stabilization
history never feeds back (RTG2 §49.5.7). Diffuse and specular share every dispatch.

**v0.2 status.** Diffuse (M2) and specular (M3) are built (`filter: 'recurrent'`,
`src/recurrent.ts`, `src/shaders/recurrent.ts`) and every measured deviation is folded in
below as a v0.1 or v0.2 note. `DiffuseSpecularDenoiser({ filter: 'recurrent' })` still runs
recurrent diffuse + SVGF `antiLag: 'auto'` specular (two pipelines, shared prepass); `specular:
{ filter: 'recurrent' }` puts both signals in shared recurrent dispatches (review item 1
proposes making that the meaning of `filter: 'recurrent'`). The same passes also run an
occlusion-only mode (§8.2). **v0.4:** item 1 decided: the recurrent filter is opt-in (SVGF is
the default for every signal) and `filter: 'recurrent'` on the joint class means both signals in
shared dispatches; the mix is explicit (`specular: { filter: 'svgf', antiLag: 'auto' }`). The
anti-lag switch is `historyAntiLag` (was `antiLag`, kept as a deprecated alias).

Measured (M2-M3 §2, M1 §11; all three filters in one page, pooled with the per-frame mean in
brackets): recurrent diffuse **38.26 (38.44)** vs SVGF 38.88 (39.00) and A-SVGF auto v2 39.12;
SVGF wins 6 of 7 paths (recurrent − SVGF: −0.25 … −1.25 dB; recurrent leads only on `glossy`,
+0.22). Recurrent specular **34.10 (34.41)** vs SVGF 33.46 and A-SVGF auto v2 35.04 (§5.6). It
is weaker in disoccluded regions (diffuse 36.41 vs SVGF 37.57), recovers more slowly from a
light flip (diffuse 11 frames vs 5 for A-SVGF), and flickers ~10 % more under camera motion
(less on static views). Joint cost 4.44 ms vs SVGF 3.99–4.02; memory 105.5 vs 132 B/px (§10).
On the dev page (hard direct-light shadows) it is ~2–3 dB below SVGF: without a luminance weight
the blur smears hard direct-light edges (a luminance weight was tried twice and removed, 25c80aa
and M3). The earlier claim "recurrent beats A-SVGF on 6 of 7 paths" was measured against
feedback-on SVGF and does not hold against today's defaults.

**v0.6:** against 4096-spp references on all 7 paths recurrent trails A-SVGF `auto` by 2.39 dB diffuse and 1.81
specular (E-1b); on Sponza / Bistro by 0.6–1.1 dB diffuse and 4–5 dB AO, while boiling least (BS). The history fix is
now `'spatial'` + `historyFixDense: 4` (§5.8). Two defects found in isolation tests, both open in TASKS: virtual
motion's leading ghost on clean mirrors (§5.6) and ĥ inflated in contacts by the recurrent re-blur (§5.10).

**v0.7:** two config-level defaults since f649a50 (T6, rule 9 passed): the per-tap normal test `normalThreshold: 0.95`
+ `normalTest: 'relative'` in R2's reprojection (§3.2 v0.7) and
`virtualHitTest: true` in R2's virtual footprint (§5.6 v0.7); `OcclusionDenoiser`'s recurrent mode keeps the previous
tests. Joint cost 4.06 ms on the M5 Pro bench (RM26; the T6 options +0.02). What the review targets found on top:
colour changes linger longest here (32 / 40 frames on lc-hue: the C-10 / C-10b detectors and the fast-history clamp are
luminance-only; a lower `antiLagCurrentSigma` speeds brightness steps 18 → 12 frames for +30 … 56 % boil and does
nothing for colour; T3 §7); on normal-mapped surfaces it keeps 6–32 % of the bump contrast (the ~61° diffuse lobe weight
and a kernel plane that tilts with the detail normal; T5); with a plain normal test it gains +0.3 … +0.4 dB on the real
scenes at the price of boil above the reference on two captures (item 22). Leads for all three are in TASKS; the filter
is opt-in, so they are low priority.

### 5.1 Pass list

| # | pass | reads | writes (storage) | n storage |
|---|---|---|---|---|
| R0 | `prepare` | caller guides | `G` | 1 |
| R1 | `preBlur` | raw radiance + hitT (front end), `G`, `G_prev`, `H_prev` (ĥ guide only) | `pre_d`, `pre_s` (rgb, raw ĥ) | 2 |
| R2 | `temporal` | `pre_*`, `G`, `G_prev`, `H_prev_*`, `F_prev`, `data_prev` | `acc_d`, `acc_s` (rgb, ĥ), `F`, `data` | 4 |
| R3 | `mips` | `acc_*`, `G` | mip atlases `M_d`, `M_s` (rgba16f), `M_z` (r32f) | 3 |
| R4 | `historyFix` | `acc_*`, `M_*`, `G`, `F`, `data` (rw) | `fix_d`, `fix_s`; `data` in place | 3 |
| R5 | `blur` | `fix_*`, `G`, `data` | `blur_d`, `blur_s` | 2 |
| R6 | `postBlur` | `blur_*`, `acc_*` (centre only), `G`, `data` | `H_d`, `H_s` = next frame's history | 2 |
| R7 | `stabilize` | `H_*`, `S_prev_*`, `G`, `G_prev`, `data` | `S_d`, `S_s` (+ remodulated outputs if asked) | 2–4 |

**8 dispatches** per frame for diffuse + specular (RTG2 has 7; our extra one is `prepare`,
fusable into R1 later). Every dispatch stays within the default 4 storage textures.
Formats and buffer rotation: §10.
**v0.6:** with the default `historyFix: 'spatial'` R3 `mips` is not dispatched and the depth atlas is not allocated:
**7 dispatches** (`prepare` + 6; `recurrentPassCount` reports the 6 recurrent passes, 7 with `'mips'`, one fewer for
the occlusion kinds, which have no pre-blur).

**v0.1: implementation choices that apply to every pass** (same outputs, less time; TASKS
recurrent 5, 7; LESSONS; commit 25c80aa):
- **Affine taps (R-4).** The kernel axes `T·R_w`, `B·R_w` are projected once at the centre to
  a screen-space Jacobian, and each tap's pixel is `p + J·K_i` instead of projecting each
  world tap. The plane distance of a tap is linear in its pixel for a fixed tap depth
  (`dot(n, X_q) = z·(a0 + ax·qx + ay·qy)` in perspective), so it costs a few FMAs. Identical
  PSNR, part of 3.86 → 2.92 ms diffuse. The screen-offset cap is `2·max(R_max, R_pre)` (v0:
  `2·R_max`, which silently collapsed the pre-blur when R_max was swept small).
- **Branchless taps.** Clamp the tap coordinate, issue every load, zero rejected weights with
  `select`. Temporal 0.74 → 0.56 ms, blur 0.50 → 0.34 ms.
- **Workgroup-shared 10×10 tiles** (8×8 workgroup + 1-px halo) for the 3×3 neighbourhoods of
  R2 (detector), R4 (anti-firefly, fast clamp) and R7 (clamp): joint temporal −0.20 ms,
  history fix 0.82 → 0.47 ms, stabilize −0.04 ms. With tiles, the mip-repair code no longer
  costs occupancy, so it stays in R4 (v0.1 drops the "move it to an indirect dispatch" lever).
- **No depth slope** in recurrent-only pipelines (prepass 0.18 → 0.10 ms, §1.3).

**v0.2: the budget work after v0.1** (1b49e75; M2-M3 §4, joint diffuse + specular on the dev
page; each step measured alone; quality on 4 paths at 1080p):

| change | v0.1 | v0.2 (built) | ms | quality |
|---|---|---|---|---|
| tap counts per pass (structural options `preBlurTaps` / `blurTaps` / `postBlurTaps`, 4 or 8) | 8 everywhere | **pre-blur 8 diffuse / 4 specular, blur 8, post-blur 4** (§5.9) | post-blur −0.41, specular pre-blur −0.08 | post-blur +0.00 … +0.06 dB both signals; specular pre-blur ±0.15 (diffuse would lose 0.5 dB, stays 8); 4-tap blur −0.07 dB / +5 % flicker for −0.40 ms: option only |
| reprojection (C-6/C-7) | shared core: per-tap unprojection, pairwise-averaged normal | **recurrent-only reprojection**: linear unprojection with the previous projection, plane test against `{Xp, np}` (current normal only), distance linear in the tap pixel, backfacing rejected | −0.11 | within 0.03 dB |
| 2×2 history taps in R7 | branchy | branchless, like R2 | stabilize 0.78 → 0.56 | identical |
| R7 history filter (diffuse) | Catmull-Rom | **bilinear** for diffuse; specular keeps Catmull-Rom (§5.11) | −0.08 | diffuse identical; specular bilinear −0.05 … −0.16 dB |
| `shader-f16` kernel taps | — | not kept | −0.11 | −0.2 dB on HDR (dev-page diffuse); f16 weights with f32 sums were slower |

Joint recurrent: 5.41 ms (T2 state, before virtual motion; v0.1 quoted this number) → 7.00 with the first virtual motion →
**4.44 ms** after the dead options were removed, the virtual fetch went bilinear, the tiles,
`slope: false` and the table above (M2-M3 §4 has every row). Skeleton (trivial kernels, same
bindings): 0.85 ms.

### 5.2 Common definitions

```
pixSize(d)  = 2·d / (P[5]·H)        (orthographic: 2 / (P[5]·H))          world size of one pixel at depth d
v           = −normalize(X)          view vector, out of the surface;  NoV = max(dot(n, v), 1e-4)
α           = r²                     diffuse uses r = 1
θ_L(α)      = atan(α · sqrt(E / (1 − E))),  E = lobeFraction = 0.75      GGX lobe half-angle (R-1)
F_dom(α)    = (1 − α)·(sqrt(1 − α) + α)                                  dominant-direction factor (R-2)
D           = normalize(lerp(n, reflect(−v, n), F_dom(α)))               specular dominant direction
A_n         = saturate(A / A_cap)
W(x)        = smoothstep(0, 1, saturate(1 − x))                          weight shape, RTG2 Eq. 49.3 with a = 1/tolerance, b = 0
lum(c)      = dot(c, (0.2126, 0.7152, 0.0722))
```

**R-1 Lobe half-angle (D4e).** Our derivation from the GGX NDF: the fraction of
projected microfacet area within angle θ of the normal is `tan²θ / (α² + tan²θ)`; setting it
to E gives `tan θ = α·sqrt(E/(1−E))`. With E = 0.75 (the fraction RTG2 p.841 names):
θ_L = 60° at r = 1, 23° at r = 0.5, 4° at r = 0.2. This replaces the three conflicting
forms in reblur.md §4.4 (GTC20's 90°·α/(1+α), the FB p.72 form, and RTG2's call, which is
a listing). Tune: E ∈ [0.5, 0.9].

**R-2 Dominant direction (D4f).** Frostbite's simple fit (Lagarde & de Rousiers 2014,
Listing 22, p.71), which the authors found to perform better than their accurate fit, fed
with **GGX α** (FB's `roughness` is α). Mirror: F = 1 (D = reflection); r = 1: F = 0 (D = n).
Tune on captures: feeding perceptual r instead.

### 5.3 R0 `prepare`

Writes `G` (C-5). Nothing else; no signal processing here.

### 5.4 R1 `preBlur` (D1)

Purpose: redistribute outliers and densify the 1-spp input before it enters the history
(RTG2 §49.5.1).

- Front end per tap: F-1 sanitize, F-2 demodulate if needed, F-3 normalize hitT → ĥ.
- Kernel: the shared 8-tap disk (R-3) on the world-space plane (R-4), **static** (no
  per-pixel rotation; RTG2 §49.5.5), centre included.
- Radius (D1): `R_pre_px = 15·(H/1080)` diffuse, `10·(H/1080)·f_r(α)` specular (R-5);
  converted to world with `pixSize(d)`. Constant per pixel, i.e. world radius grows with
  distance like a screen-space blur. **D1b:** clamped by `c_h·h̃_prev` (R-5) where
  `h̃_prev` is last frame's **denoised** hit distance: the alpha of `H_prev` at the
  nearest texel to `uv_prev` (C-6), if that texel passes the plane test (C-7); otherwise no
  hit clamp. Raw hitT is too noisy to size a kernel (RTG2 p.837), and a pre-blur bias is
  permanent (the converged result is an average of pre-blurred frames), so contact regions
  must not be pre-blurred wide. Tune: diffuse [0, 30] px, specular [0, 20] px.
- Weights: `w_geom`, `w_normal`, `w_rough` (spec) at **A = 0** tolerances (R-6). No
  hit-distance weight (raw ĥ), no luminance weight (redistribute, don't reject).
- ĥ passes through **unfiltered** (GTC20 s.60: hit distance denoised in all passes except
  pre-blur).

**v0.1 (R1 as built; TASKS recurrent 3, 6):**
- Diffuse radius **25 px** at 1080p (v0: 15). Test bed +0.10 dB (per-frame mean). Specular
  stays 10 px·f_r (5 / 20 px measured worse in M3). The bias is permanent (§12, the
  lower-priority pre-blur item: look at contact GI before freezing).
- **D1b guide:** the nearest reprojected texel's denoised ĥ is used when its depth is within
  **5 % relative** of the expected previous depth (v0: the C-7 plane test). It only sizes a
  kernel, and the cheaper test keeps the loads parallel. Not measured separately.

**v0.2:** specular pre-blur uses **4 taps** (R-3's taps 0, 2, 4, 6: two antipodal pairs, still
zero-mean), diffuse keeps 8: specular ±0.15 dB for −0.08 ms joint, diffuse would lose 0.5 dB (§5.1 v0.2). The
occlusion-only mode has no pre-blur pass (§8.2).

### 5.5 R2 `temporal` — diffuse

- Reproject `H_prev_d` (C-6, C-7, C-8 with Catmull-Rom), A per C-9, `A_cap = 31`.
- `acc_d = lerp(H_d, pre_d, 1/(1 + A_d))` for rgb **and ĥ** (ĥ accumulates with the signal's
  own A: long accumulation gives good AO; the responsive hit distance lives in `F`).
- Fast history (C-10): `F_prev` reprojected with custom bilinear;
  `F.(lum_d, ĥ_d) = lerp(F_prev, (lum(pre_d), ĥ_pre), 1/(1 + min(A_d, A_fast)))`.
- No variance clamp here (RTG2 p.834: the pre-blurred signal is too noisy for a useful clamp).
- **v0.1:** the current-frame detector C-10b runs here, between the A update and the
  accumulation, so the accumulation already uses the shortened A. Catmull-Rom per C-8 v0.1.
  `A_cap = 31` kept: 15 / 31 / 63 measured +0.11 / 0 / −0.02 dB with v0's anti-lag and −0.04
  dB for 31 vs 15 with ours, i.e. flat (TASKS recurrent 4).

### 5.6 R2 `temporal` — specular (M3; D12) — as built (v0.2)

Two history candidates, surface and virtual motion, blended (RTG2 §49.8). The functions
below are **our design** built from the chapter's prose properties; the listing formulas
transcribed in reblur.md §4.2 are not used. **v0.2:** v0.1 left this section as designed
while T3 was working. It now describes `temporalSpecular` in `src/shaders/recurrent.ts`
(a787b20, 25c80aa, 1b49e75) and gives each change with its measurement (M2-M3 §5: 1080p live
specular PSNR on `glossy` / `orbit`, per-frame mean, the metric T3 tuned on).

**R-7 Parallax** (RTG2 §49.8.1 prose, Fig. 49-5): `π = tan(angle(v_cur, v_prev))` with
`v_cur = normalize(X)` and `v_prev = normalize(Rc_prev · Xp)` (the point relative to the
previous camera, from C-6, so object motion is included). `π = 0` under pure rotation.
Per frame; no fps normalization (constants are tuned on 60 fps captures). Built as written.

**R-8 Surface-motion frame cap.** RTG2 p.834 requires a cap that is smaller for low
roughness, small |n·v|, and high parallax. Ours, from a lag argument: the reflected image
slides across the surface by about π per frame; history stays sharp while the accumulated
slide stays inside the lobe half-angle:

```
A_spec = min(A_cap, k_s · θ_L(α) · NoV^κ / max(π, 1e-4))        k_s = 1 (tune [0.25, 4]), κ = 0.5 (tune [0, 1])
A_surf = min(A_s, A_spec)                                         A_s after the +1 of C-9 (D12d: post-increment)
C_surf = lerp(H_surf, pre_s, 1/(1 + A_surf))
```

Examples: π = 0 → full history even on mirrors (rotation is reprojected exactly); r = 0.05
with any translation → ~1 frame; r = 0.32 strafing 1 cm/frame at 2 m → full. Built as written
(`specCap`; SVGF specular uses the same cap, S-1).

**R-9 Virtual position, with curvature (D12c built in v0.2).** The reflected image point along
the view ray (the "virtual image" of RTG1 ch. 25 p.451 and Stachowiak 2015), pulled back to the
surface by the dominant factor (RTG2 p.835–836 prose: F → 0 resolves virtual to surface
motion). v0 assumed a flat reflector; the built version corrects the distance with the mirror
equation (1/d_o + 1/d_i = 2/R, as RTG1 ch. 32 §32.4.3 uses it for reflection motion), with the
curvature estimated from neighbouring normals:

```
h̃      = denormalize(lerp(F_prev.ĥ_s, ĥ_pre, 1/(1 + min(A_s, A_fast))))   this frame's fast hit distance (RTG2 p.837 prose)
κ      = mean over the 4 axis neighbours q that pass the 2 % plane test of dot(n_q − n, X_q − X) / ‖X_q − X‖²   (convex > 0)
d_v    = h̃ / max(1 + 2κ·h̃, 0.05)
X_virt = X + normalize(X) · d_v · F_dom(α)
uv_virt = project(prevProjection, R_prev · (X_virt + Δcam))
```

Curvature: `glossy` 32.62 → 33.60 dB (mirror bin 30.5 → 32.1); isotropic κ, no incidence-angle
term (our simplification). Static-world assumption for the reflected scene (moving reflectors
and reflected moving objects lose confidence instead).

**R-10 Virtual history and confidence (D12a).** `H_virt` = custom-weighted bilinear at
`uv_virt`. Tap validity = plane test against the **current surface plane** `{Xp, np}` (a flat
reflector's previous texels at `uv_virt` lie on that plane), its distance linear in the tap
pixel like the kernels (no pairwise normal average). Then:

```
v_g   = Σ b_i·v_i                                   valid fraction of the footprint
n̄_v, r̄_v, ĥ̄_v = valid-weighted averages at uv_virt of previous normal, roughness and F_prev.ĥ_s
c_v   = inScreen(uv_virt) · v_g
      · W( acos(n·n̄_v) / (0.5·θ_L(α) + 1°) )        reflections move twice as fast as normals
      · W( |r − r̄_v| / (0.05 + 0.25·r) )
      · W( |ĥ̄_v − h̃_n| / (0.05 + 0.25·r) )          h̃_n = the normalized h̃ of R-9; hit distance must agree in the reflected world
```

**v0.2:** built as designed, with two measured choices: **bilinear only** (Catmull-Rom on the
virtual fetch: +0.04 dB for 0.13 ms, dropped in 25c80aa) and the plane test above (cheaper than
C-7, identical output). Option names: `virtualAngleScale` 0.5, `virtualHitTolerance` 0.05,
`virtualHitToleranceRoughness` 0.25.

**R-11 Virtual clamp (D12b).** `μ`, `σ` per channel of `pre_s` (rgb and ĥ) over its
geometry-valid 3×3 neighbourhood.

| | v0 | v0.2 (built) | evidence |
|---|---|---|---|
| clamp | `lerp(clamp(H_virt, μ ± 2σ), H_virt, c_v)`: confidence decides whether to clamp | **always clamped**, window `μ ± γ·(1 + 2·c_v)·σ`, γ = 1 (`virtualClampSigma`): confidence widens the window | +0.07 / +0.07 dB. Mirror input is clean, so a tight window costs nothing there and catches wrong virtual fetches; RTG2 p.837 prose ("confidence controls how hard virtual history is clamped") is read as the window width |

**R-12 Blend.** As designed:

```
α_surf = 1/(1 + A_surf)
α_virt = lerp(1/(1 + min(A_s, A_fast)), 1/(1 + A_s), c_v)   // no parallax penalty; low confidence → fast (RTG2 p.837)
m      = F_dom(α) · inScreen(uv_virt) · [v_g > 0]            // amount of virtual motion (RTG2 p.837 prose)
C_virt = lerp(H_virt, pre_s, α_virt)
acc_s  = lerp(C_surf, C_virt, m)                             // rgb and ĥ
α_next = lerp(α_surf, α_virt, m);   A_s ← 1/α_next − 1       // blend in α-space: α is the actual weight
```

If the surface footprint is fully invalid: `A_s = 0`, `acc_s = pre_s`, `m = 0`.

**v0.2: what surrounds the blend, as built.**
- **Fast history.** Fast luminance follows the blended reprojection (`F.lum ← lerp(F_surf.lum,
  F_virt.lum, m)`); the fast ĥ stays surface-reprojected because it sizes R-9 (v0: both
  surface-reprojected). The occlusion mode's SO moves the fast ĥ too (§8.2).
- **Current-frame detector (C-10b) for specular** runs before the R-8 cap and compares the 3×3
  input mean with the **blended** history `lerp(H_surf, H_virt, m)`. Two specular changes, both
  measured: the floor is `A_fast·f_r(α)` instead of `A_fast` (mirror input is nearly noise-free,
  so a mismatch drops a mirror to ~0 history; +0.1 dB `orbit`), and the window is centred on
  `μ = lerp(own value, 3×3 mean, f_r(α))` instead of the 3×3 mean (a clean mirror's 3×3 mean is a
  blur of its reflected edges; `light` mirror bin 34.8 → 40.7 dB, `orbit` +0.6). The same
  centring applies to C-10 in the history fix (§5.8).
- **`data` stores `m·c_v`**, not `m` (§5.12). Its only consumer was R7's virtual candidate,
  which is gone (§5.11).

**Steps and their effect** (M2-M3 §5; A-SVGF `auto` v1 = 34.63 / 33.80 on the same pages):

| step | glossy | orbit |
|---|---|---|
| T2 interim (surface motion only) | 31.56 | 31.27 |
| + virtual motion R-9…R-12 as in v0 | 32.62 | 30.49 |
| + curvature (D12c) | 33.60 | 30.37 |
| − R7 virtual candidate, `m·c_v` in `data` | 34.56 | 32.23 |
| + clamp always on, window γ(1 + 2c_v)σ | 34.63 | 32.30 |
| + detector floor A_fast·f_r | 34.66 | 32.40 |
| + specular R_max 30 px, R_min·f_r (§5.9), window centred on the pixel as r → 0 | 34.92 | 32.85 |
| final, after the budget work (4-tap pre/post-blur, bilinear virtual fetch) | 34.80 | 32.85 |

Virtual motion on vs off in the final design: `glossy` +2.75, `orbit` +1.10, `light` +0.21 dB.
Glossy kernel elongation κ_e 0 / 0.75 / 1: ±0.1 dB (0.75 kept). Tried and dropped (each ±0.2 dB
or worse; PROVENANCE M3 rows): gating virtual motion by the surface candidate's parallax loss,
m = F_dom², the slow ĥ for the virtual distance, a luminance weight with predicted noise, radius
∝ (1+A)^−p, other R_max / pre-blur radii / A_cap / N_stab, anti-lag σ variants, firefly
thresholds, an input clamp.

**Result** (pooled, 7 paths): specular 34.10 dB vs SVGF 33.46 and A-SVGF auto v2 35.04; ahead of
plain SVGF on 5 of 7 paths, of A-SVGF auto only on `glossy` (+0.17). M1's two SVGF failure modes:
mirror over-blur fixed on a static camera (`light` r < 0.15: 34.4 → 40.8 dB; A-SVGF 42.5) and
level with A-SVGF under motion; glossy-floor lag fixed (`glossy` r < 0.35: SVGF 28.1, A-SVGF 34.8,
recurrent 35.7). The remaining gap is at mid/high roughness on static-camera paths (`light` /
`object` r < 0.6: −0.9 / −1.8 dB vs A-SVGF) and in flicker under motion (+15…40 %), where A-SVGF's
short history plus a 5-level variance-guided à-trous wins (M2-M3 §2, §5).

**v0.6: reflected-world disocclusion** (RM §3, against the analytic mirror-image oracle). On clean mirrors virtual
motion produces a **leading ghost** and duplicate images: the far image sits 5.6 px *ahead* of the oracle, extra blobs
on 36 of 40 moving frames, reflector region 29.6 vs 38.5 dB for A-SVGF. Background pixels next to a reflected object
reproject, by their own far hit distance, onto where the object's image was; R-10's confidence only shortens that
history to A_fast = 3 frames, and R-11's 3×3 clamp lets a high-contrast image through. With `virtualMotion: false` the
same filter tracks the mirrors; virtual motion still gives the best centroid at r 0.1. Candidate (TASKS, recurrent
owner; not built): SVGF's `reflectionHitTest` per-tap test (§4.7) inside the virtual footprint, dropping failed taps
instead of keeping 3 frames.

**v0.7: R-10b virtual hit test, `virtualHitTest` (default true since f649a50; T6 §7; our design after SVGF's
`reflectionHitTest`).** A virtual-footprint tap (R-10) is dropped when its stored fast ĥ differs from this frame's
pre-blurred ĥ by more than `a·(0.05 + 0.25·r) + b·spread₃ₓ₃(ĥ_pre)`, with a = 2, b = 1 (`tune.virtHitTestA/B`; a = 1 / 4
and b = 0 / 2 measured): R-10's ĥ tolerance plus this frame's 3×3 spread (the recurrent history stores no spread). Where
every tap fails there is no virtual candidate, and the surface history with R-8's cap remains (~1 frame on a mirror under
camera motion). Measured on the reflection paths: near-image duplicates 36 → **0** of 40 frames (`rm-cam-plane`),
31 → 0 (`rm-obj-convex`); moving-object trail 27.3 → 11.6 px; the turning mirror's far image 7.30 → 2.25 px off, the
concave far image 6.31 → 1.99; reflector region +0.3 … +4.9 dB on the mirror paths, glossy paths unchanged. Rule 9
(recurrent): 7 paths at 1080p specular +0.061 dB (worst `light` −0.027), FLIP −0.5 %, flicker −1.2 %; 4096 spp −0.001;
real captures +0.023, boil +2.1 % (≤ 4.7 % per capture); cost +1.2 % (single signal). **Not fixed: `rm-cam-plane`'s far
image still leads by 5.3 px** (no tolerance moves it below 4.2 px): the taps there agree, so it is not a disocclusion but
an error in R-9's distance itself, whose fast ĥ blends the marker's and the background's distances at the image edge.
Open in TASKS (size R-9 from the pixel's own unblurred ĥ, or a 3×3 minimum). `OcclusionDenoiser`'s SO keeps false.

### 5.7 R3 `mips` (D7e)

- Levels 1–3 below the base (4 levels in total: base + 3), which reconciles RTG2's "first
  four mip levels" (text) with "first 3 mip levels" (figure). Tune: add level 4.
- One dispatch, 16×16 workgroups, shared-memory reduction 16×16 → 8×8 → 4×4 → 2×2
  (RTG2 §49.5.3: single pass in shared memory).
- **Averages over non-sky pixels only** (weight `d > 0`), for `acc_d`, `acc_s` (rgb + ĥ) and `d`.
- **R-13 Atlas layout** (to stay within 4 storage textures): all three levels of one signal
  go into one 2D texture: level 1 at (0, 0), level 2 at (⌈W/2⌉, 0), level 3 at
  (⌈W/2⌉, ⌈H/4⌉); atlas size (⌈W/2⌉ + ⌈W/4⌉) × ⌈H/2⌉ (0.375 of the base area). The
  signal atlases reuse a free full-size rotation buffer (§10); the depth atlas is its own
  `r32float`. History fix reads atlases with `textureLoad` only (no hardware filtering
  across regions).

### 5.8 R4 `historyFix` (D7, D8, D9, D11)

Order per pixel and signal: (a) mip repair, (b) anti-firefly, (c) fast-history clamp and
anti-lag.

**(a) Mip repair (D7).** Only where `A < A_fix`, `A_fix = 3` (RTG2 p.829: full
reconstruction lasts 1–3 frames). Tune [2, 6].

```
ρ = 1 (diffuse) or r (specular, perceptual)                   // mirrors start near the base level (GTC20 s.35)
L = floor(3 · saturate(1 − A/A_fix) · ρ + 0.5)                // GTC20 s.35 structure, L_max = 3
while L ≥ 1:
    f  = (p + 0.5)/2^L − 0.5;   3×3 texels t around round(f)          (D7d: 3×3 per RTG2 p.829)
    w_b = tent(f − t) with half-width 1.5 texels
    w_z = W( |d_mip(t) − d| / (τ_fix · 2^L · d) ),  τ_fix = 0.02     (D7b; viewZ-only weights, RTG2 p.829)
    if Σ w_b·w_z / Σ w_b ≥ 0.25:  C ← Σ w_b·w_z·C_t / Σ w_b·w_z;  break     (D7c)
    L ← L − 1
```

Tune: τ_fix [0.005, 0.05], weight-sum threshold [0.1, 0.5]. The repaired value replaces the
accumulated one (rgb and ĥ). Diffuse: A = 0 uses mip 3 (8×8), A = 1 mip 2, A = 2 mip 1.

**(b) Anti-firefly (D9).** Our rank-based clamp in the spirit of rank-conditioned rank
selection (RTG2 p.830 names Hardie & Barner 1994; we have not read it): over the 8
neighbours of `acc` that pass `w_geom` at A = 0 tolerances, take the **second-largest
luminance** `l_(2)`; if the centre's `l > k_ff·l_(2)`, scale its rgb by `k_ff·l_(2)/l`.
Needs ≥ 4 valid neighbours. `k_ff = 1.5`, tune [1, 4]. Skipped for specular with
`r < 0.25` (sharp highlights are legitimate and mirror input isn't noisy). ĥ untouched.

**(c) Fast clamp and anti-lag (D8, D11):** C-10 exactly. "Faster history" (D8c) = `F`, a
second accumulation with cap `A_fast = 3`; neighbourhood 3×3, γ = 2 (D8a). Writes the
reduced A into `data` in place (`r32uint` read-write, own pixel).
**v0.1:** window `γ·σ_f/√N`, γ = 1 (C-10 v0.1, +0.37 dB per-frame mean).
**v0.2 (specular branch as built):** the window is centred on `μ = lerp(own fast value, 3×3
mean, f_r(α))` for luminance and ĥ, so mirrors are compared with themselves (a clean mirror's
3×3 mean blurs its reflected edges; `light` mirror bin 34.8 → 40.7 dB, §5.6). The occlusion
kinds clamp the slow ĥ itself into the window (§8.2).

**v0.5: `historyFix: 'mips' | 'spatial'`** (T1 §5.2; option, default `'mips'` = (a) above,
byte-identical). `'spatial'` (Dennis's lead; our design from S1 §4.2–4.3 and RTG2 §49.5.4 prose)
replaces step (a): young pixels (A < `historyFixFrames` 3) are rebuilt from their own accumulated
value plus 16 disk taps (Vogel golden-angle spiral, rotated with the blur's animated Bayer angle) of
**this frame's full-resolution accumulated signal**, weighted by the plane distance at the A = 0
geometry tolerance × the normal angle (`W` of cos, scale 0.9), radius `historyFixRadius` ·
2^(3(s − 1)) px with s = (1 − A/A_fix)·ρ (ρ = r for specular, as (a)'s level choice), i.e. 8 → 4 → 2
px over the first three frames for diffuse; no repair under 1.5 px or below 0.5 total tap weight.
No R3 `mips` dispatch and no depth atlas (one dispatch fewer, −1.5 B/px).

| | `'mips'` (default) | `'spatial'` |
|---|---|---|
| 1080p, 7 paths, pooled: diffuse / specular / AO / SO | 37.76 / 34.03 / 37.47 / 36.73 | **37.88 / 34.10 / 37.61 / 36.79** (every path gains or ties, SO −0.06 … +0.30) |
| 14 captures, pooled diffuse / specular | 36.84 / 33.65 | **37.51 / 34.07** (young pixels +0.8 … +1.7 dB, boundaries +1.2 … +4.6, FLIP −1 … −8 %) |
| frame right after a cut (1080p, diffuse) | 37.85 | **36.59** (better from the next frame on; at a path's first reset better from frame 0) |
| young-pixel boil | 0.0012–0.0037 (a third of SVGF's and of the reference's own) | 0.0020–0.0051 (+4 … +70 %, still ≤ SVGF's 0.0044–0.0053); settled boil +6.6 % on the real scene |
| `historyFixRadius` 4 / 6 / **8** / 12 / 16 / 24 (`t1-pan` young, diffuse / specular) | (mips 34.02 / 32.55) | 35.39 / 32.34 · 35.35 / 33.77 · **35.25 / 33.85** · 35.00 / 33.84 · 34.79 / 33.63 · 34.38 / 33.22 |

Cost within noise on a contended bench (T1 §5.5). Verdict: better on every PSNR, FLIP and boundary
measure and leaner, but it **fails rule 9's boil clause** (the mip fill was unusually still) and loses
the single frame after a cut, so `'mips'` stayed the default and §12 item 16 asked Dennis. It still trails
SVGF's young-pixel handling (`t1-pan` diffuse 35.25 vs 35.80).

**v0.6: default `historyFix: 'spatial'`** (Dennis, decisions page q19 (a), 2026-10-26; rule 9's boil clause amended
by q20 (a): a boil increase counts only if it ends above both the clean 4096-spp reference's own boil and the shipped
default's, and the spatial fix's young boil stays at or under A-SVGF's on every window, E1b §3.1). `'mips'` remains
available (`historyFix: 'mips'`), with step (a) and the R3 mips pass exactly as above. The default output is
byte-identical to the former explicit `historyFix: 'spatial'`. Pass counts of the resource reports now follow the
mode (6 dispatches with `'spatial'`, 5 for occlusion).

**v0.6: the dense A = 0 repair, default `historyFixDense: 4` + `historyFixDenseCap: 'mip'`** (T1b; options in
474619c / f0a2872, defaults since bc30575 in `resolveRecurrent`, so radiance and occlusion alike; byte check: the new
default = the explicit options on `std540-cut`, `recurrent` and `occlusion-recurrent`, 26 / 26 files).
`historyFixDense: r` — A = 0 pixels average every pixel within r px (weights as the disk: plane distance at the A = 0
tolerance × normal angle; radius capped by the disk's r0·2^(3(ρ−1)) with `historyFixDenseCap: 'disk'`, or by D7's
level-L tent 1.5·2^L, L = floor(3ρ + 0.5), with `'mip'`, which differs only for specular / SO), read from a (8 + 2r)²
workgroup tile of depth, normal and acc that only workgroups holding an A = 0 pixel load (`workgroupUniformLoad`;
r clamped to 7 by the 16 KB workgroup-memory default); A ≥ 1 keeps the disk; 0 = the 16 disk taps only. Why: the
`'spatial'` default lost the frame right after a cut (1080p, 4096 spp: diffuse −2.02 dB, specular −0.68, SO −1.43 vs
the mips) because on a full reset every disk tap is also A = 0, so it averaged 17 one-frame values where the level-3
mips average hundreds; not footprint, not ĥ (RTG2 §49.5.4: the mips "emulate a high rpp input"). With 49 dense values
the cut frame beats the mips on every signal (diffuse **+0.46 dB**, specular +0.16, AO +2.84, SO +0.08). Rule 9
against the `'spatial'` default (T1b §4): 7 paths at 1080p (4096 spp on five) diffuse +0.118 pooled / +0.34
disoccluded, AO +0.292 / +0.70, SO +0.111, specular +0.005 (worst path −0.003); 26 captures diffuse young +0.40;
FLIP and flicker equal or lower; boil equal or lower in every region of every capture. Cost: +0.11 … +0.13 ms per
frame (+5 … +7 % of a single-signal filter; the per-workgroup A = 0 test, its barrier and the larger workgroup memory
on every workgroup), +1.3 ms once on a reset frame (history fix 1.17 → 2.43 ms on the cut frame; the mips 0.62); no
memory. Native-GPU occupancy is re-timed in round 4. Rejected / diagnostic options (default off): mip fallbacks
(`historyFixMips`, they fix the cut frame but damage the next frames and the wide reveal by −3.9 dB), mip values
clamped to the taps' noise, extra rings (`historyFixWideRing(s)`, `historyFixWideUse`), age weights
(`historyFixAgeWeight`), `youngBlurTaps`; 64 / 128 scattered taps reach the same quality at 5–12 ms per reset frame.

### 5.9 Spatial kernel (R5, R6, and R1's shape)

**R-3 Poisson disk (D3a).** 8 taps in 4 antipodal pairs, from a golden-angle (Vogel 1979)
spiral of 4 points with radii `sqrt((i + 0.5)/4)`, mirrored. Zero mean (no shift when
used unrotated), minimum spacing 0.425 of the radius:

| i | x | y | i | x | y |
|---|---|---|---|---|---|
| 0 | 0.3536 | 0.0000 | 4 | −0.3536 | 0.0000 |
| 1 | −0.4515 | 0.4137 | 5 | 0.4515 | −0.4137 |
| 2 | 0.0691 | −0.7875 | 6 | −0.0691 | 0.7875 |
| 3 | 0.5691 | 0.7423 | 7 | −0.5691 | −0.7423 |

Plus the centre pixel (weight 1 before the bilateral terms). No distance falloff (uniform
disk; recurrence smooths). Tune: add `exp(−3u²)` falloff.

**v0.2: tap counts per pass** (structural options, compiled in; 4 = taps 0, 2, 4, 6, two
antipodal pairs): pre-blur 8 diffuse / 4 specular, blur 8, post-blur 4 (both signals). Evidence
in §5.1 v0.2: the 4-tap post-blur is neutral (+0.00 … +0.06 dB) for −0.41 ms; `blurTaps: 4`
(−0.40 ms, −0.07 dB, +5 % flicker) is an option, not the default.

**D3b rotation (blur only).** `φ = 2π · fract(B4[py & 3][px & 3]/16 + frameIndex · 0.6180339887)`,
`B4 = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]` (4×4 Bayer, animated with the
golden-ratio additive sequence; RTG2 §49.5.5 says animated 4×4 Bayer, ALU only; the
golden-ratio animation is RTG II ch. 24's recommendation for blue noise). Pre- and
post-blur: φ = 0.

**R-4 Kernel plane (RTG2 §49.9 prose, GTC20 s.38–40).** Axis `a = reflect(−D, n)`: equals
`n` for diffuse (tangent plane) and `v` for a mirror (screen plane).

```
if |dot(a, n)| > 0.999:  (T, B) = orthonormal basis of n     (Duff et al., JCGT 6(1), 2017)
else:                    T = normalize(cross(n, a));  B = cross(a, T)
T *= s_T,  s_T = 1 − κ_e · (1 − NoV) · 4r(1 − r)              κ_e = 0.75, tune [0, 1]
X_i = X + R_w · (K_i.x·T + K_i.y·B)       (K_i rotated by φ)
```

`T` is perpendicular to the plane of incidence, so shrinking it elongates the kernel along
the plane of incidence (glossy streaks), most at mid roughness and grazing view; mirrors and
diffuse stay isotropic. The elongation function is ours (the chapter's is in a listing).
Each `X_i` is projected with the current view-projection; the tap reads the pixel it lands
in (`textureLoad`); a tap landing on the centre pixel or off-screen gets weight 0; screen
offsets longer than `2·R_max_px` are scaled back.

**R-5 Radius (D2).**

```
R_w  = max( min( R_max_px · f_A · f_r(α) · pixSize(d),  c_h · h̃ ),  R_min_px · pixSize(d) )
f_A  = 1/(1 + A)                                    (GTC20 s.20–22)
f_r  = 1 (diffuse);  sqrt(saturate(α / 0.25)) (specular: 0 at mirrors, 1 from r = 0.5)
c_h  = 1 (diffuse);  tan(θ_L(α)) (specular: the lobe's footprint at the hit point)
h̃    = denormalize(centre ĥ of this pass's input)  (the filtered hit distance)
R_max_px = 30 · (H/1080), R_min_px = 1             tune: R_max [10, 60], R_min [0.5, 2], c_h diffuse [0.5, 3]
```

The `c_h·h̃` clamp gives contact hardening: GI and reflections of nearby geometry stay sharp
(RTG2 p.830 lists hit distance as a radius input; GTC20 s.60 shrinks the radius for short
hits; the lobe-footprint form is ours).

**v0.1:** diffuse `R_max_px` = **45** at 1080p (v0: 30): test bed +0.17 dB (TASKS recurrent 3).
Projection of the taps per §5.1 v0.1 (affine).

**v0.2 (M3, M5):**

| item | v0.1 | v0.2 (built) | evidence |
|---|---|---|---|
| specular R_max | 30 px (in flux) | **30 px** confirmed | 45 → 30: +0.13 dB `orbit`, +0.7 dB disoccluded |
| specular R_min | 1 px | **R_min · f_r(α)**: no floor on mirrors (`specularMinRadiusScale` 1) | +0.5 dB at r < 0.15 on `light` |
| occlusion radii | radiance | AO R_max **20 px**, R_min **2 px** for AO and SO (§8.2) | AO +0.35 dB, contact +1.3 |
| radius ∝ (1 + A)^−p, p < 1 | — | tried, not kept | −0.1 … −0.5 dB |

**R-6 Weights (D4).** `w = w_geom · w_normal · w_rough · w_hit` (RTG2 Eq. 49.2), each `W(x)`:

| weight | x | tolerance (tightens with A) | notes |
|---|---|---|---|
| geometry | `|dot(n, X_t − X)| / ‖X‖` | `τ_g = lerp(0.02, 0.005, A_n)` | plane distance (RTG2 p.841, Metro s.59); replaces GTC20's A_factor (D4d) |
| normal | `acos(dot(n, n_t))` | `θ_n = θ_L(α) · lerp(1, 0.25, A_n) + 1°` | g(A) = lerp(1, 0.25, A_n) (D4c); fast acos approximation is fine |
| roughness (spec) | `|r − r_t|` | `0.05 + 0.25·r` | our tolerance (GTC20 s.48 has another; RTG1 ch. 32 Eq. 14 a third) |
| hit distance | `|ĥ_t − ĥ|` | `τ_h = lerp(0.1, 0.5, r) · lerp(1, 0.5, A_n)` | D4b: our formula on normalized ĥ (a relative measure by construction); not in pre-blur |

Tune each tolerance's endpoints by ×[0.5, 2]. Sky taps: 0.

### 5.10 R5 `blur` and R6 `postBlur`

- R5: kernel R-3/R-4, rotated (D3b), radius R-5, weights R-6. Filters rgb and ĥ.
- R6: same, unrotated, radius scaled by how much the blur changed the signal (RTG2 §49.5.6):

```
δ    = |lum(blur) − lum(acc)| / (max(lum(blur), lum(acc)) + 1e-3)        (centre pixel)
R_w  = R5's R_w · lerp(0.5, 2.0, saturate(δ / 0.3))                       (D2c)
```

  Tune: base [0.25, 1], max [1, 3], δ₀ [0.1, 0.5]. R6's output is `H`, next frame's
  history (RTG2 p.830).
- **v0.2:** R5 uses 8 taps, R6 4 taps (§5.9 v0.2). The occlusion kinds measure δ on ĥ instead
  of luminance. A luminance weight in R5 (predicted relative noise k·f_r/√(1+A)) was tried for
  specular in M3 and removed (±0.1 dB, −1.7 dB at r ≥ 0.6), as in M2 for diffuse; a
  variance-guided (measured) luminance weight is untried (TASKS).
- **v0.6: ĥ is re-filtered every frame** (DL §3.2, §4). R6's output, rgb **and ĥ**, is next frame's history, so at
  steady state ĥ is a fixed point of "blend 1/32 of the raw ĥ, then blur", a wider effective blur than one pass, which
  pulls small contact ĥ toward the larger values around it: stored ĥ settles **+12 … +34 %** above its raw mean in
  contacts (knot 1.12, Bistro diffuse / specular 1.18 / 1.34) after ~150 frames, then stays flat (a plateau, not a
  drift; not f16). It widens the `c_h·h̃` radius cap that much in contacts. Candidate (our design, TASKS, low priority
  since recurrent is opt-in): keep the temporal (unblurred) ĥ as the history's ĥ, or a separate unblurred channel.

### 5.11 R7 `stabilize` (D10, D15)

Order: post-blur, then stabilization (RTG2 Fig. 49-3; D15 — GTC20 s.59's order is treated
as a slide artefact). Own history `S`, never fed back (RTG2 §49.5.7).

- Diffuse: reproject `S_prev_d` (C-6/C-7/C-8 with Catmull-Rom). Specular: surface and
  virtual fetches (virtual position recomputed with R-9 from `H_s`'s ĥ), blended by `m` from
  `data` (RTG2 p.831). Invalid → `S = H`.
- Clamp per channel to the 3×3 neighbourhood of `H` (geometry-valid neighbours):
  `w = γ_s·σ + β_s·μ`, `γ_s = lerp(1, 3, A_n)`, `β_s = 0.02·A_n` — "wider clamping if
  possible" (RTG2 Fig. 49-3) read as: wider once the pixel has a long, trusted history.
  Tune γ_s endpoints [0.5, 4], β_s [0, 0.05].
- `α_st = max(1/(1 + A), 1/(1 + N_stab))`, `N_stab = 7` (D10; tune [3, 31]); A is the
  signal's A after anti-lag (A_s for specular, so mirrors stabilize less).
- `S = lerp(clamp(S_prev), H, α_st)` for rgb and ĥ. Output = `S` (demodulated), or
  `S·ρ` / `S·E` written to separate output textures when `output = 'remodulated'`.
- No A reduction here (deviation from RTG2 §49.11, which runs anti-lag in this pass): our
  anti-lag lives in R4 (C-10), so A is written in one place and the blur radii of this
  frame already see the reduced A. A second, stabilization-based detector is a tuning
  option for later.

**v0.1 (R7 as built; TASKS recurrent 4, 7):**
- **Reuses R2's 2×2 validity** instead of re-running C-7: R2 stores the 4 tap-valid bits in
  `data` (§5.12), and R7 decodes them. Same reprojection, no second set of plane tests.
  Catmull-Rom when all 4 bits are set (C-8 v0.1).
- `N_stab = 7` kept: 3 / 7 / 15 measured about flat.
- Anti-lag is now in **two** places, R2 (C-10b) and R4 (C-10), both before the blurs; still
  none in R7.
- Specular: surface motion only (the virtual candidate measured −0.4 dB, §5.6 notes).

**v0.2 (R7 as built after M3):**

| item | v0 / v0.1 | v0.2 | evidence |
|---|---|---|---|
| specular history | surface + virtual fetch, blended by `m` | **surface fetch only** | the R7 virtual candidate has no validity test of its own; it cost 0.36–1.5 dB on `std540-orbit` replays; removing it (with storing `m·c_v`) gave live `orbit` 30.37 → 32.23, `glossy` 33.60 → 34.56 dB (per-frame mean). Keep virtual fetches only where a plane test and a confidence exist (R2) |
| history filter | Catmull-Rom (4-tap gated) | **bilinear for diffuse** (and occlusion), Catmull-Rom kept for specular | diffuse identical PSNR, −0.08 ms; specular bilinear −0.05 … −0.16 dB |
| 2×2 history taps | branchy | branchless (all loads in flight) | stabilize 0.78 → 0.56 ms joint |

### 5.12 `data` texture (D14)

`r32uint` per pixel: `A_d` (10 bits, fixed point A·16, max 63.94), `A_s` (10 bits), `m`
(12 bits unorm). Written by R2 (write-only), updated in place by R4 (read-write, which core
WebGPU allows for `r32uint`), read by R5–R7 and next frame's R2 (bilinear decode of 4 texels
for A). GTC20 s.20 hints at a normalized A; the fixed-point packing is ours.

**v0.1:** `m` shrinks to **8 bits** and the top 4 bits hold R2's 2×2 tap-validity mask for R7:
`A_d (10) | A_s (10) | m (8) | mask (4)`.
**v0.2:** the 8-bit field stores `m·c_v` (virtual amount × confidence), written for R7's
virtual candidate, which was then removed (§5.11). No pass reads it today; the bits are free
for a later use.

---

## 6. Decisions for the 16 open items (reblur.md §7)

| # | open item | decision | rationale | tune |
|---|---|---|---|---|
| D1 | pre-blur radius | **v0.1: 25 px diffuse** (v0 15; +0.10 dB), 10 px·f_r specular (at 1080p, scaled by H), static disk, A = 0 weights; clamped by `c_h·h̃` from last frame's denoised ĥ when available (guide texel accepted by a 5 % depth test) | densify without permanent contact bias; raw hitT too noisy to size kernels | [0, 30] / [0, 20] px |
| D2 | blur / post-blur radius | R-5: `max(min(R_max·f_A·f_r·pixSize, c_h·h̃), R_min·pixSize)`, f_A = 1/(1+A), **v0.1: R_max 45 px diffuse** (v0 30; +0.17 dB), 30 px specular (v0.2: confirmed), R_min 1 px (**v0.2:** specular R_min·f_r, none on mirrors; occlusion AO R_max 20 px, R_min 2 px); post-blur × lerp(0.5, 2, sat(δ/0.3)) | GTC20's 1/(1+A); hit distance as a physical footprint (lobe at the hit); post-blur grows only where the blur still changed things | R_max [10, 60]; post-blur [0.25–1, 1–3, δ₀ 0.1–0.5] |
| D3 | Poisson disk, rotation | 8 antipodal golden-angle taps (table R-3) + centre; blur rotates by 4×4 Bayer + golden-ratio per frame; pre/post static. **v0.2:** 4-tap subsets (two antipodal pairs) for post-blur (both) and specular pre-blur; blur stays 8 | zero-mean set is safe unrotated; ALU only | falloff on/off |
| D4 | weights | W(x) = smoothstep(0,1,sat(1−x)) for all; geometry plane distance τ_g 2 %→0.5 %; normal θ_L(α)·lerp(1, 0.25, A_n) + 1°; roughness 0.05 + 0.25r; hit-distance on ĥ, lerp(0.1, 0.5, r)·lerp(1, 0.5, A_n); θ_L from our GGX derivation, E = 0.75; FB simple dominant fit with α | one shape everywhere (RTG2 Eq. 49.3); tolerances tighten with A (RTG2 p.841) | endpoints ×[0.5, 2]; E [0.5, 0.9]; r vs α in the fit |
| D5 | hit distance | rational `ĥ = h/(h + a + b·d)`, a = 1, b = 0.05; main ĥ accumulates with the signal's A; responsive copy in `F` (cap A_fast = 3) for confidence and virtual motion; ĥ filtered by every pass except pre-blur, with the same weights as radiance; "mix input with reprojection" = the fast history | never clips far hits; AO/SO for free; one curve | a [0.25, 5], b [0, 0.2] |
| D6 | disocclusion | τ = 1 %; all math in previous view space; pairwise-averaged normal; backface reject; **v0.1: Catmull-Rom if the 4 inner taps pass, clamped to their range** (v0: all 16); **v0.7: plus a per-tap normal test, cos 0.95 relaxed to the pixel's 3×3 same-surface spread (`normalTest: 'relative'`), default since f649a50** (T6: a moving object's contact kept its history; §3.2 v0.7) | removes the frame-of-reference ambiguity; the clamp makes the outer-ring test unnecessary | τ [0.5 %, 1.5 %] |
| D7 | history fix | A_fix = 3; levels base + 3; start L = floor(3·sat(1 − A/A_fix)·ρ + 0.5), ρ = r for specular; 3×3 tent at level L; viewZ weight with τ_fix = 2 %·2^L; fall to finer level if normalized weight sum < 0.25; full replacement. **v0.5:** option `historyFix: 'spatial'` (full-resolution guided taps, no mips; §5.8); **v0.6: the default** (item 16, q19 (a)), the mips stay an option; A = 0 pixels use the dense 4-px tile repair (`historyFixDense: 4`, `'mip'` cap; bc30575) | RTG2 p.829 (3×3, viewZ only, 1–3 frames), GTC20 s.35 (start level) | A_fix [2, 6]; τ_fix [0.5 %, 5 %]; sum [0.1, 0.5] |
| D8 | variance clamping | history fix: 3×3 of fast luminance, **v0.1: γ = 1 standard error** (v0: γ = 2 spreads; +0.37 dB), luminance-only clamp; stabilization: 3×3 of post-blur output, w = γ_s σ + β_s μ widening with A; "faster history" = `F` with A_fast = 3 | fast history makes the window track recent lighting; the window is the noise of the 3×3 mean; widening = "wider if possible" | γ [0.5, 2]; γ_s, β_s ranges above |
| D9 | anti-firefly | clamp centre luminance to 1.5× the second-largest of 8 valid neighbours in history fix; skip specular r < 0.25 | rank-conditioned in spirit; no energy removed unless the centre is an extreme outlier | k_ff [1, 4] |
| D10 | stabilization speed | α = max(1/(1+A), 1/8) (N_stab = 7), uses the signal's A after anti-lag | lag bounded by the clamp; mirrors (low A_s) stabilize less | N_stab [3, 31] |
| D11 | anti-lag | C-10: fast/slow relative luminance excess beyond γσ/√N, and ĥ excess; confidence `c = min(c_I, c_H)`; `A ← lerp(min(A, A_fast), A, c)`; runs in history fix. **v0.1: plus C-10b**, a current-frame detector in R2 (3×3 mean of the pre-blurred input vs reprojected history in standard errors, floor A_fast) | renderer-independent; C-10b catches the first frame of a change (dev light switch +2–3 dB) | γ [0.5, 2]; e_max [0.2, 1]; ĥ tol [0.1, 0.4]; A_fast [2, 7]; C-10b σ [2, 5] |
| D12 | virtual motion | confidence R-10 (footprint validity × normal × roughness × fast-ĥ agreement); A post-increment. **v0.2 (built):** curvature-corrected virtual distance h̃/(1 + 2κh̃) (D12c, +1.0 dB `glossy`); clamp R-11 always on with window γ(1 + 2c_v)σ, γ = 1 (v0: μ ± 2σ, strength by c_v); bilinear virtual fetch; no virtual candidate in R7. **v0.7:** R-10b per-tap virtual hit test (`virtualHitTest`, default since f649a50) | prose properties of RTG2 §49.8.2; listing not used | tolerances in R-10/R-11 |
| D13 | checkerboard | not supported in v0 | PLAN §1 non-goal | — |
| D14 | storage of A | `data` r32uint: A_d, A_s as 10-bit A·16, **v0.1: m 8-bit unorm + 4-bit 2×2 validity mask for R7** (v0: m 12 bits; v0.2: holds m·c_v, unread); read-write in history fix | fits the 4-storage limit and the memory budget | — |
| D15 | specular pass order | post-blur → stabilization (RTG2) | later, more detailed source | — |
| D16 | motion vectors | 2D NDC motion + optional 2.5D `motionZ` + viewZ + matrices → Xp (C-3, C-6); no 3D world motion input | the API and captures carry 2D/2.5D; 2.5D is NRD's recommended mode too | — |

Other recurrent constants: `A_cap = 31` (C-9; 15 / 63 measured flat), `A_fast = 3` (C-10),
`R_max = 45 px` diffuse / 30 px specular / 20 px AO (R-5), `N_stab = 7` (D10; 3 / 15 flat),
`A_fix = 3` (D7), tap counts 8 / 8 / 4 (pre-blur diffuse, blur, post-blur; specular pre-blur 4); v0.6: history fix
`'spatial'` (`historyFixRadius` 8 px) with `historyFixDense` 4 / `historyFixDenseCap` `'mip'`; v0.7: `normalThreshold`
0.95 with `normalTest: 'relative'`, `virtualHitTest` on (a = 2, b = 1); the occlusion kinds keep 0 / `'center'` / off.
M3 re-swept A_cap 15 / 63 and N_stab 3 / 15 for specular: ±0.2 dB or worse, kept.

---

## 7. Shadows (M4) — as built (v2.2; rewritten in v0.5)

`ShadowDenoiser` (`src/shadow.ts`, `src/shaders/shadow.ts`, registry id `shadows`): a
penumbra-aware denoiser for 1-ray (or few-ray) shadow visibility. It replaces the FFX shadow
denoiser's measured weak points (`docs/specs/temporal.md`: binary visibility, blur feedback drift,
no penumbra sizing). **v0.6:** the defaults are those of cc8f1e7 (q21 (a): `snapHardPx: 2`, `backfacePass: true`),
and the options of 39a3da1 / c3d8248 (`stepTest`, `edgeBox`, `terminatorAnalytic`) and 1a2861a (`noiseCap`,
`noiseCapSettled`) are described with their measurements in §7.4–7.5 (default off; item 17 / 18 propose three of
them). **v0.5:** this section describes the code at 255a06a (v2.2 plus the 2026-10-25
decisions); option names and defaults are `resolveShadowOptions`'s, and the code is the authority
where a results doc reads differently (TASKS lists the mismatches found). The v0.1 / v0.2 delta tables
are condensed into §7.0; each constant's deciding measurement is in the parameter tables of
§7.4–7.5, the full tuning logs in M4 §3 (v1, 960×540, per-frame mean), §10 (v2), §11 (v2.1) and §12
(v2.2), all pooled from v2 on. Translucent shadows (M8) are an option on the same class (§7.10).

**Result** (test bed, 1080p, 7 paths × 96 frames, 256-spp references, pooled; M4 §10.1, §11.3, §12.4,
§12.6; ms = fastest solo run on the M5 Pro):

| | PSNR | penumbra | disoccluded | FLIP | flicker | ms |
|---|---|---|---|---|---|---|
| FFX shadows (`denoiser/ffx`) | 31.20 | 23.50 | 32.91 | 0.0379 | 0.0053 | 0.48–0.61 |
| ours v1 | 36.55 | 28.11 | 33.19 | 0.018 | 0.0035 | 0.48–0.58 |
| ours v2 | 37.11 | 28.57 | 34.68 | 0.0182 | 0.0033 | 0.48–0.59 |
| ours v2.1 | 38.12 | 29.05 | 35.33 | **0.0129** | 0.0027 | 0.52–0.66 |
| ours v2.2, `uniformSnap: true` (M4 §12) | 38.22 | 29.16 | 35.51 | 0.0131 | 0.0024 | 0.55–0.72 |
| ours v2.2 + `'change'` (the defaults 255a06a … cc8f1e7; SL) | 38.38 | 29.37 | – | 0.0132 | 0.0024 | 0.62–0.74 † |
| **ours, shipped since cc8f1e7** (+ `snapHardPx: 2`, `backfacePass`; SL, SM) | **38.49** | **29.39** | – | **0.0124** | **0.0024** | 0.62–0.74 † |
| proposed, item 17 (+ `stepTest`, `edgeBox`, `rotationStep: 0`; SM) | 38.56 | 29.43 | – | 0.0124 | 0.0024 | 0.64–0.78 † |
| option, item 18 (+ `terminatorAnalytic`; SM) | 39.96 | 30.90 | – | 0.0094 | 0.0018 | ±0 |

† solo-bench medians of 100 frames, `orbit` / `thin` (SL, SM: this bench reads ~0.02 ms above M4's fastest runs).
**v0.7** re-time on one bench (RM26, medians of 9 runs, `orbit` / `thin`): shipped 0.62 / 0.72, item 17 0.64 / 0.74,
item 18 0.60 / –.
"–" = not reported (SL / SM report dynamic and static-penumbra regions instead: shipped 24.07 / 30.80).

- Ahead of FFX on every path (v2.2 − FFX: +5.7 … +9.7 dB pooled). Against 4096-spp references the
  picture is the same (v2.2 38.76 / penumbra 29.76 vs FFX 31.30; shadow references were already clean,
  E-1 §6).
- **v0.6:** the shipped combination is now measured at 1080p (the v0.5 gap): `'change'` +0.16 dB over `true`, and the
  q21 defaults +0.11 dB / FLIP −6 % over that, no path below −0.09 dB (SL "Rule-9 A/B"). On the 11 real captures
  (960×540) shipped 28.86 dB, FLIP 0.0313, sharpness 0.753 vs v2.2 + `'change'` 28.33 / 0.0362 and FFX 24.56 / 0.0730.
- Real-scene captures (960×540, replay, pooled; M4 §12.4): `three-orbit` 30.97 vs FFX 26.32,
  `three-pan` 31.15 vs 27.87, `three-knot-static` 32.39 vs 28.68; static-penumbra boil 0.0085–0.0115 vs
  FFX 0.0094–0.0142; in the rotating knot's wall shadow boil 0.0013 vs FFX 0.0011 (v2.1: 0.0062) at 8 dB
  better PSNR.
- After a camera cut (T1 §2, `t1-cut`): within 0.5 dB of the settled level from frame 4; frames 0–7
  pooled 36.87 vs FFX 32.33. Frame 0's penumbrae are grainy, clean by frame 3. Native SIGMA at its
  defaults scores below plain accumulation on our captures; R2's black-box checks read it as a short-history design
  rather than a harness bug, with medium confidence (§0.2).
- **v0.6, what the new scenes and motion tests show** (BS, SL, SM): Sponza / Bistro rank ours over FFX by
  +3.3 … +4.0 dB; our static-penumbra boil under the wide sun penumbrae is 8–23 % above FFX's (at +3.7 … +5.2 dB
  penumbra PSNR). Boil is the same on frozen and moving sequences except while the light moves; the hard-occluder
  "ripple" was trailing (q21 removed most, `edgeBox` the rest); the remaining softness is spatial (all v2.x reach
  ~80 % of the reference's edge gradient on a still camera, FFX 64 %). Under a hard light, contacts stay below the
  raw input (17.9 dB with `stepTest` vs raw 21.9; temporal-only 29.5), and a moving hard light is better served by
  no history at all (29.2 vs 27.7): open in TASKS. Long holds: no drift (§7.2 v0.6).

### 7.0 History (what changed, and why)

| version | commits | what changed | why (measured) |
|---|---|---|---|
| v0 (SPEC v0) | — | outline: raw-visibility history, 1σ clamp, A_cap 15, radius 1·W_eff, separate `tiles` pass first | written before any code |
| v1 (M4, SPEC v0.1) | 27eab97 … 86e0262 | clamp window 0.4σ + 0.05 with anti-lag restart at A = 0; uniform snap; per-pixel history cap W_px²; Catmull-Rom history; `g` stored instead of W_eff; radius 0.75·W; tile statistics folded into the temporal pass; H18 noise-driven fallback | binary 1-spp samples give σ ≈ 0.5 in any penumbra, so a 1σ clamp never fires and moving shadows lag (+2 dB from the window, +0.9 from restarting at 0 instead of 1); reprojection blurs a narrow penumbra by ~√A px (cap, Catmull-Rom +0.65 dB); a disk as wide as the penumbra rounds its S-shaped profile (0.75·W) |
| v2 (SPEC v0.2) | 72abd13, 090db19 | radius = blend of the occluder-sized and the H18 noise-sized radius; fresh pixels (A = 0) get a geometry-weighted 5×5 mean in the spatial input; pass 0 reads the unfiltered r32float copy; `uniformSnap: 'change'` option | on 1-spp blue noise the fresh-pixel error is pixel-scale noise in the outer half of penumbrae, where lit samples carry no occluder distance (+0.56 dB pooled, +1.49 disoccluded) |
| v2.1 | ff04c8a | normal-tested clamp window (`clampGeometry`), hard-edge widening (`clampEdgePx`), young mean over 8 frames with its own frame counter (`youngFrames`, `youngTaper`; replaces `youngSpan`) | "frame 2 worse than frame 1" after a reset on the real scene (−0.8 … −1.3 dB): the young mean switched off abruptly, and the 5×5 window pulled thin occluders and creases toward the surface next to them; +1.01 dB pooled, FLIP −29 %, frame 2 now above frame 1 everywhere |
| v2.2 | 033a869 | fifth pass `stabilize`: a short history of the final output, box-clamped, gated to narrow ranges, with a clamp-distance anti-lag | visible boil in wide, soft penumbrae (the knot's shadow), from anti-lag restarts in static penumbrae, the per-frame kernel rotation and the raw history's update; knot boil 0.0062 → 0.0013 (FFX 0.0011), flicker −11 %, `light` −0.19 dB |
| decisions | 255a06a | `uniformSnap` default `'change'` (Dennis, §12 item 5); numeric `antiLag` renamed `antiLagGain` (old name a deprecated alias that warns once) | between `true` (best FLIP) and `false` (best PSNR) on every metric |
| options | 1a2861a | `snapHardPx`, `backfacePass`, `noiseCap` / `noiseCapSettled` (default off then) | SL: the v2.2 "look" was `'change'` on moving cameras (Bistro edge sharpness 0.680 → 0.595), not the stabilization; `bistro-move` lost to the raw input through the spatial filter |
| decisions | cc8f1e7 | `snapHardPx: 2` + `backfacePass: true` defaults (Dennis, q21 (a), 2026-10-26); `noiseCap` stays an option (q22 (b)) | `'change'`'s grey veil next to hard edges on moving cameras gone, back faces stay black; passes rule 9 (results/SHADOWS-LOOK.md) |
| options | 39a3da1, c3d8248 | `stepTest`, `edgeBox`, `terminatorAnalytic` (default off, default WGSL and outputs byte-identical); `stepTest` as a bit-sliced 25-bit test (+0.01 … 0.03 ms instead of +0.07 … 0.15) | SM: blur at hard edges, contacts and terminators is spatial; trailing behind moving hard occluders. Proposed: item 17 (`stepTest` + `edgeBox` + `rotationStep: 0`), item 18 (`terminatorAnalytic`) |
| option | 73358ce | `f16Rounding` (§3.8); shadows keep `'store'` (−0.05 dB with `'nearest'`) | DL |
| options | a7ef4a8 | `normalThreshold` (default 0 = backface only) and `normalTest: 'center' \| 'relative'` in the temporal pass's reprojection (§3.2 v0.7) | T6: the plane test let a moving object's contact keep the object's history (3.7 % of the wrong-surface pixels on `object`); 0.95 + `'relative'` passes rule 9 but gains only +0.004 dB (test bed) / +0.010 (real) for +5.8 % cost; plain thresholds lose (`orbit` −0.25 dB). Not proposed |
| M8 | 354e46c … 76c707c | `translucency` option (§7.10); the opaque path's WGSL is byte-identical without it | — |

Tried and not kept (numbers in M4 §3, §10.3, §11.5, §12.2): kernel anisotropy along the projected
light (−0.3 … −2.7 dB: extra length is extra blur on these scenes; option `anisotropy`, off); a
young-history radius boost (`freshBoost`, −0.01 … −0.18 dB); the young mean on every short history
(weight k/(1 + A)), into the history, or over 7×7 / 9×9; 8 extra taps for young pixels; a 4-tap second
spatial pass and no normal weight in pass 2 (no time saved, −0.23 / −2.5 dB); a plane-distance test
instead of the normal test in the clamp window (`thin` −2.4 dB: at a slat's silhouette the side face's
plane passes within 2 % of the front-face pixels); an anti-lag that restarts to A = 3
(`antiLagHistory: 3`: knot boil 0.0062 → 0.0048 but `light` −1.6, `object` −1.4 dB); a stabilization
anti-lag on the temporal history length (`stabilizeYoung`, lost); one unfiltered copy instead of two
(per-tap tile lookups lose on this load-latency-bound GPU).

### 7.1 SH-1 Inputs and output

`visibility` ∈ [0, 1] (fractional kept end to end, never thresholded), occluder distance `h`
(`hitDistance`, 0 = unoccluded), and the light (`ShadowInputs.light`, else the `light` option): a
sphere `{ position, radius }` or a directional light `{ direction, angularRadius }`. One light per
instance (RTG1 ch. 19 also filters per light). Missing light or missing `h` → SH-6 fallback. Guides:
depth, normal, motion, optional `viewZ` / `motionZ` (§1). Output: r32float v̂, valid until the next
dispatch (two textures alternate); with `translucency: true` an rgba16float `(v̂·τ̂ rgb, v̂)` (§7.10).

### 7.2 SH-2 Penumbra width

Mehta 2012 Eq. 13 rewritten for a hit distance (derivation in `sources/shadows-specular.md` §A2):
`W = R · g` with **`g = h / max(D − h, 1e-3·D)`** for a sphere light of radius R at distance D from
the receiver; `W = tan(θ_L) · g` with `g = h` for a directional light of angular radius θ_L. M12
measures d1, d2 along a planar light's normal and uses a Gaussian σ; we use ray lengths and the
sphere radius, and the tuned radius factor 0.75 (§7.5) absorbs the scale. M12's floor term is
1/(kµ·Ω_x^max), a little over one pixel footprint; ours is a plain `minRadius` of 1 px
(`reviews/shadows-provenance.md` row 1).

The history stores **`g`, not W**: `g` is light-size free, so a light that changes size takes effect
at once (the `light` path shrinks it at frame 72). `g` is accumulated over the pixel's **occluded**
samples only, with its own count `n_g`, capped at `maxScaleHistory` 7 (3 / 7 / 15 flat within
±0.01 dB; 7 ≈ a 1/√8 standard error while still following a moving occluder within 8 frames). With
`translucency`, lit samples through a translucent layer feed `g` from the translucent hit distance
(M8-3).

**v0.6, g over long holds** (DL §3.1–3.4). In rarely occluded outer-penumbra pixels a frame without an occluded
sample re-stores the reprojected g, and each truncating f16 store (§3.8) loses up to one ulp: g decays to 0.93–0.96 of
its raw mean after 300–600 frames, then stays flat (2016-frame hold); contact g is within 0.1–2 %; PSNR, edge
sharpness and boil stay flat, no banding. Separately, g is learned only from occluded samples, so on a still camera a
rarely occluded pixel fills its g slowly: the same Bistro view settles +0.27 dB (edge 0.821 vs 0.806) better after a
48-frame walk than from a reset, and a 384-frame hold closes only 0.09 dB of that (a sun's g = h is camera-independent,
so the walk carried it in). Candidates in TASKS (a longer `maxScaleHistory` for such pixels, a better seed).

### 7.3 SH-3 Nearest occluder, tiles

8×8 tiles. The temporal pass's workgroup is one tile, so the tile statistics come for free:
`atomicMin` of `g` over pixels with an estimate and `atomicOr` of three flags (fractional history,
any raw occluded sample, any raw lit sample) in workgroup memory. The `tiles` pass (one thread per
tile) takes the minimum `g` over the 3×3 tiles and builds the indirect list of **penumbra tiles**,
those whose 3×3 neighbourhood holds a fractional history or raw samples that disagree, plus a
per-tile "active" flag the stabilization pass reads. Only listed tiles run the spatial and
stabilization passes (TR19 slide 72; H18 §4.1); elsewhere the temporal pass's unfiltered copy is the
output (no fractional history, and the raw samples around agree). Tile skip is worth ~0.5 ms (`tileSkip`, default true).
With `translucency` there are two lists (v-only tiles, τ tiles; M8-5).

`g_eff` (spatial passes): a pixel with its own estimate takes `min(own, 3×3-tile min)` (`mergeMin`,
default true, +0.13 dB: "nearest occluder wins", M12's d2_max); a pixel without one takes the tile
minimum; none → radius floor. **Terminators** (no own estimate and `n·l < sin θ_light`: the light
partly below the receiver's horizon, visibility follows n·l) get a fixed **`terminatorRadius` 16 px**
at 1080p (6 px within noise, 32 px −0.7 dB). **Back faces** (no own estimate, n·l ≤ −sin θ_light: the whole light
below the horizon) pass their input through by default since cc8f1e7 (`backfacePass`, §7.5). With the
`terminatorAnalytic` option, terminators get the analytic visible fraction instead of the 16 px kernel (§7.5).

### 7.4 SH-4 Temporal (raw visibility, no blur feedback)

Accumulates **raw** visibility with the shared core's reprojection (C-6/C-7, affine form: plane
distance linear in the tap pixel) and a neighbourhood clamp. The spatial output never re-enters this
history (FFX's compounding blur drifts ~1 dB). Per 8×8 tile: a 12×12 shared tile of raw v, and
(`clampGeometry`) the receiver normals packed to 8 bits, loaded only in tiles whose raw samples
disagree (elsewhere every subset agrees). Per pixel:

```
v_H, g_H, A, n_g, y = reprojected history (rgba16float (v, g, A + 32·y, n_g); v by Catmull-Rom when
                      the 4 inner taps are valid, clamped to their range; A < 0: no valid history)
gS     = h/(D − h) (sphere) or h (directional) where v_raw < 1 and h > 0;  E (SH-6) without h / light
if gS:   n_g = min(n_g, 7) + 1;  g = lerp(g_H, gS, 1/n_g)
W_px   = lightSize · g / pixSize;   cap = clamp(1 · W_px², 1, 15)             (historyScale, minHistory, maxHistory)
μ, σ   = mean, spread of raw v over the 5×5 taps; clampGeometry: over the n taps whose normal is
         within 30° of the receiver's (normalAngle, 8-bit slack), the plain 25 if n < 3 (clampMinTaps)
win    = 0.4·σ·√(25/n) + 0.05 + saturate(1 − W_px / 2)                       (clampSigma, clampFloor, clampEdgePx)
v_c    = clamp(v_H, μ − win, μ + win)
[edgeBox, option] where the widening term opens the window (W_px < 2): also clamp v_c toward the 3×3 raw min / max,
         weighted like that widening                                          (edgeBox, default false)
if A ≥ 0:  A = lerp(A, min(A, 0), saturate(64·|v_c − v_H|))                  (antiLagGain, antiLagHistory)
if σ = 0 and uniformSnap (and, for 'change', |v_H − μ| > win or W_px < 2):  v_c = μ   (A kept; snapHardPx)
A'     = min(A, cap) + 1                                                       (0 without a valid history)
v      = lerp(v_c, v_raw, 1/(1 + A'))
y'     = 8 if A' = 0, else max(y − 1, 0)                                       (youngFrames)
E      = lerp(E_prev, E_cur, 1/(min(A', 7) + 1))                               (in the geometry texture's 8-bit roughness slot)
         [stepTest, option] E_cur = 0 where the raw 5×5 is a clean step                (stepTest, default false)
history ← (v, g, A' + 32·y', n_g)

unfiltered copy (the spatial passes' input; the output wherever no tile filters):
v_out  = lerp(v, μ_G, w_y · s_y)
μ_G    = mean of raw v over the 5×5 taps (youngRadius 2) within 2 % of the receiver's plane
         (geometryTolerance, the spatial passes' affine test) and passing the normal test
w_y    = saturate(0.75 · (A' = 0 ? 1 : y'/8) / (1 + 0.25·A'))                 (youngMean, youngFrames, youngTaper)
s_y    = saturate((R0 − 1 px) / 2),  R0 = pass-0 radius at A = 0 from this tile's g (youngMinPx)
```

The young-frames counter rides in the history's A channel above 32 (f16-exact, decoded per tap) and
counts frames since the pixel was new: the history cap and anti-lag shorten A but not y, so a pixel
they keep short-lived does not count as "young" again (the v2 lesson: anything keyed on "short
history" won on reset replays and lost live).

| parameter (option) | default | why (evidence) |
|---|---|---|
| clamp window (`clampSigma`, `clampFloor`) | 0.4σ + 0.05 | ≈ 2 standard errors of the 25-sample mean; a 1σ window never fires on binary samples (+2 dB, M4 §3, §7.1); 0.3σ / 0.5σ −0.25 / −0.11 dB. Relies on blue-noise samples (SH-7) |
| normal-tested window (`clampGeometry`, `clampMinTaps`) | true, 3 | +1.01 dB pooled, penumbra +0.48, FLIP −29 % at 1080p, better on all 7 paths (M4 §11.3; 4096 spp: −0.88 dB without it, E-1); `false` = v2's cost (−0.07 … 0.14 ms). Min taps 9 / 7 / 5 / 3 / 1: 3 best (M4 §11.5). A plane test on top: 0 dB on the test bed, +0.06 … 0.28 on the real scene, ~0.05–0.1 ms (TASKS) |
| window × √(25/n) | — | ≈ 2 standard errors of the n-sample mean |
| hard-edge widening (`clampEdgePx`) | 2 px | a 5×5 mean is a biased estimate next to a step (up to ~0.4 off); 0 / 1 / 3 / 4: −0.06 / −0.03 / −0.02 / −0.10 dB vs 2 |
| anti-lag (`antiLagGain`, `antiLagHistory`) | 64, 0 | a history the clamp moved by ≥ 1/64 restarts at the current frame: restart at 0 vs 1 +0.9 dB (from 1 the 1/n decay left a ~1 % residue after a light flip); gains 8 / 32 / 64: 30.47 / 31.11 / 31.18 (M4 §3). Known cost: a −0.15 … −0.3 dB step at frame 5 in static real-scene penumbrae (TASKS) |
| uniform snap (`uniformSnap`) | `'change'` | Dennis, §12 item 5. `true` snaps wherever the counted taps agree (best FLIP), `'change'` only where the history sits outside the window (a real change: lit / umbra areas after a light flip), `false` never (best PSNR). v2 at 1080p: 37.11 / 37.23 / 37.29 dB, FLIP 0.0182 / 0.0186 / 0.0198 (REMEASURE §4); v2.1: off +0.29 dB, on FLIP 0.0129 vs 0.0141 |
| hard-edge snap (`snapHardPx`) | 2 px | Dennis, q21 (a), 2026-10-26. With `'change'`, also snap a uniform window where the own penumbra is under 2 px: there a kept fractional history is only resampling blur of the nearby hard edge (the grey veil on moving cameras; Bistro edge sharpness 0.595 → 0.679). Together with `backfacePass`: 1080p 38.49 vs 38.38 dB, FLIP −6 %; real captures +0.53 dB, FLIP −14 % (results/SHADOWS-LOOK.md "Rule-9 A/B") |
| hard-edge box (`edgeBox`, v0.6) | false; **proposed true** (item 17) | SM: under a hard light a moving occluder's shadow left concentric echo rings with the pre-q21 defaults (`'change'` never snaps next to hard edges and the window is opened there on purpose); the q21 snap removed most (trail 0.349 → 0.244, changing region 8.5 → 10.0 dB), `edgeBox` the remaining 1–2 px band (0.166, 12.0 dB, lag 0.6 → 0 frames). Neutral on the standard sets (1080p +0.01 dB), +0.005 … 0.015 ms. Source: neighbourhood min / max clamping, Karis 2014 slide 30, applied at hard shadow edges (our design) |
| hard-step test (`stepTest`, v0.6) | false; **proposed true** (item 17) | SM: H18's E is large at every clean step, so near-hard edges got a noise-sized kernel. Where the raw 5×5 window holds both values and no sample disagrees with all its in-window 4-neighbours (inner ones: 3 of 4), E counts 0 for the frame; noisy windows keep E, so wide penumbrae stay calm (the boil-free alternative to `noiseCap`). 1080p +0.07 dB (worst path −0.00), real captures +0.42 (every capture +0.28 … +0.53, `bistro-move` +0.47), hard-light frozen +1.4 dB, contacts +2.0; frame 0 of `bistro-move` 23.44 → 23.85 (raw 25.05). Bit-sliced (25 bits, bitwise isolation test, only where E > 0): +0.01 … 0.03 ms (the float loop was +0.07 … 0.15). Source: H18 §4.1–4.2 re-read; the test is ours |
| history cap (`maxHistory`, `historyScale`, `minHistory`) | 15, 1·W_px², 1 | each reprojection resamples the history (a narrow penumbra blurs by ~√A px); cap 31: −1.3 dB; k = 1 / 0.25 / 0.0625 within ±0.1 dB after the window change |
| history fetch (`catmullRom`) | true | +0.65 dB on `orbit` |
| scale history (`maxScaleHistory`) | 7 | §7.2 |
| young mean (`youngMean`, `youngFrames`, `youngTaper`, `youngRadius`, `youngMinPx`) | 0.75, 8, 0.25, 2, 1 px | idea from RTG2 §49.5.4 prose (a pre-averaged neighbourhood stands in for the 1-rpp input where history was discarded). A = 0 only (v2): reset replays +0.14 dB, `std1080-orbit` frame 0 33.7 → 34.4. Over 8 frames (v2.1): `youngFrames: 0` puts the real scene's frame-2 dip back (−1.06 dB); 0 / 4 / 8 and taper 0 / 0.25 / 0.5 within ±0.03 dB pooled on the test bed. T1 sweep (`youngMean: 1`, `youngRadius: 3`, `youngFrames: 12`): the defaults are best. `youngMean: 0` saves ~0.025 ms |
| `freshBoost` | 0 | lost (above) |
| `f16Rounding` (v0.6) | `'store'` | `'nearest'` −0.048 dB pooled, `thin` −0.14, no gain anywhere: Metal's truncation cancels part of the bright penumbra bias (§3.8); not proposed for shadows |
| history normal test (`normalThreshold`, `normalTest`, v0.7) | 0 (backface only), `'center'` | T6 §6 (§3.2 v0.7): 0.95 + `'relative'` fixes the contact ghost (wrong-surface misses on `object` 3.73 % → 0.33 %), test bed +0.004 dB (worst `glossy` −0.010), real +0.010, boil +0.3 %, cost **+5.8 %** (temporal +0.04 ms): passes, gain too small to propose. Plain 0.8 / 0.95: test bed −0.08 dB (`orbit` −0.25; dropping single taps of the 2×2 re-weights the sharp visibility history), real boil above both floors on 1–3 captures |

### 7.5 SH-5 Spatial, then stabilization (v2.2)

**SH-5a Spatial.** Two passes over the penumbra tiles (indirect): pass 0 reads the unfiltered copy
and writes T, pass 1 reads T and writes the output. Each is SPEC's 8-tap disk (R-3) on the receiver's
tangent plane, axis T along the light direction projected on the plane:

```
R_w  = lerp(lightSize · g_eff,  32 px · E · pixSize,  b_E)        b_E = saturate(noiseBlend + noiseYoung/(1 + A)) = 0.5
       back face (no own estimate, n·l ≤ −sin θ_light):  input passed through (backfacePass, default since q21 (a))
       terminator (no own estimate, n·l < sin θ_light):  R_w = 16 px · pixSize
                  [terminatorAnalytic, option]: output the analytic fraction of the light above the tangent plane, no kernel
       [noiseCap k > 0, option]: the noise-sized radius is first capped at k × the occluder-sized one (noiseCapSettled: settled pixels only)
R_w *= 0.75 · lerp(1, 0.5, A/15) · (pass 1: 0.5) · (1 + freshBoost/(1 + A))     (radiusScale, historyShrink)
R_w  = max(R_w, 1 px);  axes ≤ 48 px at 1080p (× H/1080);  R_w < 0.5 px → input passed through
taps: per-pixel 4×4 Bayer rotation + frame · 0.618 turn (rotationStep, D3b); pass 1 offset by 0.382 turn (pass1Phase)
weights: plane distance ≤ 2 % of view distance (geometryTolerance) × normal within 30° (normalAngle; normalWeight)
```

So the default radius is the mean of the occluder-sized and the noise-sized radius, **both** scaled
by 0.75 and the history shrink (and halved in pass 1). **v0.5 correction:** SPEC v0.2 and M4 §10
wrote `R = ½·0.75·W·shrink + ½·32 px·E`, leaving the noise term unscaled; the code has always applied
the shared factors to the blend (and the tuning sweeps ran on the code), so only the written formula
was off (TASKS).

| parameter (option) | default | why (evidence) |
|---|---|---|
| radius factor (`radiusScale`) | 0.75 | the true profile is S-shaped and a disk as wide as the penumbra rounds its ends: 0.5 / 1.5 / 2 / 3·W vs 1·W on `orbit` +0.12 / −0.37 / −0.81 / −1.71 dB; 0.75 vs 1 after the clamp change +0.46 dB (4-path mean, per-frame) |
| noise blend (`noiseBlend`, `noiseYoung`) | 0.5, 0 | found when the noise-only fallback beat the occluder sizing on reset replays (`std1080-orbit` 35.06 vs 34.25). Blend 0.25 / **0.5** / 0.75 / 1: replays 33.52 / **33.78** / 33.82 / 33.46, live 33.19 / **33.30** / 33.26 (960×540). E sizes exactly the outer penumbra where lit samples carry no occluder estimate. v2 vs v1 +0.56 dB pooled, +1.49 disoccluded |
| noise radius (`noiseRadius`) | 32 px at 1080p | 16 / 24 / **32** / 48 / 64 px live 33.22 / 33.37 / **33.45** / 33.46 / 33.34 (flat around blend × radius ≈ 16 px) |
| back faces (`backfacePass`) | true | Dennis, q21 (a), 2026-10-26: the whole light below the horizon gives v = 0 on every ray (SH-7), so the input is exact; the terminator radius pulled light in from lit neighbours (Bistro's sign and bollard, results/SHADOWS-LOOK.md; 1080p +0.10 dB, FLIP −6 %, `thin` −0.02 ms) |
| noise-radius cap (`noiseCap`, `noiseCapSettled`) | 0 (off), false | option (q22 (b)): `noiseCap: 2, noiseCapSettled: true` on top of the q21 defaults gives sharper near-hard shadows (1080p +0.11 dB, real captures +0.67, `bistro-move` +1.75 to 24.73, above the raw input) but fails the boil clause (std540 boil +6 %, static-penumbra boil up to +17–18 %, tPSNR −0.15; SL). SM: gating it to narrow penumbrae (`noiseCapPx`) changed nothing, because the cap binds where the occluder estimate is too small (the 3×3-tile minimum next to contacts); a mean occluder estimate for fresh pixels (`occluderMean`, after Mehta et al. 2012 §7) lost on the sun captures; `stepTest` is the boil-free alternative (90 % of the gain on hard captures). Neither variant was kept |
| analytic terminators (`terminatorAnalytic`, v0.6) | false; **question for Dennis** (item 18) | SM: occluder-free terminators (no own estimate, light partly below the horizon) output the visible fraction of the light's disk above the tangent plane instead of the 16 px kernel. Source: H18 Eq. 4 / 12 (the horizon-clipped light belongs to the analytic unshadowed term, so nothing stochastic is left there); the closed form is ours; opaque path only. **The biggest single gain measured on shadows:** 1080p 38.49 → 39.96 dB (every path +0.87 … +2.67), FLIP −24 %, flicker −25 %; real +0.63 (knot +1.5, Bistro +0.02 … +0.25: few free terminators); sun captures +0.9 … 1.1 with the exact light direction; no cost (−0.01 ms). Fails the amended boil clause on one region of one capture (`bistro-move` dynamic boil 0.068 vs shipped 0.063, reference 0.044: +8 %). Risk: it trusts the renderer's horizon rule (SH-7) and light direction exactly; with the test bed's directional stand-in (direction off by up to 0.4 θ) the sun captures lose 0.6–0.8 dB, and a renderer whose shadow rays use another normal than the guide normal would see the same kind of mismatch |
| shrink at full history (`historyShrink`) | 0.5 | 1 / 0.25: −0.28 / −0.01 dB |
| floor / cap (`minRadius`, `maxRadius`) | 1 px, 48 px | 48 is a safety cap on the taps' cache footprint for very wide penumbrae (24 / 48 / 96 identical on the test bed) |
| normal weight (`normalWeight`, structural) | on, 30° | off saves ~0.04 ms, costs −4.1 dB; plane 1 % / normal 20°: ±0.00 dB |
| pass-1 rotation offset (`pass1Phase`) | 0.382 turn (2 − φ) | the golden angle: pass 1 never repeats pass 0's angle in this frame or the next; 0 / 0.25 / 0.382 / 0.5 within 0.012 dB |
| rotation step (`rotationStep`) | 0.618 turn; **0 proposed** (item 17) | golden-ratio animation (RTG2-24 §24.7.2); 0 = a fixed per-pixel rotation (removes ~40 % of the boil without stabilization, ±0.01 dB pooled, M4 §12.2). **v0.6 (SM):** with the stabilization on, the per-frame rotation is still the largest boil source we can remove for free: `rotationStep: 0` cuts motion-compensated boil by 13 % on the 11 real captures (edges −15 %, contacts −17 %, static −14 %; static-penumbra boil knot −22 %, `bistro-move` −14 %, `sponza-move` −10 %) and 12–30 % at hard edges on the motion captures, at ±0.02 dB (1080p ±0.00, worst path −0.01), no cost |
| `anisotropy`, `anisotropyMax` | off, 4 | lost (§7.0) |
| `spatialPasses` | 2 | one pass: 0.42 vs 0.47 ms on `orbit` (v1), quality not measured in full |

**SH-5b Stabilization (v2.2).** A fifth pass over the same penumbra tiles (indirect). Source: the
temporal stabilization pass of RTG2 §49.5.7 (prose: an output history of its own, outside the
feedback loop, "logically very close to temporal supersampling with variance clamping", with
anti-lag); the min / max box, the gate and the anti-lag form are ours:

```
cur    = this frame's spatial output;  [lo, hi] = its 3×3 min / max (halo pixels in skipped tiles from T)
if A > 0 and no reset:
  h    = last frame's final output, bilinear at the motion-reprojected position
  a    = lerp(0.25, 1, saturate((hi − lo − b) / b)),  b = 0.05 × 1080 / H          (stabilize, stabilizeBox)
  h_c  = clamp(h, lo, hi);   a = max(a, saturate(64 · |h_c − h|))                  (stabilizeAntiLag)
  (stabilizeYoung > 0: a = max(a, 1 − A/stabilizeYoung); default 0)
  out  = lerp(h_c, cur, a)
else out = cur
```

Tiles outside the list keep the temporal pass's unfiltered copy, written straight into the final
output pair (with `stabilize` on, the spatial passes run final → T → out).

| parameter (option) | default | why (evidence) |
|---|---|---|
| blend (`stabilize`) | 0.25 (0 = no pass, 40 B/px) | the boil, decomposed on the frozen-knot control (rect boil): v2.1 0.0069; anti-lag off 0.0050 (restarts fire in static wide penumbrae); + fixed rotation 0.0030; + 64-frame cap 0.0025 (the raw history's 1/(A+1) update); the stabilization 0.0014; FFX 0.0012 (M4 §12.2). A raw history long enough to get there (~100 frames) would lag every moving shadow. 0.125 / 0.25 / 0.5 measured |
| box gate (`stabilizeBox`) | 0.05 at 1080p, × 1080 / H | without it −5.5 dB: at sharp edges the box spans 0..1, holds nothing back, and the resampled history blurs the edge (TAA blur). Scaled with resolution because a penumbra's per-pixel slope halves at 2× (0.1 at 1080p cost `light` −0.45 dB, 0.05 −0.19) |
| anti-lag (`stabilizeAntiLag`) | 64 | gains 8 / 32 / 64 / 128 on std540-object (dynamic PSNR): 21.76 / 22.14 / 22.24 / 22.29 (none 20.99, v2.1 22.46); knot boil unchanged up to 64. The clamp distance as a confidence signal has a public parallel in ML25 p.35 (PROVENANCE) |
| `stabilizeYoung` | 0 | lost (std540-object 21.14 at 2) |
| tile restriction | — | identical outputs to the first, full-screen version on every capture and path checked; 0.032–0.053 ms instead of about half a temporal pass |

Effect (M4 §12.4): knot-shadow boil 0.0062 → 0.0013 (FFX 0.0011); 1080p pooled +0.10, penumbra +0.11,
flicker −11 %, tPSNR +0.5; static-penumbra boil below FFX on every real-scene capture. Costs: `light`
−0.19 dB (the stabilizer lags a little while the light orbits and after it flips) and std540-light
−0.15; dynamic-region flicker 2.5 % over FFX on the 16-frame std540-object replay. Dennis's first look
(2026-10-25): the boil is gone but the penumbrae look softer than before (TASKS "Shadows v2.2 look").
**v0.6 (SL):** the softer look was not the stabilization (with `stabilize: 0` edge sharpness, PSNR and the penumbra
profile are unchanged; only the boil comes back, ×5 in the knot's shadow) but `uniformSnap: 'change'` on moving
cameras, fixed by `snapHardPx: 2` (q21). "Static-penumbra boil below FFX on every real-scene capture" held on the
corner; under Sponza / Bistro's wide sun penumbrae ours is 8–23 % above FFX (BS, SL), which `rotationStep: 0` reduces.

The directional-light path (W = tan θ_L · h) has been exercised once on images, through a stand-in
(the sphere light handed over as a directional light of equal angular radius): it runs clean and
scores between the noise-only fallback and the true sphere light (960×540, 5 paths: 32.99 vs
32.76 / 33.45 pooled); the −0.46 dB to the sphere is the D/(D − h) geometry a directional light
doesn't have (M4 §10.7). A real sun capture is still missing (TASKS). **v0.6:** the Sponza / Bistro captures light
`lights[0]` as a true directional sun (angular radius 0.02 rad) on every path but `bistro-move` (BS), so the
directional path is now scored on real geometry (ours > FFX by +3.3 … +4.0 dB there). The test bed still renders a
sphere light; its `sm-sun-*` captures (a sphere of radius 8 at distance 100) are replayed through the directional
stand-in, whose per-pixel direction is off by up to 0.03 rad: filtering doesn't notice, `terminatorAnalytic` does
(TASKS: a true directional light in the test bed).

### 7.6 SH-6 Fallback without `h` or light

Noise-driven radius from Heitz 2018 (§4.2 Eq. 29 for E; §4.1 for σ ∝ E and the 3×3 box): E = total
variation of the second derivative of raw visibility along 4 lines through the pixel on the 5×5 tile
(no random offset), in [0, 1], accumulated over time like g instead of the paper's 3×3 box. The
radius is SH-5a's with `b_E` = 1 and E in place of g: **0.75 · lerp(1, 0.5, A/15) · 32 px · E** at
1080p. The pixel's own E only: tile minima of E are ~0 at every penumbra edge (−0.9 dB with the tile
minimum). With v2's constants the fallback scores 32.76 / 25.00 pooled vs 33.45 / 25.73 with hit
distance and light (960×540, 5 paths; M4 §10.7). Since v2 the same E also feeds the hit-distance path
(SH-5a).

### 7.7 SH-7 Renderer contract (documented, not enforced)

Unjittered shadow-ray origins (TR19 slides 55–62); blue-noise light samples animated with the
golden-ratio sequence (RTG II ch. 24 §24.7.2) for a scalar per pixel, and with the R_n
sequence (Roberts 2018) for 2-D samples: equal golden-ratio steps on every dimension put a
pixel's samples over time on a line (LESSONS, results; reviewer note). The test bed's
blue-noise sampler is what the clamp window (§7.4) and the young mean rely on.

### 7.8 Budget as built

5 dispatches: `temporal` (tile statistics folded in) → `tiles` → `spatial` × 2 (indirect) →
`stabilize` (indirect). Storage textures: temporal 4 (geometry, history, T, unfiltered output),
spatial 1, stabilize 1; tiles writes buffers only. Core WebGPU, no optional features.

| resource | format | B/px |
|---|---|---|
| history ping-pong (v, g, A + 32·y, n_g) | rgba16float × 2 | 16 |
| own geometry ping-pong (depth, normal; E in the roughness byte) | rg32uint × 2 | 16 |
| T (pass 0 → pass 1) | r32float | 4 |
| out (unfiltered copy / pass-1 output) | r32float | 4 |
| stabilized output ping-pong (`stabilize` > 0) | r32float × 2 | 8 |
| **total** | | **48** (40 with `stabilize: 0`); 99.5 MB at 1080p |
| per 8×8 tile: stats 8, nearest occluder 4, list 4, active flag 4 | buffers | 20 B per tile (≈ 0.3 B/px) |

Sharing the diffuse / specular prepass instead of an own geometry pair would save 16 B/px but cost
0.18 ms when shadows run alone (M4 §7.7; §12 item 8d keeps it standalone).

Cost (1080p, M5 Pro, fastest solo run, quiet GPU; M4 §12.6): **0.55–0.72 ms** (FFX 0.48–0.61 on the
same bench), within the ~0.75 ms target (§12, q05). **v0.6:** solo-bench medians (SL, SM; ~0.02 ms above the fastest
runs): shipped `orbit` 0.62–0.65, `thin` 0.72–0.75 (back faces skipping the kernel save 0.02 ms on `thin`); item 17's
proposal +0.01 / +0.03 ms (+2 / +5 %, all in the temporal pass); `terminatorAnalytic` ±0; `f16Rounding: 'nearest'`
+0.01 ms. Memory unchanged by any of them (48 B/px). **v0.7, re-timed on one bench** (RM26, f649a50, 9 clean runs,
medians, every run in the fast clock state, i.e. `tiles` 0.005 ms): shipped **0.62 `orbit` / 0.72 `thin`** (pre-q21
identical to 0.001 ms per pass: q21 is free); item 17 0.64 / **0.74** (+2.4 / +2.8 %, all in the temporal pass; under
the ~0.75 ms target, where v0.6's 0.77–0.78 from SL / SM medians was not); item 18 0.60 (its spatial passes are
lighter, −0.007 ms each). Passes on `orbit`: temporal 0.409, tiles 0.005, spatial 0.080 + 0.079, stabilize 0.038. RTX, locked clocks, at HEAD 9b20263 (v2.2 + `'change'`): 1.147 ms
vs SIGMA 0.960, **1.19×** (R3 §2: +0.076 ms over round 1, exactly the stabilization pass). `thin`, the penumbra-heaviest view: temporal
0.420 · tiles 0.005 · spatial 0.122 + 0.114 · stabilize 0.053; `orbit` 0.406 · 0.005 · 0.075 + 0.073
· 0.035. The normal-tested clamp is +0.07 … 0.14 ms of the temporal pass (lever `clampGeometry:
false`, −1 dB); the stabilization pass 0.03–0.05 ms. Same GPU as native (RTX 3060 Laptop, locked
clocks, v2.1 at 7a8b980): 1.07 ms vs SIGMA 0.96 (**1.12×**, §10.3). Levers measured and not kept: a
4-tap pass 2 (saves nothing: the passes are bound by per-pixel setup and centre loads); one
unfiltered copy instead of two (loses on per-tap tile lookups); `shader-f16` not tried (not ALU
bound).

### 7.9 Later (not specified)

Heitz 2018 ratio estimator for glossy receivers. **v0.6:** done since v0.5: real sun captures (Sponza / Bistro), the
shipped combination at 1080p (SL), the v2.2 look (SL: `'change'`, fixed by q21), the f16 truncation question (DL:
a small plateau, shadows keep `'store'`, §3.8). Open measurement items (TASKS): the anti-lag v3 candidates from public
sources (shorten the history in proportion to the clamp distance, never to zero, ML25 p.35; Philippi et al. 2023;
AMD GI-1.0's asymmetric blend), now to be measured on the `sm-sun-light` / `sm-hard-light` holds too (15 frames after a
moving sun stops, 2.7 dB below the frozen control); the frame-5 step in static penumbrae; contacts under a hard light
below the raw input (the 1-px floor and the 3×3-tile minimum); a moving hard light where no history beats the full
denoiser (29.2 vs 27.7 dB); hard-light frame 0 (`bistro-move` 23.85 with `stepTest` vs raw 25.05); slow g learning
on still cameras (§7.2); a true directional light in the test bed; native SIGMA on the knot captures. Translucent
shadows: §7.10. **v0.7:** wrong-surface history at a moving object's contact is answered (the `normalThreshold` /
`normalTest` option, §7.4: passes, not proposed). T3 measured the anti-lag v3 shape on a lamp switch (`lc-jump`):
a history floor (`antiLagHistory: 2`, alone or with `antiLagGain: 16`) keeps 1/(n + 1) of the old shadow on screen,
−2.4 … −2.9 dB in the 8 frames after the switch and more boil, so restart-to-0 is right for switches; the v3 idea may
still help *moving* lights (the post-stop item above), which T3's captures don't test. Shadows switch at once on a
lamp switch (< 10 % old shadow on the first frame); colour and brightness don't reach a visibility signal. Jitter (T8):
with jitter-free motion no artefact; motion carrying the jitter delta made shadows boil +24 … 104 % (§1.1).

### 7.10 Translucent shadows (M8) — built (v0.3 spec, v0.5 as-built notes)

_v0.3 specified this on top of shadows v2.2 (§7.1–7.9); M8 built it (7ba1871, 354e46c … 76c707c,
6491f81, 895dccb, a71881a; results/M8.md): `new ShadowDenoiser(device, { translucency: true })`,
`ShadowInputs.translucency` / `translucencyHitDistance`, output rgba16float `(v̂·τ̂ rgb, v̂)`,
`realtimeShadows(..., { translucency, translucencyHitDistance })` in `denoiser/three` (`.rgb`,
`.visibility`), registry `shadows-translucent`, real-scene page `examples/three-temporal/realtime-glass.html`.
The design text below (M8-1 … M8-10) is unchanged; v0.5 adds the as-built table here and
measured numbers in §7.10.3. Provisional: tuned and scored on the same analytic scene._

**Gate (M8 §1):** with T ≡ 1 (no transmittance input, or a texture of ones) the opaque v is
**byte-identical** to v2.2 on the 7 live paths and 11 captures (199 M values compared), and the
output's rgb and alpha equal v2.2's r32float output rounded to f16 toward zero (the M5 Pro's f16
stores truncate, LESSONS). Without `translucency` the opaque WGSL is byte-identical (72 variants).
Two things were needed: explicit `fma` in the τ sums (a shared `w * v` product changed how v's sum
compiled) and τ updates that are exact for uniform inputs.

**v0.5: as built vs the v0.3 text** (M8 §7; options in `src/shadow.ts`):

| | v0.3 spec | as built | why |
|---|---|---|---|
| (a) storage (M8-9) | wide path: 5 storage textures in `temporal`; v's unfiltered copies widened to rgba16float `(v, τ)` | **wide path 6** (geometry, v history, τ history, v's two r32float copies, the f16 output written for unfiltered tiles), **80 B/px** (the spatial passes' τ scratch reuses last frame's histories); **packed path 4** (v and τ histories as 8 f16 in one rgba32uint, the output doubles as v's copy and stabilization history, so v is f16 there and not bit-identical: −0.04 dB), **88 B/px**; `translucencyPath: 'auto'` picks wide when `maxStorageTexturesPerShaderStage ≥ 6` | widening v's copies would round v to f16 and break the gate |
| (b) stabilization (M8-7) | S takes v's blend weight | S's weight = max(v's, S's own clamp-distance anti-lag) (`translucencyOwnGate: 'antiLag'`; `true` / `'box'` / `false` kept) | v's weight alone lost 0.13–0.15 dB on `glass-moving` (a moving coloured edge over uniform v was held back); S's own box gate added boil without PSNR |
| (c) τ temporal (M8-4) | clamp and restart as v's | plus v's **uniform snap** (all counted lit taps agree → their value) and update forms exact for uniform inputs | f16 stores truncate: τ drifted below 1 under a clear sky |
| (d) footprint (M8-3) | E as for v | the H18 noise estimate E is taken on v·mean(T) | E on v alone is 0 inside a glass shadow, so coloured edges without h_τ would get no noise-sized radius |
| (e) tile bits (M8-5) | "raw T disagree" / "τ differs from raw T" | three bits: a lit sample attenuated (1 − min T > ε_τ), a lit sample clear, τ differs from raw T by > ε_τ; τ-active = (attenuated and clear) or differs, over the 3×3 tiles; **two indirect lists**: v-only tiles run the opaque spatial passes as they are, τ tiles the colour variants; τ-only tiles pass v through, v-only tiles output S = v̂·τ | one list compiled the colour code into every penumbra tile (old paths +0.19 … +0.34 ms) |
| (f) τ window | `win_τ = 0.4·σ_τ + 0.05` | keeps v2.1's √(25/n) factor (`translucencyClampSigma` / `translucencyClampFloor`, default = v's) | same estimator as v's window |
| (g) the gate | v bit-identical | v in f32 bit-identical (wide path); output rgb = f16-truncated v | the output is rgba16float |

Tuned constants (M8 §4, 960×540, three glass paths): N_τ (`translucencyHistory`) 3 / **7** / 15 flat;
ε_τ (`translucencyEpsilon`) 0.002 / **0.01** / 0.05 flat; τ window σ 0.2 / 0.8 and floor 0.02 / 0.1
trade `glass-moving` against `glass-still`, v's 0.4 / 0.05 kept; the translucent hit distance is worth
+0.7 dB on `glass-still` (M8-3 holds).

**Sources.** TR19 slides 47–53 (up to 3 translucent layers; any-hit order is non-deterministic,
so each layer subtracts 1/3 of the visibility, which is order independent; an opaque hit ends the
ray at 0; slide 53 shows the result next to opaque shadows). RTG1-25 §25.2.1 pp. 444–445 (PICA
PICA: keep tracing toward the light through transparent hits, accumulate absorption from each
surface's albedo, thin-film approximation, no distance-based absorption; stop on an opaque hit, a
miss or full absorption; Fresnel with a total-internal-reflection-corrected Schlick; filtered with
the same SVGF-derived filter as opaque shadows). Neither says how a **coloured** shadow is
filtered (shadows-specular.md gap G5). Native: `SIGMA_SHADOW_TRANSLUCENCY` takes `IN_PENUMBRA` and
`IN_TRANSLUCENCY` and writes `OUT_SHADOW_TRANSLUCENCY` (nrd-provenance §3.3–3.4); it costs 0.45 ms
vs 0.40 for the opaque denoiser (RTX 4080, 1440p, §3.1), and NVIDIA's notes claim "translucent
shadows match opaque ones" since v4.7.0 (nrd-releases.md). Behaviour targets only; nothing about
how.

#### 7.10.1 Signal and renderer contract

**M8-1 What the renderer writes per pixel (one shadow ray, per light).**

| input | meaning | format |
|---|---|---|
| `visibility` v | **opaque** visibility, as today: 1 = the ray reached the light past every opaque surface | unchanged |
| `hitDistance` h | unchanged: distance to the opaque blocker where v = 0 | unchanged |
| `translucency` T (new) | RGB transmittance of the translucent layers the ray crossed, `T = Π_i t_i`; (1, 1, 1) when it crossed none; **ignored where v = 0** | rgba16float / rgba8unorm (rgb) |
| `translucencyHitDistance` h_τ (new, optional) | distance to the **nearest** translucent layer with `min_c t_i,c < 1`; 0 = none | r16float / r32float |

- **Layers multiply, so order doesn't matter.** `Π t_i` commutes like TR19's subtraction, so an
  any-hit shader can accumulate layers in whatever order the traversal reports them; `min` (for
  h_τ) commutes too. Subtraction is exact only for identical layers; multiplication is exact for
  any colours (our choice; TR19's `1/3` rule stays available to a renderer as the scalar special
  case `T = max(0, 1 − k/N)`).
- **Per layer:** `t_i = (1 − α_i) + α_i·κ_i`, with α_i the layer's coverage (alpha) and κ_i its
  transmission colour (thin film, RTG1-25), optionally times `(1 − F)` (RTG1-25's TIR-corrected
  Schlick). Renderer side; the denoiser only sees T.
- **Early out and layer cap.** When `max_c T_c < 0.01` the ray counts as **opaque**: v = 0, h = the
  distance of the layer that crossed the threshold (TR19's "full shadow after N hits", with a
  colour-aware threshold). A renderer may cap layers at N for cost (TR19: 3); past the cap it
  treats the ray as opaque. Test bed: no cap.
- Contract only (documented, not enforced), like SH-7.

**M8-2 The denoised quantity: opaque visibility and a conditional transmittance.** The shading
needs the mean of `v·T` over the light's samples. We split it exactly:

```
E[v·T] = P(v = 1) · E[T | v = 1] = E[v] · τ,      τ := E[T | v = 1]
```

The v2.2 pipeline keeps denoising **v** unchanged; a new 3-channel **τ** is accumulated **only over
samples that reached the light** (weight v), the way g is accumulated over occluded samples only
with its own count n_g (§7.2). Output `S = v̂·τ̂`. Rationale: (1) the product of the two
estimates is unbiased for the product's mean (a product of two plain spatial means would not be,
wherever opaque and translucent blockers overlap, e.g. a window frame's penumbra over its own
glass shadow); (2) every opaque decision (penumbra sizing, clamp window, snap, restarts, tiles,
stabilization box) stays on the scalar it was tuned on, and with T ≡ 1 the v output is
**bit-identical** to `ShadowDenoiser` v2.2 (regression test, M8-10); (3) inside a uniform glass
shadow every sample has v = 1 and the same T, so τ is exact after one frame and needs no
filtering. Rejected: denoising `S_rgb = v·T` as one RGB signal (the scalar clamp / snap / box
logic would need an RGB redesign and the opaque path would change); denoising v and T
unconditionally (biased product).

**M8-3 Penumbra footprint: one footprint, nearest blocker of either kind.** The penumbra width of
a coloured shadow's edge is set by the distance to the translucent layer, so translucent samples
feed g like occluded ones: a sample contributes `g` (§7.2, from h_τ) when v = 1 and
`1 − min_c T_c > ε_τ`, `ε_τ = 0.01` (tune [0.002, 0.05]); occluded samples keep using h (opaque
results unchanged). The tile minimum and `mergeMin` (§7.3) then make the sharpest blocker win
(M12's principle), whatever its kind. Without `translucencyHitDistance`, translucent samples
contribute nothing to g and their edges take the noise-sized radius (§7.5's E term), which is
already half the v2 radius blend. τ uses exactly the same spatial taps and weights as v (one
footprint; RTG1-25 filters translucent shadows with the opaque filter).

#### 7.10.2 Passes (deltas to v2.2)

**M8-4 `temporal`: τ history with conditional accumulation and its own clamp.** New history
`(τ_r, τ_g, τ_b, n_τ)`, reprojected with v's 2×2 footprint and validity (custom-weighted
**bilinear**: τ is smooth, Catmull-Rom is not worth 4 more loads; tune). Per pixel:

```
τ_H, n_τ   = reprojected τ history (invalid footprint → n_τ = 0, τ_H = 1)
μ_τ, σ_τ   = per-channel mean / spread of raw T over the 5×5 taps with raw v = 1
             that pass v2.1's normal test (the clamp window's taps); ≥ 3 taps, else no clamp
τ_c        = clamp(τ_H, μ_τ − win_τ, μ_τ + win_τ),  win_τ = 0.4·σ_τ + 0.05   (v's window form, SH-4)
n_τ        ← lerp(n_τ, 0, saturate(64·max_c |τ_c − τ_H|))                    (v's restart gain)
if v_raw > 0:  τ = (n_τ·τ_c + v_raw·T_raw) / (n_τ + v_raw);  n_τ ← min(n_τ + v_raw, N_τ)
else:          τ = τ_c                                                         (nothing to learn: the sample was blocked)
N_τ = 7 (tune [3, 15]; the same rationale as maxScaleHistory, §7.2)
```

The clamp is what follows a **moving glass panel** (no motion vector moves its shadow over a static
receiver): the same mechanism as v's, on the same taps. Fractional v (several rays) weights the
sample. The unfiltered copies the spatial passes read widen from r32float to rgba16float `(v, τ)`.

**M8-5 `tiles`: a translucency flag.** The temporal pass also `atomicOr`s two more tile bits, the
analogues of v's: "raw T samples with v = 1 disagree" (some attenuated by more than ε_τ, some not,
or different colours) and "τ history differs from this frame's raw T by more than ε_τ". A tile is
**τ-active** if its 3×3 tile neighbourhood has either bit. The indirect list becomes v-active ∪
τ-active tiles, with a per-tile mode flag: a τ-only tile runs the τ part of the spatial and
stabilize passes and passes v through; a v-only tile skips τ. Elsewhere `τ̂ = τ` from the
temporal pass (exact inside a uniform glass shadow, white where there is no glass). Cost then
scales with the coloured shadow's edge area, as v's does with the penumbra (TR19 slide 72's tile
skip).

**M8-6 `spatial` × 2: visibility-weighted τ.** Same taps and weights w_i as v (disk, radius from
g_eff and E, plane and normal tests):

```
τ̂ = Σ w_i·v_i·τ_i / Σ w_i·v_i      (v_i = this pass's input visibility; Σ w·v < 1e-4 → τ̂ = τ_centre)
```

This is the ratio of the filtered `v·τ` to the filtered v under identical weights, so `v̂·τ̂`
equals the spatially filtered product wherever v̂ comes from the same taps (our design; the ratio
form follows the same reasoning as H18's ratio estimator, §7.9). Blocked taps carry no colour
information and get no say.

**M8-7 `stabilize`: one blend weight for both.** The stabilization history becomes rgba16float
`(S_r, S_g, S_b, v)` (was r32float v). v2.2's blend weight (box-width gate from v's 3×3 range,
clamp-distance anti-lag) is computed from v as today and applied to all four channels; S's
channels are clamped to their own 3×3 min/max. No separate box for colour (tune: a per-channel
gate if stained-glass textures boil).

#### 7.10.3 API, resources, cost

**M8-8 API** (additive; no NVIDIA names):

```ts
interface ShadowInputs {
  visibility: GPUTexture; hitDistance?: GPUTexture; light?: ShadowLight;   // unchanged
  translucency?: GPUTexture;             // rgb transmittance T of the sample (ignored where v = 0)
  translucencyHitDistance?: GPUTexture;  // nearest translucent layer, 0 = none
}
new ShadowDenoiser(device, { translucency: true });   // structural: compiles the τ channel
```

- With `translucency: true` the output is **rgba16float `(v̂·τ̂ rgb, v̂)`**: rgb is what the shader
  multiplies the light by, alpha the opaque visibility (for consumers that want the grey shadow,
  and for the opaque regression). Without it: r32float v̂ as today. Valid until the next dispatch.
- `translucency: true` with no `translucency` texture in a frame = T ≡ 1 (output rgb = v̂).
- TSL: `realtimeShadows(..., { translucency: node })` returns the rgb output; the node's `.visibility`
  gives alpha. `denoiser/three` owner decides the exact shape.

**Resources (estimate, not built).** v2.2 48 B/px + τ history ping-pong 2 × 8 (rgba16float) +
the two unfiltered copies widened r32float → rgba16float (+4 + 4) + stabilization ping-pong widened
(+8) = **≈ 80 B/px** (≈ 166 MB at 1080p). Opaque-only instances stay at 48.
**v0.5, as built (M8 §6):** wide path **80 B/px** (v2.2's 48 + τ history 2 × 8 + final output 2 × 8;
v's copies stay r32float, τ scratch in last frame's histories), 166 MB at 1080p; packed path **88**
(histories rgba32uint 2 × 16, output 2 × 8, T + out 4 + 4, τ scratch 2 × 8, geometry 2 × 8), 182 MB;
`stabilize: 0`: 64 / 80. Tile buffers + one τ list (4 B per tile).

**Storage textures.** v2.2's temporal pass already writes 4 (geometry, history, two copies); the τ
history makes 5, over WebGPU's default limit of 4. **M8-9:** with `maxStorageTexturesPerShaderStage
≥ 5` (the test bed and examples request min(8, adapter), common on desktop and Apple GPUs), use the
fifth texture. Otherwise pack `(v, g, A, n_g, τ_r, τ_g, τ_b, n_τ)` as 8 f16 in **one rgba32uint
history** (`pack2x16float`); it is unfilterable, so v's Catmull-Rom history takes 16 `textureLoad`s
(as the occlusion kinds do, §8.2) or falls back to bilinear (−0.65 dB on `orbit` in M4 §3 — measure
the 16-load cost first). Review item 14. **v0.5:** built as decided, but the wide path needs 6
storage textures, not 5 (table (a) above); the packed path's 16-load Catmull-Rom costs the same as
the wide path within 0.02 ms (fewer storage writes offset it) and ≤ 0.04 dB.

**Cost (estimate).** Temporal: + one 8 B history load/store, raw T in the 12×12 tile (3 more
channels), per-channel statistics: +0.08–0.15 ms on every frame (the temporal pass runs full
screen). Spatial and stabilize: +40–60 % per τ-active tile (one more 8 B load per tap). On a path
with large glass shadows **≈ 0.70–0.95 ms** vs v2.2's 0.55–0.72; without translucent tiles
≈ +0.1 ms. Native's translucency variant is +12.5 % over its opaque one; ours will be +20–35 %.
Target: ≤ 2× native `SIGMA_SHADOW_TRANSLUCENCY` on the same GPU (PLAN §8); M5 Pro guide ≤ 0.9 ms
on the glass paths.

**v0.5, measured (M8 §2, §6; 1080p, M5 Pro, quiet GPU, package 76c707c, `uniformSnap: true`):**

| path | pooled / penumbra / tint / chroma error | grey baseline (v2.2 on v·lum(T)) | `accumulate-32` | ms (wide; packed) | v2.2 opaque ms |
|---|---|---|---|---|---|
| `glass` | **38.83** / 30.14 / 37.45 / 0.0017 | 28.42 / 18.41 / 17.18 / 0.0646 | 31.10 | **0.97**; 0.97 | 0.64 |
| `glass-moving` | **34.21** / 25.47 / 27.94 / 0.0061 | 26.25 / 17.23 / 16.43 / 0.0668 | 20.04 | **0.99**; 1.01 | 0.62 |
| `glass-still` | **40.61** / 32.75 / 37.24 / 0.0018 | 26.51 / 17.50 / 16.56 / 0.0679 | 36.42 (FLIP 0.0057 vs ours 0.0068) | **0.98**; 0.98 | 0.61 |

- The grey baseline (right luminance, no colour) is 10–14 dB behind; the packed path costs ≤ 0.04 dB.
- **Over the estimate:** glass paths 0.97–0.99 ms (estimate 0.70–0.95, guide ≤ 0.9); the 7 old paths
  +0.12 … +0.17 ms with `translucency: true` and no glass (estimate ≈ +0.1). The excess is the temporal
  pass: τ history taps and store plus the output store run full screen (+0.11 ms), the raw T tile
  (+0.04), and in glass tiles the per-channel 5×5 statistics and the normal tile (+0.22). Ours is
  +20–30 % over the opaque denoiser on the old paths and +55–60 % on glass (native's variant: +12.5 %).
  Levers (TASKS): skip the τ history where last frame's tile held no colour, cheaper τ statistics.
- Real scene (`realtime-glass.html`, static camera, 960×540, vs a 4096-ray reference): frame 1 scores
  like the grey baseline (one τ sample, no history), from frame 2 the colour is there; frame 32
  30.42 / 28.30 / 30.35 / 0.006 vs grey 22.41 / 16.77 / 15.67 / 0.068.
- Open (TASKS): static coloured penumbrae boil more than the grey baseline (`v1-glass-still` 0.012 vs
  0.009: τ's own noise; Dennis to judge the look first); a glass capture set with per-pose references.
- **v0.6, native (probe P7, R3 §3;** RTX 3060 Laptop, locked clocks, 960×540 v1 captures, one run each; the harness
  now feeds v·T as the translucency input): `shadow-rgb` pooled ours **35.15 / 33.20 / 36.87** dB (`v1-glass` /
  `-moving` / `-still`) vs SIGMA translucency's better mode 30.18 / 29.01 / 32.40 (+4.2 … +5.0 dB; tint region +5.0 …
  +6.4, chroma error 0.0034 vs 0.0069); static-penumbra boil 0.011 / 0.019 / 0.012 vs 0.046 / 0.084 / 0.035 (SIGMA 3–5×
  ours, also on the frozen capture); exception: SIGMA's lower dynamic boil on `glass-moving` (0.035 vs ours 0.042,
  reference 0.046) at 4.7 dB lower dynamic PSNR. Opaque part ours 35.48 / 32.90 / 38.04 vs SIGMA 29.89 / 28.27 / 32.08.
  Cost ours 0.64–0.66 ms vs 0.39–0.42: **1.54–1.61×** (target ≤ 2×). Native memory (`nrdMemoryMb`, 960×540): SIGMA
  translucency 14.3 MB, SIGMA 9.0.

#### 7.10.4 Test bed, metrics, native comparison

**M8-10 Evaluation.**

- **Scenarios** (test bed, analytic): `glass` — a thin coloured panel (κ = (0.9, 0.35, 0.2),
  α = 0.8, with an opaque frame) between the sphere light and the floor, static, camera orbit; a
  second, **nested** panel (blue-green) overlapping the first, to check order independence (the
  overlap must show the product colour) and nested penumbrae; a stripe texture on α for spatial
  colour detail. `glass-moving` — the panel slides and rotates over a static receiver with a
  static camera (no motion vector follows the shadow; the M4 §12 case), plus a frozen control
  (`glass-still`) for boil. Later: a real-scene capture (a window or stained glass in
  `examples/three-temporal`).
- **References:** `shadow_rgb_ref` = 256-spp mean of `v·T` per pixel (same estimator), and
  `visibility_ref` = the mean of v as today.
- **Metrics** (pooled, SPEC §13): RGB PSNR of S with the scalar tonemap per channel (clamp to
  [0, 1]; S is a transmittance, so CAPTURE-FORMAT's Reinhard rule for RGB radiance doesn't apply);
  penumbra region (any channel of the reference in (0.02, 0.98)); **tint region** (reference
  chroma `max_c − min_c > 0.02`) with a chroma error (mean |S/Σ S − ref/Σ ref| there); FLIP; the
  dynamic region, flicker, tPSNR and **boil** on `glass-moving` / `glass-still` (§13). Plus the
  **opaque regression**: with T ≡ 1 the v channel must be bit-identical to v2.2, and on `glass` the
  v channel scores against `visibility_ref` like v2.2 does on its paths.
- **Baselines:** v2.2 run on `v·lum(T)` as a scalar (what a caller without M8 would do: correct
  luminance, no colour); FFX shadows likewise; `accumulate-32`.
- **Native:** `SIGMA_SHADOW_TRANSLUCENCY` on the same captures, packed by the harness from
  `visibility`, `occluder_dist`, `transmittance` (CAPTURE-FORMAT v1, §11) with native's own front
  end (harness builder, rule 4), scored against `shadow_rgb_ref` with the same tonemap. Probe P7
  (TASKS).

**CAPTURE-FORMAT v1 additions (proposed; the capture owner writes them):** `transmittance` (3 ch,
T of the 1-ray sample; (1, 1, 1) where none), `translucent_dist` (1 ch, h_τ), `shadow_rgb_ref`
(3 ch). v0 readers ignore them.

## 8. Occlusion (M5) — as built (v0.2)

**v0.2:** v0.1 had an outline (O-1…O-4). This section now describes `OcclusionDenoiser`
(`src/occlusion.ts`; recurrent signal kinds `ao` / `so` in `src/shaders/recurrent.ts`; SVGF on ĥ
via `src/shaders/occlusion.ts`) as built and tuned in M5, old → new → evidence. Tuning: M5 §4
(960×540 fast preset, 7 paths, pooled); tables: M5 §2 (1080p, 7 paths, pooled).

**Signal.** AO = ĥ of the renderer's 1-spp diffuse (cosine) ray, SO = ĥ of its specular (GGX
VNDF) ray, `ĥ = h / (h + a + b·d)` (F-3: a = `hitDistanceScale` 1, b = `hitDistanceViewScale`
0.05; miss → 1). Output: ĥ in `.r` (1 = open, → 0 at contact); `dispatchBoth` for AO + SO.
Test-bed references normalize **each** reference sample's hit distance, then average (the curve
is nonlinear: normalizing the mean hit distance would bias it). Region "contact" = reference
ĥ < 0.5.

**Result** (1080p, 7 paths, pooled; contact in brackets): AO / SO = recurrent 38.02 (31.09) /
37.37 (33.47), SVGF 38.93 (33.53) / 38.76 (35.66), A-SVGF `auto` (anti-lag v1) 39.05 (34.14) /
39.52 (36.37); with anti-lag v2, the default today, 39.03 / 39.68 (REMEASURE §3). **SVGF beats the recurrent mode on every path for both signals.** The recurrent
mode is the memory-lean option and flickers least on static views (`light` AO 0.0005 vs 0.0015).
Cost and memory: §10.

**v0.6.** Defaults as in the code: `OcclusionDenoiser` = SVGF on ĥ with `antiLag: 'auto'` and `youngNormalPower: 0`
(the radiance default 16 is unmeasured on occlusion); its recurrent mode inherits `resolveRecurrent`'s new history fix
(`'spatial'` + `historyFixDense: 4`: AO +0.14 / SO +0.06 over the mips (T1), then AO +0.29 / SO +0.11, AO cut frame
+2.84 dB over the mips (T1b); 56 / 72 B/px). On Sponza / Bistro SVGF leads the recurrent mode by 4–5 dB AO (BS) but
boils 1.9× / 2.7× the reference's own there. Long holds: no contact darkening, shipped AO / SO slightly *bright* in
contacts (+0.002 … +0.009) and flat (DL). `f16Rounding: 'nearest'` gains AO +0.19 dB (+0.42 at 4096 spp, FLIP −17 %;
item 19).

**v0.7.** The recurrent mode keeps the pre-T6 history tests: `OcclusionDenoiser` resolves the recurrent options with
`normalThreshold: 0`, `normalTest: 'center'`, `virtualHitTest: false` (T6 measured them on the radiance pipeline only).
SVGF's `historyFallback: 'off'` lost here first: test-bed AO +0.51 dB disoccluded (+1.66 at 4096 spp), but AO boil +6 …
+9 % above both floors on Bistro / Sponza (§3.2 v0.7, §4.2). Shipped A-SVGF AO boils at 2.6× the reference's level on
`bistro-orbit` (0.0103 vs 0.0039) because SVGF's cos 0.95 normal test resets pixels on normal-mapped, densely tessellated
surfaces; relaxing the test removes the boil but loses 1.6 dB (history shaded at another normal). Candidates that keep
the normal discrimination are open in TASKS. Jitter (T8): AO / SO match the jittered reference's own fluctuation at
silhouettes (count a pixel only while it is a receiver: sky frames read AO 0 vs a reference of 1). Cost re-timed
(RM26): AO + SO joint 2.89 ms (A-SVGF) / 2.54 (recurrent).

### 8.1 O-1 "Free" AO/SO from the radiance filter

Design unchanged: `recurrent`'s radiance outputs keep the denoised ĥ in alpha (GTC20 s.9, s.54,
s.63), diffuse and specular. **v0.2, measured:** 35.15 / 35.47 dB, i.e. 2.9 / 1.9 dB below the
dedicated recurrent mode on the same rays, with twice its AO FLIP (0.039 vs 0.020) and a dark
bias (−0.008). Why (M5 §4): no ĥ clamp in the radiance history fix (worth 0.85 dB in the
occlusion mode), radii tuned for radiance (AO wants 20 px, not 45), and a history shortened by
luminance-driven anti-lag. Making the alpha as good would change the radiance output (ĥ steers
the radiance blur's radius and hit-distance weight), so it stays a preview. PLAN §1's "occlusion
nearly free on top of the radiance filter" holds for cost, not for quality.

### 8.2 O-2 Recurrent occlusion-only mode (`filter: 'recurrent'`; the default until v0.4, opt-in since)

The recurrent passes with the radiance channels dropped. The radiance kinds compile to the same
WGSL as before (generated code diffed over 6 configurations).

| item | v0.1 | v0.2 (built) | evidence |
|---|---|---|---|
| passes | the same 8 | **7: no pre-blur.** The temporal pass normalizes the raw hit distance on load | ĥ is never pre-blurred anyway (GTC20 s.60, §5.4) |
| storage | one rgba16float pool `(ĥ_d, ĥ_s, –, –)` for both signals | **one r32float rotation set per signal** | core WebGPU has no r16float / rg16float storage format; same 8 B/px for two signals, 4 for one. r32float is unfilterable, so the Catmull-Rom history takes 16 `textureLoad`s |
| memory | ≈ 62 B/px (both) | AO **57.5**, AO + SO **73.5** | §10.1 |
| anti-lag | ĥ detector only | ĥ only, in both detectors (C-10, C-10b); in the history fix the **slow ĥ itself is clamped into the fast window** (radiance only shortens A from the ĥ excess) | clamp +0.85 / +0.35 dB AO / SO |
| SO reprojection | — | virtual motion (R-9…R-12, §5.6) as for specular radiance, and **the fast ĥ follows the virtual fetch**, weighted `m·c_v` (radiance keeps it surface-reprojected) | SO +0.9 dB, `pan` +2.5. A clamp toward a fast history must use the reprojection of the value it clamps (LESSONS) |
| radii | radiance (45 / 30 px) | **AO R_max 20 px**, **R_min 2 px** for both (SO R_max 30) | AO +0.35 dB, contact +1.3. At 1080p the same plateau (AO 10 / 20 / 40 px: 38.03 / 38.02 / 37.72) |
| other constants | radiance | radiance (A_cap 31, A_fast 3, tap counts, N_stab 7, tolerances) | history cap 15 / 63, hit tolerance, anti-lag σ, fast cap, post-blur taps, N_stab: ±0.1 dB or worse; a radius clamp by hit distance was flat and removed |

Weakest spot: SO at mid roughness (0.35–0.6: −2.2 dB vs SVGF), where the specular ray mixes near
hits and misses. Cost 1.32 ms per signal, 2.39 joint: only ~35 % below the recurrent radiance
diffuse filter (2.02 ms), because per-tap geometry loads and plane tests dominate every pass and
only the pre-blur goes away. Untried levers: bilinear history instead of the 16-load Catmull-Rom
(temporal 0.47 ms), 4-tap blur, a single-signal fast history as r32float (−8 B/px).

### 8.3 SVGF on ĥ (`filter: 'svgf'`, new in v0.2; the default since v0.4, with SVGF's default `antiLag: 'auto'`)

Not in v0.1. A normalization pass (`HitDistanceNormalizer`, also exported for a noisy AO / SO
preview) writes ĥ as a gray rgba16float image; the unchanged SVGF pipeline (§4) filters it with
ĥ as luminance. Retuned for a smooth, bounded scalar:

| parameter | radiance default | occlusion default | evidence (fast preset, pooled AO / SO) |
|---|---|---|---|
| σ_l | 4 | **1.5** | 36.12 / 34.78 → 37.57 / 36.08 (σ_l 1: +0.05, flat) |
| à-trous iterations | 5 | **3** | with σ_l 1.5: 37.93 / 36.24 |
| α_min | 0.2 | 0.2 AO, **0.3 SO** | SO 36.24 → 37.15; AO prefers 0.2 |
| with `antiLag: 'auto'` | α_min 0.1 | 0.1 AO / 0.3 SO | 38.04 / 37.59 |

At 1080p the radiance defaults give 38.44 / 36.96 and the occlusion defaults 38.93 / 38.76:
fewer, tighter iterations keep contact detail. M5 ran the committed anti-lag **v1**; A-SVGF on ĥ
with v2: AO / SO 39.03 / 39.68 (REMEASURE §3). **Default: SVGF's `'auto'`.** `'off'` is the cheaper option
(AO + SO −0.2 ms M5 Pro / −0.8 ms RTX, −4 B/px per signal) at AO contact −0.6 dB, AO flicker +15 %, SO −0.9 dB;
it was the default for a day and reverted (§12 item 2, results/OCCLUSION-ANTILAG.md).

### 8.4 Not adopted, not built, native comparison

- **O-3 AO radius: not adopted.** v0.1 set `h_scale = aoRadius` (b = 0) in occlusion mode. Built:
  the F-3 curve with b = 0.05 stays the default, so the occlusion signal is exactly the radiance
  filter's ĥ; `hitDistanceViewScale: 0` gives O-3's world-space radius. Which curve and scale look
  right as AO is review item 6.
- **O-4 SO from AO** (Lagarde & de Rousiers 2014 Listing 26): not built; no consumer yet.
- **Native.** No new capture buffer: the replay derives ao / so from `*_hitt`. Native's occlusion
  denoiser normalizes hit distance with its own curve and parameters, so PSNR against our
  references is not a fair comparison until probe P3 (TASKS) returns native's curve as data.

## 8.5 SH/SG directional variants (M7) — built for SVGF (v0.3 spec, v0.5 as-built notes)

_v0.2 said "not specified, waits for review item 1". v0.3 specified M7 against the default filter,
**SVGF / A-SVGF**, and listed what the recurrent filter would need (§8.5.6). M7 steps 2–5 are built
(24f2e4a … c15936e; results/M7.md): `payload: 'sh'` on `DiffuseDenoiser` / `SpecularDenoiser` /
`DiffuseSpecularDenoiser` (SVGF only; separate SH generators for every pass, so plain WGSL is
byte-identical), raw (`direction` + `radiance`) or encoded (`sh`) input, the fused and caller resolves
(`ShResolver`, `SH_RESOLVE_WGSL`), the three.js SH mode of `realtimeDiffuse` / `realtimeSpecular`,
registry `svgf-sh` / `svgf-sh-auto`. The design text below is unchanged; v0.5 adds the as-built table
here and the measured cost and memory in §8.5.5. Step 6 (native, probe P6) is done (v0.6, §8.5.5: ours +3.3 /
+4.2 dB over native's best readout, 1.68× REBLUR-SH's cost); step 7 (recurrent SH) is not planned (item 12).
Provisional: tuned and scored on the same scenes. **v0.7:** re-scored on held-out normal maps against 4096-spp
references (T5, after the as-built table): defaults `shSharpen: 1` and `youngNormalPower: 16` since ebdfea8,
`shDetailNormalPower` an open proposal (item 21)._

**Measured (M7 headline):**
- **Gate passes** (M7-13 regression, 7 paths, `normal_geom = normal`): SH resolved at the guide normal
  is within **0.013–0.038 dB pooled** of plain SVGF at equal f16 rounding, never below; as shipped
  +0.03 … +0.10 dB above plain, because plain's rgba16float stores truncate on this GPU while
  `pack2x16float` rounds to nearest (TASKS: a likely free gain for every plain filter).
- **Diffuse on `bumpy`:** SH `'auto'` with sharpening 0.75 38.26 dB vs 37.40 for the best plain variant
  (bump region +2.1, detail-band PSNR +3.3, lowest flicker), **but it keeps only 25–50 % of the bump
  contrast** (band energy 0.25–0.5) and loses FLIP to plain with the shading normal (0.0439 vs 0.0405).
  On `bounce` (coloured corridor) plain with the shading normal leads by 0.04–0.12 dB. Dev page (25°
  bumps, exact truth): SH +2.4 / +3.1 dB over the two plain variants.
- **Specular SH does not pay:** −2.1 dB vs plain with the shading normal at best; the v0.3 SG ratio
  with λ_l 8 −6.9 dB. Experimental; for bumpy glossy surfaces use plain specular with the shading
  normal as `guides.normal`.

**v0.5: as built vs the v0.3 text** (M7 §8; options in `src/svgf.ts` / `src/sh.ts`):

| | v0.3 spec | as built | why |
|---|---|---|---|
| (a) M7-5 weights | every scalar from the payload at the filter normal | the à-trous luminance weight evaluates every tap's payload at the **centre's** direction (normal, or the dominant direction for specular); temporal and gradient passes use each pixel's own | like is compared with like, no per-tap dominant-direction ALU; dev page +0.01 … +0.02 dB |
| (b) M7-2 for c < 0 | defined for c ≥ 0 only | β stays 2 (`a = Y(1 − 2c)`, `b = 2Yω`), exact at n_s | CAPTURE-FORMAT v1's rule, so payloads match `*_sh_ref` |
| (c) M7-10 specular ratio | SG light, λ_l 8 | **λ_l 2** (`shLightSharpness`), plus an `'l1'` ratio (`shSpecularRatio`) | the SG ratio darkens systematically: the extracted light sits at the guide's reflection direction, so R(n_g) is the lobe's peak. Test bed `bumpy`: λ_l 8 24.92, λ_l 2 29.71, `'l1'` 29.66, no ratio 29.13, plain shading normal 31.82 |
| (c2) M7-9 sharpening | s = 0 | **`shSharpen` 0.75**; **v0.7: 1** (ebdfea8, T5) | best or within 0.05 dB of best on the dev page, `bumpy` and `bounce` (256-spp scores); against 4096 spp s = 1 adds bump contrast for free (v0.7 below) |
| (c3) bump contrast | not foreseen | SH keeps 25–50 % of the detail band's energy | payloads encoded around different detail-normal hemispheres get averaged; candidates (TASKS, M7 §9): a narrower footprint for b (M7-6 forbids it; one experiment), or encoding around the guide normal's hemisphere |
| (d) M7-11 resolve default | diffuse `'none'`, specular `'fused'` | the same, **per signal inside one joint pipeline** (an unset `resolve` resolves per signal, internally `'auto'`; per-signal output formats) | the joint class would otherwise need two pipelines for its defaults |
| (e) M7-7 anti-lag | gradient passes unchanged | unchanged reconstruction and λ, but its own SH gradient-create pass (16 loads of the unfilterable history per stratum, one view direction per stratum); `antiLagVersion: 1` + SH throws | the SH history is rgba32uint |
| (f) M7-3 Catmull-Rom | 16 loads in SH mode | `historyFilter: 'catmull-rom'` is ignored in SH mode (bilinear) | SVGF's Catmull-Rom gain is +0.03 … +0.07 dB |
| (g) not built | `'sh-rgb'`; 64-bit packing | `'sh-rgb'` not built (12 channels need 3 storage textures per signal in the temporal pass, 6 joint: over the default 4); 64-bit packing only for the à-trous ping-pong (`shPingPacking: 'u8'`: 6 × 8-bit snorm of a shared quarter-stop exponent + an 8-bit log σ, −16 B/px per signal, −0.01 … −0.02 dB; −0.15 ms diffuse alone but +0.4 ms joint, where the à-trous is ALU-bound) | storage limit; σ doesn't fit beside 6 × 8 bit + an f16 magnitude |
| (h) M7-4 input | `sh` replaces `radiance` | `inputs.radiance` stays required by the core type (ignored with `sh`) | additive core change only |
| (i) M7-11 `ShResolver` | both signals | diffuse only; sharpens only when given `guideNormal`. Specular: the fused resolve or `SH_RESOLVE_WGSL`'s `shResolveSpecular` | specular needs view and roughness |
| — | ringing metric (M7-13) needs a `payloads()` hook | not built | guard k = 1 never trimmed on the scenes (k ≥ 1 identical) |

**v0.7: normal-mapped detail re-scored (T5;** a `detail` test-bed build with **held-out** normal maps (22 cm grooves,
3–5.5 cm cells) next to M7's domes, a smooth control, the coloured corridor and a broad emitter sweeping past a still
camera; 4096-spp references; a noise-blind **detail gain** k = Σ b_o b_r / Σ b_r² of the 2-px detail band instead of
M7's energy ratio, which mixes contrast and noise; motion-compensated boil in the bump region with the reference's boil
as floor). Findings:

- M7's "SH keeps 25–50 % of the band energy" was partly reference noise: against 4096 spp SH keeps a gain of
  **0.62–0.73** (0.66–0.70 on M7's own scenes). It stays at or under the reference's boil everywhere, wins on M7's domes
  (+0.73 dB over the plain default) and the fine cells (+3.76), but **loses on the held-out grooves** (−1.43 dB orbit,
  −3.60 dB still, FLIP +29 / +37 %) and in the corridor (−0.78): M7's tuning did not carry to an unseen normal map.
- The plain default (shading normal as `guides.normal`) keeps 0.47–0.66 under camera motion (0.88–0.90 still) and its
  bump region boils at 1.2–4.5× the reference's (specular 1.5–3.6×): the sparkle of review target 5. `youngNormalPower:
  16` is not the cause (on bumps +0.0 … +1.3 dB and calmer than 0).
- No directional lag of the SH anti-lag under the moving emitter (SH back within 0.5 dB 3 frames after it stops, plain
  10); a constant-elevation light that turns bump shading without changing the irradiance at the smooth normal is
  untested (TASKS).
- Specular: the plain filter with the shading normal stays best on every capture; SH specular −2.8 … −4.5 dB (−1.6 …
  −2.9 with a detail weight of 32). `DiffuseSpecularDenoiser` builds separate pipelines when the per-signal `payload`
  differs, so SH diffuse + plain specular costs the glossy surface beside it nothing.

| change (payload `'sh'`) | what | measured (T5 §5–6, vs the shipped SH filter) | outcome |
|---|---|---|---|
| `shSharpen: 1` (was 0.75) | M7-9's sharpening at full strength | bump contrast +0.06 … +0.08 on every normal-mapped capture, FLIP −0.1 … −1.9 %, PSNR −0.02 … +0.20, flicker −0 … −6 %, boil +6 … +9 % but under the reference's own; exact on smooth surfaces and the 7 paths (the resolve is renormalized at the guide normal); free | **default since ebdfea8** (config level) |
| `youngNormalPower: 16` (was 0, and unread by the SH à-trous) | §4.4's young-pixel normal ramp | normal maps ±0.02 dB; 7 paths +0.00 … +0.024, disoccluded +0.04 … +0.10; +0.26 ms (+8 %) | **default since ebdfea8** (config level) |
| **`shDetailNormalPower: p`** (default 0 = off; our design) | an extra spatial weight max(0, n_d·n_d′)^p on the **detail** normals in the variance and à-trous passes, so a payload is averaged mostly with payloads sampled around similar hemispheres (the L1 extrapolation of a far-off neighbour's payload is what flattens bumps). The detail normal rides as an 8:8 octahedral pair in the unused upper half of each f16 ping-pong texel's last word, written once by the variance pass (a first build that read `guides.detailNormal` per tap cost +23 %); `shPingPacking: 'u8'` keeps the texture read | p = 16: **+0.8 … +2.9 dB** over SH on every normal-mapped capture (+0.5 … +1.2 while the light sweeps), FLIP −8 … −19 %, contrast 0.62–0.73 → 0.68–0.80; beats the plain default under camera motion on every pattern (+1.0 … +4.6 dB, bump boil −46 … −76 %), level on still views (domes +1.2, grooves −0.7 dB); smooth surfaces −0.02 … −0.07, 7 paths ±0.01; +0.29 … +0.32 ms (+8 … 9 %), no memory | **fails rule 9 against the shipped SH filter**: still-view bump flicker +15 … +45 % and boil +24 … +75 % (the still reference's boil is ~0, so any rise counts), and on the fine cells under motion boil +40 % to 1.1× the reference's. p = 8 halves gain and shimmer (still-view boil +13 … +25 %), still fails. **Item 21 (q27)**, a look call |
| `shDetailNormalStride: s` | the detail weight only in à-trous iterations with stride ≥ s | no calmer than the full weight at equal gain (still-view boil +35 … +86 %) | dead end, kept documented |

**What it is for.** A plain denoised radiance is one value per pixel: it is correct for the normal
the filter used and nothing else. Two things go wrong on detailed surfaces. If the caller gives the
filter its **normal-mapped** normal, the normal weights reject neighbours across bumps and noise
stays; if it gives the smooth normal, the bump shading is averaged away. A **directional payload**
stores, per pixel, a low-order function of direction ("each pixel an irradiance probe", ID25 s.20),
filtered with the smooth normal and evaluated afterwards with the detailed one. ACS25 s.62 shows the
gain on a shipped game ("much more details and better directionality"); SD24 and ACS25 also reuse
the payload as a light source for other materials and for rough specular (SD24 p.37, p.55; ACS25
s.65).

**Sources.** SD24 p.30 (GI encoded as SH in 64 bits: L1 luma in YCoCg-Y, chroma as L0), p.37
(light colour, intensity and direction extracted from the SH; chroma rescaled by the evaluated luma),
p.55 (SH evaluated at the roughness-bent reflection direction for rough specular); ACS25 s.57–62
(L1 for Y, L0 for CoCg, 6 × 8 bit + a 16-bit max magnitude, denoised by a recurrent-blur denoiser,
evaluated per pixel with the full-resolution normal); ID25 s.20–22 (2-band SH, 3 × RGBA16F, one
irradiance probe per pixel, bilateral spatial filter with normal / depth / hit-distance weights, a
counter-based temporal filter; cites Ramamoorthi & Hanrahan 2001); Ramamoorthi & Hanrahan 2001
(irradiance from the first SH bands: the clamped cosine's band factors π and 2π/3); Malvar & Sullivan
2003 (YCoCg); Pettineo's SG series parts 3–4 (SG irradiance and the L1 ringing comparison; the NDF as
an SG and its warp to the reflection direction, after Wang et al. 2009). The SD24 slides print
Ubisoft's encoding code with no license: we read the description and write our own (our encoding is
different anyway, M7-2). Native: the `*_SH` denoisers take an SH input packed by native's front end
and need an application-side resolve; "for an apples-to-apples image comparison, use
`NRD_SG_ExtractColor`" (nrd-provenance §3.4). The release notes (nrd-releases.md, v4.1.0) describe
the switch from an SH to an SG resolve ("higher quality & specular-compatible") as a **resolve**
change, plus re-jittering for upscalers; we know nothing about native's payload beyond that.
Published cost: SH variants 1.33× (REBLUR, 3.40 vs 2.55 ms) and 1.48× (RELAX, 4.80 vs 3.25 ms) their
plain versions (RTX 4080, 1440p; nrd-provenance §3.1, nrd-releases v4.17.3).

### 8.5.1 Payload

**M7-1 L1 SH with Y directional and CoCg as L0 (6 channels), world space.** Per pixel:

```
Y(ω)  = a + b·ω                    a: scalar, b: 3-vector (the L1 band, constants folded in)
Co, Cg                             chroma, no direction
YCoCg (Malvar & Sullivan 2003):  Y = ¼R + ½G + ¼B,  Co = ½R − ½B,  Cg = −¼R + ½G − ¼B
                                 R = Y + Co − Cg,    G = Y + Cg,     B = Y − Co − Cg
```

- **Why SH and not SG as the payload.** Every pass of both filter families is a weighted mean (EMA,
  à-trous, bilinear history taps, mip averages). SH coefficients are linear in the radiance, so a
  weighted mean of payloads is exactly the payload of the weighted mean: the filters run unchanged
  on more channels. An SG's axis and sharpness are not linear: averaging two lobes' parameters is
  not the lobe of the average, so every pass would need a re-fit, and a mixture needs several
  lobes. SGs earn their place at **resolve** time, where a lobe is fitted once from the filtered L1
  data (M7-10; Pettineo part 3's error analysis favours SG over L1 for the cosine lobe's tail).
- **Why L1 and not L2.** 4 coefficients per channel vs 9; L1 is what all three shipped recipes use
  (SD24, ACS25, ID25) and what fits our memory budget (below). L2 is not specified.
- **Why chroma as L0 (6 channels) and not RGB L1 (12).** The directional detail a normal map reveals
  is mostly a luminance change; chroma as L0 halves the cost (SD24, ACS25 ship it). It loses
  **coloured directionality** (a bump facing a red wall does not get redder). `payload: 'sh-rgb'`
  (12 channels: a, b per RGB channel; two rgba32uint per copy) is the option; review item 10 decides
  the default on the coloured-bounce scene (M7-13).
- **World space**, not tangent or view space: incident directions don't change under camera motion,
  so reprojection needs no SH rotation.

**M7-2 Per-sample encoding: L1 of the sample's clamped-cosine lobe, renormalized to be exact at the
sampling normal (our design).** The renderer samples a cosine lobe around a normal `n_s` (the normal
it shades with, usually the normal-mapped one) and returns demodulated radiance L along ω (the
plain diffuse input, CAPTURE-FORMAT). That sample's unbiased contribution to the demodulated
diffuse value at any other normal n' is `L·max(0, n'·ω) / (n_s·ω)`; its L1 projection replaces
`max(0, n'·ω)` by `¼ + ½·(n'·ω)` (Ramamoorthi & Hanrahan's band factors: π·Y₀₀² = ¼, (2π/3)·Y₁² = ½).
Scaling the projection so that it is exact at `n' = n_s` gives, with `c = n_s·ω`:

```
a_i = L_Y / (1 + 2c),      b_i = 2·L_Y·ω / (1 + 2c),      Co_i = L_Co,  Cg_i = L_Cg
check:  a_i + b_i·n_s = L_Y    (every sample, so the payload evaluated at n_s has the plain filter's mean)
```

- **Exact at the sampling normal.** The payload resolved at the normal the rays were sampled around
  reproduces the plain diffuse signal in expectation, so SH mode can be regression-tested against
  the plain filter (M7-13) and never changes the mean on smooth surfaces.
- **Bounded weights.** `1 + 2c ∈ [1, 3]`, `|b_i| ≤ 2·L_Y`. The textbook projection of radiance
  (`π·L·Y_lm(ω)/c` for cosine sampling) has a 1/c weight with infinite variance at grazing rays.
- **What it gets right.** Uniform sky over the upper hemisphere: expected payload
  `Y(n') = L·(0.451 + 0.549·n'·n_s)` vs the true `L·(0.5 + 0.5·n'·n_s)` (a normal tilted 90° gets
  0.45 L vs 0.5 L; the plain filter says L). A light at the sampling normal: exact at n_s, L1's
  usual smoothing elsewhere. The derivation is ours; the alternative estimators (the textbook
  projection with `max(c, 0.1)`, SD24's constant weights) are the tune set.
- Tune on captures: encoding ∈ {normal-exact (default), textbook with c floor 0.1}.

**M7-3 Storage: 8 × f16 in one `rgba32uint` per pixel per buffer** (`pack2x16float`, core WGSL;
`rgba32uint` is a core storage format). Layout `(a, b.x, b.y, b.z, Co, Cg, s0, s1)`: two spare halves
for what the plain buffer kept in alpha (SVGF: A in `accum`, σ in the à-trous ping-pong; recurrent:
ĥ). One storage binding and one 16-byte load per tap instead of two textures, which keeps every
SVGF pass within the 4-storage-texture default. Unfilterable, which costs nothing in SVGF (bilinear
history from 4 `textureLoad`s, C-8; `historyFilter: 'catmull-rom'` would take 16 loads in SH mode).
Not 8-bit: an EMA history quantized to 1/254 of a shared magnitude stalls on small increments
(α ≥ 1/64). Tune: SD24 / ACS25's 64-bit packing (6 × 8-bit snorm + f16 magnitude in `rg32uint`) for
the **renderer input** and the non-accumulating à-trous ping-pong only, checked against an f16 run
(ML25 p.34's quantized-vs-reference check).

### 8.5.2 Input contract

**M7-4 Two accepted input forms, plus guides.**

| form | what the caller passes | who encodes |
|---|---|---|
| encoded (recommended for renderers) | `sh` texture: the M7-2 payload, `rgba32uint` 8 × f16 (6 used), or `rg32uint` 64-bit packed (M7-3 tune) | the renderer, per sample (it knows n_s) |
| raw (replay, simple renderers) | `radiance` (rgb, demodulated, as today) + `direction` (rgb, world-space unit ω of the sampled ray) | the denoiser, on load in the temporal pass, with `n_s = guides.detailNormal ?? guides.normal` |

- `guides.normal` = the normal the **filter** uses for its weights. In SH mode the caller should
  pass the **smooth** (geometric or interpolated vertex) normal here: that is the whole point.
  `guides.detailNormal?` (new, additive in `FrameGuides`) = the normal-mapped shading normal the
  rays were sampled around; used by raw-form encoding and by the fused resolve (M7-9).
- Demodulation as today (CAPTURE-FORMAT): diffuse divided by albedo; specular by E evaluated with
  the **detail** normal (the normal the renderer shaded with). The caller remodulates after the
  resolve.
- Rays below the geometric surface (possible when sampling around a bumped normal): the renderer
  returns L = 0 for them (energy loss, a renderer issue); the payload of L = 0 is zero.
- `hitDistance` unchanged (SVGF ignores it).
- **CAPTURE-FORMAT v1 additions (proposed; the capture owner writes them):** `diffuse_dir` and
  `specular_dir` (3 ch: world ω of each sampled ray), `normal_geom` (3 ch: smooth normal for the
  filter; `normal` stays the shading normal the rays used), `diffuse_sh_ref` / `specular_sh_ref`
  (6 ch: the 256-spp mean of the M7-2 payloads, which is exact because the payload is linear). The
  replay encodes from `diffuse` + `diffuse_dir`; the native harness packs native's SH input from the
  same two buffers with native's front end (harness builder, rule 4). v0 readers ignore them.

### 8.5.3 Filtering (SVGF / A-SVGF)

**M7-5 The guide luminance is the payload evaluated at the filter's normal, in Rec. 709.** Every
scalar SVGF uses (moments, variance, `w_l`, A-SVGF gradients, the anti-lag λ) reads

```
l = lum709( RGB( Y(n_g), Co, Cg ) ),   Y(n_g) = a + b·n_g,   n_g = guides.normal;   l ← max(l, 0)
```

On smooth surfaces `n_s = n_g` and l has the plain filter's mean and noise, so σ_l = 4, the
variance thresholds and anti-lag v2's floors carry over without retuning (they were tuned on 709
luminance). On bumpy surfaces the smooth normal keeps bump shading out of the weights. Rejected:
L0 (`a`) alone (scale-biased, and blind to the noise in b); YCoCg's Y (a different luminance than
the one every constant was tuned on). Moments stay `rg32float` (l, l²).

**M7-6 All six channels are filtered with the same weights.** One weight per tap (`w_z·w_n·w_l`, plus
specular's lobe and roughness terms), applied to `a, b, Co, Cg` alike: exact, because the payload is
linear (M7-1). Variance propagation (`σ²' = Σh²w²σ²/(Σhw)²`) stays on l only. No per-coefficient
weights: b is noisier than a, but giving it its own weights would make the filtered function
inconsistent across coefficients (a direction from one footprint, a magnitude from another).

**M7-7 Per-pass changes.**

| pass | change in SH mode |
|---|---|
| prepass | unchanged (`G` from `guides.normal`) |
| temporal (S-1) | encode on load (raw form); reproject and accumulate all six with α_c; `accum` = rgba32uint (A in s0); moments from l |
| variance (S-2) | spatial variance from each tap's l; writes σ into s0 of the ping-pong |
| à-trous (S-3) × 5 | weights from l and σ as today; six channels averaged |
| last à-trous | writes the **output payload** (M7-8), or the fused resolve (M7-9) |
| A-SVGF gradient passes | unchanged, fed l (strata means of l_cur and l_hist) |
| remodulation | not in the denoiser in SH mode (the caller remodulates after the resolve); `remodulate: true` + `resolve: 'fused'` multiplies the resolved rgb |

**M7-8 Output payload: resolve-ready.** The last pass (it has n_g) writes
`(a', b'.x, b'.y, b'.z, ρ_Co, ρ_Cg, Y_g, –)` with:

```
Y_g    = a + b·n_g                                         value at the filter's normal (= the plain result's Y)
b'     = b · min(1, k·max(Y_g, 0) / max(|b|, 1e-6))         value-preserving ringing guard, k = 1 (tune [0.5, 2])
a'     = Y_g − b'·n_g                                      so a' + b'·n_g = Y_g exactly
ρ_Co, ρ_Cg = clamp( Co / max(Y_g, ε), −2, 2 ), clamp( Cg / max(Y_g, ε), −2, 2 )    ε = 1e-4
```

The guard keeps Y ≥ 0 for every normal within 60° of n_g (|n' − n_g| ≤ 1) without changing the
value at n_g; k = 1 leaves a uniform sky untouched (|b|/Y_g ≈ 0.55) and trims b on young, noisy
pixels. Chroma is stored as a ratio to Y_g, so a resolve needs only the detail normal and colour
follows the evaluated luma (SD24 p.37 rescales chroma by the evaluated luma the same way; our
reference value is Y_g instead of L0). |Co/Y|, |Cg/Y| ≤ 2 bound the non-negative RGB gamut.

### 8.5.4 Resolve

**M7-9 Diffuse resolve (the caller's step, or fused into the last pass).**

```
Y(n_d)   = max(0, a' + b'·n_d)                              n_d = detail normal
rgb      = max(0, RGB( Y(n_d), Y(n_d)·ρ_Co, Y(n_d)·ρ_Cg ))
optional sharpening, s ∈ [0, 1] (default 0; tune [0, 1]), needs Y_g and n_g:
  ambient + one light from the L1 data (the clamped cosine's L1 is ¼ + ½·cos, so a light I·max(0, n·d)
  contributes (¼I, ½I·d)):   I = 2|b'|,  d = b'/|b'|,  A = max(a' − ½|b'|, 0)
  Y_sh(n)  = A + I·max(0, n·d)                               full clamped cosine instead of its L1 band
  Y(n_d)   ← lerp( Y(n_d),  Y_sh(n_d) · Y_g / max(Y_sh(n_g), ε),  s )     renormalized: exact at n_g
```

The light extraction is the idea of SD24 p.37 (a light direction and intensity from the L1 luma);
the decomposition and the renormalization are ours. Sharpening restores the contrast L1 loses when
a bump turns toward a light (a normal turned fully toward a light at angle θ from n_s gets
`3cos θ / (1 + 2cos θ)` of the true value under M7-2) at the risk of overshoot on mixed lighting. `resolve: 'fused'` runs this in the last
à-trous pass with `guides.detailNormal` and writes rgba16float rgb (8 B instead of 16).

**M7-10 Specular resolve: a ratio resolve with SG lobes (fused by default).** L1 is far too wide for
glossy lobes (its features are ~90° wide), which is why the shipped recipes use SH only for rough
specular (SD24 p.55: r ≥ 0.9, faded from 0.7; ACS25 s.65) and why NVIDIA's notes call the SG resolve
"specular-compatible". Ours uses the payload only for the **ratio** between the detail and the guide
lobe, so model error moves bump detail, never the mean:

```
specular payload: M7-2 with n_s replaced by the sampling lobe's dominant direction D_s (R-2, from the
  detail normal, roughness and view), c = D_s·ω; exact at D_s. M7-5's l and M7-8's Y_g / guard use
  D_g (R-2 from the guide normal) in place of n_g, so where the two normals agree it is the plain value
lighting model from (a', b'): ambient A and an SG light (axis d, sharpness λ_l, amplitude matching I)
  λ_l = 8 (tune [2, 32]): a delta would make bumps sparkle; the SG gives the extracted light a size
lobe response R(n) = ∫ (warped NDF SG of n, α, v) × (A + SG light): NDF as an SG of sharpness 2/α²,
  warped to the reflection direction with sharpness / (4|n·v|) (Pettineo part 4, after Wang et al. 2009),
  SG inner product for the light, A·(lobe integral) for the ambient
S(n_d)   = S_g · clamp( R(n_d) / max(R(n_g), ε), 0, ρ_max )         S_g = the payload at D_g (plain value), ρ_max = 4 (tune [2, 8])
roughness fade: below r = 0.2 (tune [0.1, 0.4]) the ratio fades to 1 (L1 has no information at mirror scales)
```

Fused by default for specular (`resolve: 'fused'`): the denoiser's last pass has n_g, roughness and
v, and the caller then only needs `guides.detailNormal`. The fade and the λ_l / ρ_max ranges are
guesses for the bumpy-floor scenario (M7-13).

**M7-11 Helpers for callers who resolve themselves** (`resolve: 'none'`, the diffuse default; review
item 11):

- WGSL source export `SH_RESOLVE_WGSL` with `shResolveDiffuse(p: SHPayload, nDetail, sharpen, nGuide)`
  and `shResolveSpecular(p, nDetail, nGuide, view, roughness, opts)`, and `shUnpack(texel)`, so
  renderers can resolve inside their own material shaders (SD24's "use the SH as a light source for
  any BSDF" case).
- `ShResolver` (compute helper: payload texture + detail normal [+ roughness] → rgba16float).
- TSL: `realtimeShResolve(node, { normal, mode: 'diffuse' | 'specular', sharpen })` in
  `denoiser/three` (owner of that package decides the shape).
- Re-jittering for upscalers (native's v4.1 / v4.17 notes) is out of scope: our outputs are per pixel,
  like the plain filters' (v0.7: history accumulated across jitter phases at the pixel centre, this
  frame's input at its own sample position; C-1, T8).

### 8.5.5 API, resources, cost

**M7-12 API** (additive; no NVIDIA names):

```ts
new DiffuseDenoiser(device, { filter: 'svgf', payload: 'sh' });        // 'radiance' (default) | 'sh' | 'sh-rgb'
new SpecularDenoiser(device, { payload: 'sh', resolve: 'fused' });     // resolve: 'none' | 'fused'
new DiffuseSpecularDenoiser(device, { payload: 'sh' });                // both signals, per-signal resolve option
// inputs: DiffuseInputs | SpecularInputs gain   sh?: GPUTexture   or   direction?: GPUTexture (with radiance)
// guides: FrameGuides gains   detailNormal?: GPUTexture
```

- `payload` is structural (pipelines differ). `payload: 'sh'` without `sh` or `direction` in a frame
  is an explicit error. Output: the M7-8 payload as rgba32uint (`resolve: 'none'`) or resolved
  rgba16float (`'fused'`, requires `guides.detailNormal`; without it the resolve uses
  `guides.normal` and equals the plain filter). Valid until the next dispatch, as today.
- `filter: 'recurrent'` with `payload: 'sh'`: not supported until §8.5.6 is built (error).
- `OcclusionDenoiser`: no directional variant (native's directional occlusion is a separate
  denoiser we don't plan; PLAN §1).

**Memory (estimate, SVGF, per signal; plain values in brackets):** `accum` ping-pong 2 × 16 (2 × 8),
moments 2 × 8 (same), à-trous ping-pong 2 × 16 (2 × 8), output 16 SH / 8 fused (8) = **96 / 88 B/px**
(56). With the shared `G` pair + depth slope (20): diffuse alone **116 / 108** (76); diffuse +
specular **212 / 196** (132), +8 with anti-lag v2 (**220 / 204**; plain 140). The 64-bit à-trous
packing (M7-3 tune) would save 16 per signal (joint 188 / 172 with anti-lag). `'sh-rgb'`: about +48
per signal. PLAN §8's 100 B/px is a target for the plain filters; native's SH memory isn't in our
sources (its README table is off limits), so probe P6 asks the harness for native's reported
allocation (the integration reports memory usage, nrd-releases v3.4.0).

**Cost (estimate):** every SVGF pass is load-bound; SH doubles the bytes per tap and adds a few ALU
for l. Diffuse alone ≈ 2.9–3.4 ms (plain 2.11–2.18 on the dev page), joint ≈ 5.4–6.4 ms (plain
4.00 bench, 4.23 with `'auto'`): **1.35–1.6×**, in line with native's published 1.33× / 1.48×.
Target: ≤ 1.5× our plain filter on the same bench, and ≤ 2× native `*_SH` on the same GPU (PLAN §8).
The fused resolve adds ~0.02 ms to the last pass and saves the caller a full-screen pass.

**v0.5, measured (M7 §6, §6b; 1080p dev-page bench, fastest of two quiet rounds):** memory exactly as
estimated: diffuse **116 / 108** B/px (`resolve: 'none'` / `'fused'`; plain 76), diffuse + specular
**204** with the default resolves (diffuse `'none'`, specular `'fused'`; 212 both `'none'`, 196 both
fused; plain 132), +8 with anti-lag v2; `shPingPacking: 'u8'` −16 per signal. Cost within the
estimate and under the 1.5× target:

| configuration | plain | SH | SH / plain |
|---|---|---|---|
| diffuse alone, `antiLag: 'off'` | 2.20 | **2.92** (fused 2.91) | 1.33× |
| diffuse alone, `'auto'` | 2.56 | 3.41 | 1.33× |
| diffuse + specular, `'off'` | 3.97 | **5.42** | 1.37× |
| diffuse + specular, `'auto'` | 4.41 | 6.13 | 1.39× |

Per pass (joint, `'off'`): temporal 0.66 → 0.88, variance 0.50 → 0.76, à-trous 0.47–0.54 → 0.70–0.75
per iteration; the SH gradient-create pass 0.58 vs 0.30 ms. The fused resolve costs nothing
measurable. ≤ 2× native `*_SH` is unmeasured (probe P6).

**v0.6, native (probe P6, R3 §3;** RTX 3060 Laptop, locked clocks, one run each; `sh-diffuse` against `diffuse_ref`;
native read out three ways: SG colour extraction, SG resolve and SH resolve at the shading normal):

| | `v1-bumpy` | bump region | band energy | `v1-bounce` | GPU ms (`bounce`) |
|---|---|---|---|---|---|
| native best readouts (REBLUR-SH colour at A = 0.01 / RELAX-SH SG resolve) | **33.34** / 33.09 | 30.98 (RELAX SG) | 0.14–0.34 | **32.30** (REBLUR colour, A = 0.01) | REBLUR 0.81–0.84, RELAX 1.25 |
| ours `svgf-plain-smooth` (filters with `normal_geom`, as native) | 34.69 | 30.60 | 0.17 | 33.77 | 0.82 |
| ours `svgf-plain` (shading normal) | 35.37 | 31.57 | 1.22 | 35.53 | 0.83 |
| ours `svgf-sh-auto` | **36.67** | **34.16** | 0.44 | **36.45** | 1.41 |

Ours leads native's best readout by **+3.3 / +4.2 dB** (bump region +3.2); native flattens the bumps (band energy
0.14–0.34 vs 0.44). REBLUR-SH's own SH resolve reads 4.4–5.8 dB under its colour readout (RELAX-SH's within 1 dB; read
as a design difference, medium confidence). Cost: `svgf-sh-auto` **1.68×** REBLUR-SH and 1.13× RELAX-SH on `v1-bounce`,
within the 2× target; `svgf-plain` 0.98×. Native memory at 960×540: REBLUR-SH 30.7 MB, RELAX-SH 44.1 MB (ours not
measured in the replay; §8.5.5's estimate holds per pixel).

### 8.5.6 What the recurrent filter would need (not specified in detail; review item 12)

- **Buffers:** every rotation buffer becomes 16 B (rgba32uint, ĥ in s0): diffuse 4 × 16 = 64 B/px
  (32 plain); mip atlases with six channels (the atlas reuses a free rotation buffer, so no extra
  memory); diffuse SH **≈ 105.5 B/px** (73.5), joint **≈ 169.5** (105.5). `F` (luminance + ĥ) and
  `data` unchanged.
- **Catmull-Rom history** (R2, R7) on an unfilterable rgba32uint costs 16 loads; or keep two
  filterable rgba16float textures per buffer, which pushes R2 to 6 storage textures (needs the
  adapter's limit of 8, or split dispatches per signal).
- **Clamps on a function, not a colour:** C-10's luminance clamp already scales every channel by
  `L_c/L_s`, which keeps the direction; use it for all six. R7's per-channel clamp to the 3×3 of H
  must become the same luminance-ratio clamp (clamping b's components independently would rotate
  the direction). The anti-firefly scales all six by the same factor.
- Virtual motion, radii, ĥ: unchanged (geometry only). The luminance for detectors: M7-5's l.
- SD24 and ACS25 ship exactly this combination (L1 YCoCg through a recurrent-blur denoiser), so
  it is known to work; it is not specified further until item 1 keeps recurrent.

### 8.5.7 Test bed, metrics, native comparison

**M7-13 Evaluation.**

- **Scenarios** (test bed): `bumpy` — a normal-mapped floor and wall (procedural bumps with an
  analytic detail normal; amplitudes of 10–40°) lit by the sphere light, a coloured area light and
  the sky, slow orbit; **coloured bounce** — a red and a green wall next to the bumpy floor (YCoCg
  vs RGB, item 10); the seven existing paths in SH mode with `normal_geom = normal` (the
  **regression**: resolved at the guide normal, SH must score within 0.05 dB of the plain filter
  pooled, since M7-2 and M7-5 make them equal in expectation; any larger gap is a bug or f16 loss).
- **References:** (1) `diffuse_sh_ref` resolved **the same way** as the output (same normal, same
  guard and sharpening): measures the denoising error alone; (2) `diffuse_ref` rendered with rays
  around the detail normal (the plain converged signal at n_d): measures the total error, L1
  truncation included. Reference (2) is the one where SH must beat plain radiance on `bumpy`.
- **Contenders on `bumpy`:** plain SVGF with `guides.normal` = detail normal; plain SVGF with the
  smooth normal; SH SVGF (smooth normal + resolve at n_d) with s = 0 and s = 0.5; `accumulate-32`;
  OIDN 2 (E-2 route).
- **Metrics:** pooled PSNR of the resolved rgb vs (1) and (2); FLIP; flicker and boil; **detail
  band** in the bump mask (pixels with angle(n_d, n_g) > 5°): the band `x − G_2px(x)` (Gaussian
  σ = 2 px) of output and reference, its pooled PSNR and the energy ratio
  `Σ band_out² / Σ band_ref²` (1 = detail kept, < 1 = bumps smoothed away, > 1 = noise); **ringing**:
  the fraction of pixels where the guard trimmed b and where Y(n_d) hit the max(0, ·) floor.
  **v0.7 (T5):** the energy ratio rises with noise and falls with blur, and a noisy reference inflates its
  denominator; report the regression **gain** k = Σ b_o b_r / Σ b_r² (contrast kept, blind to noise) and the residual
  Σ(b_o − k b_r)² / Σ b_r² (noise) instead, against 4096-spp references, and add held-out normal maps
  (`results/data/t5-normal-detail/score.mjs`; test bed `detail` build, paths `dt-*`, capture set `t5`).
- **Expected outcome** (to falsify): on `bumpy`, SH beats both plain variants on reference (2) and
  on the detail band (plain with the smooth normal: energy ratio well below 1; plain with the
  detail normal: above 1 and lower PSNR from rejected neighbours).
- **Native:** `REBLUR_DIFFUSE_SH` / `RELAX_DIFFUSE_SH` (and `_SPECULAR_SH` once M7-10 is built) on
  the same captures. (a) After native's colour extraction (`NRD_SG_ExtractColor`, nrd-provenance
  §3.4) vs our payload resolved at the **guide** normal, both against `diffuse_ref` (the PLAN §6
  comparison: a plain-equivalent image); (b) native's own diffuse resolve with the detail normal vs
  ours at n_d, against reference (2), on `bumpy` only. Probe P6 (TASKS).

**M7-14 Order of work** is in §11.

---

## 9. Output, remodulation, API notes

- Default output is **demodulated**: captures and metrics compare in that space, and callers
  usually composite with their own material terms. **v0.1:** built as `remodulate: false`;
  with `remodulate: true` the last pass multiplies by the caller's `inputs.demodulation`
  (diffuse: or `guides.albedo`), fused into the last à-trous iteration (svgf) or written to
  separate textures by R7 (recurrent). v0's `output: 'demodulated' | 'remodulated'` and
  in-denoiser E (F-2) were not built (§1.2).
- **v0.1:** `DiffuseDenoiser` / `SpecularDenoiser` return one texture each;
  `DiffuseSpecularDenoiser.dispatchBoth()` returns `{ diffuse, specular }` and `dispatch()`
  returns diffuse. The recurrent output texture rotates between internal buffers: valid
  until the next dispatch (the `TemporalDenoiser` contract), so callers must not cache it.
- AO/SO: in the outputs' alpha (O-1); recurrent diffuse only so far.
- **v0.2:** AO/SO: `OcclusionDenoiser` (§8) returns ĥ in `.r` (`dispatchBoth()` →
  `{ diffuse, specular }` = AO, SO); `HitDistanceNormalizer` gives the noisy ĥ as a gray image.
  The recurrent radiance outputs keep the denoised ĥ in alpha, diffuse and specular (a preview,
  §8.1). `ShadowDenoiser` returns r32float visibility, valid until the next dispatch. API
  questions are review item 8.
- **v0.3 (specified, not built):** `payload: 'sh' | 'sh-rgb'` and `resolve: 'none' | 'fused'` on the
  diffuse / specular classes, `sh?` / `direction?` inputs, `FrameGuides.detailNormal?`, resolve
  helpers (`SH_RESOLVE_WGSL`, `ShResolver`, a TSL node) (§8.5.5, M7-11/12);
  `ShadowDenoiser({ translucency: true })` with `ShadowInputs.translucency?` /
  `translucencyHitDistance?` and an rgba16float `(v̂·τ̂ rgb, v̂)` output (§7.10.3, M8-8). Review items
  10–14.
- **v0.5 (built):** all of the v0.3 list except `payload: 'sh-rgb'` (not built, §8.5 (g)) and a
  separate `realtimeShResolve` TSL node (instead, the three.js SH nodes resolve the payload
  themselves: fused, or through `ShResolver` with a `shResolve` option). An unset `resolve` means the
  per-signal default; `inputs.radiance` stays required next to `sh` (§8.5 (h));
  `ShResolver` is diffuse only (§8.5 (i)). Translucency adds `translucencyPath: 'auto' | 'wide' |
  'packed'` (§7.10 (a)). Renamed in v0.4: recurrent `historyAntiLag`, shadows `antiLagGain`.
- **v0.6 (built, all additive; option defaults keep the earlier output byte for byte unless marked):**
  - default changes: SVGF `youngNormalPower` 0 → **16** (radiance payload; §4.4); recurrent `historyFix` `'mips'` →
    **`'spatial'`** with `historyFixDense` **4** and `historyFixDenseCap` **`'mip'`** (§5.8); shadows `snapHardPx` 0 →
    **2** and `backfacePass` false → **true** (§7.4–7.5). Each was byte-checked against the old package with the new
    values given explicitly.
  - new options: `f16Rounding: 'store' | 'nearest'` on every filter (§3.8); SVGF specular `reflectionHitTest`,
    `reflectionReprojection: 'surface' | 'virtual' | 'dual'` (they read `inputs.hitDistance`, which SVGF otherwise
    ignores; +8 B/px; §4.7); recurrent `historyFixDense`, `historyFixDenseCap` and diagnostic
    `historyFixAgeWeight`, `historyFixWideRing(s)`, `historyFixWideUse`, `historyFixMips`, `historyFixMipsClamp`,
    `historyFixYoungThreshold`, `youngBlurTaps` (§5.8); shadows `noiseCap`, `noiseCapSettled`, `stepTest`, `edgeBox`,
    `terminatorAnalytic` (§7.4–7.5).
  - `ReplayDenoiser.inspect()` (@internal, tools/rt-capture) hands the long-hold probe the shadow history (v, g, A, n_g)
    and the recurrent post-blur history (DL).
  - Registry: `svgf`, `svgf-diffuse`, `svgf-specular`, `svgf-plain*` pin `youngNormalPower: 0` (their old meaning);
    `svgf-auto` follows the package default (16; `svgf-auto@youngNormalPower=0` is the old shipped default); shadows
    `sh.noHistory` (history reset every frame: the spatial filter alone, a control).
- **v0.7 (built, all additive; option defaults keep the earlier output byte for byte unless marked):**
  - default changes (config level, byte-checked against the old package with the new values given explicitly):
    recurrent `normalThreshold` 0 → **0.95**, `normalTest` `'center'` → **`'relative'`**, `virtualHitTest` false →
    **true** (f649a50; `OcclusionDenoiser`'s recurrent mode passes the old values explicitly); SVGF `payload: 'sh'`
    `youngNormalPower` 0 → **16** and `shSharpen` 0.75 → **1** (ebdfea8).
  - new options: SVGF `historyFallback: '3x3' | 'off' | 'strict'` and `normalTest: 'center' | 'relative'` (radiance
    payload only; §3.2, §4.2); recurrent and shadows `normalThreshold`, `normalTest` (§3.2, §7.4); recurrent
    `virtualHitTest` (§5.6); SVGF `antiLagChroma` (structural) and per-signal `antiLagGain` (`'auto'` v2, radiance
    payload only; §4.6); SH `shDetailNormalPower`, `shDetailNormalStride` (§8.5). `FrameCamera.jitter` stays in the
    API and is documented as unread by these filters (C-1).
  - Registry: `svgf-sh` pins `antiLag: 'off'`, `youngNormalPower: 0`, `shSharpen: 0.75` (its old meaning);
    `svgf-sh-auto` follows the package (now 16 and 1); new `svgf-plain-default` (the shipped plain A-SVGF on the SH
    captures' plain sample), `recurrent-plain` / `recurrent-plain-smooth` (T5); settings `historyFallback`,
    `normalTest`, `antiLagChroma`, `antiLagGain`, `m7.detailPow`, `m7.detailStride`.
  - Test bed: `boundary` / `boundary-young` / `boundary-temporal` regions and `&show=boundary` (T6); light-change paths
    `lc-*` (T3); `detail` build with held-out normal maps, paths `dt-*` (T5); `&jitter=halton<N>` with paths
    `thin-jit` / `glossy-jit` (T8; default off, eval output identical).
  - The renderer guide (`docs/site/guides/realtime-denoisers.mdx`) requires jitter-free motion (T8).

---

## 10. WebGPU resource plan

**v0.2:** refreshed with the latest measurements (M1 §12, M2-M3 §4, M4 §10.4, M5 §5). §10.1–10.2
are the allocation plans as built; §10.3 compares cost and memory with PLAN §8.

### 10.1 Recurrent (diffuse + specular)

Buffer rotation per signal (4 × `rgba16float`, W×H). At frame start: `P` = `H_prev`,
`Q` = `S_prev`; `R`, `S` free. Built exactly like this (`src/recurrent.ts`).

| pass | reads | writes | after the pass |
|---|---|---|---|
| R1 | P (ĥ guide) | R = `pre` | |
| R2 | R, P (reprojected) | S = `acc` | P free |
| R3 | S | P ← signal mip atlas | |
| R4 | S, P (atlas) | R = `fix` | P free again |
| R5 | R | P = `blur` | |
| R6 | P, S (centre) | R = `H` (next history) | |
| R7 | R, Q (reprojected) | P = `S_new` (next stabilization history) | next frame: P' = R, Q' = P |

| resource | format | count | B/px |
|---|---|---|---|
| signal buffers (diffuse, specular) | rgba16float | 2 × 4 | 64 |
| fast history `F` (both signals in one texture) | rgba16float | 2 (ping-pong) | 16 |
| `data` | r32uint | 2 (ping-pong) | 8 |
| `G`, `G_prev` | rg32uint | 2 | 16 |
| depth mip atlas | r32float | 0.375 | 1.5 |
| **total internal** | | | **105.5** (≈ 219 MB at 1080p) |
| optional remodulated outputs | rgba16float | 2 | +16 |

**v0.6:** with the default `historyFix: 'spatial'` there is no R3 and no depth mip atlas (the signal atlas was a reused
rotation buffer anyway): **104 B/px** (≈ 216 MB at 1080p); `'mips'` keeps 105.5. `historyFixDense` uses workgroup
memory only (≤ 14.4 KB per workgroup for two signals at r ≤ 7). The figures below include the atlas (subtract 1.5
for the default).
Diffuse only: 32 + 16 + 8 + 16 + 1.5 = **73.5 B/px**. Occlusion-only mode (§8.2): the rotation
set is r32float (4 × 4 B per signal), so AO **57.5**, AO + SO **73.5** (`F`, `data` and `G` as
above). Ready cut, not built: `F` at half resolution (−12 → **93.5 B/px** for diffuse + specular),
at some risk to the anti-lag window and the virtual-motion ĥ at edges. Inputs (caller-owned,
~32 B/px) are not counted.

Storage textures per dispatch: R0 1, R1 2, R2 4, R3 3, R4 3, R5 2, R6 2, R7 2 (4 with
remodulated outputs). Read-write storage only on `r32uint` (`data`), which core WebGPU
allows. No optional features required; `shader-f16` was measured and not kept (§10.3).

### 10.2 SVGF

As built (README): per signal `accum` ping-pong 16, `moments` (rg32float) ping-pong 16, à-trous
ping-pong 16, output 8 = **56 B** (+8 with `feedback: true`); shared `G` pair 16 + depth slope 4.
Diffuse + specular: **132 B/px** (148 with feedback). **v0.2:** anti-lag v2 adds **4 B/px per
signal** (gradient state 8 × f16 in one rgba32uint ping-pong + λ r32float, all at 1/9 resolution;
v1: ~7.6), so A-SVGF `auto` is **140 B/px**. Occlusion on SVGF adds a normalized-ĥ rgba16float
(8 B) per signal: AO 84, AO + SO 148 (+4 per signal with anti-lag v2).

**v0.6:** `reflectionHitTest` / `reflectionReprojection` widen the specular moments to rgba32float (+8 B/px for the
specular signal); `youngNormalPower` and `f16Rounding` add no memory.

**v0.7:** `antiLagChroma` allocates two more rg32uint ping-pong textures per signal at stratum resolution (⌈W/3⌉ ×
⌈H/3⌉): ≈ 1.8 B/px per signal, so A-SVGF `auto` with it ≈ 143.6 B/px for diffuse + specular (T3 §4.1 quotes +4 B/px per
signal; TASKS). `historyFallback`, `normalTest`, `antiLagGain`, `shDetailNormalPower` (the detail normal rides in the
ping-pong's spare bits) and the recurrent T6 options add none.

Untested cut (review item 4c): the output could be the last à-trous iteration's ping-pong target
instead of its own texture (the recurrent filter's output already rotates under the same "valid
until the next dispatch" contract): −8 B/px per signal, 132 → 124 (140 → 132 with `'auto'`).

### 10.3 Measured cost and memory vs PLAN §8

PLAN §8 as written: diffuse + specular ≤ 4 ms and ≤ 100 B/px on the M5 Pro at 1080p; shadows
≤ 0.6 ms; ≤ 2× native on the same GPU; quality within ~0.5 dB of native. **As decided 2026-10-25
(§12 items 3–4):** ≤ 2× native binding, 4 ms on the M5 Pro a guide ± 10 %, ~140 B/px accepted for
the SVGF default, shadows ~0.75 ms. The last column judges against the decided targets.

| configuration | dispatches | GPU ms (1080p, M5 Pro) | B/px | vs targets |
|---|---|---|---|---|
| SVGF diffuse + specular (`antiLag: 'off'`, explicit) | 8 | **3.99** (bench, M1 §12.4) / 4.02 (dev page, M2-M3 §4) | 132 | within |
| A-SVGF diffuse + specular (`antiLag: 'auto'` v2, **default**) | 14 | **4.24** (bench; v1: 5.61 bench, 5.55 dev page) | 140 | within the guide (+6 %) and the accepted memory |
| recurrent diffuse + specular, shared dispatches (`filter: 'recurrent'`) | 8 | **3.99** test-bed bench median ([REMEASURE](results/REMEASURE-2026-10-25.md)); 4.44 dev page; 4.05 with `blurTaps: 4` (dev page; −0.07 dB, +5 % flicker) | 105.5 | within |
| recurrent diffuse alone / specular alone | 8 | 2.38 / 2.79 (dev page) | 73.5 / 73.5 | SVGF alone: 2.11–2.18 / 2.68–2.99 |
| explicit mix: recurrent diffuse + A-SVGF specular, shared prepass (the joint `filter: 'recurrent'` until 2026-10-25) | 21 | **4.79** test-bed bench median, anti-lag v2 ([REMEASURE](results/REMEASURE-2026-10-25.md); v1 dev page: 5.98) | ≈ 138 | 20 % over the guide |
| skeleton: 8 recurrent passes with trivial kernels, both signals | 8 | 0.85 | — | dispatch + centre I/O ≈ ⅕ of 4 ms |
| occlusion AO: recurrent / SVGF / A-SVGF `auto` (v1) | 7 / 7 / 13 | 1.32 / 1.37 / 2.16 (fastest clock) | 57.5 / 84 / 92 | no PLAN target |
| occlusion AO + SO joint: recurrent / SVGF / A-SVGF `auto` (v2) | 7 / 8 / 14 | 2.62 / 2.89 / 3.10 test-bed bench median ([REMEASURE](results/REMEASURE-2026-10-25.md); v1 8-frame replay min: 2.39 / 2.99 / 5.27) | 73.5 / 148 / 156 | no PLAN target |
| shadows (v2) | 4 | **0.48–0.59** fastest of 4 runs (`thin` 0.59); FFX 0.50–0.61 | 40 (+20 B per tile) | at the old 0.6 target |
| shadows v2.2, the default (results/M4.md §12.6; §7.8) | 5 | **0.55–0.72** fastest run (`thin` 0.72); FFX 0.48–0.61 | 48 (+20 B per tile) | within ~0.75 ms |
| SVGF diffuse SH (M7, §8.5.5; dev-page bench) alone / + specular SH, `antiLag: 'off'` | 8 / 8 | **2.92** / **5.42** (`'auto'`: 3.41 / 6.13; plain 2.20 / 3.97); estimate was 2.9–3.4 / 5.4–6.4 | 116 / 204 (default resolves; +8 with anti-lag v2) | 1.33–1.39× plain: within ≤ 1.5×; ≤ 2× native `*_SH` unmeasured (P6) |
| translucent shadows (M8, §7.10.3), wide / packed path | 5 (+3 τ-tile dispatches) | **0.97–0.99** on the glass paths (estimate 0.70–0.95), +0.12 … +0.17 elsewhere | 80 / 88 | over the 0.9 ms guide; 1.54–1.61× native translucency (P7, v0.6) |
| **v0.6:** A-SVGF default with `youngNormalPower: 16` | 14 | not re-timed on the M5 Pro (RTX: +0.31 ms steady, +5 %, à-trous only); **v0.7: 4.40** (row below) | 140 | likely ≈ 4.4, the edge of the guide (TASKS) |
| **v0.6:** recurrent single signal, `'mips'` / `'spatial'` / `'spatial'` + `historyFixDense: 4` (the default) | 7 / 6 / 6 (+ prepare) | `orbit` diffuse 2.09 / 2.04 / **2.17**, specular 2.42 / 2.36 / **2.48** (solo-bench medians, T1b §5); + 1.3 ms on a reset frame with dense 4 | 73.5 / 72 / 72 | joint not re-timed (v0.7: 4.06, below) |
| **v0.6:** shadows, shipped (q21) / + item 17 / + `terminatorAnalytic` | 5 | `orbit` 0.62–0.65 / +0.01 / ±0; `thin` 0.72–0.75 / +0.03 / ±0 (solo-bench medians, SL / SM) | 48 | within ~0.75 ms; item 17 puts `thin` at 0.78 (v0.7: 0.74 on one bench, below) |
| **v0.6:** SVGF specular + `reflectionHitTest` / + `'dual'` | 14 | `orbit`, specular alone: 2.62 → 3.00 / 3.44 (+14.5 / +31 %; RM §6) | +8 | over rule 9's +10 %: options only |
| **v0.7 (RM26, f649a50, one bench, medians of 9 runs / fastest frame):** A-SVGF diffuse + specular, **shipped** (`youngNormalPower: 16`) | 14 | **4.40** / 4.19 (à-trous 0.53 + 0.53 + 0.52 + 0.52 + 0.50; `youngNormalPower: 0` 4.12 / 3.95) | 140 | **exactly at the top of the guide** (4 ms + 10 %) |
| **v0.7:** SVGF `'off'` diffuse + specular (`svgf`) | 8 | 3.86 / 3.66 | 132 | within |
| **v0.7:** recurrent diffuse + specular, **shipped** (`'spatial'` + dense 4 + T6) / `'mips'` / `'mips'` without T6 (the 10-25 configuration) | 7 / 8 / 8 | **4.06** / 3.94 · 3.89 / 3.74 · 3.86 / 3.73 (history fix 0.72 vs mips 0.11 + 0.44; T6 +0.013 in temporal) | 104 / 105.5 / 105.5 | within (+1.5 %) |
| **v0.7:** A-SVGF shipped + `f16Rounding: 'nearest'` (q25) / + `antiLagChroma` (q26) | 14 | 4.40 / 4.22 · **4.55** / 4.36 (gradient à-trous 4 × 0.06 vs 0.04, λ 0.13 vs 0.07) | 140 / ≈ 143.6 | q25 free; q26 would sit 14 % over the 4 ms guide |
| **v0.7:** occlusion AO + SO joint: A-SVGF (default) / recurrent (default, T6 off) | 14 / 6 | **2.89** / 2.75 · **2.54** / 2.45 | 156 / 72 | no PLAN target |
| **v0.7:** shadows shipped (q21) / pre-q21 / + item 17 / + item 18 | 5 | `orbit` **0.62** / 0.62 / 0.64 / 0.60; `thin` **0.72** / – / **0.74** / – | 48 | within ~0.75 ms, item 17 included |
| **v0.7:** SH diffuse alone, `'auto'` (T5 §6, `dt-bumpy`, fastest frame; a video call ran through the bench): SH as before T5 (`youngNormalPower` 0, `shSharpen` 0.75) / with `youngNormalPower: 16` (now default) / with `shDetailNormalPower: 16` instead | 14 | 3.24 / 3.53 / 3.53 (plain A-SVGF 2.56; `shSharpen: 1` ±0) | 116 (default resolve) | each +0.26 … 0.32 ms (+8 … 9 %) over SH, within rule 9's +10 % |

The M5 Pro runs solo benches in two clock states (every pass ×1.3–1.8 in the slow one): M4 and M5
report the fastest run, M1 §12 the median of an uncontended round, M2-M3 the minimum of 400
frames on the dev page. They agree within a few % where they overlap. Joint SVGF numbers from the
8-frame `std1080-orbit` replay (M1 §6: 4.20 / 6.31 ms) overweight young histories and are
superseded by the bench. **v0.7 (RM26):** with no desktop load, 9 clean rounds had no slow-state run at all (run
medians within 3 % per configuration), while a desktop video call slowed every page's median by 5–100 % and moved
the fastest frames ≤ 0.15 ms; some earlier "slow clock state" runs may have been desktop load. Benches now check for
a video wake lock and the camera service, and stamp every page with its time (LESSONS).

**Same GPU as native** (v0.4; [native/results/PHASE4-5.md](native/results/PHASE4-5.md) "Cost"): RTX 3060
Laptop, clocks locked at 1200 MHz graphics / 7001 MHz memory (unlocked, the driver kept Chrome's work
at ≤ 780 MHz and our times were bimodal), `std1080-orbit`, GPU time around the dispatches, median of
frames 1–7, median of 3 runs. Our Chrome / Dawn submission adds 2.1–3.4 ms of wall time per frame
that the table leaves out (native: 0.1–0.15 ms).

| signals | ours (GPU ms) | native (GPU ms) | ours / native |
|---|---|---|---|
| diffuse + specular | `svgf` 5.35 · `recurrent` 5.48 · `svgf-auto` 6.09 · explicit mix 7.47 | REBLUR 5.38 (RELAX 7.24) | **1.00 / 1.02 / 1.13 / 1.39×** REBLUR (0.74–1.03× RELAX) |
| shadows | `shadows` 1.07 (`ffx-shadows` 0.96) | SIGMA 0.96 | **1.12×** |
| AO + SO | `occlusion-recurrent` 3.76 · `-svgf` 4.15 · `-svgf-auto` 4.95 | REBLUR occlusion 3.36 | **1.12 / 1.24 / 1.48×** |

Every configuration meets "≤ 2× native". Quality vs native: §0.2 (ours ahead at native's defaults,
integration caveat).

**v0.6: cost at HEAD** (R3 §2, `9b20263`, same GPU and method; memory clock read 7151 MHz; median of frames 1–7 of 3
runs, with the steady frames 4–7 alongside, because frames 1–3 of A-SVGF cost 7.0–7.6 ms and a single slow frame moves
the median; native times moved < 0.2 % since round 1, RELAX now 6.97 in all three runs):

| signals | ours (GPU ms, steady in brackets) | native (GPU ms) | ours / native (steady) |
|---|---|---|---|
| diffuse + specular | `svgf` 5.33 (5.31) · `svgf-auto` 6.35 (6.04) · `svgf-auto` + `youngNormalPower: 16` 6.36 (6.35) | REBLUR 5.37 (RELAX 6.97) | **0.99 · 1.18 (1.14) · 1.18 (1.20)×** REBLUR (0.77–0.91× RELAX) |
| shadows | `shadows` (v2.2 + `'change'`) 1.147 | SIGMA 0.960 | **1.19×** |
| AO + SO | `occlusion-svgf` 4.12 (4.11) · `-svgf-auto` 4.59 (4.58) | REBLUR occlusion 3.35 | **1.23 · 1.37×** |
| SH diffuse (`v1-bounce`, 960×540, one run) | `svgf-sh-auto` 1.41 · `svgf-plain` 0.83 | REBLUR-SH 0.84 (RELAX-SH 1.25) | **1.68 · 0.98×** |
| translucent shadows (v1 glass, 960×540, one run) | `shadows-translucent` 0.64–0.66 | SIGMA translucency 0.39–0.42 | **1.54–1.61×** |

`youngNormalPower: 16` costs +0.31 ms steady, all in the five à-trous passes (+0.045 … 0.068 ms each). Our Chrome /
Dawn submission still adds 2–3.5 ms of wall time per frame outside these numbers. Not re-timed yet (native round 4):
recurrent with `historyFix: 'spatial'` + `historyFixDense: 4` (shared-memory occupancy) and the T6 options, the q21
shadows defaults. **v0.7 projection** (RM26's M5 Pro deltas applied to the round 1 / 3 ratios, to be replaced by round
4): recurrent ≈ 1.07×, shadows 1.19× (q23 ≈ 1.22×), A-SVGF + q26 ≈ 1.24× REBLUR: all well inside 2×.
From round 4 on the headline is native at its best settings and steady frames 4–7, with frames 1–3 as a second column
(TASKS).

Levers, measured (TASKS, M2-M3 §4, M1 §12, M4 §10.4, M5 §5):
- **Recurrent** 7.00 (first virtual motion) → 4.44 ms joint: dead options removed, bilinear
  virtual fetch, 10×10 shared tiles, no depth slope, branchless 2×2 history taps, 4-tap post-blur,
  4-tap specular pre-blur, recurrent-only reprojection, bilinear diffuse stabilization history
  (§5.1; affine and branchless kernel taps came earlier, in M2). Not kept: `shader-f16` taps (−0.11 ms, −0.2 dB on HDR input),
  4-tap blur (option). Not done: folding the 0.10 ms prepass into pre-blur, half-res `F`.
- **A-SVGF** v1 → v2: gradient chain 1.27 → 0.50 ms (one reprojection per stratum, packed f16, 4
  iterations), specular variance 1.10 → 0.51 ms (`spatialVarianceRadius` 1).
- **Occlusion** (untried): bilinear history, 4-tap blur, r32float fast history for one signal.
- **Shadows:** a 4-tap second pass saved nothing (the passes are bound by per-pixel setup and
  centre loads); one unfiltered copy instead of two loses on this GPU (per-tap tile lookups);
  `shader-f16` not tried (not ALU bound).

---

## 11. What's next for implementers (v0.2; M7 / M8 added in v0.3; status v0.7)

**v0.7, in the order the evidence suggests** (each item is in TASKS with its owner): (a) Dennis's open items 17–22
(q23–q28), then the flips (each one line in a `resolve*Options` plus README and SPEC); (b) native round 4: cost at HEAD
after the 2026-10-26 flips (A-SVGF with `youngNormalPower: 16`, recurrent with `historyFixDense` and the T6 options, q21
shadows) to replace RM26's projections, P8 reflection motion, the Bistro / Sponza native replay at native's best, the
long-hold f16 repeat; (c) open leads from the review targets, all as options under rule 9: SVGF / A-SVGF AO and diffuse
boil on Bistro from the normal-test resets (a normal-agreement history weight, or the geometric normal as the test's
input), λ leaking into constant-light pixels (confine it per pixel), a specular `antiLagGain` gated by camera motion,
plain specular sparkle on normal maps, the recurrent virtual-distance error (`rm-cam-plane`'s far image 5.3 px ahead),
the recurrent unblurred ĥ, recurrent chroma in its detectors, recurrent bump wash, the SH anti-lag's untested
directional blind spot; (d) shadows: contacts and frame 0 under hard lights, recovery after a light stops (anti-lag v3
on moving lights; T3 showed restart-to-0 is right for switches), slow g learning on still cameras; (e) the README for
the T6 options (TASKS). Done since v0.6: the M5 Pro re-time (RM26) and every review target (§0.4).

**v0.6, in the order the evidence suggests** (each item is in TASKS with its owner): (a) Dennis's open items 17–19
(q23–q25), then the flips; (b) native round 4: cost at HEAD after today's flips (A-SVGF with `youngNormalPower: 16`,
recurrent with `historyFixDense`, q21 shadows), P8 reflection motion, the Bistro / Sponza native replay at native's best,
the long-hold f16 repeat (is `'store'` = `'nearest'` on D3D12?); (c) an M5 Pro bench re-time of the shipped defaults;
(d) options to land and A/B (rule 9): SVGF without the 3×3 fallback, a normal test for recurrent / shadows at
moving-object contacts, SVGF `normalThreshold` on dense real geometry, the recurrent virtual-motion hit test, the
recurrent unblurred ĥ, SVGF's boil on heavy-tailed GI; (e) shadows: contacts and frame 0 under hard lights, recovery
after a light stops (anti-lag v3 candidates), slow g learning on still cameras; (f) the README for the new SVGF
options.

1. ~~**Native replays** of the blue-noise test-bed captures (Windows), for the PLAN §8 quality
   target and review item 1; then NATIVE-HARNESS phase 5 (our WGSL on the RTX machine) for
   "≤ 2× native" (item 3).~~ Done (native/results/PHASE4-5.md). ~~Next: rule out a native
   integration issue (SIGMA below plain accumulation), then re-score.~~ Rounds 2–3 (v0.6): SIGMA reads as a design
   difference (medium confidence), REBLUR re-scored at its best settings; ours stays ahead (§0.2).
2. ~~**M6 real-scene numbers** (`results/M6-real-scene.md`) for item 7, with every filter in the
   same page as on the test bed.~~ Done, and Sponza / Bistro added (BS).
3. ~~Once Dennis decides items 1–2: flip the defaults (`antiLag`, `OcclusionDenoiser` filter, the
   meaning of `filter: 'recurrent'` on the joint class), update README tables.~~ Done 2026-10-25.
4. ~~Small measurement gaps (TASKS): A-SVGF `auto` v2 on occlusion; `uniformSnap: 'change'` at
   1080p; the hybrid default with anti-lag v2.~~ Done (REMEASURE-2026-10-25). ~~New one (v0.5): shadows
   v2.2 with the `'change'` default on the 7 paths at 1080p.~~ Done (SL, v0.6).
5. If recurrent stays in play: half-res fast history (memory, item 4), and the untried
   variance-guided luminance weight / short-history wide mode for r ≥ 0.35 (TASKS).

**v0.3: M7 and M8, in order** (after items 1–2 above are decided, or against the recommendations;
each step ends with numbers). **v0.5:** M7 steps 1–5 and M8 steps 1–3 and 5 are done (results/M7.md,
results/M8.md; testbed-v1 for the captures); open: M7 step 6 (P6), M8 step 4 (P7), M8's temporal-pass
cost and coloured-penumbra boil, a glass capture set. M7 step 7 is not planned (item 12). **v0.6:** M7 step 6 and M8
step 4 done (R3 §3).

_M7 (SH/SG, §8.5)_
1. **Captures and test bed** (capture owner + test-bed owner): CAPTURE-FORMAT v1 buffers
   `diffuse_dir`, `specular_dir`, `normal_geom`, `diffuse_sh_ref`, `specular_sh_ref` (M7-4); the
   `bumpy` and coloured-bounce scenes, the detail-band and ringing metrics (M7-13).
2. **SVGF diffuse SH, raw-form input** (encode on load, M7-2/M7-3/M7-5–M7-8), registry ids
   `svgf-sh` / `svgf-sh-auto`. Gate: the 7-path regression (SH resolved at the guide normal within
   0.05 dB of plain SVGF, pooled).
3. **Resolve**: `SH_RESOLVE_WGSL`, `ShResolver`, `resolve: 'fused'` (M7-9, M7-11). Then the `bumpy`
   table against both references, and the cost / memory rows vs the §10.3 estimates.
4. **Tune on captures:** encoding (M7-2), guard k, sharpening s, `'sh-rgb'` on the coloured-bounce
   scene (item 10), 64-bit à-trous packing (M7-3).
5. **Specular SH** with the fused ratio-SG resolve and roughness fade (M7-10); the glossy bumpy
   floor.
6. **Native replays** of the SH captures (probe P6). _(done, R3 §3)_
7. Recurrent SH (§8.5.6) only if item 12 / item 1 keep recurrent. _(not planned: both kept recurrent opt-in)_

_M8 (translucent shadows, §7.10)_
1. **Captures and test bed**: CAPTURE-FORMAT v1 `transmittance`, `translucent_dist`,
   `shadow_rgb_ref`; the test bed's shadow ray made multiplicative through translucent layers with
   the early out (M8-1); scenes `glass`, `glass-moving`, `glass-still` (M8-10).
2. **`ShadowDenoiser({ translucency: true })`**: τ history and conditional accumulation (M8-2,
   M8-4), g from h_τ (M8-3), tile bits (M8-5), visibility-weighted spatial (M8-6), widened
   stabilization (M8-7), the storage-limit path (M8-9). Gate: with T ≡ 1, v output bit-identical
   to v2.2.
3. **Measure** (M8-10 metrics, dynamic region and boil on `glass-moving` / `glass-still`) and the
   cost / memory rows; tune N_τ, ε_τ, the τ window.
4. **Native replay** (probe P7). _(done, R3 §3)_
5. Real-scene glass capture (`examples/three-temporal`) once the analytic numbers hold. _(page built:
   `realtime-glass.html`; a capture set with per-pose references is open)_

---

## 12. Open for Dennis's review

**2026-10-27 (apply-decisions, one line per item; the spec author folds the rest):** items 17–22 decided (below);
outside the numbered items q29 (a) shadows `floorE: 0.05` default (d2f3a0f), q30 (b) shadows `lightMotion` stays an option,
q31 (a) SVGF `normalTest: 'soft'` default (bfd20b2; OcclusionDenoiser's SVGF inherits it, payload 'sh' keeps 'center').
Combined SVGF A/B of the three SVGF flips and the byte checks: results/DEFAULTS-2026-10-27.md.

**v0.7:** items 20–22 are new and open (decisions page q26–q28: T3, T5, T6); items 17–19 (q23–q25) stay open with
their M5 Pro costs re-timed (RM26). Mapping: **17 = q23, 18 = q24, 19 = q25, 20 = q26, 21 = q27, 22 = q28.** Applied
since v0.6 at config level, under the standing "go with the recommendation" (§0.3): the recurrent T6 tests (f649a50)
and the SH payload's `youngNormalPower: 16` + `shSharpen: 1` (ebdfea8); item 15's note records the latter.

**v0.6:** items 15–16 decided (q18 (a), q19 (a), with q20 (a) amending rule 9's boil clause; §0.3); items 17–19 are
new and open (decisions page q23–q25); items 1–2 quote the 7-path 4096-spp gaps (E-1b), item 7 records Sponza /
Bistro; none of it changes an earlier decision. Item 5 carries the q21 / q22 follow-up.

**v0.5:** items 15–16 are new and open (T1); items 1–2 now quote the 4096-spp gaps (E-1), which
change no decision.

**v0.4: all decided.** Dennis decided every item as recommended on 2026-10-25 (via the decisions
page, q01–q17). Each item below starts with its decision in one line; options and evidence are kept
as the record. Decisions outside the numbered items: shadows' cost target becomes ~0.75 ms (q05; v2.2
measures 0.55–0.72); the realtime example pages stay local, `deployed: false` (q09); the captures are
kept (q17).

**v0.2:** one list, merged with TASKS "Questions for Dennis" (which now points here), ordered by
how much each item blocks. Each item has options, evidence (test bed, 1080p, 7 paths, pooled PSNR
unless noted) and our recommendation.

Settled since v0.1 and dropped from the list: SVGF feedback (off, M1 §4; was also a TASKS
question); the recurrent history cap (31); anti-lag placement; default output space
(demodulated); checkerboard (PLAN non-goal); glossy kernel elongation (κ_e 0 / 0.75 / 1 within
±0.1 dB, M2-M3 §5); A-SVGF `'auto'`'s inert α_min (fixed by anti-lag v2, §4.6); shadows'
fresh-history noise (v0.1 item 6a: v2 matches FFX from frame 3 of a reset, `std1080-orbit` 35.42
vs 35.40 pooled; frames 0–2 still 0.2–0.5 dB behind) and `thin`'s cost (6b: 0.59 ms).

1. **Default filter per signal: diffuse, specular, occlusion.** Blocks the M2/M3 go/no-go, the
   defaults of M6's nodes, and M7 (SH/SG waits for it).
   **Decided 2026-10-25 (Dennis): (a).** SVGF for all three, recurrent opt-in; `OcclusionDenoiser` default `'svgf'`;
   `DiffuseSpecularDenoiser({ filter: 'recurrent' })` = recurrent for both signals, the hybrid explicit
   (`specular: { filter: 'svgf', antiLag: 'auto' }`). In code since 6be4f23 (explicit paths and the new
   defaults byte-checked against their explicit configs). Checkpoint (d) stays: re-check after a native
   replay with the integration question settled (native at its defaults already scores below ours).
   - *Evidence.* PLAN §4.2 expects recurrent as the shipping default; M2's exit criterion is
     "beats M1 on quality or cost". Measured (§0.2): diffuse SVGF 38.88 / A-SVGF auto 39.12 /
     recurrent 38.26 dB (recurrent − SVGF per path: orbit −0.86, pan −1.25, light −0.67, thin
     −0.25, glossy +0.22, cut −0.65, object −0.85); specular 33.46 / 35.04 / 34.10 (recurrent
     beats plain SVGF on 5 of 7 paths, A-SVGF auto only on `glossy`, +0.17); occlusion AO SVGF
     38.93 vs recurrent 38.02, SO 38.76 vs 37.37, SVGF ahead on every path. Recurrent is weaker in
     disocclusions (diffuse −1.2 dB vs SVGF) and slower after light changes (diffuse 11 frames to
     recover vs 5 for A-SVGF, M2-M3 §6). Cost (test-bed bench medians, [REMEASURE](results/REMEASURE-2026-10-25.md)): joint SVGF 4.00 / A-SVGF auto 4.23 / recurrent 3.99 ms; AO+SO joint 2.89 / 3.10 / 2.62.
     Memory: 132 / 140 / 105.5 B/px; AO 84 vs 57.5. Recurrent's wins: flat glossy floors (virtual
     motion), memory, static-view flicker, and a design meant to track native (unmeasured). About
     20 knobs moved its gap by ≤ ±0.2 dB (M2-M3 §5, M5 §4).
   - *v0.5, against 4096-spp references* (E-1 §6; diffuse / specular 5 paths, occlusion 7): recurrent
     vs A-SVGF `auto` diffuse −0.95 → **−2.51 dB**, specular −0.96 → **−1.91**, AO −1.01 → **−2.33**
     (vs plain SVGF −0.91 → −2.10), SO −2.31 → −2.53; no per-path ordering flips (recurrent's `glossy`
     specular win grows +0.18 → +0.30). The case for (a) gets stronger; the "20 knobs ≤ ±0.2 dB" were
     also measured at 256 spp, where diffuse / AO effects read 2.5–3× smaller, but nothing suggests a
     knob could close a 2 dB gap. Occlusion: A-SVGF `auto` leads plain SVGF on AO by 0.23 dB (0.10 at
     256 spp), SO by 1.00 (0.92).
   - *v0.6, all 7 paths at 4096 spp* (E-1b §1.3, adding `thin` and `cut` to diffuse / specular): recurrent vs A-SVGF
     `auto` diffuse −0.86 → **−2.39 dB**, specular −0.94 → **−1.81**; plain SVGF vs `auto` diffuse −0.24 → −0.86,
     specular −1.59 → −2.63. No per-path ordering flips. Sponza / Bistro (BS): the same order on every signal,
     recurrent −0.6 / −1.1 dB diffuse and −4.3 / −5.2 dB AO. Native at its best settings (R3): 2.0–2.3 dB under
     `svgf-auto` on diffuse. Checkpoint (d) is met as far as the harness allows; (a) stands.
   - *Today's code (v0.4 text; superseded: the defaults are (a) since 6be4f23).* `DiffuseDenoiser`, `SpecularDenoiser` and `DiffuseSpecularDenoiser` default
     to `'svgf'`; `OcclusionDenoiser` defaults to `'recurrent'` (SPEC O-2);
     `DiffuseSpecularDenoiser({ filter: 'recurrent' })` means recurrent diffuse + A-SVGF specular
     (4.79 ms bench with anti-lag v2, ≈ 138 B/px), which `'svgf'` + `'auto'` on both signals beats on quality,
     cost and memory.
   - *Options.* (a) SVGF for all three (plus item 2's anti-lag), recurrent opt-in. (b) Recurrent
     for all three, accepting −0.9 dB diffuse and specular (vs A-SVGF auto) and −0.9 / −1.4 dB
     AO / SO (vs SVGF) for 25–30 % less memory. (c) Mixed per signal: no signal shows a recurrent
     win that would justify it today. (d) Decide after the native replay of the test-bed
     captures.
   - *Recommendation:* (a) now, (d) as the checkpoint. SVGF + `'auto'` for diffuse and specular;
     `OcclusionDenoiser` default → `'svgf'`; `filter: 'recurrent'` on the joint class = recurrent
     for both signals (drop the hybrid). By PLAN's exit criterion M2/M3 is a no-go **as the
     default** on today's evidence; keep the code as the memory option and the native-parity bet.

2. **SVGF `antiLag` default** (the svgf-antilag agent's proposal in TASKS).
   **Decided 2026-10-25 (Dennis): (a).** `'auto'` (v2) is the default (64a1123); `'off'` stays an option.
   **Occlusion:** `OcclusionDenoiser`'s SVGF inherits `'auto'`. `'off'` was made its default on 2026-10-25 (Dennis) and **reverted on 2026-10-26** (orchestrator, rule 9): the A/B ([results/OCCLUSION-ANTILAG.md](results/OCCLUSION-ANTILAG.md)) showed AO contact −0.6 dB, AO flicker +15 % and SO −0.9 dB, against a real-scene AO gain of only +0.07…+0.33 dB. `'off'` stays the cheaper option (AO + SO −0.2 ms M5 Pro / −0.8 ms RTX bench, −4 B/px per signal).
   - *Evidence* (M1 §12). `'auto'` v2 vs `'off'`: diffuse 39.12 vs 38.88 (+0.24), specular 35.04
     vs 33.46 (+1.58; `glossy` +3.8, `'off'`'s specular lag), FLIP 0.033 / 0.046 vs 0.036 / 0.051,
     lower flicker; light-flip recovery 4 / 3 frames vs 5 / 8; joint 4.24 vs 3.99 ms (+0.25; v1
     was +1.6); +4 B/px per signal. v2 matches v1's quality (39.12 / 35.04 vs 39.13 / 34.96).
   - *v0.5, against 4096-spp references* (E-1 §6, 5 paths): `'auto'` vs `'off'` diffuse +0.27 →
     **+0.93 dB**, specular +1.69 → **+2.81**. The +0.25 ms buys more than the 256-spp numbers said.
     *v0.6, 7 paths* (E-1b §1.3): diffuse +0.24 → **+0.86**, specular +1.59 → **+2.63**.
   - *Options.* (a) `'auto'` default (one line in `resolveOptions`, plus README / SPEC). (b)
     `'off'` default with `'auto'` documented as the quality option (today). (c) `'auto'` for
     specular only: most of the gain, but `antiLag` is structural, so two pipelines, which costs
     more than (a). Free tweaks if `'off'` stays: per-signal α_min (diffuse 0.1: +1.2 dB
     per-frame mean, M1 §4) and specular `spatialVarianceRadius: 1` (+0.03 dB, cheaper).
   - *Recommendation:* (a). Item 3 decides whether 4.24 ms is acceptable.

3. **The 4 ms budget vs ≤ 2× native.**
   **Decided 2026-10-25 (Dennis): (b).** ≤ 2× native on the same GPU is binding, 4 ms on the M5 Pro a
   guide ± 10 %. Measured since (native/results/PHASE4-5.md, locked clocks): ours / native 1.00–1.39×
   diffuse + specular, 1.12× shadows, 1.12–1.48× occlusion, so every configuration meets it.
   - *Evidence.* Joint diffuse + specular on the M5 Pro, test-bed bench medians ([REMEASURE](results/REMEASURE-2026-10-25.md)): SVGF 4.00,
     A-SVGF auto v2 4.23, recurrent 3.99, hybrid 4.79 (recurrent on the dev page: 4.44). Native on the RTX 3060 Laptop: RELAX 6.74 ms,
     REBLUR 5.61 ms at 1080p (M1 §7); ours has never run there (NATIVE-HARNESS phase 5).
   - *Options.* (a) ≤ 4 ms firm for the defaults (then `'auto'` misses by 6 %; recurrent passes on the test-bed bench).
     (b) ≤ 2× native on the same GPU binding, 4 ms on the M5 Pro a guide. (c) Both, with a
     tolerance.
   - *Recommendation:* (b), with 4 ms ± 10 % as the M5 Pro guide until phase 5 runs, and phase 5
     scheduled before the defaults freeze.

4. **Memory over 100 B/px.**
   **Decided 2026-10-25 (Dennis): (a).** ~140 B/px accepted for the SVGF default; (c) if it measures clean; recurrent (+ half-res
   `F`, not built) is the documented lean option.
   - *Evidence.* Diffuse + specular: recurrent 105.5 (half-res `F` → 93.5, not built), SVGF 132,
     A-SVGF auto v2 140, today's hybrid ≈ 138. AO: recurrent 57.5, SVGF 84. Shadows 40 (+12 B per
     tile).
   - *Options.* (a) Accept ~140 B/px for an SVGF default. (b) Require ≤ 100 for the default: only
     recurrent with half-res `F` gets there. (c) Cut SVGF: the output aliasing the last à-trous
     target (untested, §10.2) gives −8 B/px per signal → 132 with `'auto'`.
   - *Recommendation:* (a), plus (c) if it measures clean; recurrent + half-res `F` as the
     documented ≤ 100 B/px option if item 1 keeps recurrent.

5. **Shadows: uniform snap.**
   **Decided 2026-10-25 (Dennis): `'change'`** as the default (255a06a), still a setting (`true` /
   `false`). The 1080p check landed between on and off as predicted (REMEASURE §4).
   **Follow-up decided 2026-10-26 (Dennis, q21 (a)):** `'change'` left a grey veil next to hard edges on moving
   cameras (results/SHADOWS-LOOK.md); `snapHardPx: 2` (also snap uniform windows where the own penumbra is under
   2 px) and `backfacePass: true` are the defaults now (§7.4, §7.5). `noiseCap` stays an option (q22 (b)).
   v0.6 numbers: 1080p 38.38 → 38.49 dB, FLIP −6 %; real captures 28.33 → 28.86, FLIP −14 %; Bistro edge sharpness
   0.595 → 0.679; cost equal. Items 17–18 are the next shadow proposals.
   - *Evidence* (M4 §9, §10.5). Snap = where all 25 raw samples of the 5×5 window agree, the
     history takes their value. It was tuned against the per-frame-mean metric (empty `pan`
     frames scored 120 dB). Pooled, v2: on 37.11 / penumbra 28.57 / FLIP 0.0182; off 37.29 / 28.88 /
     0.0198 (off has the better PSNR on 6 of 7 paths, on the better FLIP on 4 of 7, mostly `light`:
     0.021 vs 0.031). `uniformSnap: 'change'` (snap only where the history sits outside the clamp
     window, i.e. after a real change) lands between at 960×540: 34.31 / 26.45 / 0.0297 vs on
     34.26 / 26.35 / 0.0286 and off 34.34 / 26.52 / 0.0309.
   - *Options.* On (cleaner flat areas after a lighting change), off (best PSNR, simplest, no
     unsourced rule), `'change'`.
   - *Recommendation:* `'change'`: it keeps the snap for the one case where it visibly helps
     (stale flat areas after a lighting change) and gives up ~0.03 dB against off. Needs one
     1080p run to confirm it lands between there too (TASKS).

6. **AO look / hit-distance curve** (v0 item 2).
   **Decided 2026-10-25 (Dennis): (a).** Keep the rational curve and its defaults; choose the AO scale `a` (option b) after the
   real scenes and P3, whose data is now in native/results/PHASE4-5.md ("P3": native's converged
   output equals its normalized input, so the curve is the whole AO look).
   - *Evidence.* `ĥ = h / (h + a + b·d)`, a = 1, b = 0.05 (F-3), one curve for radiance and
     occlusion. It never clips (far hits survive for virtual motion), but as AO it is soft and
     mostly white on the test-bed scene (M5 §7). Native's normalized AO uses its own curve and
     parameters; probe P3 asks for it as data. O-3's world-space AO radius (b = 0) is available as
     `hitDistanceViewScale: 0`.
   - *Options.* (a) Keep the curve and its defaults. (b) Keep the curve, choose another default
     `a` (the distance at which AO = 0.5) for `OcclusionDenoiser`, possibly with b = 0 (O-3).
     (c) A clipping curve `saturate(h / h_max)` for the occlusion denoiser only (the classic
     AO-radius look; the radiance filters keep the rational curve).
   - *Recommendation:* (a) for now, (b) once Dennis has looked at AO on an M6 real scene and P3 has
     returned; (c) only if the soft falloff is rejected on looks.

7. **Tuned on the scene it is scored on.**
   **Decided 2026-10-25 (Dennis): as recommended.** Scoring scenes: the test bed plus the three.js
   real scene, with Bistro and Sponza coming; defaults stay provisional until scored there.
   **v0.6:** Sponza and Bistro are scoring scenes (BS: six moving captures with per-pose references; every ranking the
   defaults rest on holds there, in order). What they add is temporal: SVGF's diffuse / AO boil above the reference on
   heavy-tailed GI, our shadow boil above FFX's under wide sun penumbrae, and the small moving light (`bistro-move`)
   where the spatial filter costs more than it gains (TASKS). Rule 9's A/Bs now run on all four scenes (test bed, corner,
   Sponza, Bistro) and on 4096-spp test-bed references.
   - *Evidence.* Every default (SVGF sweep, recurrent radii and anti-lag, shadows clamp, radius and
     v2 constants, occlusion radii and σ_l) was tuned on the one analytic test-bed scene and scored
     on the same 7 paths. The dev page and the test bed already disagree by 2–3 dB on recurrent vs
     SVGF. M6 is building real-scene pages (`examples/three-temporal`); first numbers go to
     `results/M6-real-scene.md`.
   - *Recommendation:* M6's real scene(s) as the second scoring scene; every default stays
     provisional until it and the native replay agree with the test bed; re-tune only what moves by
     more than ~0.5 dB there.

8. **API items** (§1.2, §9).
   **Decided 2026-10-25 (Dennis): (a)–(f) as recommended, API as is.** Plus the renames from TASKS
   (q10): the recurrent filter's boolean `antiLag` is `historyAntiLag` (6be4f23) and the shadows'
   numeric `antiLag` is `antiLagGain` (255a06a); SVGF keeps `antiLag: 'off' | 'auto' | 'gradient'`.
   The old names stay as deprecated aliases that warn once per instance.
   - (a) `remodulate` + caller-supplied `inputs.demodulation` instead of `f0` and an in-denoiser
     E: keep (the caller owns its material terms).
   - (b) Two outputs via `dispatchBoth`, `dispatch()` returning the first (diffuse / AO): keep.
   - (c) A-SVGF `'gradient'`: an input-texture contract with no producer (the renderer
     forward-projects and re-shades with old seeds), unmeasured on the test bed. Ship as
     experimental and documented; `'auto'` is the supported anti-lag.
   - (d) Shadows build their own guide pair (40 B/px instead of ≈ 32; sharing the diffuse /
     specular prepass costs 0.18 ms when shadows run alone): keep standalone; revisit if M6 shows
     the need for a shared multi-denoiser guide pass.
   - (e) `OcclusionDenoiser({ filter, signal: 'diffuse' | 'specular' | 'both' })`, ĥ in `.r`,
     `HitDistanceNormalizer` exported: keep.
   - (f) Outputs may rotate between internal buffers (recurrent today; SVGF if item 4c lands):
     valid until the next dispatch, per the `TemporalDenoiser` contract. Keep, and state it in the
     README for every class.

9. **Listing policy** (v0 item 1, unchanged). We don't use formulas from RTG II ch. 49's numbered
   listings even though `sources/reblur.md` transcribed them; we do use GTC 2020 **slide**
   formulas (radius 1/(1+A), history-fix start level). Every recurrent pass now exists without
   the listings. **Decided 2026-10-25 (Dennis): keep, by caution, even if our filter underperforms
   the chapter.** The book and its listings are CC BY-NC-ND 4.0; the MIT GitHub repo has no ch. 49
   code; RULES §2 records the details.

**v0.3 items (appended; M7 / M8 are specified, not built, so these are design calls, not yet
measured):**

10. **M7 colour payload: YCoCg with chroma as L0 (6 channels) or RGB L1 (12).**
    **Decided 2026-10-25 (Dennis): (a).** 6 channels by default, `'sh-rgb'` opt-in.
    - *Evidence.* The shipped recipes use 6 channels (SD24 p.30, ACS25 s.57); 6 fit one rgba32uint
      per buffer (M7-3), 12 need two, ≈ +48 B/px per signal and more load-bound time. 6 channels
      lose coloured directionality (a bump facing a coloured wall keeps the pixel's average hue).
    - *Options.* (a) 6 by default, `'sh-rgb'` opt-in. (b) 12 by default. (c) 6 only.
    - *Recommendation:* (a); flip only if the coloured-bounce scene shows a visible hue error in
      the detail band that `'sh-rgb'` removes.

11. **M7 resolve location.**
    **Decided 2026-10-25 (Dennis): (a).** diffuse `resolve: 'none'`, specular `'fused'` by default; both modes on both signals.
    - *Evidence.* A caller resolve keeps the payload for other uses (SH as a light source for any
      BSDF, SD24 p.37; rough-specular reuse, SD24 p.55, ACS25 s.65) but costs a full-screen pass and
      16 B of output; a fused resolve saves both and needs only the detail normal. Specular's ratio
      resolve needs roughness, view and the guide normal, which the denoiser has.
    - *Options.* (a) Diffuse `resolve: 'none'` by default, specular `'fused'`. (b) `'fused'` for
      both. (c) `'none'` for both.
    - *Recommendation:* (a), both modes available on both signals.

12. **M7 scope: which filter.**
    **Decided 2026-10-25 (Dennis): (a).** SVGF only (item 1 keeps recurrent opt-in, so recurrent SH stays unbuilt).
    - *Evidence.* Item 1 recommends SVGF for diffuse and specular; recurrent SH needs larger buffers,
      a luminance-ratio stabilization clamp and either 16-load Catmull-Rom or a higher storage
      limit (§8.5.6). The shipped SH recipes run on recurrent-blur denoisers, so it is known to work.
    - *Options.* (a) SVGF only, recurrent SH later if item 1 keeps recurrent. (b) Both now.
    - *Recommendation:* (a).

13. **M8 output.**
    **Decided 2026-10-25 (Dennis): (a).** one rgba16float `(v̂·τ̂ rgb, v̂)`.
    - *Evidence.* The shader needs `v̂·τ̂` (rgb); opaque-only consumers and the regression need v̂.
      One rgba16float carries both (8 B); separate τ̂ and v̂ would let a caller recombine but invite
      the biased product of plain means (M8-2).
    - *Options.* (a) rgba16float `(v̂·τ̂ rgb, v̂)`. (b) two outputs, v̂ (r32float) and τ̂ (rgba16float).
    - *Recommendation:* (a).

14. **M8 storage limit** (M8-9).
    **Decided 2026-10-25 (Dennis): (a).** the fifth storage texture when the device has it, the packed history otherwise.
    - *Evidence.* The temporal pass needs a fifth storage texture for the τ history. Our examples
      already request min(8, adapter); the WebGPU default is 4. Packing v's and τ's histories into
      one rgba32uint works at 4 but loses hardware filtering for v's Catmull-Rom history (16 loads,
      or bilinear at −0.65 dB on `orbit`, M4 §3).
    - *Options.* (a) Use the fifth texture when the device has it, the packed history otherwise
      (two pipeline variants). (b) Require ≥ 5 for `translucency: true` (explicit error otherwise).
      (c) Packed history always.
    - *Recommendation:* (a), after measuring the packed path's cost; (b) if that cost is high and
      no target device lacks the limit.

**v0.5 items (T1; decided 2026-10-26):**

15. **SVGF `youngNormalPower: 16` as the default** (TASKS "Default flip proposal").
    **Decided 2026-10-26 (Dennis, q18 (a)): (a)**, pending only the RTX locked-clock cost check, which came back
    +0.31 ms steady (+5 %, within rule 9's +10 %; R3 §2); flipped in d168f7e for the radiance payload; `payload: 'sh'`
    and `OcclusionDenoiser` keep 0 (unmeasured); both values documented ("notes to both paths"). At 4096 spp it still
    passes rule 9 (E-1b §2). The M5 Pro bench has not re-timed it (TASKS). **v0.7:** re-timed, +0.28 ms joint (+6.8 %),
    which puts the default at 4.40 ms, the top of the guide (RM26); `payload: 'sh'` follows the 16 since ebdfea8 (T5:
    neutral on normal maps, the plain flip's young-pixel gain on the 7 paths, +0.26 ms; config level), so only
    `OcclusionDenoiser` keeps 0. _(v0.5 text below.)_ A look change, so
    Dennis decides; **not the default**: the code default stays 0 (off).
    - *Evidence* (§4.4 v0.5, T1 §5.1). Rule-9 A/B: 1080p, 7 paths, diffuse 38.500 → 38.501 dB pooled,
      disoccluded +0.02, FLIP and flicker ±0; 14 captures −0.02 … +0.32 dB (real scene +0.22 … +0.32),
      FLIP ≤ +0.5 %, boil lower in every region (young pixels −15 … −16 % on the real scene); specular
      byte-identical. Visible effect: most of the post-cut blotches on curved surfaces are gone on
      frames 0–2 (T1 §4 strip). Cost within noise, but measured on a contended bench (normalized per
      page; T1 §5.5).
    - *Options.* (a) Flip to 16 (one line in `resolveOptions`, 0 → 16; byte checks of the other
      defaults; README / docs). (b) Keep 0, document 16 as the young-pixel option. (c) 8 (stronger on
      the blotches, −0.2 dB on the single frame after a cut).
    - *Recommendation:* (a) after a quiet-GPU cost re-run confirms it (scheduled in TASKS native round
      3, item 2, for the RTX bench; the M5 Pro bench too); otherwise (b).

16. **Recurrent `historyFix: 'spatial'` instead of the mips** (TASKS "Question for Dennis"). **Decided 2026-10-26:
    (a), `'spatial'` becomes the default** (decisions page q19 (a); the boil clause as amended by q20 (a)); `'mips'` stays an
    option; §5.8 v0.6. Follow-up applied the same day: `historyFixDense: 4` + `historyFixDenseCap: 'mip'` (bc30575, rule 9
    passed against the new default) fixes the cut-frame loss below.
    The recurrent filter is opt-in (item 1), so this changes only that option's default.
    _v0.6 label fix:_ v0.5 listed the options as "(a) keep `'mips'`, (b) switch to `'spatial'`", the reverse of the
    decisions page, where q19 (a) was the switch. The letters below now follow the decisions page.
    - *Evidence* (§5.8 v0.5, T1 §5.2). Better on every PSNR, FLIP and boundary measure (14 captures
      +0.67 / +0.43 dB diffuse / specular; 1080p +0.12 / +0.07, AO +0.14, SO +0.06), one dispatch and
      1.5 B/px less; but young-pixel boil +4 … +70 % (still at or below SVGF's and far below the
      reference's own boil: the mip fill was unusually still), settled boil +6.6 % on the real scene,
      and the single frame after a cut at 1080p −0.4 … −1.4 dB. Rule 9's boil clause fails by the
      letter. At 4096 spp (E-1b §3) the gains double (diffuse +0.34, AO +0.39) and the young boil rises toward, on
      `pan` past, a clean reference's own level while staying at or under the shipped A-SVGF default's, which is what
      q20 (a)'s amended clause accepts.
    - *Options.* (a) Switch the recurrent default to `'spatial'`, reading boil at or below the default filter's level
      as acceptable for the opt-in filter. (b) Keep `'mips'`.
    - *Recommendation (v0.5):* keep `'mips'` by rule 9 as it then read, unless Dennis reads the boil change as
      acceptable, in which case `'spatial'` is the better history fix on every other measure. Dennis chose `'spatial'`.

**v0.6 items (open; decisions page q23–q25):**

17. **Shadows: `stepTest: true` + `edgeBox: true` + `rotationStep: 0` as defaults** (q23; TASKS "Proposed default flip";
    SM). **Decided 2026-10-27: (a), flipped** (q23 (a); d2f3a0f, with 18 and q29 as measured together). Changes the look, so Dennis decides. The code defaults are false / false / 0.618 today.
    - *Evidence* (§7.4–7.5, SM "Rule 9 A/B", against the q21 defaults). 1080p 7 paths 38.49 → 38.56 dB (worst path
      −0.00), FLIP / flicker equal, tPSNR +0.08; 11 real captures 28.86 → 29.29 (every capture +0.28 … +0.53), FLIP −3 %,
      motion-compensated boil −15 % (edges −16 %, contacts −19 %), sharpness 0.753 → 0.766; std540 35.66 → 35.68 (worst
      −0.05), boil ±0. Moving hard occluder: changing region 10.0 → 12.0 dB, lag 0.6 → 0 frames; hard-light edges
      21.8 → 23.2 dB, contacts +2.0. Cost +0.01 / +0.03 ms (`orbit` / `thin`, +2 / +5 %), memory equal. Caveat: contact
      boil +7 % on `std540-orbit` (not a rule-9 region). **v0.7, re-timed on one bench (RM26):** 0.62 → 0.64 ms `orbit`,
      0.72 → **0.74** `thin` (+2.4 / +2.8 %), so `thin` stays under the ~0.75 ms target (v0.6's 0.77–0.78 came from other
      benches).
    - *Look:* crisper hard edges and contacts, calmer edges; the kernel rotation no longer animates.
    - *Options.* (a) Flip all three. (b) Flip `rotationStep: 0` only (the boil part, no look change at edges). (c) Keep
      them as options.
    - *Recommendation:* (a): passes every rule-9 clause, and each part fixes a measured cause (SM cause table).
    - Live A/B: the `q23` preset on `realtime-shadows.html` / `realtime-gi.html` (shadow options buttons).

18. **Shadows: `terminatorAnalytic: true`** (q24; TASKS "Question for Dennis"; SM). **Decided 2026-10-27: (a) as amended,
    `terminatorAnalytic` + `horizonSnap` default on** (d2f3a0f); the exact-light requirement is documented (README, guide).
    - *Evidence* (§7.5). Occluder-free terminators take the analytic above-horizon fraction of the light (H18 Eq. 4 /
      12; closed form ours) instead of the 16 px kernel. 1080p 38.49 → 39.96 dB (every path +0.87 … +2.67), FLIP −24 %,
      flicker −25 %; real captures +0.63 (knot +1.5, Bistro +0.02 … +0.25); sun captures +0.9 … 1.1 with the exact light
      direction; no cost (v0.7, RM26: 0.62 → 0.60 ms on `orbit`, its spatial passes are lighter). Rule 9: the amended boil
      clause fails on one region of one capture (`bistro-move` dynamic boil +8 %, above both the reference's and the
      shipped boil); everything else passes.
    - *Risk:* it trusts the renderer's horizon rule (SH-7) and the light direction exactly; with the test bed's
      directional stand-in (direction off by up to 0.4 θ) the sun captures lose 0.6–0.8 dB instead, and a renderer whose
      shadow rays use another normal than the guide normal would see the same mismatch.
    - *Options.* (a) Default on. (b) Option, documented as "for renderers whose shadow-ray horizon uses the guide normal
      and an exact light direction".
    - *Recommendation:* a taste and risk call for Dennis; the numbers favour (a), the contract risk (b). Live A/B: the
      `q24` preset.

19. **`f16Rounding: 'nearest'` as the default of the SVGF and recurrent pipelines** (q25; TASKS "Proposed default flip";
    DL §6; §3.8). `ShadowDenoiser` stays `'store'`. **Decided 2026-10-27: (a), flipped** (bfd20b2; OcclusionDenoiser's
    recurrent mode and payload 'sh' keep `'store'`, not in DL's A/B).
    - *Evidence.* Passes rule 9 for A-SVGF diffuse / specular / AO / SO and recurrent: diffuse +0.07 dB (+0.22 at 4096
      spp), AO +0.19 (+0.42), FLIP −1 … −17 %, worst pooled −0.001 (SO), boil / flicker ≤ +0.5 %, cost within noise; real
      captures ±0.03 dB. Shadows −0.05 dB (`thin` −0.14), so they keep `'store'`. **v0.7:** free on the M5 Pro bench
      (A-SVGF joint 4.40 vs 4.40 ms, RM26). Review target 7 (convergence without loss of brightness) points here: the
      −0.2 … −0.7 % plateau this removes is DL's main settled-brightness finding (no drift otherwise).
    - *Look:* outputs 0.2–0.5 % brighter on Metal (the truncation darkening goes away; contacts already slightly bright
      get a little brighter). A no-op where f16 stores already round to nearest (RTX check in native round 4).
    - *Options.* (a) Flip for SVGF + recurrent. (b) Flip after the RTX check. (c) Keep as an option.
    - *Recommendation:* (a); (b) costs nothing but time, since the RTX outcome can't make it worse.

**v0.7 items (open; decisions page q26–q28):**

20. **SVGF `antiLagChroma: true` as the default** (q26; TASKS "Proposal for Dennis"; T3 §6.5; §4.6 v0.7). Changes what
    colour changes look like, so Dennis decides. The code default is false. **Decided 2026-10-27: (a), default on** with
    `antiLag: 'auto'` v2 on payload 'radiance' (bfd20b2; OcclusionDenoiser pins false).
    - *Evidence.* The shipped `'auto'` is luminance only, so a light that changes hue at constant luminance leaves its
      old tint 21 frames (diffuse) / 17 (specular), longer than `'off'`'s 10. With chroma gradients: lc-hue 21 → **8**
      / 17 → **4** frames, transition window +3.8 / +3.3 dB, FLIP −22 / −32 %, held window +1.7 / +0.5 dB. Level
      everywhere else: 1080p 7 paths +0.002 / +0.009 dB, FLIP ±0.0 / −0.2 %, flicker equal; 4096 spp −0.001 / +0.009;
      11 real captures +0.000 / +0.001, boil ≤ +1.1 % in every region. Cost +0.06 … 0.11 ms per signal (T3), **+0.15 ms
      joint on the M5 Pro (4.40 → 4.55 ms, RM26)**, ≈ 1.8 B/px per signal; RTX projection ≈ 1.24× REBLUR.
    - *Rule 9:* passes, with one by-construction exception: on lc-hue's constant-light pixels boil rises +44 % in the
      event windows, the same λ leak the shipped default already shows on brightness events (+38 % on lc-step); it
      never rises in quiet windows.
    - *Look:* a colour change of the light is picked up in a few frames instead of ~20; nothing else changes.
    - *Cost caveat:* it takes the joint default from the top of the 4 ms ± 10 % guide (4.40) to 4.55 (+14 % over 4 ms);
      ≤ 2× native, the binding target, is not at risk.
    - *Options.* (a) Default on. (b) Option, documented for scenes whose lights change colour.
    - *Recommendation:* (a) on quality (it passes rule 9); (b) if the 4.4 ms guide edge should hold. A taste and budget
      call.

21. **`shDetailNormalPower: 16` as the default of `payload: 'sh'`** (q27; TASKS "Proposal for Dennis"; T5 §3, §5;
    §8.5 v0.7). SH stays opt-in either way; changes its look. **Decided 2026-10-27: decisions page q27 (b) = no default
    change, kept as an option** (option (c) below; default 0; documented for normal-mapped surfaces under a moving camera,
    docs commit after bfd20b2).
    - *Evidence.* Normal-mapped diffuse through SH keeps more of its bumps: contrast 0.62–0.73 → 0.68–0.80, +0.8 … +2.9 dB
      (+0.5 … +1.2 while the light sweeps), FLIP −8 … −19 % on all six normal-mapped captures; it then beats the plain
      default under camera motion on every pattern (+1.0 … +4.6 dB, bump boil −46 … −76 %) and is level on still views
      (domes +1.2, held-out grooves −0.7 dB). Smooth surfaces −0.02 … −0.07 dB, 7 paths ±0.01. Cost +0.3 ms (+9 %, one
      signal at 1080p), no memory.
    - *Rule 9:* **fails against the shipped SH filter** on still views: bump flicker +15 … +45 %, boil +24 … +75 % (the
      still reference has no boil, so any rise counts); and on the fine cells under motion boil +40 % to 1.1× the
      reference's. The real-scene part cannot run (no capture has SH inputs).
    - *Look:* crisper bumps with a little shimmer on still views; p = 8 gives half the gain and half the shimmer
      (still-view boil +13 … +25 %, also fails).
    - *Options.* (a) Default 16. (b) Default 8. (c) Keep as an option (documented for normal-mapped surfaces under a
      moving camera).
    - *Recommendation:* a look call. The numbers say (a) wherever the camera moves and the SH filter is used for bumps,
      which is what SH is for; rule 9's letter says (c).

22. **The recurrent filter with a plain per-tap normal test** (q28; TASKS "Questions for Dennis: recurrent normal
    test"; T6 §6.3; §3.2 v0.7). The recurrent filter is opt-in, so this changes only that option's config. **Decided
    2026-10-27: decisions page q28 (b) = no default change** (option (c) below); the plain test stays an opt-in config,
    documented (docs commit after bfd20b2).
    - *Evidence.* With the full test (no `'relative'` relaxation) the recurrent filter resets more often on normal-mapped
      Bistro / Sponza, and its spatial history fix rebuilds those pixels from this frame's same-normal neighbours instead
      of keeping history shaded at another normal: real captures diffuse +0.44 dB (cos 0.95) / +0.39 (cos 0.8), specular
      +0.40 / +0.29, FLIP −1.6 … −2.8 % (`bistro-orbit` specular +1.17, `bistro-pan` diffuse +0.84); test bed level
      (+0.007 … +0.016). The shipped config (0.95 + `'relative'`, §0.3) passes rule 9 but gains only +0.007 / +0.033 there.
    - *Rule 9:* the extra resets boil like young pixels: diffuse boil +59.5 % (cos 0.95) / +26.5 % (cos 0.8), ending above
      both the reference's and the default's boil on `bistro-orbit` / `bistro-pan` (diffuse) and `sponza-orbit`
      (specular). Fails the boil clause.
    - *Options.* (a) `normalTest: 'center'` with cos 0.95 (largest gain, most boil). (b) cos 0.8 `'center'` (a bit
      less of both; fails on `bistro-pan` diffuse and `sponza-orbit` specular). (c) Keep today's 0.95 + `'relative'`.
    - *Recommendation:* (c) by rule 9; (a) or (b) if sharper real-scene results are worth young-pixel boil in the opt-in
      filter, the trade Dennis accepted for `historyFix: 'spatial'` (item 16) where the boil stayed under the default's.

Not proposed (v0.7, recorded so they aren't re-asked): SVGF `historyFallback: 'off'` / `'strict'` and SVGF
`normalTest: 'relative'` or a lower `normalThreshold` (§3.2 v0.7: win the test bed, lose on Bistro / Sponza); shadows
`normalThreshold` / `normalTest` (pass, +0.004 / +0.010 dB for +5.8 % cost); `antiLagGain` (fails on still-view boil;
a motion-gated variant is a lead); `shDetailNormalStride` (dead end); the upscaler's `shadingChange` guide as an
anti-lag input (§4.6 v0.7); jitter compensation in the history fetch (T8, C-1 v0.7: measured as a loss, and nothing
to fix).

Not proposed (v0.6, recorded so they aren't re-asked): `reflectionHitTest` / `reflectionReprojection` (§4.7: fail
rule 9 on real-scene boil +16 % and cost +14.5 / +31 %; RM §7 asks Dennis only whether trail-free reflections are
worth offering beyond opt-in); `noiseCap` (decided q22 (b)); an external disocclusion guide (§3.2 v0.6, UG).

Lower priority, kept from v0.1: **pre-blur strength** (recurrent diffuse 25 px, +0.10 dB over
15; the bias is permanent near contacts, limited by D1b). It matters only if item 1 keeps
recurrent as a default; look at contact GI on captures first.

## 13. Evaluation method (v0.2, added 2026-10-25)

What every quality number in this spec is measured against, and why.

**Ground truth is a converged render of the same estimator, never another denoiser.** Each
test-bed frame is rendered a second time with many samples (256 spp, stratified 16×16, same
estimator as the 1-spp input), so the specular reference is the converged version of exactly the
specular signal being denoised. The real three.js scene does the same per frozen camera pose
(1024 rays for visibility, 2048 for diffuse and AO, 4096 for the static shadow shots). Denoisers
are never scored against each other: "recurrent vs SVGF" means two scores against the same
reference. Noise-injection mode (test bed `noise=inject`, the package dev page) has exact truth
and is used for math checks only, because injected noise is easier than traced noise.

**Reference noise sets a ceiling.** A finite-sample reference carries its own variance σ²_ref,
uncorrelated with any denoiser's output, so every measured MSE is the true MSE + σ²_ref. That
keeps rankings but compresses gaps, and it caps meaningful PSNR (at 256 spp, around 40 dB on our
signals). The best filters score 38–39 dB, close to that cap. So:

- **High-reference subset (E-1).** Two or three test-bed paths are re-scored against 2048–4096-spp
  references for the top filters, to measure the true gaps. When a ranking or a decision rests on a
  gap of a few tenths of a dB, cite the high-reference number.
  _E-1 result ([results/E1-high-reference.md](results/E1-high-reference.md)): no ranking changes, but gaps at 4096 spp are 2.5–3.6× wider on diffuse / AO and ~2× on specular (recurrent vs A-SVGF `auto`: diffuse −0.95 → −2.51 dB, AO −1.01 → −2.33; `'auto'` vs `'off'` diffuse +0.27 → +0.93), so §0.2 / §12 items 1–2 understate their gaps; shadows and SO barely move. 256-spp ceilings: diffuse 41.7, specular 36.9, AO 42.2, SO / shadows 49 dB._
  _v0.5: §0.2 and §12 items 1–2 now quote the 4096-spp gaps next to the 256-spp ones. Still open (TASKS
  "E-1 leftovers"): diffuse / specular on `thin` and `cut` at 4096 spp and their floors (both pages lost
  the GPU device under another agent's 2048-spp captures)._
  _v0.7: T5 scores normal-mapped detail against 4096-spp references throughout (256 spp read M7's SH contrast as 0.25–0.5
  of the reference's band energy; against 4096 spp it is a gain of 0.62–0.73)._
  _v0.6 (E-1b): done; the 7-path gaps are in §0.2. Two lessons: `thin`'s diffuse reference is noisy even at 4096 spp
  (ceiling 44.4 dB), so report the **"true"** score there (PSNR of MSE@4096 − σ²_4096, the floor measured from two
  independent references); and a 256-spp reference's own boil is mostly its noise (young diffuse 0.0076–0.0111 vs
  0.0014–0.0048 at 4096), so boil floors come from 4096-spp references (rule 9's amended clause, below). Rule 9 A/Bs of
  diffuse, specular and AO now run at 4096 spp on `orbit` / `light` / `glossy` (`cut` / `pan` where recovery matters)._
- Where it's cheap, report the reference's own noise floor (e.g. PSNR between two independent
  references of the same frame) next to the scores.

**Baselines vs references.** A strong offline denoiser is a *baseline* scored against the same
reference, never the reference itself: its output is an estimate with its own bias and
over-smoothing, so scoring against it would measure resemblance to it, not error.

- **OIDN baseline (E-2).** OIDN 2 (the `denoiser` package's single-image `Denoiser`), run once
  per frame on the same 1-spp demodulated signal, with albedo and normal as auxiliary inputs where
  the signal allows, scored per signal with the same metrics. It is the "heavy neural, no history"
  point: expected to lead on single-frame PSNR, lose on flicker, and cost far more than the
  real-time budget. It also gives the comparison point for OIDN 3's real-time model, which joins
  `denoiser/realtime` later (PLAN §1).
- **Native NRD (PLAN §6)** is the main comparison: same captures, same references, same metrics
  (`compare.mjs`), same GPU for cost.
- FFX shadows / reflections and plain accumulation remain the in-repo baselines.

**Metrics.** Pooled PSNR ranks (header note; CAPTURE-FORMAT "Metrics for replay outputs"), with
the per-frame mean and the 60 dB-capped mean kept for continuity. FLIP (perceptual), flicker and
temporal PSNR (stability), bias and energy (darkening and brightening), and region breakdowns
(penumbra, disoccluded, after-cut, roughness bins, contact) are reported next to it. A filter that
wins pooled PSNR but loses FLIP or flicker is a judgement call, not a win.
For shadows two more (results/M4.md §12): a **dynamic region** (pixels whose reference range over
frames t−4..t exceeds 0.05, carried along the reprojected history) with its own pooled PSNR, flicker and
temporal PSNR next to the static rest and the static penumbra; and **boil**, the RMS of the output's own
second temporal difference / √6, reported with the reference's own boil as its floor. Flicker and
temporal PSNR measure the change of the error, which includes the reference's frame-to-frame noise; on
slowly moving soft shadows that noise is as large as a good output's change and hid visible boiling.
Boil doesn't see the reference, but it also rewards a frozen output: read it with PSNR.
**Recovery (v0.5, T1):** scored two ways. Per pixel **age** (frames of valid history by the test
bed's ground truth: young = age < 8, settled ≥ 17, and "edge, young" = young pixels within 2 px of a
depth edge, the revealed boundary) for reveals, and per **frame after a reset** for cuts, with
"frames to band" = the first frame from which the output stays within 0.5 dB of the shipped default's
settled level, the band fixed per capture and signal before comparing candidates. Age buckets on a
pan are different screen regions, so a gap to "settled" is part content; blotches need strips or a
mid-band error (9×9 minus 33×33 box of the signed error), since PSNR and FLIP barely see them.
Numbers in §0.2; scripts in `results/data/t1-*.mjs`.

**Evaluation tools added on 2026-10-26 (v0.6).** Each answers a question the pooled numbers couldn't:

- **Motion-compensated boil** (SM; `tools/rt-capture/shadow-regions.mjs`, also `score-captures.mjs` / compare.mjs boil):
  the output's second temporal difference along the reprojected history, counted only where the reference's own second
  difference is < 0.02, so legitimate motion is reprojected away and what is left is shape or texture changing frame to
  frame (the "undulating" boil Dennis described, q20). Reported with the reference's own boil as its floor; on static
  test-bed pixels the reference is frozen per pose (boil 0), so any output change there is boil.
- **Edge sharpness** (SL; compare.mjs column): Σ|∇out| / Σ|∇ref| over pixels where |∇ref| > 0.1 (1 = as crisp as the
  reference, < 1 softer, the noisy input 1.5–1.8). Boil and PSNR barely saw the `'change'` veil; sharpness did (0.595 vs
  0.680 on Bistro). Still-camera captures can't show resampling softness: judge softness on moving cameras.
- **Shadow region scorer** (SM; `shadow-regions.mjs`): regions hard edge (reference gradient ≥ 0.2 / px, dilated
  1 px), soft penumbra, contact (5×5 mean occluder distance < 0.25), umbra / lit bias, changing / static, per motion
  phase; **trailing** = the lag k minimizing Σ(out_t − ref_{t−k})² over changing pixels, and arrive / leave bias.
- **Motion separation with frozen controls** (SM; test bed `sm-{hard,sun}-{camera,light,object,frozen}`, capture set
  `shadow-motion`): one mover per path, move / hold / reverse / hold, every path equal to its frozen control at frame 0
  and from frame 64 on with the same samples; plus the **no-history control** `sh.noHistory` (the spatial filter alone)
  and temporal-only (`spatialPasses: 0`). Run a frozen control before blaming motion.
- **Reveal paths** (T1b; test bed `rv-narrow` / `rv-medium` / `rv-wide`, scorer `results/data/t1b-reveal.mjs`): a
  static camera, a panel uncovering a patterned, indirectly lit wall, then a hold; the revealed pixel sets are fixed and
  followed over time (first frame, boundary, blotches, boil), instead of age buckets that mix content.
- **Reflection oracle** (RM; test bed reflect build, paths `rm-*`, `src/reflect-oracle.ts`, `src/reflect-eval.ts`): an
  independent CPU computation of the markers' mirror images (plane, convex, concave, rippled mirrors) gives position
  error, lag, trail, ghost energy, duplicates and recovery in an oracle-located ROI; the renderer's geometry is checked
  against it.
- **Long holds** (DL; `tools/rt-capture/loop-capture.mjs`, `examples/realtime-denoiser/distance.html`): a short capture's
  still window repeated to ≥ 300 frames with exactly repeating inputs and an averaged hold reference, so any change
  between period-aligned settled windows is the filter's own state (drift vs plateau), and "arrive" vs "hold" runs
  isolate the effect of history; `ReplayDenoiser.inspect()` reads stored g / ĥ against the raw samples.
- **Exact-ground-truth disocclusion** (UG): the test bed re-traced at t − 1 and BVH ray casts on Bistro / Sponza label
  wrong-surface, interior and silhouette pixels, so a detector's recall and precision can be scored (§3.2 v0.6).
- **Bench conventions** (R3, TASKS native round 4): cost headlines are steady frames (4–7) with frames 1–3 as a second
  column; native is compared at its best settings, its defaults as a second column.

**Evaluation tools added for the review targets (v0.7):**

- **Boundary region** (T6; test bed `boundary` / `boundary-young` / `boundary-temporal`, `&show=boundary`; capture
  scorer `results/data/t6-boundaries/score.mjs`): receivers within 2 px of a discontinuity of the scene's exact primary
  G-buffer (a sky neighbour in the 5×5, a view-depth jump beyond 2 % |z| + 2·ring × the robust local slope, or a normal
  step over 37°), with the signed bias there to tell bleeding from noise. Option variants are scored for detection
  against exact ground truth in one run (`results/data/t6-boundaries/detect.ts`).
- **Light-change windows** (T3; test bed `lc-*`, capture set `light-change`, `results/data/t3-score.mjs`): fixed camera,
  identical event times; pooled PSNR / FLIP per onset / held / return window, the **old-appearance fraction**
  r_t = Σ(o − n)(b − n) / Σ(b − n)² over the changing pixels (all channels, so colour counts; noise averages out),
  frames to < 10 % old, ramp lag, and boil on pixels whose fixed-seed reference is bit-identical through the sequence
  (a strict static mask that separates leaked λ from legitimately changing dim pixels).
- **Detail gain** (T5; `results/data/t5-normal-detail/score.mjs`, test bed `detail` build, paths `dt-*`): regression of
  the output's 2-px detail band on the reference's (contrast kept, blind to noise) plus its residual (noise), bump vs
  flat region, motion-compensated boil, held-out normal maps behind a build flag so the tuned build stays
  byte-identical.
- **Jitter scoring** (T8; test bed `&jitter=halton<N>`, paths `thin-jit` / `glossy-jit`, `results/data/t8-jitter/`): each
  configuration against references at its own sample positions (per-frame R1) and their window mean (the pixel-area
  R2), temporal std against the reference's own, pixels counted only while they are receivers in every frame of the
  window; jittered and unjittered pixels are never compared directly.

**Scenes.** The analytic test bed is where defaults were tuned, so it can't be the only judge. The
real three.js scene's moving-camera captures (`three-orbit`, `three-pan`) are the second scoring
scene (§12 item 7). Moving occluders over static receivers (no motion vector follows the shadow) have their own
captures: the rotating torus knot (`three-knot-static`, `three-knot-orbit`, and the frozen-knot control
`three-knot-still`; examples/three-temporal/CAPTURES.md), scored with the dynamic region and boil; the
test bed's `object` and `light` paths cover the same case analytically. A default stands only if both scenes, and later the native replay, agree.
**v0.6:** Sponza and Bistro (BS; `realtime-gi.html?scene=sponza|bistro`, six 48-frame captures `sponza-` / `bistro-`
`orbit|pan|move`, a directional sun plus a local sphere light, per-pose references of 1024–2048 rays) are scoring
scenes too, with reference floors 9–17 dB above the best scores; specular there is three's SSR (not demodulated), as
on the corner. Models load from outside the package (Git LFS; Sponza under the Cryengine Limited License, Bistro CC BY
4.0). Rule-9 A/Bs now report the test bed (1080p live and the `std540-*` captures), the 11 real captures (corner,
Sponza, Bistro) and, for diffuse / specular / AO, 4096-spp test-bed references.

**Adoption rule (Dennis, 2026-10-25).** New techniques ship as options with today's behavior as the
default (bit-identical default path). Promotion to a default needs an A/B on both scoring scenes
(and native where it applies) with no regression beyond −0.1 dB pooled PSNR, +5 % FLIP, +5 % boil
or flicker in any region, +10 % cost; look-changing defaults need Dennis's approval (TASKS rule 9).
**Boil clause amended (Dennis, q20 (a), 2026-10-26):** a boil increase counts as a regression only if the result ends
above both the clean (4096-spp) reference's own boil and the shipped default's boil in that region; flicker (which
compares against the reference's change) is unchanged. Boil as Dennis sees it is shadows or detail changing shape and
texture frame by frame in an unnatural way (undulating, rippling) during an orbit or under a moving object, not the
legitimate change of moving content, so motion-compensated boil on orbit / moving-occluder sequences is preferred.
Config defaults that pass rule 9 may be applied under Dennis's standing "go with the recommendation" and reported
after (bc30575); look changes and API breaks still go to him.
