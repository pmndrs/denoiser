# Plan: OIDN 3 and the 3.0 release

OIDN 3 comes in as a new denoiser next to the OIDN 2 one, not as a replacement. It lives on the
branch `v3` until the Mac work is done, then `v3` merges to `main` and ships as `denoiser` 3.0.0.

## Where things are

- **`v3`** is the major-version branch. It is `main` plus the OIDN 3 work.
- **`feat/oidn3`** is the working branch. It goes into `v3` by pull request.
- **`main`** stays on 2.x. 2.4.0 can ship from it without waiting for any of this.

The release pull request is #110 (`v3` into `main`, a draft until the Mac run is done).

On `v3` today:

- `packages/denoiser-oidn3`: the spatial and the temporal filter of Intel's alpha, in WGSL, with
  Intel's weights unchanged. Bit-exact against the reference on D3D12 and Vulkan.
- `denoiser/oidn3`: the same thing as an entry of the published package.
- Two example pages (`oidn3-live`, `oidn3-compare`), the benchmark page, the reference checker,
  the report and the Mac test plan.

Nothing on `v3` breaks code written for 2.x. The major number marks the new network.

## Keeping `v3` current

Merge `main` into `v3` after each merge to `main` that touches `packages/`, and at least before
any OIDN 3 work starts on it. Then run the exactness check
(`tools/oidn3-reference/README.md`); CI cannot, it has no GPU.

## Before 3.0 can ship

1. **Mac run**, as written in `docs/specs/oidn3-mac.md`:
   - exactness on Metal. The rounding fix that made Vulkan exact has not run there.
   - frame times on an M-series Mac, and the matrix kernel (`matrixConfig=f32.8.8.8`).
   - a phone, if one is at hand.
2. **Fix what the Mac run finds.** Not exact on Metal is a fix inside the package.
3. **Weights: code done, tag not pushed.** `weights` is optional: both filters default to
   `https://cdn.jsdelivr.net/gh/pmndrs/denoiser-weights@models-v4/tzas/<file>`. **That tag does not
   exist yet, so the default URL fails until it does.** Before merging:
   - tag commit `bedc54e` of `pmndrs/denoiser-weights` as `models-v4`. It is `models-v3` plus the two
     files and is on the branch `oidn3-weights`. Never move an existing tag.
   - fast-forward `main` there to the same commit, so the next tag includes these files.
   - fetch both URLs and check the CORS header and the sha256:
     `a0dc560f45f87058b53ec29e93d1a2ea6a36c150a1402788f332817a80ce0e4e` (rtvsd),
     `24d1eb050a86b5b0c35ccdeb5b7c317297415ff6c1d3cab93650a979c5211b1f` (rtvtdu).
4. **Label: decided.** 3.0.0 ships on Intel's alpha with `denoiser/oidn3` marked experimental
   (decided 2026-12-25). It does not wait for the beta (planned for 2027-02-01). The entry is
   separate, so a later weights change does not touch 2.x users.
5. **Compare page: decided, left off the site** (2026-12-28). Its videos are 265 MB and not in git.
   `oidn3-compare` stays `deployed: false` in `examples/_shared/examples.json` and runs locally.
   Host the videos first if it is to be deployed later.
6. **Live demo on the site.** `oidn3-live` also stays `deployed: false`: it has no `build` script yet
   (work on `demo/oidn3-live`). When that is on `v3`, set `deployed: true`, give it a screenshot and
   a public section, and run `node tools/build-site.mjs`.

## Release steps

1. Merge `main` into `v3`. Run build, lint, tests and the exactness check on D3D12, Vulkan and Metal.
   Not done for D3D12 and Metal on the release code. On a software Vulkan driver (Mesa lavapipe, no
   GPU) the check passed on 2026-12-28 up to 1280x720; that does not replace the real runs.
2. On `v3`: the version is `3.0.0` and OIDN 3 is on the docs site (`docs/site/guides/oidn-3.mdx`);
   both are prepared on `feat/v3-release-prep`. Left: after the Mac run, move the OIDN 3 line in
   `docs/status/ROADMAP.md` to done and add the Metal result to the docs.
3. Optional dry run: run the Release workflow from `v3` with the dist-tag `next` and a version
   like `3.0.0-rc.0`, and install it in a clean project.
4. Open the pull request `v3` into `main`. Merge when CI is green.
5. Run the Release workflow on `main` with the dist-tag `latest`.
6. Tag the commit, and check that the docs site has the OIDN 3 page and the examples site deployed
   (with `oidn3-live`, if it was ready).
7. Delete `v3` and `feat/oidn3`.

## After 3.0

- Intel's beta and release: take the new weights, run the reference checker again, push a new
  weights tag. If the network changed, that is a new port of the changed layers.
- Offer OIDN 3 from the main `Denoiser` entry only once upstream is stable.
- Open speed work is listed in `docs/research/rt-denoiser/results/OIDN3-REPORT-2026-12-25.md`.
