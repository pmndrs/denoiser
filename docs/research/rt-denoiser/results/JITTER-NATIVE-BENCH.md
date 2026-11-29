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

## Next (each is one replay and one row on this bench)

0. **A history test that knows about jitter** (new first candidate). Keep history across a surface switch that the
   sub-pixel offset explains (the previous surface is still within a pixel of this one), reject it on a real
   disocclusion. Target: `notest`'s edge numbers on these four captures with no ghosting on the orbit captures.


1. ~~Filtered history for young pixels.~~ Tried, no effect (above). The option stays, off.
2. Give edge pixels with few same-surface neighbours a wider spatial fallback (last night: 8 to 11 % of flipped pixels
   are isolated in the à-trous).
3. Let the stabilizer's clip box at edge pixels come from same-surface neighbours only. It already takes 10 to 20 % off.
4. Score after remodulation and through `UpscalerCore`, so the bench's number is the one the eye sees.
5. Rule 9 for the anti-lag pair stays a separate question: it does not help edges (1 to 6 %).
