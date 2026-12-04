# M5 Pro cost runs for issue #55 (2026-12-04)

Apple M5 Pro, headless Chrome 158 (Metal), on AC, `pmset -g therm` clean before and after every page, GPU utilization
(ioreg) at 0 % before every page. Test bed `mode=bench&preset=full&path=orbit&n=200`, 1920x1080.

- `options.jsonl`: four svgf-auto diffuse configurations (`pages-options.json`), 4 interleaved rounds, round 0 dropped.
- `gates.jsonl`: diffuse, specular, shadows at the defaults, 2 rounds, round 0 dropped.
- `joint.jsonl`: joint diffuse + specular (`DiffuseSpecularDenoiser.dispatchBoth`), timed through a scratch registry
  entry `svgf-auto-joint` registered for `diffuse` only (not committed; same method as track D's `tools/wrap.ts`),
  `signal=diffuse,specular`, 3 rounds, round 0 dropped.
- `shadows-paths.jsonl`: `denoiser=shadows` on the 7 test-bed paths, 2 rounds, round 0 dropped (the runner with
  `&path=orbit` removed from the query template; the path comes from the page's extra query).

Runner: `bench55.mjs` (copy of `../d/tools/bench.mjs` with this checkout's test bed, the GPU/thermal/AC check and a
600 s cap). `BASE=http://127.0.0.1:5220/ node bench55.mjs <pages.json> <rounds> <out.jsonl> 200`.
