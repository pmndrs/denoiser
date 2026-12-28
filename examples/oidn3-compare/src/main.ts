// Compare slider over the recorded shoot-out sequences. Each capture is one video holding a grid
// of results (export.mjs); the canvas shows one cell left of the line and another right of it, so
// both sides are always the same frame.
import { mountShell, ui } from '../../_shared/shell';

interface Capture {
  name: string;
  file: string;
  width: number;
  height: number;
  frames: number;
  fps: number;
  cols: number;
  arms: { id: string; label: string; cell: number }[];
}

const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
const stage = document.querySelector<HTMLElement>('#stage')!;
const scrub = document.querySelector<HTMLInputElement>('#scrub')!;
const tags = { left: document.querySelector<HTMLElement>('#left-tag')!, right: document.querySelector<HTMLElement>('#right-tag')!, frame: document.querySelector<HTMLElement>('#frame-tag')! };
const statusEl = document.querySelector<HTMLElement>('#status')!;
const ctx = canvas.getContext('2d')!;
const params = new URLSearchParams(location.search);

const NOTES: Record<string, string> = {
  'classroom-strafe-jitter': 'Camera strafes through a classroom. Jittered, so the reference is anti-aliased.',
  'cornell-orbit': 'A clean Cornell box. The reference is aliased, which the temporal filter smooths away.',
  'sponza-glossy-orbit': 'Glossy floor, orbiting camera. The reference has 64 samples and is still noisy.',
  'sponza-lamps-still': 'Still camera, lamp light. Watch the walls for flicker.',
  'sponza-lamps-switch': 'The lamps go off part way through. Watch how long each filter keeps the old light.',
  'sponza-white-still-jitter': 'Still camera, jittered. Watch for flicker.',
  'sponza-white-strafe-jitter': 'Camera strafes, jittered.',
};

async function main(): Promise<void> {
  const response = await fetch('./index.json');
  if (!response.ok) throw new Error('No sequences yet. Run: node examples/oidn3-compare/export.mjs');
  const captures: Capture[] = await response.json();

  const video = document.createElement('video');
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto' });
  const state = {
    capture: captures.find((c) => c.name === params.get('capture')) ?? captures.find((c) => c.name === 'sponza-lamps-switch') ?? captures[0],
    left: params.get('left') ?? 'oidn3-temporal',
    right: params.get('right') ?? 'asvgf-final',
    split: 0.5,
    playing: params.get('play') !== '0',
    speed: 1,
  };
  (window as unknown as Record<string, unknown>).__compare = { state, video, ready: false };

  const arm = (id: string) => state.capture.arms.find((a) => a.id === id) ?? state.capture.arms[0];
  const frameOf = (t: number) => Math.min(state.capture.frames - 1, Math.floor(t * state.capture.fps + 0.01));

  function draw(): void {
    const { width: w, height: h, cols } = state.capture;
    if (video.readyState < 2) return;
    const x = Math.round(state.split * w);
    const cell = (id: string) => [(arm(id).cell % cols) * w, Math.floor(arm(id).cell / cols) * h];
    const [lx, ly] = cell(state.left);
    const [rx, ry] = cell(state.right);
    if (x > 0) ctx.drawImage(video, lx, ly, x, h, 0, 0, x, h);
    if (x < w) ctx.drawImage(video, rx + x, ry, w - x, h, x, 0, w - x, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(x - 1, 0, 2, h);
    const f = frameOf(video.currentTime);
    tags.frame.textContent = `frame ${f + 1} / ${state.capture.frames}`;
    if (document.activeElement !== scrub) scrub.value = String(f);
  }

  // redraw on every new video frame
  const tick = () => {
    draw();
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  video.addEventListener('seeked', draw);
  video.addEventListener('loadeddata', () => {
    draw();
    (window as unknown as { __compare: { ready: boolean } }).__compare.ready = true;
  });

  // a hidden tab may refuse to play; it starts on the next click
  const play = () => void video.play().catch(() => {});

  function load(): void {
    const c = state.capture;
    canvas.width = c.width;
    canvas.height = c.height;
    stage.style.maxWidth = `${Math.max(c.width, 960)}px`;
    scrub.max = String(c.frames - 1);
    video.src = `./${c.file}`;
    video.playbackRate = state.speed;
    if (state.playing) play();
    labels();
    statusEl.textContent = `${NOTES[c.name] ?? ''} ${c.width}×${c.height}, ${c.frames} frames. Video compression softens the noisiest frames a little; the numbers are in the shoot-out report.`;
  }
  function labels(): void {
    tags.left.textContent = arm(state.left).label;
    tags.right.textContent = arm(state.right).label;
  }
  const seek = (frame: number) => {
    const c = state.capture;
    video.currentTime = (((frame % c.frames) + c.frames) % c.frames + 0.5) / c.fps;
  };
  const setPlaying = (on: boolean) => {
    state.playing = on;
    if (on) play();
    else video.pause();
    playButton.textContent = on ? 'pause' : 'play';
  };

  // ---- controls -------------------------------------------------------------------------------
  const { panel } = mountShell({ id: 'oidn3-compare' });
  const armOptions = state.capture.arms.map((a) => ({ value: a.id, label: a.label }));
  const playButton = ui.button(state.playing ? 'pause' : 'play', () => setPlaying(!state.playing));
  const step = (d: number) => {
    setPlaying(false);
    seek(frameOf(video.currentTime) + d);
  };
  const playback = document.createElement('div');
  playback.style.cssText = 'display: flex; gap: 6px;';
  playback.append(playButton, ui.button('‹ frame', () => step(-1)), ui.button('frame ›', () => step(1)));
  panel.append(
    ui.group('Sequence', ui.select({ options: captures.map((c) => ({ value: c.name, label: c.name.replace(/-/g, ' ') })), value: state.capture.name, onChange: (v) => { state.capture = captures.find((c) => c.name === v)!; load(); } }).el),
    ui.group('Left', ui.select({ options: armOptions, value: state.left, onChange: (v) => { state.left = v; labels(); draw(); } }).el),
    ui.group('Right', ui.select({ options: armOptions, value: state.right, onChange: (v) => { state.right = v; labels(); draw(); } }).el),
    ui.group('Playback', playback),
    ui.group('Speed', ui.segmented({ options: [{ value: '0.25', label: '¼' }, { value: '0.5', label: '½' }, { value: '1', label: '1x' }], value: '1', onChange: (v) => { state.speed = Number(v); video.playbackRate = state.speed; } }).el),
  );

  const move = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    state.split = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    draw();
  };
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    move(e);
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.buttons) move(e);
  });
  scrub.addEventListener('input', () => {
    setPlaying(false);
    seek(Number(scrub.value));
  });
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === ' ') { e.preventDefault(); setPlaying(!state.playing); }
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });

  load();
  tick();
}

main().catch((e) => {
  statusEl.textContent = (e as Error).message;
  console.error(e);
});
