// The cards of explain.html: one per option, in plain words. A card says what goes wrong, what the option does, what
// to look at, and the one line that turns it on (or off, when it is on by default). `off` / `on` are the `denoiser` options of
// the left and right half. Both are written out in full: since phase 3 some of these options are on by default, so an empty
// `{}` no longer means off.
export type Scenario = 'still' | 'occluder' | 'orbit';
export type Opts = Record<string, unknown>;

export interface Card {
  id: string;
  title: string;
  /** What the problem is and what the option does (two or three plain sentences), and whether it is on by default. */
  what: string;
  /** What to look at. */
  look: string;
  /** Which denoiser the card runs: realtimeDiffuse, realtimeShadows or realtimeSpecular. */
  node: 'diffuse' | 'shadow' | 'specular';
  off: Opts;
  on: Opts;
  /** What changes in the scene when the card opens. */
  scenario: Scenario;
  /** Does flipping the light change this signal? (The shadow signal is visibility only.) */
  light: boolean;
  snippet: string;
  /** 'cost': same picture on both halves, the point is time. */
  kind?: 'cost';
  /** 'tiles': tint the tiles that skip work; 'host': a button that times the CPU per frame. */
  extra?: 'tiles' | 'host';
  /** Shown instead of a live view. */
  placeholder?: string;
}

export const CARDS: Card[] = [
  {
    id: 'stabilize', title: 'Stabilization: calm or quick?', node: 'diffuse', scenario: 'still', light: true,
    what: 'A denoised picture still shimmers a little from frame to frame. stabilize averages the finished picture over time, so a still view settles down. It is on by default for diffuse now. The price is lag: after a change it takes a few frames longer to catch up. Turn it off if you want the quickest reaction.',
    look: 'Hold still and watch the floor and the walls: the left half is stabilize off, the right half is the default. Then flip the light and see which half catches up first.',
    off: { stabilize: false }, on: { stabilize: true },
    snippet: '// on by default for diffuse; to turn it off:\nrealtimeDiffuse(radiance, { ...guides, hitDistance, denoiser: { stabilize: false } })\n// to tune it: { stabilizeAlpha: 0.15, stabilizeClip: 0.75 }',
  },
  {
    id: 'anti-lag-robust', title: 'Anti-lag that ignores plain noise', node: 'diffuse', scenario: 'still', light: true,
    what: 'Anti-lag drops old history when the light really changes, so the picture does not smear. But noise can look like a change, so history gets dropped for nothing and the picture gets grainier. antiLagRobust checks a change against the local noise first. It is off by default for diffuse: on a path-traced scene it kept the old light a frame longer after a lamp switch and took about twice as long to settle. Reflections have it on (see the last card).',
    look: 'Hold still and watch the grain on the walls: the left half is antiLagRobust off (the default), the right half is on. Then flip the light and see whether the right half lags behind. Be warned: the difference is tiny in this room (well under one brightness level), so the halves look the same. The measured gain is a few percent less grain on busier scenes. Stabilization is off on both halves, so only the anti-lag differs.',
    off: { stabilize: false, antiLagRobust: false }, on: { stabilize: false, antiLagRobust: true },
    snippet: '// off by default for diffuse; to turn it on:\nrealtimeDiffuse(radiance, { ...guides, hitDistance, denoiser: { antiLagRobust: true } })\n// it then uses { antiLagTemporalNoise: 0.25, antiLagPersistence: 0 }',
  },
  {
    id: 'shadow-significance', title: 'Shadow anti-lag: only real changes', node: 'shadow', scenario: 'occluder', light: false,
    what: 'The shadow filter restarts a pixel when the new rays disagree with its history. With one ray per pixel they disagree by chance, so single pixels pop. antiLagSignificance only restarts when the difference is bigger than chance. It is off by default.',
    look: 'Watch the soft edge of the knot’s shadow while the knot turns. Fewer pixels should pop on the right, and the shadow should still keep up.',
    off: { antiLagSignificance: 0 }, on: { antiLagSignificance: 1 },
    snippet: '// off by default; to turn it on:\nrealtimeShadows(visibility, { ...guides, hitDistance, light, denoiser: { antiLagSignificance: 1 } })',
  },
  {
    id: 'shadow-stabilizer', title: 'A shadow stabilizer that knows the noise', node: 'shadow', scenario: 'orbit', light: false,
    what: 'The shadow stabilizer smooths the finished shadow over time, but only where it looks like last frame. In noisy soft edges that test is too strict and the smoothing switches off. stabilizeBoxSigma widens the test by the noise level and leaves hard edges alone. It is off by default.',
    look: 'Let the camera orbit and watch the soft shadows. They should shimmer less on the right, and the hard contact edges should stay crisp.',
    off: { stabilizeBoxSigma: 0 }, on: { stabilizeBoxSigma: 1 },
    snippet: '// off by default; to turn it on:\nrealtimeShadows(visibility, { ...guides, hitDistance, light, denoiser: { stabilizeBoxSigma: 1 } })',
  },
  {
    id: 'fast-path', title: 'Skip the boring tiles', node: 'shadow', scenario: 'orbit', light: false, kind: 'cost', extra: 'tiles',
    what: 'Where a tile of the shadow is fully lit or fully dark there is nothing to filter. uniformFastPath skips the work there and gives exactly the same picture. It is on by default now. This one is about cost, not looks.',
    look: 'The two halves should be identical. The green tiles on the right are the ones that can skip (an estimate); compare the GPU ms of the two halves.',
    off: { uniformFastPath: false }, on: { uniformFastPath: true },
    snippet: '// on by default; to turn it off:\nrealtimeShadows(visibility, { ...guides, hitDistance, light, denoiser: { uniformFastPath: false } })',
  },
  {
    id: 'timestamps', title: 'GPU timers are opt-in now', node: 'diffuse', scenario: 'still', light: true, kind: 'cost', extra: 'host',
    what: 'Timestamps give you GPU ms per pass, but they split the work into many small passes, which gives the CPU a little more to record every frame. For the diffuse and specular filters they are off unless you ask (the shadow filter still has them on). Turn them on only when you want to read GPU ms.',
    look: 'The pictures are identical. Press measure to compare the CPU time per frame with and without. The difference is small and noisy, so try it on your own device.',
    off: { timestamps: false }, on: { timestamps: true },
    snippet: 'realtimeDiffuse(radiance, { ...guides, hitDistance, denoiser: { timestamps: true } })  // then read denoiser.gpuTimings',
  },
  {
    id: 'reflections', title: 'Reflections: a longer memory on shiny floors', node: 'specular', scenario: 'orbit', light: false,
    what: 'A reflection slides across a shiny surface when the camera moves, so the filter keeps only a frame or two of history there and the reflection stays noisy. specularMirrorHistory keeps at least that many frames and clips the old picture to what this frame sees, so it cannot smear. It is off by default and not measured on real mirrors yet. Its partner specularMinAlpha only acts on perfect mirrors (roughness near 0); this room has none (the floor has roughness 0.12), so it has no half here.',
    look: 'Let the camera orbit and watch the reflections in the floor. They may look calmer on the right. If the halves look the same to you, believe your eyes: this room is a weak test.',
    off: { specularMirrorHistory: 1 }, on: { specularMirrorHistory: 8 },
    snippet: '// off by default; to turn it on:\nrealtimeSpecular(radiance, { ...guides, roughness, denoiser: { specularMirrorHistory: 8 } })\n// perfect mirrors only: { specularMinAlpha: 0.001 }',
  },
  {
    id: 'specular-anti-lag', title: 'Reflections: anti-lag that ignores noise', node: 'specular', scenario: 'still', light: false,
    what: 'The same antiLagRobust idea for reflections. It is on by default now, with its own values for specular (antiLagTemporalNoise 0, antiLagPersistence 0.15), chosen to keep detail while shimmering a little less. Stabilization stays off for reflections: it calms them a lot but washes out detail.',
    look: 'Hold still and watch the reflection in the floor: the left half is antiLagRobust off, the right half is the default. The gain is small (a few percent calmer), so the halves may look nearly the same.',
    off: { antiLagRobust: false }, on: { antiLagRobust: true },
    snippet: '// on by default; to turn it off:\nrealtimeSpecular(radiance, { ...guides, roughness, denoiser: { antiLagRobust: false } })\n// to tune it: { antiLagTemporalNoise: 0, antiLagPersistence: 0.15 }',
  },
];
