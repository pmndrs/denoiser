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
3. **Weights.** `denoiser/oidn3` has no default weights URL yet. The two files are 3.6 MB together.
   Push them to `pmndrs/denoiser-weights` under a new tag, next to the OIDN 2 ones, then make that
   URL the default.
4. **Label: decided.** 3.0.0 ships on Intel's alpha with `denoiser/oidn3` marked experimental
   (decided 2026-12-25). It does not wait for the beta (planned for 2027-02-01). The entry is
   separate, so a later weights change does not touch 2.x users.
5. **Videos for the compare page.** 265 MB, not in git. Host them, or leave that page off the site.

## Release steps

1. Merge `main` into `v3`. Run build, lint, tests and the exactness check on D3D12, Vulkan and Metal.
2. On `v3`: set `packages/denoiser/package.json` to `3.0.0`, add OIDN 3 to the docs site
   (`docs/site`), move the OIDN 3 line in `docs/status/ROADMAP.md` to done.
3. Optional dry run: run the Release workflow from `v3` with the dist-tag `next` and a version
   like `3.0.0-rc.0`, and install it in a clean project.
4. Open the pull request `v3` into `main`. Merge when CI is green.
5. Run the Release workflow on `main` with the dist-tag `latest`.
6. Tag the commit, and check the examples site deployed with the two new pages.
7. Delete `v3` and `feat/oidn3`.

## After 3.0

- Intel's beta and release: take the new weights, run the reference checker again, push a new
  weights tag. If the network changed, that is a new port of the changed layers.
- Offer OIDN 3 from the main `Denoiser` entry only once upstream is stable.
- Open speed work is listed in `docs/research/rt-denoiser/results/OIDN3-REPORT-2026-12-25.md`.
