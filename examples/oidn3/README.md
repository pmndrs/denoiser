# OIDN 3 example

OIDN 3 (alpha) next to three OIDN 2 models, on the same inputs and the same WebGPU device.

```sh
yarn build:lib
yarn workspace @pmndrs/denoiser-oidn3 build
yarn workspace oidn3-example dev   # http://localhost:5197
```

Pick a scene and a sample count to compare the outputs. Each caption shows PSNR against the
converged render and the time for one frame.

"Run benchmark" measures quality on every scene and sample count, then speed at 512x512, 720p and
1080p. The same thing from the command line, in headless Chrome:

```sh
node examples/oidn3/run.mjs rounds=10 out=results.json
```

"Run temporal benchmark" runs the temporal denoise + upscale filter on a 16 frame sequence, at 1x
and at 2x upscale, next to the single-frame denoisers. It needs four synthetic captures (about
3 GB, not in git):

```sh
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-1024 --size 1024 --frames 16
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-512 --size 512 --frames 16
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-256 --size 256 --frames 16
node tools/rt-capture/gen-synthetic.mjs --name oidn3-bench-256-jitter --size 256 --frames 16 --jitter
node examples/oidn3/run.mjs bench=temporal
```

Run it on an idle GPU. Results and notes: [docs/specs/oidn3.md](../../docs/specs/oidn3.md).
