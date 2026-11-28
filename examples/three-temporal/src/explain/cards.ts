// The cards of explain.html: one per option, in plain words. A card says what goes wrong, what the option does, what
// to look at, and the one line that turns it on. `off` / `on` are the `denoiser` options of the left and right half.
export type Scenario = 'still' | 'occluder' | 'orbit';
export type Opts = Record<string, unknown>;

export interface Card {
  id: string;
  title: string;
  /** What the problem is and what the option does (two or three plain sentences). */
  what: string;
  /** What to look at. */
  look: string;
  /** Which denoiser the card runs: realtimeDiffuse or realtimeShadows. Absent on a placeholder. */
  node?: 'diffuse' | 'shadow';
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
    what: 'A denoised picture still shimmers a little from frame to frame. stabilize averages the finished picture over time, so a still view settles down. The price is lag: after a change it takes a few frames longer to catch up.',
    look: 'Hold still and watch the floor and the walls. Then flip the light and see which half catches up first.',
    off: {}, on: { stabilize: true },
    snippet: 'realtimeDiffuse(radiance, { ...guides, hitDistance, denoiser: { stabilize: true } })',
  },
  {
    id: 'anti-lag-robust', title: 'Anti-lag that ignores plain noise', node: 'diffuse', scenario: 'still', light: true,
    what: 'Anti-lag drops old history when the light really changes, so the picture does not smear. But noise can look like a change, so history gets dropped for nothing and the picture gets grainier. antiLagRobust checks a change against the local noise first.',
    look: 'Hold still and watch the grain on the walls. Then flip the light: both halves should still react quickly.',
    off: {}, on: { antiLagRobust: true },
    snippet: 'realtimeDiffuse(radiance, { ...guides, hitDistance, denoiser: { antiLagRobust: true } })',
  },
  {
    id: 'shadow-significance', title: 'Shadow anti-lag: only real changes', node: 'shadow', scenario: 'occluder', light: false,
    what: 'The shadow filter restarts a pixel when the new rays disagree with its history. With one ray per pixel they disagree by chance, so single pixels pop. antiLagSignificance only restarts when the difference is bigger than chance.',
    look: 'Watch the soft edge of the knot’s shadow while the knot turns. Fewer pixels should pop on the right, and the shadow should still keep up.',
    off: {}, on: { antiLagSignificance: 1 },
    snippet: 'realtimeShadows(visibility, { ...guides, hitDistance, light, denoiser: { antiLagSignificance: 1 } })',
  },
  {
    id: 'shadow-stabilizer', title: 'A shadow stabilizer that knows the noise', node: 'shadow', scenario: 'orbit', light: false,
    what: 'The shadow stabilizer smooths the finished shadow over time, but only where it looks like last frame. In noisy soft edges that test is too strict and the smoothing switches off. stabilizeBoxSigma widens the test by the noise level and leaves hard edges alone.',
    look: 'Let the camera orbit and watch the soft shadows. They should shimmer less on the right, and the hard contact edges should stay crisp.',
    off: {}, on: { stabilizeBoxSigma: 1 },
    snippet: 'realtimeShadows(visibility, { ...guides, hitDistance, light, denoiser: { stabilizeBoxSigma: 1 } })',
  },
  {
    id: 'fast-path', title: 'Skip the boring tiles', node: 'shadow', scenario: 'orbit', light: false, kind: 'cost', extra: 'tiles',
    what: 'Where a tile of the shadow is fully lit or fully dark there is nothing to filter. uniformFastPath skips the work there and gives exactly the same picture. This one is about cost, not looks.',
    look: 'The two halves should be identical. The green tiles on the right are the ones that can skip (an estimate); compare the GPU ms of the two halves.',
    off: {}, on: { uniformFastPath: true },
    snippet: 'realtimeShadows(visibility, { ...guides, hitDistance, light, denoiser: { uniformFastPath: true } })',
  },
  {
    id: 'timestamps', title: 'GPU timers are opt-in now', node: 'diffuse', scenario: 'still', light: true, kind: 'cost', extra: 'host',
    what: 'Timestamps give you GPU ms per pass, but they split the work into many small passes, which gives the CPU a little more to record every frame. They are now off unless you ask. Turn them on only when you want to read GPU ms.',
    look: 'The pictures are identical. Press measure to compare the CPU time per frame with and without. The difference is small and noisy, so try it on your own device.',
    off: {}, on: { timestamps: true },
    snippet: 'realtimeDiffuse(radiance, { ...guides, hitDistance, denoiser: { timestamps: true } })  // then read denoiser.gpuTimings',
  },
  // PLACEHOLDER (not built yet): reflections. Track R is still working on mirror-like surfaces, so this card has no live
  // view. When their options land: give it node 'specular', an off / on pair and a snippet like the others, and drop `placeholder`.
  {
    id: 'reflections', title: 'Reflections on mirrors', scenario: 'still', light: false, off: {}, on: {}, snippet: '',
    placeholder: 'Placeholder: mirror-like reflections are still being reworked. This card will get a split view like the others when that lands.',
    what: '', look: '',
  },
];
