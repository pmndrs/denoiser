import { parseTZA3, type Oidn3Weights } from './tza';

/**
 * Where the OIDN 3 (alpha) weights come from by default: jsDelivr, pinned to a tag of
 * pmndrs/denoiser-weights. Tags there never change; new upstream weights get a new tag.
 */
export const DEFAULT_OIDN3_TZA_URL = 'https://cdn.jsdelivr.net/gh/pmndrs/denoiser-weights@models-v4/tzas';

/** The model file of each filter, as named in the OIDN weights repository. */
export const OIDN3_WEIGHT_FILES = {
    spatial: 'rtvsd_col_alb_nrm_i8.tza',
    temporal: 'rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza',
} as const;

/** Load a filter's weights: from the given buffer or URL, or from the default URL. */
export async function loadWeights(
    filter: keyof typeof OIDN3_WEIGHT_FILES,
    weights: ArrayBuffer | string = `${DEFAULT_OIDN3_TZA_URL}/${OIDN3_WEIGHT_FILES[filter]}`,
): Promise<Oidn3Weights> {
    if (typeof weights !== 'string') return parseTZA3(weights);
    const response = await fetch(weights);
    if (!response.ok) throw new Error(`OIDN 3 weights: ${response.status} from ${weights}`);
    return parseTZA3(await response.arrayBuffer());
}
