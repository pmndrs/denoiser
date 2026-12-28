// `denoiser/oidn3` — EXPERIMENTAL: Intel Open Image Denoise 3 (alpha) viewport denoisers in
// hand-written WGSL. A spatial filter (colour, albedo, normal) and a temporal filter that keeps
// its own history and can upscale 2x or 3x. Upstream is an alpha, so the weights and this API can
// still change. No runtime dependencies.
export * from '@pmndrs/denoiser-oidn3';
