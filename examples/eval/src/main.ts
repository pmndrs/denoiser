// Runs the eval cases (cases.ts) on ONE runtime + precision: one page load per
// runtime, so devices never interfere. Results land on window.__eval for run.mjs.
import type { NetworkRuntime, Precision } from 'denoiser';
import { OrtRuntime } from 'denoiser/ort';
import { KernelsRuntime } from 'denoiser/kernels';
import { WgslRuntime } from 'denoiser/wgsl';
import { WebnnRuntime } from 'denoiser/webnn';
import { AutoRuntime } from 'denoiser/auto';
import { mountShell } from '../../_shared/shell';
import { runCases, type EvalState } from './cases';

mountShell({ id: 'eval', theme: false });

const params = new URLSearchParams(location.search);
const runtimeName = params.get('runtime') ?? 'ort';
const precision = (params.get('precision') === 'fp16' ? 'fp16' : 'fp32') as Precision;
const only = params.get('only') ? new RegExp(params.get('only')!) : undefined;

const statusEl = document.querySelector<HTMLPreElement>('#status')!;
const log = (m: string) => { statusEl.textContent += m + '\n'; console.log(m); };
const state: EvalState = { done: false, runtime: runtimeName, precision, results: [] };
(window as unknown as { __eval: EvalState }).__eval = state;

function makeRuntime(): NetworkRuntime {
  switch (runtimeName) {
    case 'ort': return new OrtRuntime({ weightsUrl: '/models' });
    case 'kernels': return new KernelsRuntime({ tzaUrl: '/tzas' });
    case 'wgsl': return new WgslRuntime({ tzaUrl: '/tzas' });
    // the kernel everyone gets today (no experimental subgroup-matrix feature)
    case 'wgsl-portable': return new WgslRuntime({ tzaUrl: '/tzas', subgroupMatrix: false });
    // WebNN (Chrome: CoreML on macOS); webnn-npu = Neural Engine when Chrome runs
    // with WebNNCoreMLExplicitGPUOrNPU (run.mjs enables it), else same as gpu
    case 'webnn': return new WebnnRuntime({ tzaUrl: '/tzas', deviceType: 'gpu' });
    case 'webnn-npu': return new WebnnRuntime({ tzaUrl: '/tzas', deviceType: 'npu' });
    case 'auto': return new AutoRuntime({ tzaUrl: '/tzas' });
    default: throw new Error(`unknown runtime ${runtimeName}`);
  }
}

async function main() {
  await runCases({ runtime: makeRuntime(), runtimeName, precision, only, warm: Number(params.get('warm') ?? 10), state, log });
}

main().catch((err) => {
  state.error = String(err);
  state.done = true;
  log(`ERROR: ${err?.stack ?? err}`);
});
