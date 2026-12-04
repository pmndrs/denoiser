// Which GPU does headless Chrome's WebGPU actually pick? Opens a throwaway page in the same headless Chrome the
// replays use (tools/rt-capture/lib/headless.mjs: same flags) and asks for the adapter the way the replay page
// does (`powerPreference: 'high-performance'`). Every scorecard run prints this line, so a log proves the GPU.
//
// Refuses software and integrated adapters unless SCORECARD_ALLOW_ANY_GPU=1 (or SCORECARD_GPU_MATCH, a regexp
// the adapter description must match, is set to something that fits): a SwiftShader or Intel UHD score is not
// comparable with an NVIDIA / Apple one.
import http from 'node:http';
import { openPage, sleep } from '../../rt-capture/lib/headless.mjs';

const BAD = /swiftshader|llvmpipe|basic render|software|intel.*(uhd|hd graphics|iris)/i;

export async function probeAdapter({ log = console.log } = {}) {
  const srv = http.createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>probe</title>'); });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const { cdp, close } = await openPage(url);
  try {
    let info = null;
    for (let i = 0; i < 40 && !info; i++) {
      info = await cdp.evalJs(`(async () => {
        if (!navigator.gpu) return null;
        const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!a) return { none: true };
        const i = a.info ?? (await a.requestAdapterInfo?.()) ?? {};
        return { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description, isFallback: !!a.isFallbackAdapter, timestamps: a.features.has('timestamp-query') };
      })()`, true).catch(() => null);
      if (!info) await sleep(250);
    }
    if (!info || info.none) throw new Error('headless Chrome has no WebGPU adapter');
    const name = [info.description || info.device, info.vendor && `(${info.vendor}${info.architecture ? ' ' + info.architecture : ''})`].filter(Boolean).join(' ');
    const line = `GPU adapter: ${name}${info.isFallback ? ' [fallback adapter]' : ''}, timestamp-query ${info.timestamps ? 'yes' : 'NO'}`;
    log(line);
    const want = process.env.SCORECARD_GPU_MATCH;
    if (process.env.SCORECARD_ALLOW_ANY_GPU !== '1') {
      if (want ? !new RegExp(want, 'i').test(name) : info.isFallback || BAD.test(name)) {
        throw new Error(`${line}\nthat is not a discrete / Apple GPU. Fix the Chrome flags (CHROME_FLAGS) or set SCORECARD_ALLOW_ANY_GPU=1 to score anyway.`);
      }
    }
    return { name, ...info };
  } finally {
    await close();
    srv.close();
  }
}
