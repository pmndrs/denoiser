"""Run the NumPy reference and dump what verify.mjs compares the WebGPU port against.

  python dump_taps.py <weights.tza> <color.pfm> <albedo.pfm> <normal.pfm> <out dir> [--size WxH]

Writes raw little-endian files: embed/skip1..3 (u8 HWC), features0..4 (f32 HWC), output (f32 HWC RGB)
and meta.json. --size tiles/crops the inputs to another size (to test padding and big frames).
"""
import json
import os
import sys
import numpy as np
import oidn3_ref as ref

args = sys.argv[1:]
size = None
if '--size' in args:
  i = args.index('--size')
  size = tuple(int(v) for v in args[i + 1].split('x'))
  del args[i:i + 2]
weights, color, albedo, normal, out = args
os.makedirs(out, exist_ok=True)

images = [ref.load_pfm(f) for f in (color, albedo, normal)]
if size:
  W, H = size
  def fit(img):
    h, w, _ = img.shape
    return np.ascontiguousarray(np.tile(img, ((H + h - 1) // h, (W + w - 1) // w, 1))[:H, :W])
  images = [fit(img) for img in images]

t = ref.load_tza(weights)
taps = {}
result = ref.denoise(t, *images, taps=taps)
H, W, _ = result.shape
for name in ('embed', 'skip1', 'skip2', 'skip3'):
  taps[name].tofile(os.path.join(out, name + '.u8'))
for i, f in enumerate(taps['features']):
  f.astype('<f4').tofile(os.path.join(out, 'features%d.f32' % i))
result.astype('<f4').tofile(os.path.join(out, 'output.f32'))
for name, img in zip(('color', 'albedo', 'normal'), images):
  img.astype('<f4').tofile(os.path.join(out, name + '.f32'))
json.dump({'width': W, 'height': H, 'exposure': taps['exposure']}, open(os.path.join(out, 'meta.json'), 'w'))
print('dumped %dx%d, exposure %.6f' % (W, H, taps['exposure']))
