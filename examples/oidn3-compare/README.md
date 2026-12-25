# OIDN 3 compare

A compare slider over the path-traced sequences of the denoiser shoot-out. Pick a sequence and
any two results (noisy input, reference, OIDN 3 temporal and spatial, OIDN 2, A-SVGF, SVGF,
recurrent, accumulate), then drag the line. It plays in a loop; space pauses, the arrow keys step
one frame.

It needs no WebGPU. The frames were recorded earlier, so it shows what each filter does on real
scenes without anything running live.

```sh
node examples/oidn3-compare/export.mjs     # once: frames to video, needs ffmpeg
yarn workspace oidn3-compare-example dev   # http://localhost:5199
```

`export.mjs` reads the work folder of `tools/scorecard/shootout-oidn3.sh` (default
`C:/dev/sprint-work/oidn3/work`) and writes one video per capture into `public/`, about 265 MB
for the seven captures. The videos are not in git. Each video is a 3x3 grid of all results, so
the two sides of the line always show the same frame.

Frames are tone mapped like the scorecard does (ACES fit, then sRGB). Video compression softens
the noisiest frames a little, so use the page to look and
`docs/research/rt-denoiser/results/SHOOTOUT-OIDN3-2026-12-25.md` for the numbers.

Links: `?capture=sponza-lamps-switch&left=oidn3-temporal&right=asvgf-final&play=0`.
