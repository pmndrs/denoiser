// Prints the WebGPU adapter headless Chrome picks with powerPreference 'high-performance' (as the replay page).
// Needs the rt-capture dev server on BASE. Run under tools/gpu-lock.sh.
import { openPage, waitForState } from 'file:///C:/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser/tools/rt-capture/lib/headless.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:5304/';
const { cdp, close } = await openPage(BASE);
try {
  await waitForState(cdp, '__rtc', { timeoutMs: 60000 }).catch(() => {});
  const info = await cdp.evalJs(`navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).then((a) => JSON.stringify(a && a.info ? { vendor: a.info.vendor, architecture: a.info.architecture, description: a.info.description, device: a.info.device } : null))`, true);
  console.log('adapter', info);
} finally { await close(); }
