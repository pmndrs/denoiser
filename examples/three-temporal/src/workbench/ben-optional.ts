// Ben Houston's nodes (three.js PR #35228) are vendored locally under ./ben and are not in the repository. This
// module loads them when they are there, so the workbench still runs without them: three's tracer and our
// denoisers work, and a pane that asks for one of his nodes throws with a clear message.
/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

const found = Object.values(import.meta.glob('./ben/index.js', { eager: true }))[0] as Record<string, N> | undefined;

/** True when ./ben/index.js is present. */
export const benAvailable = !!found;

const need = (name: string) => (...args: N[]): N => {
  if (!found) throw new Error(`workbench: '${name}' needs Ben's nodes in src/workbench/ben (not in the repository)`);
  return found[name](...args);
};

/** Hit distance three's SSRNode stores for a ray that left the screen into the environment (its own constant). */
export const ENV_RAY_LENGTH: number = found?.ENV_RAY_LENGTH ?? 1e4;
export const benSSR = need('benSSR');
export const benTRAA = need('benTRAA');
export const coverageDenoise = need('coverageDenoise');
export const fastNoise = need('fastNoise');
export const hiZ = need('hiZ');
export const resolveSSRHitDistance = need('resolveSSRHitDistance');
export const loadFASTNoise = (url: string): Promise<N> => (found ? found.loadFASTNoise(url) : Promise.resolve(null));
