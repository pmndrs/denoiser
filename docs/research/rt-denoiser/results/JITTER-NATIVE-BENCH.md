# Jitter bench: ours against native on the same jittered frames (issue #51)

_2026-11-29, RTX 3060 laptop. Native NRD (REBLUR, RELAX) was run as a black box through the Windows harness: output
images only, no NRD code opened (RULES.md §8). Follows [JITTER-EDGE-HISTORY-2.md](JITTER-EDGE-HISTORY-2.md)._

## Issue-ready summary (for #51)

> Same jittered 1-spp frames into our SVGF, our recurrent filter, REBLUR and RELAX (4 captures: grey Sponza and Classroom,
> still and strafe, 640×360, upscaler jitter for 2×).
> - **Every denoiser flickers more at pixels that sit on a surface edge** (4× to 90× its own flicker elsewhere). Part of
>   that is the signal: a clean image that follows each surface switch flickers 0.19 to 0.21 there on the still captures.
> - **Our SVGF is the worst of the four at those pixels.** Edge flicker 0.39 / 0.40 (still) and 0.25 / 0.22 (strafe),
>   against RELAX 0.26 / 0.28 and 0.14 / 0.13, REBLUR 0.11 / 0.15 and 0.03 / 0.04. On the stills that is about twice
>   what the signal itself does; RELAX is about 1.4×.
> - **Our own recurrent filter is at native level** (0.15 / 0.19 still, 0.05 / 0.05 strafe). So the excess is not the
>   input and not the shared history test: it is how SVGF builds its output at these pixels.
> - Anti-lag settings barely move it (off, or `antiLagRadius: 0` + `antiLagHistoryScale`: 1 to 6 % lower). The output
>   stabilizer helps (10 to 20 % lower at edges, 2.5× lower elsewhere).
> - Away from edges ours is the most accurate, and calmer than RELAX. REBLUR is the calmest everywhere but the most
>   blurred / biased (error 0.23 to 0.45 against our 0.11 to 0.31).
> - So: partly the method's input, mostly us. The bench stays as the test bed: one replay and one row per idea.

## What was run

| capture | scene | camera | reference |
|---|---|---|---|
| `pt-sponza-white-still-jitter` | grey Sponza | still | 2048 spp |
| `pt-classroom-still-jitter` | Classroom | still | 2048 spp |
| `pt-sponza-white-strafe-jitter` | grey Sponza | 0.15 m sideways, sine | 128 spp per frame |
| `pt-classroom-strafe-jitter` | Classroom | same | 256 spp per frame |

64 frames each, 1 spp, 2 bounces. Frame f is traced at offset f of the upscaler's jitter sequence for a 2× upscale
(32 phases); the offset is in the capture's `camera.jitter`, which both our replay and the harness pass on. The reference
is the average over the pixel area. Captures: `C:\dev\pt-shootout\captures`; exporter: pathtracer
`bench/pages/shootout-export.ts` (`jitter=upscaler`, `path=strafe`).

Arms: **ours** = `svgf-auto` at the package defaults; **nostab** = `stabilize: false`; **nolag** = `antiLag: 'off'`;
**pair** = `antiLagRadius: 0` + `antiLagHistoryScale: true`; **svgf-paper** = SVGF pinned to the paper; **recurrent**;
**REBLUR** and **RELAX** = native NRD at the harness defaults; **oracle** = the reference averaged over each pixel's own
surface this frame (clean, but follows every surface switch).

One command per capture (two GPU jobs under the lock, 1.5 to 2 min each, then the scorer on the CPU):

```sh
bash docs/research/rt-denoiser/results/data/j/jb-run.sh pt-sponza-white-still-jitter
```

Scorer: `tools/rt-capture/jitter-edges.mjs`. It reads output images only. **edge** = a 4-neighbour is another surface
(view z differs by more than 5 %, or normals by more than about 25°): the pixels a half-pixel jitter can move onto the
other surface, 22 to 29 % of the image here. **flip** (still captures) = the pixel's own guides changed surface between
two frames at least once (15 to 24 %). **rest** = the others. Numbers are on the luminance of the demodulated diffuse
signal, frames 16 to 63, relative to the mean reference luminance of the class: **flicker** = mean frame-to-frame change
(previous frame resampled along the motion), **error** = mean distance to the reference.

## Numbers

Edge flicker (lower is calmer):

| arm | Sponza still | Classroom still | Sponza strafe | Classroom strafe |
|---|---|---|---|---|
| svgf-paper | 0.466 | 0.466 | 0.345 | 0.295 |
| nostab | 0.430 | 0.432 | 0.310 | 0.269 |
| **ours** | 0.389 | 0.396 | 0.253 | 0.216 |
| nolag | 0.383 | 0.385 | 0.243 | 0.203 |
| pair | 0.373 | 0.378 | 0.239 | 0.201 |
| RELAX | 0.256 | 0.280 | 0.138 | 0.132 |
| oracle (the signal's own switch) | 0.187 | 0.205 | not a floor here | not a floor here |
| recurrent | 0.153 | 0.194 | 0.052 | 0.052 |
| REBLUR | 0.107 | 0.147 | 0.032 | 0.042 |

Flicker away from edges, and error at edges / away from them:

| arm | rest flicker (4 captures) | edge error | rest error |
|---|---|---|---|
| ours | 0.018 · 0.019 · 0.019 · 0.026 | 0.362 · 0.433 · 0.385 · 0.439 | 0.107 · 0.262 · 0.182 · 0.311 |
| RELAX | 0.025 · 0.029 · 0.024 · 0.031 | 0.282 · 0.367 · 0.336 · 0.411 | 0.125 · 0.306 · 0.201 · 0.343 |
| REBLUR | 0.002 · 0.002 · 0.004 · 0.004 | 0.356 · 0.448 · 0.415 · 0.496 | 0.229 · 0.429 · 0.288 · 0.448 |
| recurrent | 0.010 · 0.010 · 0.012 · 0.014 | 0.330 · 0.469 · 0.366 · 0.476 | 0.126 · 0.259 · 0.198 · 0.301 |

(Order: Sponza still, Classroom still, Sponza strafe, Classroom strafe.) Full tables with the flip class and the
time-averaged bias: `data/j/jb-<capture>.md` and `.json`.

## How to read it

- **The edge effect is in the input.** Raw frames flicker the same everywhere (1.5); every denoiser, native included,
  ends up 4× to 90× worse at edges than elsewhere. Nobody gets edges as calm as flat areas.
- **Ours has the most of it, on both scenes and both camera paths.** RELAX is 30 to 45 % lower, REBLUR 60 to 87 % lower.
  The two scenes agree to within a few percent for our arms, so last night's Sponza / Classroom disagreement is not in
  the denoiser's own output.
- **Recurrent and REBLUR are below the oracle on the stills.** They do not follow the switch: they hold a blend of the
  two surfaces. That is calm, and it costs accuracy (recurrent's time-averaged edge bias is 0.28 / 0.39 against our
  0.17 / 0.25). RELAX sits between: calmer than ours *and* lower edge error than ours on all four captures.
- **Last night's reading needs one correction.** "The edge flicker left is the surface switch itself" holds for about
  half of our still-camera number. The other half is ours, and RELAX shows that less flicker with less error is possible
  at these pixels.

## Limits

- Demodulated diffuse only, before the upscaler. What the eye sees is after remodulation and the upscaler; the live
  chain's final-image numbers are in JITTER-EDGE-HISTORY-2.md.
- Native at the harness defaults, no tuning either way.
- The strafe references are 128 and 256 spp: their own frame-to-frame change is 0.13 to 0.20, so strafe **error** carries
  that floor (equal for all arms) and the oracle is not a floor there. Strafe **flicker** does not use the reference.
- Two scenes, one resolution, one jitter sequence, 64 frames.

## Follow-up, same day: idea 1 tried, and where the excess comes from

**Idea 1 (filtered history for young pixels) does not help.** New opt-in option `youngHistoryFeedback` (frames; à-trous
iteration 0 writes next frame's colour history: filtered for a pixel with history 1, blended to the unfiltered
accumulation at that many frames). Default 0; the default rows reproduce exactly. Even feeding every pixel the filtered
history (`feedall`) moves edge flicker by 2 to 4 % and costs accuracy away from edges:

| arm | Sponza still | Classroom still | Sponza strafe | Classroom strafe | rest error (4 captures) |
|---|---|---|---|---|---|
| ours | 0.389 | 0.396 | 0.253 | 0.216 | 0.107 · 0.262 · 0.182 · 0.311 |
| feed16 | 0.382 | 0.385 | 0.248 | 0.209 | 0.114 · 0.275 · 0.187 · 0.320 |
| feedall | 0.381 | 0.382 | 0.247 | 0.207 | 0.124 · 0.286 · 0.193 · 0.328 |
| **notest** (diagnostic) | 0.121 | 0.184 | 0.099 | 0.107 | 0.111 · 0.264 · 0.190 · 0.318 |
| RELAX | 0.256 | 0.280 | 0.138 | 0.132 | 0.125 · 0.306 · 0.201 · 0.343 |

**The excess is the history test.** `notest` is our defaults with the history's plane and normal tests switched off
(`planeDistance: 1000`, `normalThreshold: -1`, `normalTest: 'center'`). Edge flicker falls by 50 to 70 %, below RELAX on
all four captures, and edge error falls too (0.362 → 0.260, 0.433 → 0.353, 0.385 → 0.326, 0.439 → 0.405). Away from
edges nothing changes. So at a jitter edge our SVGF throws its history away every time the sampled surface switches,
and restarts from one noisy sample; the filters that stay calm keep it. `notest` is a diagnostic, not a setting: with
no test, real disocclusions ghost (a 0.15 m strafe barely has any).

Other probes on Sponza still (edge flicker; ours 0.389): `historyFallback: 'off'` 0.387, `normalTest: 'center'` 0.415,
`maxHistory: 8` 0.390, luminance weight off 0.396. None matters.

**Two limits on reading `notest` as the goal.**
- The reference here is the pixel-area average, which is what a held blend of two surfaces converges to. Against a
  reference at the frame's own jitter position a held blend scores worse (Astra's Mac bench: Apple's native SVGF is
  quieter under jitter but has 42 % higher edge error against that reference). The upscaler after us wants the
  per-position sample, so the final answer needs the score after the upscaler (idea 4 below).
- Same-phase column (Astra's suggestion; frames 32 apart share the jitter offset, so the surface is the same and the
  oracle reads 0). Edge, Sponza / Classroom still: ours 0.210 / 0.200, notest 0.131 / 0.155, RELAX 0.114 / 0.123,
  recurrent 0.093 / 0.119, REBLUR 0.108 / 0.122. Ours is 1.6 to 1.8× native with the legitimate silhouette change
  taken out; `notest` closes most of that gap but not all.

**Fixed pixel centres (Astra's check): the anti-lag is not the problem any more.** Unjittered still captures, 960×540,
`data/j/jb-fixed-*.md`. Edge flicker, ours → anti-lag off: Classroom 0.030 → 0.025 (−17 %), Sponza lamps 0.096 → 0.061
(−36 %); away from edges no change (0.010 / 0.011, 0.026 / 0.026). Astra measured −87 % on an earlier version. Jitter
multiplies edge flicker by about 13 on Classroom (0.030 → 0.396); the anti-lag's share is small next to that. The
light-switch half of that check is rule 9 and stays separate.

## Second follow-up: jitter-aware history test, centre guides, and a per-phase reference

Three additions, all opt-in or bench-side. Defaults reproduce exactly.

- **`jitterHistory`** (option, default false; **jh** below): a history tap that fails the plane / normal test against
  this pixel's surface is kept when a 3x3 neighbour of the pixel shows that surface this frame. A sub-pixel switch no
  longer restarts the pixel; a disocclusion that moved more than a pixel still does.
- **Centre guides** (exporter `guides=centre`, captures `*-cguides`; **cguides** below): depth, normal, motion, albedo
  traced at the pixel centre, radiance still jittered (and demodulated by its own hit). This is the papers' setup:
  primary visibility at fixed centres. The denoiser is unchanged.
- **Per-phase reference** (exporter `phaseRef=256`, captures `*-still-jitter-ph`, buffer `diffuse_phase_ref`; scorer
  `--ref diffuse_phase_ref`): the reference traced at each frame's own jitter offset. The noisy frames of these captures
  are byte-identical to the originals, so the same outputs are scored against both references.

Edge flicker:

| arm | Sponza still | Classroom still | Sponza strafe | Classroom strafe |
|---|---|---|---|---|
| ours | 0.389 | 0.396 | 0.253 | 0.216 |
| jh | 0.238 | 0.273 | 0.155 | 0.155 |
| cguides | 0.034 | 0.041 | 0.123 | 0.145 |
| cguides + jh | 0.034 | 0.041 | 0.101 | 0.118 |
| RELAX | 0.256 | 0.280 | 0.138 | 0.132 |

Edge error against the two references (stills; strafes have the pixel-area reference only):

| arm | pixel-area, Sponza · Classroom still | per-phase, Sponza · Classroom still | pixel-area, Sponza · Classroom strafe |
|---|---|---|---|
| ours | 0.362 · 0.433 | **0.297 · 0.369** | 0.385 · 0.439 |
| jh | 0.309 · 0.388 | 0.342 · 0.440 | 0.351 · 0.422 |
| notest | 0.260 · 0.353 | 0.366 · 0.443 | 0.326 · 0.405 |
| cguides | **0.245 · 0.315** | 0.389 · 0.480 | **0.311 · 0.382** |
| RELAX | 0.282 · 0.367 | 0.319 · 0.386 | 0.336 · 0.411 |
| recurrent | 0.330 · 0.469 | 0.380 · 0.504 | 0.366 · 0.476 |
| REBLUR | 0.356 · 0.448 | 0.442 · 0.513 | 0.415 · 0.496 |

How to read it:

- **Every calmer arm is calmer because it holds a blend of the two surfaces at an edge pixel.** Against the pixel-area
  average that is more accurate; against the frame's own jitter position it is less accurate, in the same order.
  Our defaults are the *most* accurate of all arms at edges against the per-phase reference (RELAX is 5 to 7 % behind,
  jh 15 to 19 %, cguides 30 %), and the least calm. This is Astra's Apple result on our bench.
- **jh** takes edge flicker to RELAX's level on the stills and most of the way on the strafes; away from edges flicker
  is unchanged and error is up 1 to 5 %. Same-phase edge: 0.210 -> 0.177 (Sponza), 0.200 -> 0.203 (Classroom).
- **jh costs a little without jitter.** Unjittered orbits (`data/j/jb-moving-*.md`): Cornell edge error 0.087 -> 0.114
  (edges are 2.4 % of that image), Sponza lamps 0.720 -> 0.730; edge flicker falls on both (0.067 -> 0.054,
  0.178 -> 0.147). That is history bleeding across an edge by up to a pixel under motion.
- **Centre guides remove the still-camera problem at the source** (0.389 -> 0.034): the guides never switch, so nothing
  is rejected. Under the strafe they are level with jh. With centre guides jh changes nothing on the stills and helps a
  little on the strafes. The price is the mismatch: the radiance sample belongs to a slightly different point than the
  guide says, which is the blend again (worst per-phase edge error of our arms).
- **So the bench cannot pick a winner yet.** Which reference is right depends on what the upscaler does with the
  denoised frame: if it wants the per-position sample to rebuild detail, today's defaults are right and the flicker is
  the upscaler's to remove; if it mostly needs a calm input, jh or centre guides win. That needs the score after the
  upscaler at display resolution.

Limits added here: the per-phase reference is 256 spp (its own noise is in every arm's per-phase error, equally); the
strafes have no per-phase reference; native was not run on the centre-guide captures (the harness would get jitter
offsets that do not match the guides).

### What the bench needs to score after the upscaler, and a combined denoise + upscale pass

Steps 1 to 3 and 5 are built (next section). A combined pass (step 4) is not; it stays on the not-in-this-sprint list.

1. **Display-resolution reference.** The same poses traced at 1280x720, unjittered, high spp, remodulated (beauty or
   at least diffuse x albedo). New exporter output next to the render-resolution capture, same camera path.
2. **An upscale stage as a replay step.** Input: one arm's output frames plus the capture's depth, motion, albedo and
   `camera.jitter`; remodulate, run `UpscalerCore` at ratio 2, write display-resolution frames. `bench/realtime/chain.ts`
   in the pathtracer already drives the upscaler this way live; the step is that code reading files.
3. **The same scorer at display resolution**, with the edge class dilated to display pixels, error against (1) and the
   same-phase column (period 32).
4. **A combined pass plugs in as one more arm of step 2**: it takes the noisy jittered frames and guides and writes
   display-resolution frames itself, so it is scored by (1) and (3) with no denoised intermediate. It also needs a
   cost row for the pair it replaces (denoiser + upscaler GPU ms on the same frames).
5. Native arms can join at step 2 (their render-resolution output through the same upscaler).

## Third follow-up: the score after the upscaler

Built and run. Every arm's render-resolution output is remodulated (diffuse x albedo), put through `@pmndrs/upscaler` 0.6
(temporal path, its default settings, 640x360 to 1280x720, the capture's own jitter sequence) and scored at display
resolution against a reference traced at 1280x720.

**Result by the numbers: after the upscaler the arms are close, and today's defaults have the lowest edge error on all four
captures.**

**By eye it does not hold (Dennis, first look in the viewer, 2026-11-30): REBLUR and some others look acceptable, ours mostly
reads as a fail.** So this score does not measure what the eye sees yet; treat the tables below as unverified. Likely gaps: an
rms error rewards a sharp noisy picture over a smooth one (REBLUR scores worst and looks fine), and one mean flicker number
does not separate fine grain from larger moving blotches. Posted to #51 with that caveat. Nothing is switched on.

Edge pixels, after the upscaler (error in display code values of 255, lower is better; flicker as before, relative to mean
luminance):

| arm | error: Sponza still | Classroom still | Sponza strafe | Classroom strafe | flicker: Sponza still | Classroom still | Sponza strafe | Classroom strafe |
|---|---|---|---|---|---|---|---|---|
| ours | **18.7** | **24.8** | **19.9** | **28.2** | 0.011 | 0.011 | 0.030 | 0.038 |
| jh | 19.0 | 26.1 | 21.4 | 30.5 | 0.009 | 0.010 | 0.024 | 0.034 |
| cguides | 20.1 | 27.4 | 20.9 | 29.6 | 0.007 | 0.008 | 0.027 | 0.038 |
| RELAX | 19.0 | 26.1 | 20.6 | 29.5 | 0.009 | 0.010 | 0.026 | 0.035 |
| recurrent | 21.5 | 33.0 | 22.3 | 34.1 | 0.008 | 0.008 | 0.025 | 0.033 |
| REBLUR | 24.2 | 32.4 | 24.9 | 34.8 | 0.008 | 0.008 | 0.021 | 0.026 |
| noise-free input, pixel-area | 11.5 | 16.3 | 12.7 | 18.0 | 0.007 | 0.009 | 0.031 | 0.037 |
| noise-free input, per phase | 10.5 | 13.5 | | | 0.009 | 0.011 | | |

The last two rows are controls: the capture's own references fed to the upscaler in place of a denoiser output. Full tables
(rest class, flip class, bias, same-phase): `data/j/jbu-<capture>.md`.

How to read it:

- **The upscaler removes most of the edge flicker the denoiser bench measured.** At render resolution our edge flicker was
  0.389 on the Sponza still and centre guides 0.034, a factor 11. After the upscaler it is 0.011 against 0.007, and both
  are about 1 % of the mean luminance per frame. A noise-free per-phase input flickers 0.009 to 0.011 itself: our defaults
  sit at what the upscaler does with an ideal input.
- **The upscaler does better with per-position samples.** The per-phase control beats the pixel-area control at edges on
  both stills (10.5 against 11.5, 13.5 against 16.3). That is the property our defaults keep and the calmer arms give up,
  and the arms order the same way: ours, then RELAX and jh, then centre guides.
- **The differences are small**: 2 to 8 % in edge error between ours, jh, cguides and RELAX. Away from edges ours, jh and
  cguides are level, RELAX is a little better on Sponza and a little worse on the Classroom.
- **Most of the remaining error is not about jitter.** Every denoiser arm is at 19 to 35 code values at edges where a
  noise-free input gets 10 to 18. That gap is ordinary denoiser error (blur and leftover noise), the same for all arms.
- Under the strafe the upscaler's own flicker (0.031 to 0.037 with a noise-free input) is the floor; no arm is above it
  by much, and REBLUR is below it because it blurs.

What was added:

- pathtracer `bench/pages/shootout-dref.ts`: the display-resolution reference, as two independent halves
  (`beauty_ref_a` / `_b`). Captures `pt-<scene>-<path>-jitter-dref` (stills, 1024 samples) and `...-strafe-jitter-dref-p16`
  / `-p40` (poses 16, 22, ... 58; 512 samples, 256 for the second Classroom half).
- `tools/rt-capture/src/upscale.ts` (`?mode=upscale` of the replay page): one arm through the upscaler, writes
  `outputs/<capture>/up-<arm>/frame_NNNN/lum.f32` and `beauty.png`. Needs `RT_UPSCALER_DIR` (the 0.6 package; this repo
  installs 0.5).
- `tools/rt-capture/jitter-edges-display.mjs`: the scorer. `data/j/jbu-run.sh <capture> <dref>[,<dref>]` runs both.
- **Viewer**: `node tools/rt-capture/view.mjs` then `http://127.0.0.1:5240/view.html`. Plays the scored frames of two
  arms, split or flipped, 1 : 1 or zoomed, with a blind mode. No WebGPU needed.

About the error number: a 1024-sample reference at 1280x720 still has 6 to 9 % noise per pixel, more than the arms differ
by, so a plain |out - ref| is mostly floor. The scorer multiplies the differences to the two reference halves instead; their
noise is independent and cancels. It does so on display-encoded values (exposure, clamp, sRGB: what the viewer shows),
because a linear rms is decided by the few brightest pixels and a relative one by the darkest. Flicker needs no reference.

Limits: one upscaler, default settings (sharpening 0.8), ratio 2 only; diffuse only; two scenes; the strafe error uses 8 of
the 48 frames (flicker uses all); native was not run on the centre-guide captures; the upscaler darkens by 4 to 8 %
(noise-free input: mean 0.96 of the reference), which is in every arm's error; the numbers have not been checked against
eyes yet (the viewer is there for that).

### Region flicker: where it comes from (2026-11-30)

Dennis, by eye: ours shows cell / region flicker going into the upscaler; other arms from the list render fine. The viewer
now shows each stage (`data/j/jbs-run.sh <capture>` writes them): `in-` the noisy frame, `den-` the denoiser's output as the
upscaler receives it, `sig-` the same without albedo, `up-ours-noshade` / `-nolock` / `-nosharp` / `-plain` upscaler
variants, `dbg-` the upscaler's debug pictures; and a flicker map (change since the previous frame) and a difference view.

The flicker is already in the denoiser's output, before the upscaler. `tools/rt-capture/jitter-regions.mjs` prints
frame-to-frame change per 40x40 cell, depth edges left out. Sponza still, the worst cell (detailed geometry at the far
arches), % of the reference:

| ours | no stabilizer | anti-lag off | jh | RELAX | history tests off | centre guides | recurrent | REBLUR |
|---|---|---|---|---|---|---|---|---|
| 30.5 | 40.4 | 26.7 | 24.8 | 16.1 | 15.5 | 9.2 | 7.6 | 2.6 |

Flat areas (the floor) are 0.3 to 0.4 % for every arm. So this is the same cause as the edge class (history thrown away
when the jittered guides change), showing up as whole regions where geometry is detailed, and the per-class means hid how
concentrated it is. The order matches the eye: REBLUR and recurrent calm, ours worst. Centre guides remove two thirds of it;
`jitterHistory` only a fifth. Not yet checked: the other three captures, and what is left after the upscaler per region.

### The fix candidate: `jitterGuides` (2026-11-30, opt-in, off by default)

What the region flicker turned out to be, measured after the upscaler in the worst region of the Sponza still: it is slow
(over 16 frames ours wanders 9.2 %, RELAX 5.4 %, an ideal per-phase input 2.6 %) and broad (not a few bright pixels), so
it is boiling: under-converged output that the spatial filter spreads over a region. Four things feed it, found one
setting at a time: the history test restarts those pixels every frame; anti-lag reads a jitter switch as a lighting
change; the blend floor (`temporalAlpha` 0.1) is short for a 32-frame jitter cycle; and the normal stop keeps the noise
of a normal that is one sample of several surfaces. All four off together reach 0.53 % against RELAX's 0.69 % (ours 1.30 %).

`jitterGuides` does those four things only where the guides disagree inside a pixel's 3x3 neighbourhood (a silhouette, or
geometry finer than a pixel), in the temporal pass, the stabilizer and the a-trous filter, and fades out as the image
moves faster (`jitterGuidesMotion`, default 1 pixel per frame). Pixels on one surface are untouched; with the option off
the outputs are byte-identical (checked on six captures).

| | Sponza still | Classroom still | Sponza strafe | Classroom strafe |
|---|---|---|---|---|
| edge flicker, render res: ours | 0.389 | 0.396 | 0.253 | 0.216 |
| edge flicker, render res: jitterGuides | 0.095 | 0.123 | 0.062 | 0.114 |
| edge flicker, render res: RELAX / REBLUR | 0.256 / 0.107 | 0.280 / 0.147 | 0.138 / 0.032 | 0.132 / 0.042 |
| edge error, render res: ours -> jitterGuides | 0.362 -> 0.269 | 0.433 -> 0.347 | 0.385 -> 0.379 | 0.439 -> 0.436 |
| after the upscaler, edge flicker: ours -> jitterGuides | 0.011 -> 0.007 | 0.011 -> 0.008 | 0.030 -> 0.018 | 0.038 -> 0.034 |
| after the upscaler, edge error (of 255): ours -> jitterGuides | 18.7 -> 20.1 | 24.8 -> 26.6 | 19.9 -> 24.3 | 28.2 -> 30.7 |

Worst region of the Sponza still, frame-to-frame change: at the denoiser output 34.7 % -> 11.0 %; after the upscaler
1.44 % -> 0.86 % (the other hot cells 0.5 to 0.6 %; RELAX 0.68 %, REBLUR 0.64 %).

Costs, all measured:

- **It holds a blend, so the error against the display reference goes up**: 7 % at edges on the stills, 9 to 22 % on the
  strafes (the Sponza strafe ends at REBLUR's level). Away from edges it is level.
- **Moving silhouettes bleed a little.** Unjittered Cornell orbit (0.6 to 1.3 pixels per frame): edge error 0.087 -> 0.135
  (edges are 2.4 % of that image). The fade is the dial: at 1.5 pixels it is 0.186 and the Classroom strafe flicker 0.082;
  at 0.6 pixels 0.102 and 0.153. Sponza lamps orbit (3 to 8 pixels per frame) is unchanged.
- Lighting changes arrive later on detailed geometry (anti-lag is scaled down there). Not measured yet (no switch capture
  with jitter).
- GPU time not measured.

Not judged by eye yet: `up-jg` and `den-jg` are in the viewer for all four captures.

### Flashes: single bright samples (2026-11-30)

Dennis, in the viewer (Classroom still): a whole chair face brightens for one or two frames (frames 14, 23, 31, 46), and a
wall gets "a massive bright frame" (frame 40). This is the flicker he sees most, and it is not the edge problem.

Cause, from `tools/rt-capture/jitter-spikes.mjs` (the brightest input sample near a pixel, per frame, next to each arm's
output there): one input sample hundreds of times the local mean, and nothing in our SVGF to stop it. The history takes a
tenth of it and the a-trous filter spreads that over the surface.

| output at the pixel, local mean = 1 | input spike | ours | jitterGuides | `fireflyClamp` 16 | + jitterGuides | RELAX | REBLUR |
|---|---|---|---|---|---|---|---|
| wall, frame 40 | 1441 | 22.2 | 17.4 | 0.76 | 0.84 | 1.36 | 0.58 |
| chair, frame 46 / 47 | 496 / 327 | 5.2 / 5.4 | 4.8 / 5.1 | 1.46 / 1.27 | | 1.50 / 1.61 | 1.15 / 1.16 |

New option **`fireflyClamp`** (off by default; defaults byte-identical): a pre-pass scales a sample down when its luminance
exceeds the local mean by more than k standard deviations, mean and deviation being the larger of what the history has
seen at that spot and this frame's 5x5 neighbourhood. The anti-lag gradient and the temporal pass read the clamped copy,
so a spike neither enters the history nor counts as a lighting change. The first version used k times the local mean;
that cut a third of the light where it arrives in few bright samples (grey Sponza error away from edges 0.107 -> 0.158,
lamp scene worse), so it was replaced by the spread before anything was kept.

With k = 16 (arms `ff`, and `jgff` with `jitterGuides`), render resolution, error away from edges:

| | Classroom still | Sponza still | Sponza strafe | Classroom strafe | Cornell orbit | Sponza lamps orbit |
|---|---|---|---|---|---|---|
| ours | 0.262 | 0.107 | 0.182 | 0.311 | 0.025 | 0.553 |
| ff | 0.258 | 0.112 | 0.183 | 0.306 | 0.025 | 0.535 |
| jgff | 0.255 | 0.112 | 0.196 | 0.307 | 0.025 | 0.535 |

Costs and open points, all measured:

- **Light carried by rare bright samples is dimmed.** Mean brightness against the reference: Classroom 0.957 -> 0.937,
  grey Sponza 0.987 -> 0.976, Sponza with 64 small lamps 0.906 -> 0.773 (k = 32: 0.825). A rare legitimate sample and a
  spike look the same at one pixel; k is the dial.
- **The lamp switch itself keeps its speed** (brightness follows frame for frame), but the lamp scene's dimming shows as
  error there (0.176 -> 0.286 away from edges).
- **`jitterGuides` slows a lighting change at edges, as predicted**: lamp switch, edge error 0.399 -> 1.454 with `jgff`.
- **After the upscaler the grey Sponza gets worse with the clamp**: flicker away from edges 0.004 -> 0.008, error 9.6 ->
  11.0 (still), 10.7 -> 11.6 (strafe). The Classroom is level or better (21.8 -> 21.5). Not understood yet; at render
  resolution the same outputs are level.
- GPU time not measured (one more pass, 33 texture loads per pixel per clamped signal).

In the viewer: `up-ff`, `up-jgff`, `den-ff`, `den-jgff` for all four captures. Not judged by eye yet.

### Smaller flashes: the anti-lag reads a bright sample as a light change (2026-12-01)

Dennis, by eye, on `up-jgff`: better, still flashing at the same two Classroom spots. The large spikes are gone there
(after the upscaler the 49 px window mean is flat over frames 40 and 46). What is left is smaller: samples 50 to 100
times the window mean arrive at that wall on almost every frame (well under the 16 sigma clamp, the tail is that
heavy), the 'auto' anti-lag reads one as a lighting change, drops the history around it, and a patch of a few pixels
brightens by 15 to 60 % for a frame or two. With `antiLag: 'off'` those steps are gone.

`antiLagNoiseFloor: 8` (default 2 for diffuse) removes them. Arm `jgfn` = `fireflyClamp: 16`, `jitterGuides`,
`antiLagNoiseFloor: 8`. Largest frame-to-frame step of an 8x8 px cell mean in a 128 px region around each spot, after
the upscaler, mean over frames 16 to 59:

| arm | chair | wall |
|---|---|---|
| ours | 84 % | 100 % |
| def (clamp + floor 8, no jitterGuides; added 2026-12-05) | 4.6 % | 8.1 % |
| jgff | 3.5 % | 5.5 % |
| jgfn | 2.2 % | 2.8 % |
| RELAX | 5.2 % | 7.5 % |
| REBLUR | 2.3 % | 3.0 % |

Wall, frame 49 (the worst left in `jgff`): 33 % to 3 %. By eye (Dennis, 2026-12-01): looks good.

- Rest of the bench, `jgff` to `jgfn`: render-res flicker away from edges 0.013 to 0.010 (Classroom still), 0.011 to
  0.008 (grey Sponza still), 0.018 to 0.014 and 0.013 to 0.010 (strafes); error level everywhere (data/j tables).
- A real light switch is not slower: `pt-sponza-lamps-switch` error away from edges 0.176 at floor 2, 0.164 at 4,
  0.162 at 8 (with the clamp 0.286, 0.272, 0.269). A switch is many sigma. Not measured: a slow or small light change
  (a dimmer, a moving light), which a floor of 8 will follow later than a floor of 2.
- Tried and dropped: ignoring each 3x3 stratum's brightest sample when it reads brighter than the history. Worse (wall
  frame 49 1.00 to 1.20 at the pixel): the dark strata are then no longer balanced by the bright ones and the filtered
  gradient reads a darkening. `antiLagRobust` at its phase-3 values: no change here; persistence 1 with temporal noise
  1 and floor 4 matches floor 8 on the flashes but more than doubles the lamp-switch error (0.461).
- Still open: with the clamp the grey Sponza reads worse after the upscaler (flicker away from edges 0.004 to 0.007);
  the noise floor does not change that.

### What stands between the three options and the defaults (2026-12-01)

Dennis asked for the four open items to be measured. `fireflyClamp: 16`, `antiLagNoiseFloor: 8`, `jitterGuides`.

**1. GPU cost** (test bed `mode=bench&preset=full&path=orbit&n=200`, diffuse only, 1920x1080, RTX 3060 Laptop, median
of the frame time, 4 interleaved rounds, first round dropped as warm-up):

| configuration | ms | vs default |
|---|---|---|
| default (`svgf-auto`) | 3.44 | |
| + `fireflyClamp` | 3.76 | +0.31 (the despike pass reads 0.30) |
| + `jitterGuides` | 5.95 | +2.50 |
| all three | 6.21 | +2.76 |

`antiLagNoiseFloor` is a constant: no cost. `jitterGuides` recomputes the 3x3 guide spread in the temporal pass, in
each of the five a-trous passes and in the stabilizer; computed once into a texture it should cost a fraction of this
(not built). Not measured on the M5 or on mobile.

Built the same day (`guideSpreadPass`, one r32float texture, +4 B / px): the spread is computed once and the seven
passes load it. Output byte-identical to the build before, with the options on (`jgfn`) and at the defaults (Classroom
still and grey Sponza strafe, frames 5, 30, 60). Same bench, rounds 2 to 4, per-pass medians: the new pass 0.40 ms,
the seven readers +0.09 together, so `jitterGuides` costs about +0.5 ms (was +2.50) and all three about +0.8 ms (was
+2.76); frame medians this run: default 3.25 to 3.73, `jitterGuides` 3.65 to 4.24, all three 4.04 to 4.18 (a warm
laptop, noisier than the first run).

**2. A slow light change** (test bed `lc-fade`: the light ramps to x2.3 over 16 frames and back, fixed camera, 960x540,
256-spp reference; scorer data/t3-score.mjs; capture in C:/dev/sprint-work/lc):

| arm | PSNR during the ramp up / down | lag, frames | frames to within 10 % after the ramp, up / down |
|---|---|---|---|
| default | 37.81 / 37.29 | 3.18 / 3.41 | 4 / 6 |
| floor 4 | 37.38 / 36.81 | 3.41 / 3.51 | 5 / 8 |
| floor 8 | 36.67 / 36.07 | 3.79 / 3.79 | 7 / 11 |
| clamp | 37.81 / 37.30 | 3.18 / 3.40 | 4 / 6 |
| clamp + floor 8 | 36.67 / 36.08 | 3.86 / 3.79 | 7 / 11 |
| `jitterGuides` | 36.04 / 35.66 | 3.75 / 3.22 | 11 / 18 |
| `jitterGuides`, `jitterGuidesAlpha: 1` | 37.27 / 36.42 | 3.40 / 3.54 | 5 / 9 |
| all three | 35.36 / 35.01 | 4.30 / 3.60 | 15 / 21 |

Floor 8 follows a slow change about half a frame later (-1.1 dB during the ramp); the clamp costs nothing here.
`jitterGuides` is the expensive one, and not only during the change: with the light held it stays 3.1 dB under the
default (38.15 against 41.23), from its longer history at edges (`jitterGuidesAlpha` 0.3; at 1 the loss is 0.5 dB).
This capture has no jitter, so it shows the cost without the benefit.

**3. Edge lag on a switch** with all three on was measured before (lamp switch, edge error 0.40 to 1.45); the floor
does not change it.

**4. Grey Sponza after the upscaler with the clamp**: not the denoiser. The bench ran the upscaler with its
`autoExposure` on (its default). In a flat floor cell the upscaler's input is the same with and without the clamp
(mean 0.1663 / 0.1661, same frame-to-frame step), but its output is 4 % brighter and steps 0.6 % per frame instead of
0.1 % once the fireflies are gone. With `autoExposure=false` (arms `up-ae0-*`, grey Sponza still):

| arm | flicker away from edges, as benched | auto-exposure off | flicker at edges, as benched | off |
|---|---|---|---|---|
| ours | 0.004 | 0.003 | 0.011 | 0.010 |
| clamp | 0.008 | 0.003 | 0.013 | 0.010 |
| all three | 0.007 | 0.002 | 0.009 | 0.006 |
| RELAX | 0.004 | 0.002 | 0.009 | 0.008 |
| REBLUR | 0.004 | 0.002 | 0.008 | 0.007 |

So every after-upscaler flicker number above carries the upscaler's auto-exposure, and it favoured the arm with
fireflies. Why the auto-exposure is steadier with fireflies in the picture is not looked into (upscaler side). The
clamp's error stays higher on this scene with it off (11.0 against 9.6 code values away from edges): that is its
brightness loss. All four captures with auto-exposure off: next section.

### After the upscaler with its auto-exposure off, and the new default as an arm (2026-12-02)

All four jitter captures again through the upscaler with `autoExposure=false` (`JBU_AE0=1 data/j/jbu-run.sh`, outputs
`up-ae0-<arm>`, tables `data/j/jbu-ae0-<capture>.md`), plus a new arm `def`: the defaults since 2026-12-01 (clamp 16,
floor 8). `ours` is the old default, `jgfn` is `def` + `jitterGuides`. Everything else as in the third follow-up.

Flicker, auto-exposure off (as benched with it on in brackets where it differs by 0.002 or more):

| arm | away from edges: Sponza still | Classroom still | Sponza strafe | Classroom strafe | edges: Sponza still | Classroom still | Sponza strafe | Classroom strafe |
|---|---|---|---|---|---|---|---|---|
| ours (old default) | 0.003 | 0.003 | 0.006 (0.008) | 0.011 | 0.010 | 0.011 | 0.029 | 0.037 |
| def | 0.002 (0.008) | 0.003 | 0.005 (0.010) | 0.008 | 0.010 (0.013) | 0.010 | 0.029 (0.033) | 0.034 (0.036) |
| jgfn | 0.002 (0.007) | 0.002 | 0.004 (0.009) | 0.008 | 0.006 (0.009) | 0.008 | 0.016 (0.020) | 0.030 (0.032) |
| RELAX | 0.002 (0.004) | 0.002 | 0.004 (0.007) | 0.007 | 0.008 | 0.009 | 0.025 | 0.034 |
| REBLUR | 0.002 (0.004) | 0.002 | 0.004 (0.006) | 0.005 | 0.007 | 0.008 | 0.019 (0.021) | 0.025 |

Error in display code values, auto-exposure off:

| arm | away from edges: Sponza still | Classroom still | Sponza strafe | Classroom strafe | edges: Sponza still | Classroom still | Sponza strafe | Classroom strafe |
|---|---|---|---|---|---|---|---|---|
| ours (old default) | 9.6 | 21.8 | 10.7 | 23.8 | 18.0 | 24.3 | 19.6 | 28.0 |
| def | 10.4 | 21.4 | 10.9 | 23.4 | 18.7 | 24.3 | 19.9 | 28.0 |
| jgfn | 10.5 | 21.1 | 11.8 | 23.6 | 20.6 | 26.5 | 24.6 | 31.1 |
| RELAX | 8.9 | 24.4 | 10.0 | 24.8 | 19.1 | 26.0 | 20.8 | 29.4 |
| REBLUR | 11.5 | 30.4 | 12.3 | 30.0 | 23.6 | 32.2 | 24.5 | 34.7 |

- **The auto-exposure effect is a Sponza effect.** On both Sponza captures every clamped arm flickered two to four
  times more away from edges with auto-exposure on; on the Classroom the two settings agree to 0.002. The third
  follow-up's flicker columns for Sponza are therefore not a denoiser comparison.
- **With it off, the new default flickers no more than the old one anywhere**, and less away from edges on three of the four (level on the
  Classroom still). Its edge error is level on the Classroom and 0.3 to 0.7 code values higher on Sponza;
  away from edges it is 0.2 to 0.8 higher on Sponza (the clamp's brightness loss) and 0.4 lower on the Classroom.
- **`jitterGuides` still trades edge error for edge flicker**: edge flicker down by 12 to 45 %, edge error up by 2 to
  5 code values. Unchanged by the auto-exposure setting.
- The error columns barely move with the setting (1.1 at most, at edges on the Sponza still).

At render resolution `def` against the old default (`data/j/jb-<capture>.md`): flicker away from edges 0.013 / 0.011 /
0.014 / 0.018 against 0.018 / 0.019 / 0.019 / 0.026 (Sponza still, Classroom still, Sponza strafe, Classroom strafe),
edge flicker 5 to 13 % lower, error level or lower on all four.

Limits: the strafe error columns rest on 8 reference frames per capture. Other upscaler settings are at their
defaults. Not looked at by eye. The viewer has `up-def`, `up-ae0-<arm>`, `den-def` and `sig-def` for all four captures.


### A score for flashes: the cell step (2026-12-05, issue #57)

The mean scores above never showed the flashes; a per-cell step measured by hand did. It is now a column in both scorers,
over the whole frame: cut the frame into cells (8x8 display pixels after the upscaler, 4x4 render pixels before), and per
frame and cell take the relative step of the cell mean against the previous frame (denominator at least 5 % of the
reference's mean luminance). `mean` is a frame's largest cell step averaged over frames, `worst` the largest of the clip,
`> 10 %` the share of all cell-frames that step by more than 10 %. At render resolution only cells without an edge or
surface-flipping pixel count (with them, every arm steps by hundreds of percent each frame: that is the jitter, not a flash).

After the upscaler, auto-exposure off, stills (`data/j/jbu-ae0-<capture>.md`):

| arm | Sponza: mean | worst | > 10 % | Classroom: mean | worst | > 10 % |
|---|---|---|---|---|---|---|
| ours (old default) | 73.8 % | 330 % | 0.172 % | 155.7 % | 1784 % | 0.425 % |
| def | 25.5 % | 125 % | 0.098 % | 37.6 % | 108 % | 0.162 % |
| jgfn | 23.8 % | 72 % | 0.076 % | 34.4 % | 90 % | 0.130 % |
| RELAX | 10.3 % | 28 % | 0.005 % | 32.4 % | 48 % | 0.126 % |
| REBLUR | 4.4 % | 11 % | 0.000 % | 31.9 % | 47 % | 0.112 % |
| noise-free input, pixel-area | 3.3 % | 7 % | 0.000 % | 23.3 % | 36 % | 0.058 % |

At render resolution, stills (`data/j/jb-<capture>.md`):

| arm | Sponza: mean | worst | > 10 % | Classroom: mean | worst | > 10 % |
|---|---|---|---|---|---|---|
| ours (old default) | 103.3 % | 408 % | 2.85 % | 175.5 % | 1389 % | 2.08 % |
| def | 58.2 % | 108 % | 1.35 % | 25.1 % | 52 % | 0.16 % |
| jgfn | 39.9 % | 88 % | 0.54 % | 30.7 % | 67 % | 0.24 % |
| RELAX | 34.3 % | 60 % | 1.08 % | 25.7 % | 74 % | 0.30 % |
| REBLUR | 30.1 % | 65 % | 0.33 % | 3.8 % | 8 % | 0.00 % |

- It orders the arms the way the eye did: the old default far out, the new default near RELAX on the Classroom, REBLUR
  calmest.
- **Sponza still shows a gap the Classroom spots did not**: after the upscaler the new default's worst cell steps 125 %
  against RELAX's 28 %, and 0.098 % of its cell-frames step by more than 10 % against 0.005 %. Not looked at by eye;
  where those cells are is not located yet.
- **Under the strafe the column is not usable as it is.** After the upscaler a noise-free input scores as high as the
  denoisers (Classroom strafe: 169 % mean, 1.3 % of cells), so it measures the motion (disocclusion and the resampled
  previous frame), not flashes. At render resolution the per-pose reference is its own noise there. The strafe numbers
  are in the tables but should not be read.
- `worst` is one cell in one frame and noisy; `> 10 %` is the steadier of the three.

**Located, and a `settled` column (2026-12-05).** The Sponza gap is mostly settling, not recurring flashes. Counting
cell-frames over 10 % per frame after the upscaler (auto-exposure off), the new default starts at 70-odd per frame at
frame 16 and falls to a handful by about frame 39; the old default stays at 10 to 60 per frame throughout. Over frames 16
to 63 that is 684 events against RELAX's 41; over frames 40 to 63 it is 62 against 9 (REBLUR 3, jgfn 51), and 26 of the 62
are in cells darker than 10 % of the mean. The Classroom has no such effect (steady 20 to 30 per frame for the new default,
RELAX and REBLUR alike). So both scorers now also print `settled`: the `> 10 %` share over frames >= `--settle` (default
40) only.

`> 10 %` over all scored frames, then `settled`, after the upscaler, auto-exposure off, stills:

| arm | Sponza: > 10 % | settled | Classroom: > 10 % | settled |
|---|---|---|---|---|
| ours (old default) | 0.172 % | 0.148 % | 0.425 % | 0.404 % |
| def | 0.098 % | 0.016 % | 0.162 % | 0.153 % |
| jgfn | 0.076 % | 0.015 % | 0.130 % | 0.125 % |
| RELAX | 0.005 % | 0.002 % | 0.126 % | 0.123 % |
| REBLUR | 0.000 % | 0.000 % | 0.112 % | 0.111 % |

- Settled, the new default is at a tenth of the old one on Sponza, and still about eight times RELAX. The largest late
  steps (display pixels): 592,208 at frame 54 (55 %, jgfn steps there too), 592,24 at frame 63 (40 %), 560,440 at frame 51
  (27 %, four events). Not looked at by eye.
- Why the new default is still settling at frame 16 on Sponza when the old one is not: see "Why the new default" below.
- At render resolution `settled` barely differs from `> 10 %` for any arm (Sponza def 1.35 % against 1.17 %), so the
  settling shows after the upscaler only.

**Moving cameras: cells inside one surface (2026-12-07).** Under the strafe the steps of a noise-free input were on
edges and disocclusions: there a cell's mean changes because the picture moves, and the resampled previous frame does
not line up. So the cell step now counts only cells that lie inside one surface: every pixel scored and off an edge
(still: and never flipping), and on a moving capture every history tap in the frame, on the same surface and off an
edge of the previous frame. About half the cells are left (6500 to 8200 of 14 300 per frame). The tables above are the
old count over all cells; the data files are regenerated with the new one and keep the old as `cellAll` in the JSON.
No GPU runs: the saved outputs were scored again.

`> 10 %` after the upscaler, auto-exposure off (`data/j/jbu-ae0-<capture>.md`):

| arm | Classroom strafe: before | now | Sponza strafe: before | now | Classroom still: now | Sponza still: now (settled) |
|---|---|---|---|---|---|---|
| ours (old default) | 2.776 % | 0.839 % | 1.159 % | 0.628 % | 0.323 % | 0.191 % (0.162 %) |
| def | 1.842 % | 0.234 % | 0.533 % | 0.132 % | 0.001 % | 0.109 % (0.014 %) |
| jgfn | 1.679 % | 0.267 % | 0.375 % | 0.140 % | 0.004 % | 0.103 % (0.022 %) |
| RELAX | 1.489 % | 0.172 % | 0.394 % | 0.020 % | 0.005 % | 0.002 % (0.000 %) |
| REBLUR | 1.113 % | 0.125 % | 0.228 % | 0.000 % | 0.002 % | 0.000 % (0.000 %) |
| noise-free input (`area-ref`) | 1.342 % | 0.088 % | 0.475 % | 0.010 % | 0.000 % | 0.000 % (0.000 %) |

- Under the strafe the noise-free input is now the lowest or next to it, and the arms order as on the stills: old
  default far out, the new default next, then RELAX, then REBLUR. Before, the noise-free input sat in the middle.
- **The floor is not zero on the Classroom strafe** (0.088 %): the new default is 2.7 times it, RELAX 2 times, REBLUR
  1.4 times. So on that capture RELAX and REBLUR are not told apart from the floor; the old and the new default are.
  On the Sponza strafe the floor is 0.010 % and REBLUR is under it (the noise-free input is one sample set per pose
  and has some noise of its own). Where they are: see "The floor on the Classroom strafe" below.
- On the stills the order is unchanged. The Classroom still's 0.11 to 0.16 % that every arm shared was edge cells: it
  is gone, and only the old default is left there. The Sponza settling gap of the new default is unchanged.
- At render resolution (`data/j/jb-<capture>.md`) the same rule on the strafes gives: old default 2.22 % / 1.98 %
  (Classroom / Sponza), new default 0.44 % / 0.61 %, RELAX 0.37 % / 0.59 %, REBLUR 0.02 % / 0.00 %. **There is no floor
  to read these against**: the per-pose reference there is noise (25 % and 32 % of its cells step), so the strafe is
  to be read after the upscaler. The still tables at render resolution do not change.
- `worst` and `mean` are still one cell per frame and noisy; `> 10 %` is the column to read.

**Why the new default is still settling at frame 16 on Sponza (2026-12-16).** The spike clamp holds back light in dark
places at the start. It is a slow brightening, not flashes. Saved outputs only, no GPU runs (`data/c57/`).

- From frame 16 on, 426 of the new default's 427 steps over 10 % go up. 353 of them are in cells darker than a tenth
  of the mean. The old default's steps go both ways (476 up, 273 down).
- Mean luminance of the diffuse output in the 358 cells that step (reference 0.041):

| arm | frame 0 | 8 | 16 | 24 | 40 | 63 |
|---|---|---|---|---|---|---|
| old default (no clamp) | 0.035 | 0.032 | 0.034 | 0.037 | 0.036 | 0.036 |
| clamp only (`ff`) | 0.015 | 0.017 | 0.022 | 0.028 | 0.029 | 0.030 |
| new default (clamp + noise floor 8) | 0.015 | 0.018 | 0.023 | 0.030 | 0.034 | 0.035 |

- The clamp's limit comes from the 5x5 around the pixel and from the history. Where light arrives in rare bright
  samples, the 24 neighbours are often all dark, so the limit is near zero and the sample is cut, by up to 64 times.
  The history then learns from the cut samples, so the limit only creeps up.
- A CPU copy of the clamp on the same input (simple running mean as history) keeps 43 % of the light in those cells in
  frames 0 and 1, 72 % in frames 8 to 15 and 89 % after frame 24. The whole frame keeps 93 %, then 99 to 100 %.
- Same copy, with a wider neighbourhood for the first 16 frames: 9x9 keeps 78 % at the start, 17x17 keeps 97 %. Cutting
  by at most 8 times instead of 64 does little (49 %). Built and measured: next section.
- The plain SVGF row of the scorecard shows the same loss: on the Sponza orbit its FLIP went from 0.175 to
  0.184 and it is darker over the first 19 frames since the clamp became a default (its pinned options do not pin the clamp).

**`fireflyClampWide`: a wider second look (2026-12-16, opt-in, default 0 = off).** A sample over the limit is also compared
with the pixels up to this far away before it is cut. By default only where the history is shorter than 16 frames
(`fireflyClampWideAge`; 0 = at any age). `svgf-auto`, diffuse, after the upscaler, auto-exposure off, share of cell-frames
that step over 10 % (`data/c57/`, `run-wide.sh`):

| arm | Sponza still: from frame 2 | from 16 | Classroom still: from 2 | from 16 (worst step) | Sponza strafe: from 2 | from 16 |
|---|---|---|---|---|---|---|
| clamp off | 0.542 % | 0.014 % | 0.376 % | 0.032 % (167 %) | 0.554 % | 0.048 % |
| **today's default** | 1.159 % | 0.109 % | 0.264 % | 0.001 % (19 %) | 1.485 % | 0.132 % |
| wide 4 | 0.615 % | 0.024 % | 0.236 % | 0.002 % (25 %) | 0.691 % | 0.048 % |
| **wide 8** | 0.541 % | 0.013 % | 0.228 % | 0.002 % (36 %) | 0.558 % | 0.040 % |
| wide 8, any age | 0.544 % | 0.017 % | 0.230 % | 0.006 % (37 %) | 0.563 % | 0.046 % |
| RELAX | 0.442 % | 0.002 % | 0.266 % | 0.005 % (43 %) | 0.595 % | 0.020 % |

- 8 removes the settling gap and keeps the clamp's work on the Classroom, the capture with the flashes. The worst single
  step there is larger than today (36 % against 19 %) and below RELAX (43 %).
- The places that started dark start right: 0.032 at frame 0 against 0.015 today and 0.035 without the clamp. Error away
  from edges on the Sponza still, from frame 2: 9.9 against 11.6 code values.
- Late steps on the Sponza still (settled, from frame 40) are 0.012 % against 0.014 %; with any age 0.002 %.
- Cost: not measurable here. Two rounds at 640x360 where the clocks agree: 8.737 and 8.732 ms against 8.733 and 8.722 ms.
- Golden scenes, diffuse, package defaults (`data/c57/wide-golden.md`): the clamp costs the Sponza orbit FLIP 0.1816 against
  0.1696 without it, and wide 8 gives 0.1695 (darker by 2.2 of 255 levels today, +0.3 with it). The pan with the light
  switch (0.1619 / 0.1617, same lag) and the turntable (0.0335 both) do not change. Error boil is the same everywhere.
- Not done: a look by eye, other resolutions. Payload 'sh' ignores the option.

**The floor on the Classroom strafe (2026-12-16).** The noise-free input's 273 remaining steps sit mostly in one
band along the top of the picture (y 160 to 240, display pixels), and 194 of them go down. The brightness changes inside those cells
twice as much as in a typical cell (0.22 against 0.11), so they look like shading detail moving through the cell,
not flashes. 160 of the 273 are also steps of the new default. Where they are is known; the cause is a reading, not a test.

### Spike clamp on specular, SH and occlusion (2026-12-07, issue #54)

`fireflyClamp` was on for diffuse radiance only and unmeasured elsewhere. Measured now, `svgf-auto` with
`fireflyClamp` 0 / 8 / 16 / 32 on one signal; tables in `data/c54/`. "Light kept" is sum of output luminance over sum
of reference luminance, scored pixels, frames 16 on (`tools/rt-capture/energy.mjs`).

**Specular: it dims. Stays off.**

| capture | light kept: clamp 0 | 8 | 16 | 32 | flicker (rest): clamp 0 | 16 |
|---|---|---|---|---|---|---|
| pt-sponza-glossy-still | 0.892 | 0.540 | 0.588 | 0.633 | 0.116 | 0.089 |
| pt-sponza-glossy-orbit | 0.895 | 0.387 | 0.427 | 0.469 | 0.274 | 0.201 |
| pt-classroom-still-jitter | 0.961 | 0.479 | 0.557 | 0.617 | 0.647 | 0.463 |
| pt-classroom-strafe-jitter | 1.017 | 0.537 | 0.607 | 0.668 | 0.887 | 0.586 |

- The clamp takes a quarter to a third off the flicker and 35 to 50 % of the light. The error against the reference
  goes up on the glossy still (0.264 to 0.438 at 16).
- A looser limit does not help: on the glossy still 64 keeps 0.656 and 128 keeps 0.669. The limit is the mean plus k
  deviations of the 5x5 neighbourhood. Specular light at 1 spp arrives in few samples, so the neighbourhood is often all
  zero, the limit is zero whatever k is, and the sample is cut to 1 / 64 of itself. A clamp for specular needs another
  limit (not built).
- **Another limit (2026-12-16): `fireflyClampWide` at any age, clamp 16. Better, not good enough; specular stays off.**
  Light kept / flicker (rest) / error (rest), tables in `data/c54/wide-*`:

  | capture | clamp off | 16 | 16, wide 8 | 16, wide 16 |
  |---|---|---|---|---|
  | pt-sponza-glossy-still | 0.892 / 0.116 / 0.264 | 0.588 / 0.089 / 0.438 | 0.821 / 0.103 / 0.281 | 0.849 / 0.103 / 0.267 |
  | pt-sponza-glossy-orbit | 0.895 / 0.274 / 0.781 | 0.427 / 0.201 / 0.742 | 0.781 / 0.249 / 0.735 | 0.825 / 0.250 / 0.748 |
  | pt-classroom-still-jitter | 0.961 / 0.647 / 0.714 | 0.557 / 0.463 / 0.629 | 0.710 / 0.504 / 0.637 | 0.718 / 0.516 / 0.642 |

  It gives most of the light back on the glossy scene, for about 10 % less flicker than no clamp. The Classroom still
  loses a quarter of its light.
- The cell step does not read on specular: the reference itself has 33.5 % of its cells over 10 % on the orbit, and half
  the pixels have no specular light at all, so the relative step is large on nothing. Flicker and energy are the columns here.
- Without the clamp the default already loses about 10 % on the glossy scene (0.89). Not looked into.
- Cost at 960x540 on this machine: 14.5 to 15.6 ms for the replay with the clamp on (+1 ms).

**SH payload: the clamp now exists; off by default, gain not measured.** With payload 'sh' the option used to throw.
The new pass (`despikePassSh`) uses the same limit on the luminance of the payload at the filter's direction and scales
all six coefficients. `svgf-sh-auto` on the diffuse signal of the two captures that carry SH input:

| capture | light kept: clamp 0 | 8 | 16 | 32 | flicker (rest), every arm | cells > 10 %, every arm |
|---|---|---|---|---|---|---|
| v1-bumpy | 0.976 | 0.964 | 0.972 | 0.975 | 0.006 | 0.004 % |
| v1-bounce (frames 8 on) | 0.976 | 0.953 | 0.966 | 0.973 | 0.006 to 0.007 | 0.000 to 0.001 % |

- It costs 0.4 to 1 % of the light at 16 and changes nothing else. These two captures have no spikes (their output
  does not flash without the clamp), so they show that it does no harm, not that it helps.
- **Not measured: the gain.** The path-traced captures have no ray direction buffer (`diffuse_dir`), so the SH path
  cannot replay them. The default stays off until one does.
- The replay is not slower with it (23.5 ms against 25.9 ms at 960x540): a radiance + direction input is encoded once
  in the clamp pass instead of once in each of the two passes that read it.

**Occlusion: not needed.** The input is bounded (0 to 1), so one sample moves a pixel by at most its blend weight.
`occlusion-svgf-auto` on the AO of `golden-G3-hold`, clamp 0 against 16: error 0.0093 both, light kept 0.997 both,
worst 4x4 cell step 0.032 of the range both. One capture, AO only; SO not run.

### `jitterGuides`: what a default needs (2026-12-07, issue #58)

Three things stood between `jitterGuides` and a default: it cost quality on input without jitter, a light switch
arrived late at edges, and the edge error after the upscaler. Two are built and measured, the third is measured.
Arms are `svgf-auto` at today's defaults (`def`) plus the option; tables in `data/c58/`.

**1. `jitterGuides: 'auto'` (new).** On in a frame whose `camera.jitter`, or the one before it, is not zero. On other
frames the guide spread pass does not run and the readers get zeros. Checked byte for byte: on the jittered captures
'auto' equals `true`; on `pt-sponza-lamps-switch`, `lc540-fade` and the synthetic replay check (all without jitter) it
equals `false`. So the 3.1 dB it cost on the unjittered fade is gone, and so is the +0.5 ms there.

**2. `jitterGuidesAntiLag` (new, default 2).** Where the guides disagree the anti-lag was scaled to zero, so a light
change arrived late. Now it is scaled down only as far as the smallest anti-lag response on a ring of 8 gradient cells,
that many cells (3 pixels each) away. A light change raises the response over an area; a jitter switch only next to the
silhouette. `pt-sponza-lamps-switch` (no jitter, option forced on), error against the reference, frames 16 on:

| arm | error at edges | away from edges |
|---|---|---|
| def (option off) | 0.435 | 0.269 |
| jitterGuides, ring off | 1.457 | 0.450 |
| ring 2 | 0.447 | 0.270 |
| ring 4 | 0.451 | 0.271 |
| ring 8 | 0.454 | 0.271 |

On the four jitter captures the ring changes no score in the third digit (edge flicker 0.118 / 0.093 / 0.098 / 0.059
with and without it), so it does not bring the edge flicker back. A slow fade does not trip it (next table).
A light change under jitter was measured later: "A light switch under jitter" below.

**3. `jitterGuidesAlpha` between 0.3 and 1.** Render resolution, edge flicker (def / 0.3 / 0.5 / 0.7 / 1):

| capture | def | 0.3 | 0.5 | 0.7 | 1 | edge error: def | 0.3 | 1 |
|---|---|---|---|---|---|---|---|---|
| Classroom still | 0.362 | 0.118 | 0.123 | 0.128 | 0.136 | 0.415 | 0.342 | 0.331 |
| Sponza still | 0.369 | 0.093 | 0.098 | 0.104 | 0.112 | 0.348 | 0.269 | 0.259 |
| Classroom strafe | 0.187 | 0.098 | 0.099 | 0.102 | 0.106 | 0.427 | 0.440 | 0.423 |
| Sponza strafe | 0.235 | 0.059 | 0.064 | 0.069 | 0.078 | 0.375 | 0.383 | 0.349 |

After the upscaler (auto-exposure off), edges:

| capture | flicker: def | 0.3 | 1 | error of 255: def | 0.3 | 0.5 | 1 |
|---|---|---|---|---|---|---|---|
| Classroom still | 0.010 | 0.008 | 0.008 | 24.3 | 26.5 | 26.4 | 26.1 |
| Sponza still | 0.010 | 0.006 | 0.007 | 18.7 | 20.6 | 20.5 | 20.2 |
| Classroom strafe | 0.034 | 0.030 | 0.031 | 28.0 | 31.1 | 30.9 | 30.4 |
| Sponza strafe | 0.029 | 0.016 | 0.018 | 19.9 | 24.6 | 24.4 | 23.6 |

Slow fade (`lc540-fade`, no jitter, option forced on), PSNR in dB:

| arm | during the ramp up | light held | frames to within 10 %, up / down |
|---|---|---|---|
| def (option off) | 36.67 | 40.59 | 7 / 11 |
| 0.3, ring off | 35.36 | 37.85 | 15 / 21 |
| 0.3, ring 2 | 35.74 | 38.53 | 11 / 19 |
| 0.5, ring 2 | 35.99 | 39.24 | 10 / 17 |
| 1, ring 2 | 36.47 | 40.31 | 8 / 12 |

- **The factor is not the lever for the edge error after the upscaler.** From 0.3 to 1 it takes 0.4 to 1.0 code values
  off; the option still costs 1.5 to 3.7 against `def` at 1 (1.9 to 4.7 at 0.3). The rest comes from keeping the history
  untested and from the lower normal exponent, which are what remove the flicker.
- **The factor is the lever for a slow light change.** At 1 the fade is within 0.3 dB of `def` and settles one frame
  later; at 0.3 it is 2 dB under and takes 4 to 8 frames longer. Read with care: this capture has no jitter, so part of
  the held loss is the blend across a silhouette that a jittered reference would also show.
- **What 1 gives up:** 8 to 32 % more edge flicker at render resolution than 0.3 (still 30 to 57 % of `def`),
  0 to 0.002 after the upscaler; the worst cell step on the Sponza still goes from 88 % to 156 % at render
  resolution and from 71.5 % to 65.0 % after the upscaler.
- The default stays 0.3 (the value Dennis looked at on 2026-12-01). 1 is the better number where lights change slowly.

**Not changed here: the default of `jitterGuides` (false; changed on 2026-12-17, last section).** With 'auto' and the ring, what a default of 'auto' would cost
is: on jittered input, 2 to 5 code values of edge error after the upscaler for 12 to 45 % less edge flicker, and about
+0.5 ms at 1080p (not measured again here; on these replays at 640x360 the whole denoiser went from 8.7 to 9.0 ms to
9.3 to 9.7 ms). On input without jitter: nothing. Cell steps over 10 % at render resolution, def to jitterGuides: 0.160 to
0.238 % (Classroom still), 1.351 to 0.541 % (Sponza still), 0.442 to 0.402 % and 0.607 to 0.453 % (strafes); after the
upscaler 0.001 to 0.004 %, 0.109 to 0.103 %, 0.234 to 0.267 %, 0.132 to 0.140 %.

Limits: diffuse signal only; specular with reflection reprojection or the hit test does not use the option at all (its
temporal code path has no guide spread). One run per arm. Not looked at by eye.

### A light switch under jitter (2026-12-16, issue #69)

The missing capture: `pt-sponza-lamps-switch-jitter`, 64 frames at 640x360, upscaler jitter, the 64 lamps go off at
frame 24, 2048-sample references. The same frames with the dark part first give the other direction
(`data/c69/reorder.cjs`: 40 dark frames, then 24 lit). Scorer: `tools/rt-capture/jitter-switch.mjs`, error as shown on
screen, in code values of 255. Full tables in `data/c69/`.

Lamps off, error at edges:

| arm | at the switch | +1 | +4 | +16 | settled |
|---|---|---|---|---|---|
| def (option off) | 8.9 | 4.8 | 3.9 | 3.0 | 2.9 |
| `jitterGuides: 'auto'` | 11.4 | 6.1 | 4.0 | 2.8 | 2.4 |
| 'auto', ring 4 | 12.9 | 7.1 | 4.7 | 3.2 | 2.6 |
| 'auto', ring off | 73.7 | 69.2 | 60.4 | 46.3 | 33.2 |

Lamps on, error at edges:

| arm | at the switch | +4 | +8 | +16 | settled |
|---|---|---|---|---|---|
| def (option off) | 86.5 | 62.7 | 51.6 | 39.0 | 36.8 |
| `jitterGuides: 'auto'` | 92.6 | 71.2 | 60.0 | 46.3 | 42.7 |
| 'auto', `jitterGuidesAlpha` 1 | 89.3 | 63.0 | 50.0 | 36.0 | 33.0 |

- **`jitterGuidesAntiLag` 2 works under jitter.** Off, the old light stays at edges for the rest of the clip. With it the
  switch to dark is level with the option off after 4 frames and better once settled.
- **Switching on, 'auto' is slower at edges:** 6 to 9 code values behind the option off. `jitterGuidesAlpha` 1 takes that
  back from frame 8 on, as it did on the slow fade.

**The larger finding is the spike clamp, not the jitter.** When the lamps come on, the default stays dark for a long time.
Mean of the diffuse signal (reference 0.501 with jitter, 0.502 without):

| arm | jitter: +0 | +8 | +23 | no jitter: +0 | +8 | +23 |
|---|---|---|---|---|---|---|
| def (clamp 16) | 0.098 | 0.254 | 0.371 | 0.104 | 0.255 | 0.373 |
| `fireflyClampWide` 8 | 0.098 | 0.284 | 0.383 | 0.104 | 0.286 | 0.385 |
| `fireflyClampWide` 8, `fireflyClampWideAge` 0 | 0.131 | 0.325 | 0.425 | 0.139 | 0.326 | 0.427 |
| clamp off | 0.132 | 0.339 | 0.446 | 0.139 | 0.340 | 0.447 |

![Lamps on: 0, 4, 8 and 23 frames after the switch](img/jitter-lamps-on.jpg)

*Columns: 0, 4, 8 and 23 frames after the switch. Rows: default, `jitterGuides: 'auto'`, `fireflyClampWide` 8 at any age,
reference.*

- `fireflyClampWide` 8 fixes a cold start, but by default it only looks where the history is under 16 frames old. A lamp
  that comes on later meets old history, so it hardly helps there. `fireflyClampWideAge: 0` removes that limit.
- With the lamps on from the start (`pt-sponza-lamps-still`, frame 47, reference 0.502): default 0.423, wide 8 0.435,
  wide 8 at any age 0.453, clamp off 0.472. So part of the dark is lasting, and about 6 % is not the clamp at all (not
  looked into).
- What any age costs is in the table of issue #57 above: cells stepping over 10 % from frame 16 go from 0.002 % to 0.006 %
  on the Classroom still (clamp off: 0.032 %) and from 0.013 % to 0.017 % on the Sponza still.
- No default is changed. If `fireflyClampWide` 8 becomes one, age 0 is the better partner for scenes whose lights switch.

Limits: one scene, lit by 64 small lamps, which is the hard case for a spike clamp. One run per arm, diffuse only, before
the upscaler. The lamps-on capture reuses the frames of the lamps-off one. Not judged by eye.

### Defaults since 2026-12-01 (Dennis)

`fireflyClamp` 16 and `antiLagNoiseFloor` 8 are the defaults for diffuse with payload 'radiance'. Specular, the SH
payload and `OcclusionDenoiser` keep no clamp and the floors 1 / 2 / 2 (not measured there). `jitterGuides` stays
opt-in. Checked: the default replay of `pt-sponza-lamps-switch` is byte-identical to the measured arm `ffnf8`, and
`fireflyClamp=0&antiLagNoiseFloor=2` to the old default; the test bed's `signal=all` evaluation runs clean. The bench
arm `ours` in every table is the old default; the new default is arm `def` (previous section).

### Defaults since 2026-12-17 (Dennis, issue #69)

- **`jitterGuides`: 'auto' for diffuse**, off for specular, the SH payload and `OcclusionDenoiser`. Dennis saw edges flicker
  less with it and no slower light switch; `jitterGuidesAlpha` stays 0.3 (0.3 and 1 looked the same).
- **`fireflyClampWide`: 8, at any age** (`fireflyClampWideAge` 0). By eye it looked the same as off, so the numbers above
  decided: dark places are right from the start, and lights that come on later are not cut.

Why not specular: `svgf-auto`, specular alone, render resolution, option off and 'auto':

| capture | edge flicker | edge error | error elsewhere | cells stepping over 10 % |
|---|---|---|---|---|
| `pt-classroom-still-jitter` | 1.324 -> 0.792 | 1.116 -> 0.889 | 0.714 -> 0.689 | 1.31 -> 11.98 % |
| `pt-classroom-strafe-jitter` | 1.333 -> 1.195 | 1.144 -> 1.080 | 0.875 -> 0.901 | 1.03 -> 7.41 % |

Edges are calmer, but whole cells jump 7 to 9 times as often. In the joint denoiser the specular signal keeps the tested
history, so its output is the one from before. Specular with reflection reprojection ignores the option.

The two flickering spots Dennis saw on the Sponza still (display pixels 592,208 and 560,440) are left-over noise of 1 ray per
pixel in dark places: one bright sample after a dark stretch, and a run of dark samples. Anti-lag or stabilization off does
not remove them. The new defaults make them smaller: mean of 5x5 pixels at the second spot, frames 40 to 59, 0.014 to 0.116
without `jitterGuides`, 0.050 to 0.092 with it (reference 0.085).

The GPU time of `fireflyClampWide` at any age was not measured.

The three.js nodes now pass the jitter on (from the camera's view offset). Before, `camera.jitter` was always zero there
and 'auto' could not turn on.

## Next (each is one replay and one row on this bench)

0. ~~Score after the upscaler.~~ Done (third follow-up): defaults stay; `jitterHistory` and centre guides stay off.
   Open from it: a look by eye in the viewer; other upscaler settings (sharpening off, ratio 1.5 and 3); the specular signal.
   ~~A history test that knows about jitter~~: built as `jitterHistory`, measured above.
1. ~~Filtered history for young pixels.~~ Tried, no effect (above). The option stays, off.
2. Give edge pixels with few same-surface neighbours a wider spatial fallback (last night: 8 to 11 % of flipped pixels
   are isolated in the à-trous).
3. Let the stabilizer's clip box at edge pixels come from same-surface neighbours only. It already takes 10 to 20 % off.
4. Score after remodulation and through `UpscalerCore`, so the bench's number is the one the eye sees.
5. Rule 9 for the anti-lag pair stays a separate question: it does not help edges (1 to 6 %).
