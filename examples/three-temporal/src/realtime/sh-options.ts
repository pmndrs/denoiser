// `&sh.<option>=<value>` URL settings for realtimeShadows() (realtime-shadows.html, realtime-gi.html's shadow view, realtime-glass.html).
// type only (erased): the package source, so the list is checked against the live options even when the built
// denoiser/three types lag behind
import type { ShadowDenoiserOptions as ShadowOptions } from '../../../../packages/denoiser-realtime/src/index';

/** Every current ShadowDenoiser option. The compiler checks this list against the options type both ways. */
const SHADOW_OPTION_KEYS = {
  maxHistory: true, clampSigma: true, clampFloor: true, clampGeometry: true, antiLagGain: true, youngMean: true,
  planeDistance: true, radiusScale: true, minRadius: true, maxRadius: true, uniformSnap: true, snapHardPx: true,
  rotationStep: true, stabilize: true, stabilizeBox: true, stabilizeAntiLag: true, spatialPasses: true, noiseBlend: true, noiseCap: true,
  noiseCapSettled: true, stepTest: true, edgeBox: true, normalThreshold: true, normalTest: true, terminatorAnalytic: true,
  floorE: true, horizonSnap: true, lightMotion: true, backfacePass: true, translucency: true, translucencyEpsilon: true,
  translucencyHistory: true, translucencyClampSigma: true, translucencyClampFloor: true, translucencyOwnGate: true,
  translucencyPath: true, light: true, timestamps: true, f16Rounding: true, antiLagSignificance: true, ignoreLoneOccluder: true, clampSmallSample: true,
  stabilizeBoxSigma: true, uniformFastPath: true,
} satisfies Record<keyof ShadowOptions, true>;

/**
 * ShadowDenoiser options from `sh.<option>=<value>` (numbers, true / false, other strings as is). A key that isn't a
 * current option (a typo, or one removed in track S phase 3) is ignored, with a console warning and a red line on the page.
 */
export function shOptionsFromUrl(q: URLSearchParams): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  const unknown: string[] = [];
  for (const [k, v] of q) {
    if (!k.startsWith('sh.')) continue;
    const name = k.slice(3);
    if (!Object.hasOwn(SHADOW_OPTION_KEYS, name)) { unknown.push(k); continue; }
    o[name] = v === 'true' ? true : v === 'false' ? false : Number.isNaN(Number(v)) ? v : Number(v);
  }
  if (unknown.length) {
    const msg = `Ignored ${unknown.join(', ')}: not a shadow denoiser option (removed or misspelt; packages/denoiser-realtime/README.md lists them).`;
    console.warn(`[sh options] ${msg}`);
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:1000;padding:6px 12px;background:#b00020;color:#fff;font:13px/1.4 system-ui,sans-serif';
    const show = () => document.body.appendChild(el);
    if (document.body) show(); else addEventListener('DOMContentLoaded', show);
  }
  return o;
}
