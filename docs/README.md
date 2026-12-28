# Documentation

## Guides (start here)

- [**three.js render targets in / out**](guides/three-js-render-targets.md) —
  the zero-copy integration path: device sharing, unwrapping render targets to
  `GPUTexture`, the full parameter reference, output-into-three, live-loop
  pacing, pitfalls.
- [**Migrating from v1 (TFJS)**](guides/migrating-from-v1.md) — the 0.x → 2.x
  API mapping, requirement changes, weights hosting, and the breaking change that
  made `AutoRuntime` the default (ORT moved to `denoiser/ort`).
- [**three.js & TSL**](site/guides/three-and-tsl.mdx) — the `denoise()`,
  `ffxShadows()` and `ffxReflections()` nodes in `denoiser/three`.
- [**Real-time denoisers (experimental)**](site/guides/realtime-denoisers.mdx) —
  `denoiser/realtime`: our per-effect diffuse / specular / shadow / occlusion
  denoisers, their renderer contract, measured quality and cost, and the
  `realtime*()` TSL nodes.

- [**OIDN 3 (experimental)**](site/guides/oidn-3.mdx) — `denoiser/oidn3`: the spatial
  and temporal filters of Intel's OIDN 3 alpha, their inputs, weights, speed and limits.

The package README ([`packages/denoiser/README.md`](../packages/denoiser/README.md))
covers install, quick start, the API sketch, and the device-lifetime rules.

## Status / planning (`status/`)

- [**ROADMAP.md**](status/ROADMAP.md) — **next steps**, what is parked and what we
  watch, plus the v1/native-OIDN comparison and use-case coverage. The living doc.
- [HANDOFF.md](status/HANDOFF.md) — the current state in a few lines, then the
  autumn 2026 record.
- [STATUS.md](status/STATUS.md) — the July 2026 record and the org-migration checklist.
- [phase-b-plan.md](status/phase-b-plan.md) — Phase B execution plan: demo
  specs, docs-site page outline, deploy/launch steps, sequencing.
- [MIGRATION_PROGRESS.md](status/MIGRATION_PROGRESS.md) — historical record of
  the TFJS → WebGPU/ONNX migration (architecture, gotchas, commit map).
- [perf-plan.md](status/perf-plan.md) — the performance work: plan, executed
  phases, measured results (bench harness, fp16, whole-frame, zero-copy…).

## Specs / references (`specs/`)

- [oidn-color-reference.md](specs/oidn-color-reference.md) — OIDN's color
  pipeline (PU transfer, autoexposure, normal encoding) and how ours matches it.
- [oidn3.md](specs/oidn3.md) — OIDN 3 alpha: what it ships, how the new network
  works, our WebGPU port of the spatial filter, and how it compares with OIDN 2.
- [upscale-roadmap.md](specs/upscale-roadmap.md) — denoise→upscale (FSR1 done,
  temporal later).

## Research (`research/`)

- [nppd-fssa.md](research/nppd-fssa.md) — NPPD and its follow-up FSSA (MPI
  Informatik): what's released, model sizes vs OIDN, training cost, where weights
  would live, OIDN lock-in and the alternatives, how NRD works and the papers
  behind it, and why we wait for OIDN 3.
- [learned-filter-weights.md](research/learned-filter-weights.md) — DLSS Ray
  Reconstruction and AMD FSR Ray Regeneration vs classic denoisers, CNN vs
  transformer vs U-Net, kernel prediction, and the per-signal learned-weights
  experiment (#46).

## Archive (`archive/`)

Superseded proposals and notes (implemented specs, NO-GO experiments) — see
[archive/README.md](archive/README.md).
