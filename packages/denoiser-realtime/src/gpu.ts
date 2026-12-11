// Small WebGPU helpers shared by the passes: compact bind-group layouts,
// pipelines, bind groups and timed compute passes.
import type { PassTimer } from './common';

/**
 * Layout entry kinds: 'u' uniform buffer, 'f' unfilterable float texture, 'F'
 * filterable float texture, 'i' uint texture, 'd' depth texture, 's' filtering
 * sampler, 'rw-r32uint' a read-write r32uint storage texture (core WebGPU allows
 * read-write on r32 formats), or a write-only storage texture format (e.g. 'rgba16float').
 */
export type EntryKind = 'u' | 'f' | 'F' | 'i' | 'd' | 's' | 'rw-r32uint' | GPUTextureFormat;

export function makeLayout(device: GPUDevice, label: string, kinds: EntryKind[]): GPUBindGroupLayout {
  const C = GPUShaderStage.COMPUTE;
  return device.createBindGroupLayout({
    label,
    entries: kinds.map((k, binding): GPUBindGroupLayoutEntry => {
      switch (k) {
        case 'u': return { binding, visibility: C, buffer: { type: 'uniform' } };
        case 'f': return { binding, visibility: C, texture: { sampleType: 'unfilterable-float' } };
        case 'F': return { binding, visibility: C, texture: { sampleType: 'float' } };
        case 'i': return { binding, visibility: C, texture: { sampleType: 'uint' } };
        case 'd': return { binding, visibility: C, texture: { sampleType: 'depth' } };
        case 's': return { binding, visibility: C, sampler: { type: 'filtering' } };
        case 'rw-r32uint': return { binding, visibility: C, storageTexture: { access: 'read-write', format: 'r32uint' } };
        default: return { binding, visibility: C, storageTexture: { access: 'write-only', format: k } };
      }
    }),
  });
}

export function makePipeline(device: GPUDevice, label: string, code: string, layout: GPUBindGroupLayout): GPUComputePipeline {
  return device.createComputePipeline({
    label,
    layout: device.createPipelineLayout({ label, bindGroupLayouts: [layout] }),
    compute: { module: device.createShaderModule({ label, code }), entryPoint: 'main' },
  });
}

export type Res = GPUBuffer | GPUTexture | GPUTextureView | GPUSampler;

// Host overhead (track D, D5): the passes bind the same textures every other frame (ping-pong parity), so the
// default view of each texture and the bind group of each resource list are made once and reused. A texture's
// default view never changes; a bind group is reused only for the identical layout and resources, in order.
const views = new WeakMap<GPUTexture, GPUTextureView>();
/** The texture's default view, created once. */
export function viewOf(t: GPUTexture): GPUTextureView {
  let v = views.get(t);
  if (!v) { v = t.createView(); views.set(t, v); }
  return v;
}

/** Bind groups per layout, most recent first; a hit needs the same resources in the same order. */
const groups = new WeakMap<GPUBindGroupLayout, { res: Res[]; group: GPUBindGroup }[]>();
/** Entries kept per layout: enough for 2 parities x the dispatches sharing one layout (a-trous iterations, signals). */
const GROUPS_PER_LAYOUT = 16;

export function makeBindGroup(device: GPUDevice, layout: GPUBindGroupLayout, resources: Res[]): GPUBindGroup {
  let list = groups.get(layout);
  if (!list) { list = []; groups.set(layout, list); }
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.res.length === resources.length && e.res.every((r, k) => r === resources[k])) {
      if (i) { list.splice(i, 1); list.unshift(e); }
      return e.group;
    }
  }
  const group = device.createBindGroup({
    layout,
    entries: resources.map((r, binding): GPUBindGroupEntry => {
      if (r instanceof GPUBuffer) return { binding, resource: { buffer: r } };
      if (r instanceof GPUTexture) return { binding, resource: viewOf(r) };
      return { binding, resource: r };
    }),
  });
  list.unshift({ res: resources.slice(), group });
  if (list.length > GROUPS_PER_LAYOUT) list.pop();
  return group;
}

/** Shared (untimed) compute pass per command encoder, see beginSharedPass(). */
const shared = new WeakMap<GPUCommandEncoder, GPUComputePassEncoder>();

/**
 * Opens one compute pass on `enc` that every untimed runPass() joins until endSharedPass() (D5: one compute pass per
 * frame instead of one per dispatch). Dispatches in a compute pass run in order, each its own usage scope, so a later
 * dispatch sees the earlier ones' storage writes exactly as across passes: the output is identical. Returns true when
 * this call opened the pass (the caller then ends it); false when one is already open or `timed` (per-pass
 * timestamps need their own passes). Nothing else may be recorded on `enc` while the pass is open.
 */
export function beginSharedPass(enc: GPUCommandEncoder, timed: boolean, label?: string): boolean {
  if (timed || shared.has(enc)) return false;
  shared.set(enc, enc.beginComputePass(label ? { label } : {}));
  return true;
}

/** Ends the shared pass opened by beginSharedPass() (no-op when none is open). */
export function endSharedPass(enc: GPUCommandEncoder) {
  shared.get(enc)?.end();
  shared.delete(enc);
}

/** Records one compute dispatch: in its own pass (timed when `timer` is set), or in the encoder's shared pass. */
export function runPass(
  enc: GPUCommandEncoder, timer: PassTimer | undefined, name: string,
  pipeline: GPUComputePipeline, group: GPUBindGroup, x: number, y: number,
) {
  const open = timer ? undefined : shared.get(enc);
  const pass = open ?? enc.beginComputePass({ label: name, timestampWrites: timer?.pass(name) });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, group);
  pass.dispatchWorkgroups(x, y);
  if (!open) pass.end();
}

/** STORAGE_BINDING | TEXTURE_BINDING, read lazily so importing the module works without WebGPU (SSR / Node). */
export const storageTex = () => GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
