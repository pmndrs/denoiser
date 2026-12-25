"""NumPy reference of the OIDN 3.0-alpha viewport filters: RTViewportSpatialDenoise (denoise) and
RTViewportTemporalDenoiseUpscale (TemporalDenoiser).

Native OIDN 3 alpha runs only on Intel GPUs with XMX, so this is the reference our WebGPU port is
checked against. It follows the quantized runtime (devices/sycl/*.h on the oidn3 branch), not the
float training graph:

  embed     two 1x1 convolutions in FP16 with ReLU, output rounded to u8, 2x2 pixel-unshuffled
  blocks    u8 activations x s8 weights accumulated in int32, then acc * scale + bias in FP32,
            rounded to nearest even and saturated to u8 (which is the ReLU)
  features  the same accumulator stored as E3M4 8-bit floats, 2x2 pixel-shuffled
  pyramid   5 FP16 average-pooled levels of the (linear, unexposed) color
  filters   per level a softmaxed KxK kernel, a learned 2x2 upsample of the coarser level and a
            sigmoid blend, coarse to fine

Only numpy is needed. Integer accumulations go through float64 BLAS, which is exact here (the
largest accumulator is far below 2^53).
"""

import struct
import sys
import numpy as np

HLF_MAX = 65504.0

# -----------------------------------------------------------------------------
# TZA v3
# -----------------------------------------------------------------------------

_DTYPES = {'f': np.float32, 'h': np.float16, 'b': np.int8, 'B': np.uint8}


def load_tza(filename):
  data = open(filename, 'rb').read()
  magic, major, _minor, table_offset = struct.unpack_from('<HBBQ', data, 0)
  if magic != 0x41D7 or major != 3:
    raise ValueError('not a TZA v3 file')
  p = table_offset
  count, = struct.unpack_from('<I', data, p); p += 4
  tensors = {}
  for _ in range(count):
    n, = struct.unpack_from('<H', data, p); p += 2
    name = data[p:p+n].decode(); p += n
    ndims = data[p]; p += 1
    shape = struct.unpack_from('<%dI' % ndims, data, p); p += 4 * ndims
    p += ndims  # layout
    dtype = chr(data[p]); compressed = data[p+1]; p += 2
    offset, size = struct.unpack_from('<QQ', data, p); p += 16
    if compressed or dtype not in _DTYPES:
      raise ValueError('unsupported tensor encoding: ' + name)
    tensors[name] = np.frombuffer(data, _DTYPES[dtype], int(np.prod(shape)), offset).reshape(shape)
  return tensors

# -----------------------------------------------------------------------------
# Color
# -----------------------------------------------------------------------------

PU_A, PU_B, PU_C, PU_D = 1.41283765e+03, 1.64593172e+00, 4.31384981e-01, -2.94139609e-03
PU_E, PU_F, PU_G = 1.92653254e-01, 6.26026094e-03, 9.98620152e-01
PU_Y0, PU_Y1 = 1.57945760e-06, 3.22087631e-02


def pu_forward(y):
  y = y.astype(np.float32)
  return np.where(y <= PU_Y0, PU_A * y,
         np.where(y <= PU_Y1, PU_B * np.power(np.maximum(y, PU_Y0), PU_C) + PU_D,
                              PU_E * np.log(np.maximum(y, PU_Y1) + PU_F) + PU_G)).astype(np.float32)


PU_NORM_SCALE = np.float32(1.0 / pu_forward(np.array([HLF_MAX], np.float32))[0])


def autoexposure(color):
  """training/color.py autoexposure, for an HWC image."""
  max_bin, key, eps = 16, 0.18, 1e-8
  L = 0.212671 * color[..., 0] + 0.715160 * color[..., 1] + 0.072169 * color[..., 2]
  H, W = L.shape
  nh, nw = (H + max_bin - 1) // max_bin, (W + max_bin - 1) // max_bin
  bins = []
  for i in range(nh):
    h0, h1 = i * H // nh, (i + 1) * H // nh
    for j in range(nw):
      w0, w1 = j * W // nw, (j + 1) * W // nw
      bins.append(L[h0:h1, w0:w1].mean())
  bins = np.array(bins, np.float64)
  bins = bins[bins > eps]
  if bins.size == 0:
    return 1.0
  exposure = float(key / np.exp2(np.log2(bins).mean()))
  return exposure if np.isfinite(exposure) and exposure > 0 else 1.0

# -----------------------------------------------------------------------------
# E3M4
# -----------------------------------------------------------------------------

EXP_BITS, MANT_BITS, EXP_BIAS = 3, 4, 2
EXP_MAX = 2**EXP_BITS - 1
SIGN_BIT = 2**(EXP_BITS + MANT_BITS)
MAG_MAX = (2**(MANT_BITS + 1) - 1) << (EXP_MAX - 1)
E3M4_STEP = 2.0**(1 - EXP_BIAS - MANT_BITS)  # 1/32


def e3m4_encode(v):
  """v is in units of the smallest step (the fe_conv scale and bias include it)."""
  mag = np.minimum(np.abs(v.astype(np.float32)), MAG_MAX)
  shift = np.zeros(mag.shape, np.int32)
  for e in range(2, EXP_MAX + 1):
    shift += mag >= (2**MANT_BITS << (e - 1))
  code = (shift << MANT_BITS) + np.rint(mag / (1 << shift)).astype(np.int32)
  return np.where(np.signbit(v), code + SIGN_BIT, code).astype(np.uint8)


def e3m4_decode(code):
  code = code.astype(np.int32)
  exp = (code >> MANT_BITS) & EXP_MAX
  mant = code & (2**MANT_BITS - 1)
  mag = np.where(exp > 0, (2**MANT_BITS + mant) << np.maximum(exp - 1, 0), mant)
  x = mag.astype(np.float32) * np.float32(E3M4_STEP)
  return np.where(code >= SIGN_BIT, -x, x).astype(np.float32)

# -----------------------------------------------------------------------------
# Network
# -----------------------------------------------------------------------------


def quantize_u8(x):
  return np.clip(np.rint(x), 0, 255).astype(np.uint8)


def conv_acc(x, weight):
  """Integer accumulator of a zero-padded convolution. x: HWC u8, weight: OIHW s8 -> HWO int64."""
  O, I, KH, KW = weight.shape
  H, W, _ = x.shape
  ph, pw = KH // 2, KW // 2
  xp = np.zeros((H + 2 * ph, W + 2 * pw, I), np.float64)
  xp[ph:ph+H, pw:pw+W] = x
  acc = np.zeros((H, W, O), np.float64)
  for kh in range(KH):
    for kw in range(KW):
      acc += xp[kh:kh+H, kw:kw+W] @ weight[:, :, kh, kw].astype(np.float64).T
  return acc


def affine(acc, t, name):
  """acc * scale + bias per output channel, in FP32."""
  return acc.astype(np.float32) * t[name + '.scale'] + t[name + '.bias']


def max_pool(x):
  H, W, C = x.shape
  return x.reshape(H // 2, 2, W // 2, 2, C).max(axis=(1, 3))


def upsample_add(up, skip):
  up = up.repeat(2, axis=0).repeat(2, axis=1)
  return np.minimum(up.astype(np.int32) + skip.astype(np.int32), 255).astype(np.uint8)


def pixel_shuffle(x):
  """HWC with 4F channels -> (2H, 2W, F): channel 4f + 2i + j goes to pixel (2h + i, 2w + j)."""
  H, W, C = x.shape
  F = C // 4
  return x.reshape(H, W, F, 2, 2).transpose(0, 3, 1, 4, 2).reshape(2 * H, 2 * W, F)


def pixel_unshuffle(x):
  H, W, C = x.shape
  return x.reshape(H // 2, 2, W // 2, 2, C).transpose(0, 2, 4, 1, 3).reshape(H // 2, W // 2, 4 * C)


def embed(t, x):
  """x: HWC FP32 fe_input. Returns the u8 activations at half resolution."""
  wa = t['embed.conv_a.weight'][:, :, 0, 0].astype(np.float32)
  wb = t['embed.conv_b.weight'][:, :, 0, 0].astype(np.float32)
  x = x.astype(np.float16).astype(np.float32)
  a = np.maximum(x @ wa.T + t['embed.conv_a.bias'], 0).astype(np.float16).astype(np.float32)
  b = a @ wb.T + t['embed.conv_b.bias']
  return pixel_unshuffle(quantize_u8(b))


def conv_block(t, name, x, expd=True, proj=True, fe=False, pool=False):
  """Returns (output u8 or None, decoded features FP32 or None)."""
  spat = quantize_u8(affine(conv_acc(x, t[name + '.spat_conv.weight']), t, name + '.spat_conv'))
  out = spat
  if expd:
    out = quantize_u8(affine(conv_acc(spat, t[name + '.expd_conv.weight']), t, name + '.expd_conv'))
    if proj:
      r = affine(conv_acc(out, t[name + '.proj_conv.weight']), t, name + '.proj_conv')
      r = r + spat.astype(np.float32) * t[name + '.proj_conv.residual_scale'][0]
      out = quantize_u8(r)
  feat = None
  if fe:
    f = affine(conv_acc(out, t[name + '.fe_conv.weight']), t, name + '.fe_conv')
    feat = e3m4_decode(pixel_shuffle(e3m4_encode(f)))
  if expd and not proj:
    return None, feat
  return (max_pool(out) if pool else out), feat


def unet(t, fe_input, taps=None):
  """fe_input: padded HWC. Returns the decoded features of the 5 levels, finest first."""
  x = skip0 = embed(t, fe_input)
  x = skip1 = conv_block(t, 'enc0', x, pool=True)[0]
  x = skip2 = conv_block(t, 'enc1', x, pool=True)[0]
  x = skip3 = conv_block(t, 'enc2', x, pool=True)[0]
  x = conv_block(t, 'enc3', x, pool=True)[0]
  x = conv_block(t, 'enc4a', x, expd=False)[0]
  x, f4 = conv_block(t, 'enc4b', x, expd=False, fe=True)
  x, f3 = conv_block(t, 'dec3', upsample_add(x, skip3), fe=True)
  x, f2 = conv_block(t, 'dec2', upsample_add(x, skip2), fe=True)
  x, f1 = conv_block(t, 'dec1', upsample_add(x, skip1), fe=True)
  _, f0 = conv_block(t, 'dec0', upsample_add(x, skip0), proj=False, fe=True)
  if taps is not None:
    taps.update(embed=skip0, skip1=skip1, skip2=skip2, skip3=skip3)
  return [f0, f1, f2, f3, f4]

# -----------------------------------------------------------------------------
# Kernel-predicting pyramid
# -----------------------------------------------------------------------------


def softmax(x):
  e = np.exp(x - x.max(axis=-1, keepdims=True))
  return (e / e.sum(axis=-1, keepdims=True)).astype(np.float32)


def sigmoid(x):
  return (1.0 / (1.0 + np.exp(-x))).astype(np.float32)


def f16(x):
  return x.astype(np.float16).astype(np.float32)


def kernel_filter(img, logits, K):
  H, W, _ = img.shape
  w = softmax(logits)
  p = K // 2
  pad = np.pad(img, ((p, p), (p, p), (0, 0)), mode='edge')
  out = np.zeros_like(img, dtype=np.float32)
  for j in range(K):
    for i in range(K):
      out += pad[j:j+H, i:i+W] * w[..., j*K+i, None]
  return out


def kernel_upsample(coarse, logits):
  H, W, _ = coarse.shape
  w = softmax(logits)
  h = (np.arange(2 * H) - 1) // 2
  x = (np.arange(2 * W) - 1) // 2
  out = np.zeros((2 * H, 2 * W, coarse.shape[2]), np.float32)
  for j in range(2):
    for i in range(2):
      tap = coarse[np.clip(h + j, 0, H - 1)[:, None], np.clip(x + i, 0, W - 1)[None, :]]
      out += tap * w[..., j*2+i, None]
  return out


def padded_size(H, W, alignment=32):
  up = lambda v: (v + alignment - 1) // alignment * alignment
  return up(H), max(up(W), 2 * alignment)


def denoise(t, color, albedo, normal, exposure=None, K=5, taps=None):
  """color/albedo/normal: HWC FP32 (normal in [-1, 1]). Returns the denoised HWC FP32 color."""
  H, W, _ = color.shape
  PH, PW = padded_size(H, W)
  if exposure is None:
    exposure = autoexposure(color)

  col = np.clip(np.nan_to_num(color * np.float32(exposure), nan=0.0, posinf=np.finfo(np.float32).max),
                0, np.finfo(np.float32).max)
  fe_input = np.zeros((PH, PW, 9), np.float32)
  fe_input[:H, :W, 0:3] = pu_forward(col) * PU_NORM_SCALE
  fe_input[:H, :W, 3:6] = np.clip(np.nan_to_num(albedo, nan=0.0), 0, 1)
  fe_input[:H, :W, 6:9] = np.clip(np.nan_to_num(normal, nan=0.0), -1, 1) * 0.5 + 0.5

  f = unet(t, fe_input, taps)

  # Pyramid of the linear color, replicated into the padding
  main = np.clip(np.nan_to_num(color, nan=0.0, posinf=HLF_MAX), 0, HLF_MAX)
  levels = [f16(np.pad(main, ((0, PH - H), (0, PW - W), (0, 0)), mode='edge'))]
  for _ in range(4):
    p = levels[-1]
    h, w, c = p.shape
    levels.append(f16(p.reshape(h // 2, 2, w // 2, 2, c).sum(axis=(1, 3)) * np.float32(0.25)))

  KK = K * K
  out = f16(kernel_filter(levels[4], f[4][..., :KK], K))
  for lvl in (3, 2, 1, 0):
    filtered = kernel_filter(levels[lvl], f[lvl][..., :KK], K)
    up = kernel_upsample(out, f[lvl][..., KK:KK+4])
    out = filtered + sigmoid(f[lvl][..., KK+4:KK+5]) * (up - filtered)
    if lvl:
      out = f16(out)
    if taps is not None:
      taps['level%d' % lvl] = out
  if taps is not None:
    taps.update(features=f, exposure=exposure)
  return f16(np.maximum(out[:H, :W], 0))

# -----------------------------------------------------------------------------
# Temporal denoise + upscale (RTViewportTemporalDenoiseUpscale)
# -----------------------------------------------------------------------------

FLT_MAX = np.finfo(np.float32).max
FLT_MIN = np.finfo(np.float32).tiny
F = np.float32

# fe_input channels of the recurrent model (core/kpunet_model.h)
IN_COLOR, IN_ALBEDO, IN_SPECULAR, IN_NORMAL, IN_ROUGHNESS = 0, 3, 6, 9, 12
IN_DISOCC, IN_SLOPE, IN_COORD, IN_SPEED, IN_PREV_OUT, IN_PREV_HIDDEN, IN_C = 13, 14, 15, 17, 19, 22, 26
# features of the finest level: group A (output filter), then group B (pyramid)
FEAT_A = 14
B_HIDDEN, B_HIDDEN_BLEND, B_GATE, B_RESAMPLE, B_HIST = 0, 4, 5, 6, 15


def nan_to_zero(x):
  return np.where(np.isnan(x), F(0), x).astype(np.float32)


def catmull_rom(t):
  t2 = t * t
  return [t * (F(-0.5) + t * (F(1.0) - F(0.5) * t)),
          F(1.0) + t2 * (F(-2.5) + F(1.5) * t),
          t * (F(0.5) + t * (F(2.0) - F(1.5) * t)),
          t2 * (F(-0.5) + F(0.5) * t)]


class TemporalDenoiser:
  """The recurrent filter. Create once, call denoise() per frame; history lives in the object.

  Inputs are at the render resolution (h, w); the output is (H, W), 1x to 3x larger per axis.
  motion is HWC with 3 channels: the offset in input pixels (after motion_scale) from a pixel to
  where it was in the previous frame, and the depth delta. depth is linear (camera space).
  """

  def __init__(self, t, out_height, out_width):
    self.t = t
    self.H, self.W = out_height, out_width
    self.accum_scale = F(t['accum_scale'][0])
    self.disocc_threshold = F(t['disocclusion_threshold'][0])
    self.reset()

  def reset(self):
    self.frame = 0
    self.prev_jitter = (F(0), F(0))
    self.prev_auto = False
    self.exposure = 1.0
    self.history_output = None
    self.history_hidden = None
    self.prev_depth = None

  def _autoexposure(self, color):
    """Smoothed over time: 5% of the new brightness (1 / exposure) per frame."""
    max_bin, key, eps = 16, 0.18, 1e-8
    L = 0.212671 * color[..., 0] + 0.715160 * color[..., 1] + 0.072169 * color[..., 2]
    H, W = L.shape
    nh, nw = (H + max_bin - 1) // max_bin, (W + max_bin - 1) // max_bin
    bins = np.array([L[i * H // nh:(i + 1) * H // nh, j * W // nw:(j + 1) * W // nw].mean()
                     for i in range(nh) for j in range(nw)], np.float64)
    bins = bins[bins > eps]
    weight = 0.05 if self.prev_auto else 1.0
    prev = self.exposure if weight < 1 else 1.0
    value = float(key / np.exp2(np.log2(bins).mean())) if bins.size else prev
    if not (value > 0 and value <= FLT_MAX):
      value = prev
    if weight < 1:
      value = 1.0 / (weight / value + (1.0 - weight) / prev)
    return value

  def _disocclusion(self, depth, motion, jitter, motion_scale, threshold):
    """Returns (dilated motion x, y, disocclusion, depth slope) rounded to FP16; updates prev_depth."""
    h, w = depth.shape
    d = depth.astype(np.float32)
    d = np.where((d > 0) & (d < FLT_MAX), d, FLT_MAX).astype(np.float32)
    with np.errstate(invalid='ignore', over='ignore'):
      mx = np.clip(nan_to_zero(motion[..., 0] * motion_scale[0]), -HLF_MAX, HLF_MAX).astype(np.float32)
      my = np.clip(nan_to_zero(motion[..., 1] * motion_scale[1]), -HLF_MAX, HLF_MAX).astype(np.float32)
      mz = np.clip(nan_to_zero(motion[..., 2]), -FLT_MAX, FLT_MAX).astype(np.float32)
      dcur = (d + mz).astype(np.float32)

    ys, xs = np.arange(h), np.arange(w)
    dil_d, dil_cur, dil_mx, dil_my = d.copy(), dcur.copy(), mx.copy(), my.copy()
    for dy, dx in ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)):
      iy = np.clip(ys + dy, 0, h - 1)[:, None]
      ix = np.clip(xs + dx, 0, w - 1)[None, :]
      closer = d[iy, ix] < dil_d
      dil_d = np.where(closer, d[iy, ix], dil_d)
      dil_mx = np.where(closer, mx[iy, ix], dil_mx)
      dil_my = np.where(closer, my[iy, ix], dil_my)
      dil_cur = np.where(dcur[iy, ix] < dil_cur, dcur[iy, ix], dil_cur)
    dil_cur = np.minimum(dil_cur, FLT_MAX).astype(np.float32)
    slope = ((d - dil_d) / np.maximum(d, FLT_MIN)).astype(np.float32)

    x = xs[None, :].astype(np.float32) + (dil_mx + (self.prev_jitter[0] - jitter[0]))
    y = ys[:, None].astype(np.float32) + (dil_my + (self.prev_jitter[1] - jitter[1]))
    x0f, y0f = np.floor(x), np.floor(y)
    fx, fy = (x - x0f).astype(np.float32), (y - y0f).astype(np.float32)
    x0 = np.clip(x0f, -2**30, 2**30).astype(np.int64)
    y0 = np.clip(y0f, -2**30, 2**30).astype(np.int64)
    disocc = np.zeros((h, w), np.float32)
    for iy, wy in ((0, F(1) - fy), (1, fy)):
      for ix, wx in ((0, F(1) - fx), (1, fx)):
        tx, ty = x0 + ix, y0 + iy
        prev = self.prev_depth[np.clip(ty, 0, h - 1), np.clip(tx, 0, w - 1)]
        with np.errstate(invalid='ignore', over='ignore', divide='ignore'):
          q = (dil_cur - prev) / np.maximum(prev, F(1e-7))
          tap = (np.abs(q) < threshold) & (tx >= 0) & (tx < w) & (ty >= 0) & (ty < h)
        disocc += tap.astype(np.float32) * (wx * wy)
    disocc = np.maximum(disocc, 0)
    self.prev_depth = dil_d
    return f16(dil_mx), f16(dil_my), f16(disocc), f16(slope)

  def _warp(self, history, px, py):
    """4x4 Catmull-Rom at (py, px) of an HWC history, clamped to the range of the inner 2x2 taps."""
    H, W, _ = history.shape
    x0f, y0f = np.floor(px), np.floor(py)
    wx = catmull_rom((px - x0f).astype(np.float32))
    wy = catmull_rom((py - y0f).astype(np.float32))
    x0 = np.clip(x0f, -2**30, 2**30).astype(np.int64)
    y0 = np.clip(y0f, -2**30, 2**30).astype(np.int64)
    total = np.zeros(px.shape + (history.shape[2],), np.float32)
    lo = hi = None
    for kh in range(4):
      ty = y0 + (kh - 1)
      in_y = (ty >= 0) & (ty < H)
      for kw in range(4):
        tx = x0 + (kw - 1)
        inside = in_y & (tx >= 0) & (tx < W)
        weight = np.where(inside, wx[kw] * wy[kh], F(0)).astype(np.float32)
        value = history[np.clip(ty, 0, H - 1), np.clip(tx, 0, W - 1)]
        total += value * weight[..., None]
        if kh in (1, 2) and kw in (1, 2):
          value = np.where(inside[..., None], value, F(0))  # inner taps outside the image are 0
          lo = value if lo is None else np.minimum(lo, value)
          hi = value if hi is None else np.maximum(hi, value)
    return np.minimum(np.maximum(total, lo), hi).astype(np.float32)

  def denoise(self, color, diffuse_albedo, specular_albedo, normal, roughness, depth, motion,
              jitter=(0.0, 0.0), motion_scale=(1.0, 1.0), exposure=None, taps=None):
    t, H, W = self.t, self.H, self.W
    h, w, C = color.shape
    PH, PW = padded_size(H, W)
    jitter = (F(jitter[0]), F(jitter[1]))
    first = self.frame == 0
    if first:
      self.history_output = np.zeros((H, W, C), np.float32)
      self.history_hidden = np.zeros((H, W, 4), np.float32)
      self.prev_depth = np.zeros((h, w), np.float32)
    auto = exposure is None
    if auto:
      exposure = self._autoexposure(color)
      self.exposure = exposure
    exposure = F(exposure)
    inv_scale = (F(w) / F(W), F(h) / F(H))
    upscale = (F(1) / inv_scale[0], F(1) / inv_scale[1])
    mscale = (F(0), F(0)) if first else (F(motion_scale[0]), F(motion_scale[1]))
    accum = F(0) if first else self.accum_scale
    threshold = F(0) if first else self.disocc_threshold

    dmx, dmy, disocc, slope = self._disocclusion(depth[..., 0] if depth.ndim == 3 else depth, motion,
                                                 jitter, mscale, threshold)

    # Nearest input pixel of every output pixel (unjittered, clamped to the edge)
    xs = (np.arange(W, dtype=np.float32) + F(0.5)) * inv_scale[0] + jitter[0]
    ys = (np.arange(H, dtype=np.float32) + F(0.5)) * inv_scale[1] + jitter[1]
    xf, yf = np.floor(xs), np.floor(ys)
    sx = np.clip(xf.astype(np.int64), 0, w - 1)[None, :]
    sy = np.clip(yf.astype(np.int64), 0, h - 1)[:, None]

    x = np.zeros((H, W, IN_C), np.float32)
    with np.errstate(invalid='ignore', over='ignore'):
      col = np.clip(nan_to_zero(color[sy, sx, :3] * exposure), 0, FLT_MAX)
      x[..., IN_COLOR:IN_COLOR+3] = pu_forward(col) * PU_NORM_SCALE
      x[..., IN_ALBEDO:IN_ALBEDO+3] = np.clip(nan_to_zero(diffuse_albedo[sy, sx]), 0, 1)
      x[..., IN_SPECULAR:IN_SPECULAR+3] = np.clip(nan_to_zero(specular_albedo[sy, sx]), 0, 1)
      x[..., IN_NORMAL:IN_NORMAL+3] = np.clip(nan_to_zero(normal[sy, sx]), -1, 1) * F(0.5) + F(0.5)
      rgh = roughness[..., 0] if roughness.ndim == 3 else roughness
      x[..., IN_ROUGHNESS] = np.clip(nan_to_zero(rgh[sy, sx]), 0, 1)
      x[..., IN_DISOCC] = disocc[sy, sx]
      x[..., IN_SLOPE] = slope[sy, sx]
      x[..., IN_COORD] = (xs - xf)[None, :]
      x[..., IN_COORD+1] = (ys - yf)[:, None]
      rmx = np.clip(nan_to_zero(motion[sy, sx, 0] * mscale[0]), -HLF_MAX, HLF_MAX) * upscale[0]
      rmy = np.clip(nan_to_zero(motion[sy, sx, 1] * mscale[1]), -HLF_MAX, HLF_MAX) * upscale[1]
      speed = np.sqrt(rmx * rmx + rmy * rmy).astype(np.float32)
      x[..., IN_SPEED] = np.clip(speed, 0, 1)
      x[..., IN_SPEED+1] = np.clip(speed * F(1.0 / 64.0), 0, 1)

      # Previous output and hidden state, warped by the dilated motion
      px = np.arange(W, dtype=np.float32)[None, :] + dmx[sy, sx] * upscale[0]
      py = np.arange(H, dtype=np.float32)[:, None] + dmy[sy, sx] * upscale[1]
      warped_out = self._warp(self.history_output, px, py)
      warped_hidden = self._warp(self.history_hidden, px, py)
      prev_rgb = warped_out[..., [0, min(1, C - 1), min(2, C - 1)]]
      x[..., IN_PREV_OUT:IN_PREV_OUT+3] = pu_forward(np.clip(nan_to_zero(prev_rgb * exposure), 0, FLT_MAX)) * PU_NORM_SCALE
      x[..., IN_PREV_HIDDEN:IN_PREV_HIDDEN+4] = warped_hidden
    warped_out, warped_hidden = f16(warped_out), f16(warped_hidden)

    fe_input = np.zeros((PH, PW, IN_C), np.float32)
    fe_input[:H, :W] = x
    f = unet(t, fe_input, taps)

    # Level 0 of the pyramid: learned 3x3 resample of the color, blended with the warped history
    fb = f[0][:H, :W, FEAT_A:]
    gate = sigmoid(fb[..., B_GATE])
    h_new = sigmoid(fb[..., B_HIDDEN:B_HIDDEN+4])
    h_weight = sigmoid(fb[..., B_HIDDEN_BLEND]) * gate * accum
    self.history_hidden = f16(h_new + h_weight[..., None] * (warped_hidden - h_new))

    tap_w = softmax(fb[..., B_RESAMPLE:B_RESAMPLE+9])
    with np.errstate(invalid='ignore'):
      main = np.clip(nan_to_zero(color), 0, HLF_MAX).astype(np.float32)
    x0 = xf.astype(np.int64)[None, :]
    y0 = yf.astype(np.int64)[:, None]
    v = np.zeros((H, W, C), np.float32)
    for kh in range(3):
      ty = np.clip(y0 + kh - 1, 0, h - 1)
      for kw in range(3):
        tx = np.clip(x0 + kw - 1, 0, w - 1)
        v += main[ty, tx] * tap_w[..., kh * 3 + kw, None]
    hist_w = sigmoid(fb[..., B_HIST]) * gate * accum
    level0 = f16(v + hist_w[..., None] * (warped_out - v))

    levels = [np.pad(level0, ((0, PH - H), (0, PW - W), (0, 0)), mode='edge')]
    for _ in range(4):
      p = levels[-1]
      ph, pw, c = p.shape
      levels.append(f16(p.reshape(ph // 2, 2, pw // 2, 2, c).sum(axis=(1, 3)) * F(0.25)))

    K, KK = 3, 9
    out = f16(kernel_filter(levels[4], f[4][..., :KK], K))
    for lvl in (3, 2, 1, 0):
      filtered = kernel_filter(levels[lvl], f[lvl][..., :KK], K)
      up = kernel_upsample(out, f[lvl][..., KK:KK+4])
      out = filtered + sigmoid(f[lvl][..., KK+4:KK+5]) * (up - filtered)
      if lvl:
        out = f16(out)
    out = out[:H, :W]
    self.history_output = f16(out)  # before the clamp to >= 0

    if taps is not None:
      taps.update(features=f, exposure=float(exposure), fe_input=x, level0=level0,
                  disocclusion=np.stack([dmx, dmy, disocc, slope], axis=-1),
                  history_hidden=self.history_hidden, history_output=self.history_output)
    self.prev_jitter = jitter
    self.prev_auto = auto
    self.frame += 1
    return f16(np.maximum(out, 0))

# -----------------------------------------------------------------------------
# PFM I/O and CLI
# -----------------------------------------------------------------------------


def load_pfm(filename):
  with open(filename, 'rb') as file:
    kind = file.readline().strip()
    w, h = map(int, file.readline().split())
    scale = float(file.readline())
    c = 3 if kind == b'PF' else 1
    data = np.frombuffer(file.read(), '<f4' if scale < 0 else '>f4').reshape(h, w, c)
  return np.ascontiguousarray(data[::-1]).astype(np.float32)  # PFM rows are bottom to top


def save_pfm(filename, image):
  h, w, _ = image.shape
  with open(filename, 'wb') as file:
    file.write(b'PF\n%d %d\n-1.0\n' % (w, h))
    file.write(np.ascontiguousarray(image[::-1]).astype('<f4').tobytes())


if __name__ == '__main__':
  import argparse
  parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
  parser.add_argument('weights')
  parser.add_argument('color')
  parser.add_argument('albedo')
  parser.add_argument('normal')
  parser.add_argument('-o', '--output', default='ref_oidn3.pfm')
  parser.add_argument('--exposure', type=float)
  args = parser.parse_args()

  t = load_tza(args.weights)
  taps = {}
  out = denoise(t, load_pfm(args.color), load_pfm(args.albedo), load_pfm(args.normal),
                exposure=args.exposure, taps=taps)
  save_pfm(args.output, out)
  print('exposure %.6f, output %s %s' % (taps['exposure'], out.shape, args.output), file=sys.stderr)
