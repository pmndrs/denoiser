"""Run the NumPy reference of the temporal filter over a capture and dump what verify-temporal.mjs
compares the WebGPU port against.

  python dump_temporal.py <weights.tza> <capture dir> <out dir> [--frames N] [--scale S]

<capture dir> is a capture in the repo's real-time format (docs/research/rt-denoiser/CAPTURE-FORMAT.md),
for example tools/rt-capture/captures/synthetic-plane from `node tools/rt-capture/gen-synthetic.mjs`.
It is turned into OIDN 3 inputs like this:

  color           diffuse * albedo + specular * f0   (the capture stores demodulated radiance)
  diffuseAlbedo   albedo
  specularAlbedo  f0
  depth           -viewz (linear, positive)
  motion          (motion.x, motion.y, -motion_z) with motionScale (-0.5 w, 0.5 h): the capture's motion
                  is an NDC delta current - previous with +y up; OIDN wants the offset in pixels to the
                  previous position, and the depth the point had there minus its depth now

--scale S makes the output S times the input size (1 to 3). Writes per frame the inputs, the reference
(the same composition of the capture's converged buffers), the output and the features, as raw
little-endian f32, plus meta.json.
"""
import json
import os
import sys
import numpy as np
import oidn3_ref as ref

args = sys.argv[1:]
def option(name, default):
  if name in args:
    i = args.index(name)
    value = args[i + 1]
    del args[i:i + 2]
    return value
  return default
frames = int(option('--frames', 6))
scale = float(option('--scale', 1))
crop = option('--crop', None)        # WxH: use the top left corner of the capture (to test odd sizes)
test_jitter = '--test-jitter' in args  # a Halton jitter the capture was not rendered with (to test the math)
if test_jitter:
  args.remove('--test-jitter')
weights, capture, out = args
os.makedirs(out, exist_ok=True)

manifest = json.load(open(os.path.join(capture, 'capture.json')))
full_w, full_h = manifest['width'], manifest['height']
w, h = [int(v) for v in crop.split('x')] if crop else (full_w, full_h)
W, H = int(round(w * scale)), int(round(h * scale))
frames = min(frames, len(manifest['frames']))

def load(i, name, c):
  return np.fromfile(os.path.join(capture, 'frame_%04d' % i, name + '.f32'), '<f4').reshape(full_h, full_w, c)[:h, :w]

t = ref.load_tza(weights)
denoiser = ref.TemporalDenoiser(t, H, W)
motion_scale = (-0.5 * full_w, 0.5 * full_h)

def halton(i, base):
  f, r = 1.0, 0.0
  while i > 0:
    f /= base
    r += f * (i % base)
    i //= base
  return r
meta = {'width': w, 'height': h, 'outputWidth': W, 'outputHeight': H, 'motionScale': motion_scale, 'frames': []}
for i in range(frames):
  albedo, f0 = load(i, 'albedo', 3), load(i, 'f0', 3)
  inputs = {
    'color': load(i, 'diffuse', 3) * albedo + load(i, 'specular', 3) * f0,
    'diffuseAlbedo': albedo,
    'specularAlbedo': f0,
    'normal': load(i, 'normal', 3),
    'roughness': load(i, 'roughness', 1),
    'depth': -load(i, 'viewz', 1),
    'motion': np.concatenate([load(i, 'motion', 2), -load(i, 'motion_z', 1)], axis=-1),
  }
  reference = load(i, 'diffuse_ref', 3) * albedo + load(i, 'specular_ref', 3) * f0
  # the capture's jitter moves the sample off the pixel centre; OIDN 3's is the opposite offset
  jitter = [-j for j in manifest['frames'][i]['camera'].get('jitter', [0, 0])]
  if test_jitter:
    jitter = [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]
  taps = {}
  result = denoiser.denoise(inputs['color'], inputs['diffuseAlbedo'], inputs['specularAlbedo'], inputs['normal'],
                            inputs['roughness'], inputs['depth'], inputs['motion'],
                            jitter=jitter, motion_scale=motion_scale, taps=taps)
  d = os.path.join(out, 'frame%d' % i)
  os.makedirs(d, exist_ok=True)
  for name, img in inputs.items():
    img.astype('<f4').tofile(os.path.join(d, name + '.f32'))
  reference.astype('<f4').tofile(os.path.join(d, 'reference.f32'))
  result.astype('<f4').tofile(os.path.join(d, 'output.f32'))
  taps['embed'].tofile(os.path.join(d, 'embed.u8'))
  taps['features'][0].astype('<f4').tofile(os.path.join(d, 'features0.f32'))
  taps['disocclusion'].astype('<f4').tofile(os.path.join(d, 'disocclusion.f32'))
  taps['level0'].astype('<f4').tofile(os.path.join(d, 'level0.f32'))
  taps['history_hidden'].astype('<f4').tofile(os.path.join(d, 'hidden.f32'))
  meta['frames'].append({'exposure': taps['exposure'], 'jitter': list(jitter)})
  line = 'frame %d: exposure %.5f' % (i, taps['exposure'])
  if scale == 1:
    def psnr(a):
      tm = lambda x: np.clip(x / (1 + x), 0, 1) ** (1 / 2.2)
      return 10 * np.log10(1 / np.mean((tm(a) - tm(reference)) ** 2))
    line += ', PSNR noisy %.2f dB, denoised %.2f dB' % (psnr(inputs['color']), psnr(result))
  print(line, flush=True)
json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'))
