# Open Image Denoise 3, live in the browser

A small path tracer at one sample per pixel, denoised every frame on the GPU with WebGPU by the
Open Image Denoise 3 **alpha**. Experimental, and not an Intel product.

This repo holds only the built page. The code is in
[pmndrs/denoiser](https://github.com/pmndrs/denoiser), in `examples/oidn3-live` and
`packages/denoiser-oidn3`; built from commit `6f5855f72984e46ec8d50d730e79655d22b2d250`.

It needs a browser with WebGPU, such as an up-to-date Chrome or Edge on a computer.

## Run it

Any static file server works:

```sh
npx serve .
```

On Vercel, import the repo and deploy: `vercel.json` turns the build step off.

## Update it

In a checkout of pmndrs/denoiser, on the branch with the demo:

```sh
git lfs pull --include 'packages/denoiser-oidn3/tzas/*'
yarn install
yarn workspace @pmndrs/denoiser-oidn3 build
yarn workspace oidn3-live-example build
```

Then replace `index.html`, `assets/` and `oidn3/` here with the ones in
`examples/oidn3-live/dist`. The weights must be ordinary files, not Git LFS ones: Vercel would
serve the pointers.

## Credits and licences

- Page, path tracer and WebGPU port: [pmndrs/denoiser](https://github.com/pmndrs/denoiser), MIT
  ([LICENSE](LICENSE)).
- Network weights (`oidn3/*.tza`): Intel, from
  [RenderKit/oidn-weights](https://github.com/RenderKit/oidn-weights), unmodified, Apache 2.0
  ([oidn3/LICENSE.txt](oidn3/LICENSE.txt)). The network is
  [Intel Open Image Denoise](https://www.openimagedenoise.org/).
