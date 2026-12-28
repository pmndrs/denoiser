import { parseTZA3, type Oidn3Weights } from './tza';
import { packWinogradWeights, winogradDispatch, winogradShader, winogradSplits, type WinogradSpec } from './winograd';
import { MMA_I8, MMA_SLACK, mmaConvShader, mmaDispatch, mmaWorkgroupBytes, packMmaWeights, type MmaConfig, type MmaSpec } from './mma';
import { exactInF32, toHalf, packTileWeights, packTileWeightsInt, pointConvShader, tileConvShader, tileDispatch, type TileSpec } from './tile';
import {
    convShader,
    upAddShader,
    filterShader,
    embedShader,
    embedInputs,
    temporalPyramidShader,
    DISOCCLUSION_SHADER,
    PYRAMID_BASE_SHADER,
    PYRAMID_DOWN_SHADER,
    EXPOSURE_BINS_SHADER,
    EXPOSURE_REDUCE_SHADER,
    type ConvSpec,
} from './shaders';

export interface Oidn3Options {
    /**
     * The model file from the OIDN weights repository, or a URL to fetch it from:
     * `rtvsd_col_alb_nrm_i8.tza` (spatial) or `rtvtdu_col_dsalb_nrm_rgh_z_mvzb_i8.tza` (temporal).
     */
    weights: ArrayBuffer | string;
    /** Record GPU time per pass in `lastProfile` (needs the 'timestamp-query' device feature). */
    profile?: boolean;
    /** Kernel shapes, for tuning: output channels and pixels per invocation of the 3x3 and 1x1 convolutions. */
    tuning?: Partial<Oidn3Tuning>;
}

export interface Oidn3Tuning {
    /** Convolution kernel: integer dot products ('dot') or exact FP32 matrix products ('float'). */
    kernel: 'dot' | 'float';
    /**
     * The 3x3 convolutions as FP32 products on a tile staged in workgroup memory (see tile.ts), for
     * every layer whose sums are exact in FP32. Off: they use `kernel` like the 1x1 convolutions.
     */
    tile: boolean;
    /** Tile kernel shape: output pixels per thread (x, y) and groups of four output channels per thread. */
    tilePixels: [number, number];
    tileGroups: number;
    /**
     * Convolutions on subgroup matrices (mma.ts) where the device has
     * `chromium-experimental-subgroup-matrix`. Experimental, off by default.
     * `matrixConfig`: the matrix configuration; by default the device's i8 -> i32 one (NVIDIA
     * through Vulkan), else its f32 one (Apple). The others: rows and blocks of N output channels
     * per workgroup for the 3x3 convolutions, the 1x1 convolutions and the feature heads.
     */
    matrix: boolean;
    matrixConfig?: MmaConfig;
    matrixTile: [number, number];
    matrixPoint: [number, number];
    matrixHead: [number, number];
    /** the tile kernel with dot4I8Packed on packed words instead of FP32 products (experiment) */
    tileInt: boolean;
    /**
     * The 3x3 convolutions as exact Winograd F(2x2, 3x3) products in FP32 (winograd.ts): tiles x, y and
     * tiles per thread, thread groups along the output channels, output groups per thread, input words at a time. null: off.
     */
    winograd: [number, number, number, number, number, number] | null;
    /** with `matrix`: still use the Winograd kernel, where it is on, for the 3x3 convolutions */
    matrixWinograd: boolean;
    /** store the weights of the embedding and the FP32 1x1 kernels as half floats (exact: they are FP16 and s8) */
    halfWeights: boolean;
    /** threads per workgroup of the tile kernel, x and y */
    tileThreads: [number, number];
    /**
     * The 1x1 convolutions between activations (not the feature heads) in FP32 too: 'staged' unpacks
     * the tile into workgroup memory like the 3x3 kernel, 'direct' has each thread read its pixels,
     * 'off' uses `kernel`.
     */
    point: 'staged' | 'direct' | 'off';
    /** the point kernel with dot4I8Packed instead of FP32 products (experiment; not with 'staged') */
    pointInt: boolean;
    pointPixels: [number, number];
    pointGroups: number;
    /** groups of four output channels per thread where the layer pools (2x2 pixels per thread) */
    pointPoolGroups: number;
    /** smaller tensors (width x height) keep `kernel`: there the integer kernel is the faster one */
    pointMinPixels: number;
    spatGroup: 8 | 16;
    spatBlock: number;
    pointGroup: 8 | 16;
    pointBlock: number;
    /** pixels along x per thread in the feature heads */
    feBlock: number;
    /** the feature heads on the point kernel: pixels (x, y) and groups of four channels (a multiple of 4) per thread; null keeps the first kernel */
    feShape: [number, number, number] | null;
}

export interface Oidn3Inputs {
    /** Noisy linear HDR color. Any float-loadable 2D texture; alpha is filtered along. */
    color: GPUTexture;
    /** First-hit albedo in [0, 1]. */
    albedo: GPUTexture;
    /** First-hit shading normal in [-1, 1], world or view space. */
    normal: GPUTexture;
    /** Scale applied to the color before the network sees it. Default: autoexposure. */
    exposure?: number;
}

export interface Oidn3TemporalInputs {
    /** Noisy linear HDR color at render resolution. */
    color: GPUTexture;
    /** Diffuse albedo in [0, 1]. */
    diffuseAlbedo: GPUTexture;
    /** Specular albedo in [0, 1]. */
    specularAlbedo: GPUTexture;
    /** Shading normal in [-1, 1]. */
    normal: GPUTexture;
    /** Roughness in [0, 1], in the red channel. */
    roughness: GPUTexture;
    /** Linear depth (distance along the view axis, positive) in the red channel; or hardware depth with `hwDepth`. */
    depth: GPUTexture;
    /**
     * Motion in xy: `motion.xy * motionScale` is the offset in input pixels from a pixel to where
     * that surface was in the previous frame. z: the depth it had there minus its depth now.
     */
    motion: GPUTexture;
    /** Scale of `motion.xy`. Default [1, 1]. */
    motionScale?: [number, number];
    /** Sub-pixel camera jitter of this frame in input pixels, each in [-0.5, 0.5]. Default [0, 0]. */
    jitter?: [number, number];
    /** Output size, 1x to 3x the input size per axis. Default: the input size. */
    outputWidth?: number;
    outputHeight?: number;
    /** Scale applied to the color before the network sees it. Default: autoexposure, smoothed over time. */
    exposure?: number;
    /** Drop the history before this frame (camera cut). */
    resetHistory?: boolean;
    /** `depth` is a depth buffer value in [0, 1] of a perspective projection with these planes. */
    hwDepth?: { near: number; far: number; inverted: boolean };
}

export interface Oidn3PassTiming {
    name: string;
    ms: number;
}

/** Limits to request from the adapter so 1080p and larger frames fit. */
export function oidn3RequiredLimits(adapter: GPUAdapter): Record<string, number> {
    return {
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
    };
}

interface Tensor {
    buffer: GPUBuffer;
    w: number;
    h: number;
    c: number;
}

interface Step {
    name: string;
    pipeline: GPUComputePipeline;
    bind: GPUBindGroup;
    dispatch: [number, number, number];
    /** needs the input textures or a ping-pong texture: bound per call */
    inputs?: (inputs: InputTextures, parity: number) => GPUBindGroup;
    auto?: boolean;
}

type InputTextures = Record<string, GPUTexture | undefined>;
type Entry = GPUBuffer | GPUTexture | null | [GPUTexture, GPUTexture];

interface RunOptions {
    exposure?: number;
    /** weight of the new autoexposure value (1 = no smoothing) */
    smoothing: number;
    /** picks the ping-pong textures */
    parity: number;
    embed?: Uint8Array;
}

interface ConvWeights {
    weights: GPUBuffer;
    params: GPUBuffer;
    spec: ConvSpec;
}

const ALIGN = 32;
const PU_NORM = (() => {
    const f = Math.fround;
    return f(1 / f(f(1.92653254e-1) * f(Math.log(f(65504 + f(6.26026094e-3)))) + f(9.98620152e-1)));
})();

/** The network and filters shared by the two OIDN 3 viewport filters. Use one of the subclasses. */
export abstract class Oidn3Filter {
    readonly device: GPUDevice;
    /** GPU time of each pass of the last `denoise`, when created with `profile`. */
    lastProfile: Oidn3PassTiming[] = [];

    protected weights: Oidn3Weights;
    protected readonly temporal: boolean;
    /** per frame parameters of the temporal filter (see `Frame` in shaders.ts) */
    protected frame: GPUBuffer | null = null;
    private textures = new Map<string, GPUTexture>();
    private profile: boolean;
    private tuning: Oidn3Tuning;
    private apple: boolean;
    private pipelines = new Map<string, Promise<GPUComputePipeline>>();
    private convs = new Map<string, ConvWeights>();
    private mmas = new Map<string, { weights: GPUBuffer; params: GPUBuffer; spec: MmaSpec }>();
    private winos = new Map<string, { weights: GPUBuffer; params: GPUBuffer; spec: WinogradSpec } | null>();
    private tiles = new Map<string, { weights: GPUBuffer; params: GPUBuffer; spec: TileSpec } | null>();
    private embedWeights: GPUBuffer;
    private embedBias: GPUBuffer;
    private exposure: GPUBuffer;
    private owned: (GPUBuffer | GPUTexture)[] = [];
    private steps: Step[] = [];
    private tensors = new Map<string, Tensor>();
    private features: { buffer: GPUBuffer; w: number; h: number; words: number; count: number }[] = [];
    private output: GPUTexture | null = null;
    protected width = 0;
    protected height = 0;
    protected inputWidth = 0;
    protected inputHeight = 0;
    private query: { set: GPUQuerySet; resolve: GPUBuffer; read: GPUBuffer; capacity: number } | null = null;

    protected static async load(options: Oidn3Options): Promise<Oidn3Weights> {
        let data = options.weights;
        if (typeof data === 'string') {
            const response = await fetch(data);
            if (!response.ok) throw new Error(`OIDN 3 weights: ${response.status} from ${data}`);
            data = await response.arrayBuffer();
        }
        return parseTZA3(data);
    }

    protected constructor(device: GPUDevice, weights: Oidn3Weights, options: Oidn3Options, temporal: boolean) {
        this.device = device;
        this.weights = weights;
        this.temporal = temporal;
        const inputs = weights.get('embed.conv_a.weight')?.shape[1];
        if (inputs !== (temporal ? 26 : 9))
            throw new Error(`OIDN 3 weights: this is not the ${temporal ? 'temporal (rtvtdu)' : 'spatial (rtvsd)'} model`);
        this.profile = !!options.profile && device.features.has('timestamp-query');
        const gpu = (globalThis as { navigator?: { gpu?: GPU } }).navigator?.gpu;
        const hasDot = !gpu?.wgslLanguageFeatures || gpu.wgslLanguageFeatures.has('packed_4x8_integer_dot_product');
        // The integer kernels (dot4I8Packed) are 2 to 3 times as fast as the FP32 ones where the
        // feature exists; the shapes below are the best measured for each (RTX 3060 laptop, D3D12).
        // Apple GPUs are the exception: there the FP32 kernels are more than twice as fast as the
        // integer ones, with their own best shapes (M5 Pro, Metal).
        const apple = device.adapterInfo?.vendor === 'apple';
        this.apple = apple;
        const int = (options.tuning?.kernel ?? (hasDot && !apple ? 'dot' : 'float')) === 'dot';
        this.tuning = {
            kernel: int ? 'dot' : 'float',
            matrix: false,
            matrixTile: [4, 2],
            matrixPoint: [2, 4],
            matrixHead: [2, 8],
            tile: true,
            tilePixels: int || apple ? [2, 2] : [4, 2],
            tileGroups: int ? 8 : 2,
            tileInt: int,
            winograd: apple ? [4, 4, 8, 4, 2, 2] : null,
            matrixWinograd: true,
            halfWeights: apple,
            tileThreads: [8, 8],
            point: 'direct',
            pointInt: int,
            pointPixels: int || apple ? [2, 1] : [2, 2],
            pointGroups: int ? 16 : 8,
            pointPoolGroups: int ? 12 : apple ? 4 : 8,
            pointMinPixels: int || apple ? 0 : 20000,
            spatGroup: 16,
            spatBlock: 4,
            pointGroup: 16,
            pointBlock: 4,
            feBlock: 1,
            feShape: apple && !int ? [1, 1, 8] : [2, 1, 8],
            ...options.tuning,
        };

        const t = (name: string) => {
            const tensor = weights.get(name);
            if (!tensor) throw new Error(`OIDN 3 weights: missing ${name}`);
            return tensor.data as Float32Array;
        };
        // conv_a [64][inputs] and conv_b [32][64] as mat4x4 (column = input channel, row = output channel)
        const N = embedInputs(temporal);
        const mats = new Float32Array((16 * N + 8 * 16) * 16);
        const wa = t('embed.conv_a.weight');
        const wb = t('embed.conv_b.weight');
        for (let o = 0; o < 64; o++)
            for (let i = 0; i < inputs; i++) mats[(((o >> 2) * N + (i >> 2)) * 4 + (i & 3)) * 4 + (o & 3)] = wa[o * inputs + i];
        for (let o = 0; o < 32; o++)
            for (let i = 0; i < 64; i++) mats[((16 * N + (o >> 2) * 16 + (i >> 2)) * 4 + (i & 3)) * 4 + (o & 3)] = wb[o * 64 + i];
        const bias = new Float32Array(96);
        bias.set(t('embed.conv_a.bias'), 0);
        bias.set(t('embed.conv_b.bias'), 64);
        this.embedWeights = this.upload(this.tuning.halfWeights ? toHalf(mats) : mats, GPUBufferUsage.STORAGE);
        this.embedBias = this.upload(bias, GPUBufferUsage.STORAGE);
        this.exposure = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
        if (temporal) this.frame = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    }

    /** The denoised frame of the last `denoise` call (rgba16float, the size of the inputs). */
    /** The convolution kernel in use ('dot' needs the WGSL packed integer dot product). */
    get kernel(): 'dot' | 'float' {
        return this.tuning.kernel;
    }

    get outputTexture(): GPUTexture | null {
        return this.output;
    }

    // ---------------------------------------------------------------- weights

    private upload(data: Float32Array | Uint32Array | Int32Array, usage: number): GPUBuffer {
        const buffer = this.device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage, mappedAtCreation: true });
        new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        buffer.unmap();
        return buffer;
    }

    /** Pack the weights, scale and bias of one convolution for its shader. */
    private conv(name: string, spec: Omit<ConvSpec, 'cin' | 'cout' | 'k'>): ConvWeights {
        const key = `${name}:${spec.kernel}:${spec.group}:${spec.block}`;
        const cached = this.convs.get(key);
        if (cached) return cached;
        const w = this.weights.get(`${name}.weight`);
        const scale = this.weights.get(`${name}.scale`);
        const bias = this.weights.get(`${name}.bias`);
        if (!w || !scale || !bias || w.dtype !== 'b') throw new Error(`OIDN 3 weights: missing ${name}`);
        const [O, I, KH, KW] = w.shape;
        const G = spec.group;
        const groups = Math.ceil(O / G);
        const CW = I / 4;
        const src = w.data as Int8Array;
        const float = spec.kernel === 'float';
        // dot: [group][ky][kx][ic / 4][oc in group] words of 4 x s8.
        // float: [group][ky][kx][ic / 4][oc / 4 in group] mat4x4, column = input channel, row = output channel
        const packed = float ? new Float32Array(groups * KH * KW * CW * G * 4) : new Int8Array(groups * KH * KW * CW * G * 4);
        const params = new ArrayBuffer(groups * (G / 4) * 48);
        const pk = new Int32Array(params);
        const pf = new Float32Array(params);
        for (let o = 0; o < O; o++) {
            const g = Math.floor(o / G);
            const og = o % G;
            let sum = 0;
            for (let i = 0; i < I; i++)
                for (let ky = 0; ky < KH; ky++)
                    for (let kx = 0; kx < KW; kx++) {
                        const v = src[((o * I + i) * KH + ky) * KW + kx];
                        sum += v;
                        const cell = ((g * KH + ky) * KW + kx) * CW + (i >> 2);
                        if (float) packed[((cell * (G / 4) + (og >> 2)) * 4 + (i & 3)) * 4 + (og & 3)] = v;
                        else packed[(cell * G + og) * 4 + (i & 3)] = v;
                    }
            const p = (o >> 2) * 12 + (o & 3);
            pk[p] = float ? 0 : 128 * sum;
            pf[p + 4] = (scale.data as Float32Array)[o];
            pf[p + 8] = (bias.data as Float32Array)[o];
        }
        const entry: ConvWeights = {
            weights: this.upload(new Uint32Array(packed.buffer), GPUBufferUsage.STORAGE),
            params: this.upload(new Uint32Array(params), GPUBufferUsage.STORAGE),
            spec: { ...spec, k: KH as 1 | 3, cin: I, cout: groups * G },
        };
        this.convs.set(key, entry);
        return entry;
    }

    /** The device's matrix configuration the matrix kernel can use, if any. */
    private mmaConfig(): MmaConfig | null {
        if (!this.device.features.has('chromium-experimental-subgroup-matrix' as GPUFeatureName)) return null;
        if (this.tuning.matrixConfig) return this.tuning.matrixConfig;
        type Info = { subgroupMatrixConfigs?: ArrayLike<{ M: number; N: number; K: number; componentType: string; resultComponentType: string }> };
        const list = Array.from((this.device as unknown as { adapterInfo?: Info }).adapterInfo?.subgroupMatrixConfigs ?? []);
        const find = (t: string, r: string) => list.filter((c) => c.componentType === t && c.resultComponentType === r && c.N % 4 === 0 && c.K % 4 === 0 && c.M % 2 === 0);
        const i8 = find('i8', 'i32').sort((a, b) => b.M * b.N - a.M * a.N)[0];
        if (i8) return { M: i8.M, N: i8.N, K: i8.K, T: 'i8' };
        const f32 = find('f32', 'f32')[0];
        if (f32) return { M: f32.M, N: f32.N, K: f32.K, T: 'f32' };
        // dawn.node 0.6.2 leaves the device's list empty
        return list.length ? null : MMA_I8;
    }

    /**
     * The weights of a convolution for the matrix kernel (mma.ts), or null when it does not fit:
     * channel counts, or FP32 sums that would not be exact.
     */
    private mmaConv(name: string, config: MmaConfig, th: number, blocks: number, pad = false): { weights: GPUBuffer; params: GPUBuffer; spec: MmaSpec } | null {
        const w = this.weights.get(`${name}.weight`);
        const scale = this.weights.get(`${name}.scale`);
        const bias = this.weights.get(`${name}.bias`);
        if (!w || !scale || !bias || w.dtype !== 'b') throw new Error(`OIDN 3 weights: missing ${name}`);
        const [O, I, KH] = w.shape;
        const { N, K } = config;
        // feature heads: output channels padded to whole words of four features (16 channels)
        const cout = pad ? Math.ceil(O / 16) * 16 : O;
        if (I % K || cout % N) return null;
        // blocks per workgroup: a divisor of the layer's (in whole feature words for the heads), within the workgroup memory limit
        const unit = pad ? 16 / Math.min(N, 16) : 1;
        const fits = (ob: number) =>
            (cout / N) % ob === 0 && ob % unit === 0 && mmaWorkgroupBytes({ config, k: KH as 1 | 3, th, ob }) <= this.device.limits.maxComputeWorkgroupStorageSize;
        let ob = Math.max(blocks, unit);
        while (ob > unit && !fits(ob)) ob--;
        if (!fits(ob)) return null;
        const key = `${name}:${th}:${ob}`;
        if (this.mmas.has(key)) return this.mmas.get(key)!;
        const params = new ArrayBuffer((cout / 4) * 48);
        const pf = new Float32Array(params);
        const pk = new Int32Array(params);
        const per = w.data.length / O;
        for (let o = 0; o < O; o++) {
            let sum = 0;
            let abs = 0;
            for (let i = 0; i < per; i++) {
                const v = (w.data as Int8Array)[o * per + i];
                sum += v;
                abs += Math.abs(v);
            }
            // float matrices: every partial sum of s8 x s8 products must be exact in FP32
            if (config.T !== 'i8' && 128 * abs >= 2 ** 24) return null;
            const p = (o >> 2) * 12 + (o & 3);
            pk[p] = 128 * sum;
            pf[p + 4] = (scale.data as Float32Array)[o];
            pf[p + 8] = (bias.data as Float32Array)[o];
        }
        const entry = {
            weights: this.upload(packMmaWeights(w.data as Int8Array, O, I, cout, config), GPUBufferUsage.STORAGE),
            params: this.upload(new Uint32Array(params), GPUBufferUsage.STORAGE),
            spec: { config, k: KH as 1 | 3, cin: I, cout, th, ob },
        };
        this.mmas.set(key, entry);
        return entry;
    }

    /**
     * The weights of a convolution for the FP32 kernels (tile.ts), `oc4` groups of four output
     * channels per thread, or null when its FP32 sums would not be exact.
     */
    private floatConv(name: string, shape: [number, number], groups: number, threads: [number, number] = [8, 8], int = false, pad = false): { weights: GPUBuffer; params: GPUBuffer; spec: TileSpec } | null {
        const [pw, ph] = shape;
        const w = this.weights.get(`${name}.weight`);
        // a thread's groups must divide the layer's: the output tensor has no room for padding
        let oc4 = groups;
        while (!pad && w && oc4 > 1 && (w.shape[0] / 4) % oc4) oc4--;
        // feature heads: channels padded to whole words of four features, as their buffers are laid out
        const padded = w ? Math.ceil(w.shape[0] / 16) * 16 : 0;
        while (pad && oc4 > 4 && (padded / 4) % oc4) oc4 -= 4;
        const key = `${name}:${pw}:${ph}:${oc4}:${threads}:${int}`;
        if (this.tiles.has(key)) return this.tiles.get(key)!;
        const scale = this.weights.get(`${name}.scale`);
        const bias = this.weights.get(`${name}.bias`);
        if (!w || !scale || !bias || w.dtype !== 'b') throw new Error(`OIDN 3 weights: missing ${name}`);
        const [O, I] = w.shape;
        let entry: { weights: GPUBuffer; params: GPUBuffer; spec: TileSpec } | null = null;
        if (int || exactInF32(w.data as Int8Array, O)) {
            const cout = pad ? padded : Math.ceil(O / (4 * oc4)) * 4 * oc4;
            const params = new ArrayBuffer((cout / 4) * 48);
            const pf = new Float32Array(params);
            const pk = new Int32Array(params);
            const per = w.data.length / O;
            for (let o = 0; o < O; o++) {
                let sum = 0;
                for (let i = 0; i < per; i++) sum += (w.data as Int8Array)[o * per + i];
                pk[(o >> 2) * 12 + (o & 3)] = 128 * sum;
            }
            for (let o = 0; o < O; o++) {
                const p = (o >> 2) * 12 + (o & 3);
                pf[p + 4] = (scale.data as Float32Array)[o];
                pf[p + 8] = (bias.data as Float32Array)[o];
            }
            const packed = (int ? packTileWeightsInt : packTileWeights)(w.data as Int8Array, O, I, cout);
            const half = this.tuning.halfWeights && !int && per === I;
            entry = {
                weights: this.upload(half ? toHalf(packed as Float32Array) : packed, GPUBufferUsage.STORAGE),
                params: this.upload(new Uint32Array(params), GPUBufferUsage.STORAGE),
                spec: { cin: I, cout, pw, ph, oc4, wgx: threads[0], wgy: threads[1] },
            };
        }
        this.tiles.set(key, entry);
        return entry;
    }

    /** The weights of a 3x3 convolution for the Winograd kernel, or null when it does not fit. */
    private winogradConv(name: string, shape: [number, number, number, number, number, number]): { weights: GPUBuffer; params: GPUBuffer; spec: WinogradSpec } | null {
        const w = this.weights.get(`${name}.weight`);
        const scale = this.weights.get(`${name}.scale`);
        const bias = this.weights.get(`${name}.bias`);
        if (!w || !scale || !bias || w.dtype !== 'b') throw new Error(`OIDN 3 weights: missing ${name}`);
        const key = `${name}:${shape}`;
        const known = this.winos.get(key);
        if (known !== undefined) return known;
        const [O, I, K] = w.shape;
        const data = w.data as Int8Array;
        const [tx, ty, tt, og, oc4, kb] = shape;
        const splits = K === 3 && O % (4 * og * oc4) === 0 && I % 4 === 0 ? winogradSplits(data, O, I) : 0;
        if (!splits) {
            this.winos.set(key, null);
            return null;
        }
        const params = new Float32Array((O / 4) * 12);
        for (let o = 0; o < O; o++) {
            const p = (o >> 2) * 12 + (o & 3);
            params[p + 4] = (scale.data as Float32Array)[o];
            params[p + 8] = (bias.data as Float32Array)[o];
        }
        const entry = {
            weights: this.upload(packWinogradWeights(data, O, I, O), GPUBufferUsage.STORAGE),
            params: this.upload(params, GPUBufferUsage.STORAGE),
            spec: { cin: I, cout: O, tx, ty, tt, og, oc4, kb, splits },
        };
        this.winos.set(key, entry);
        return entry;
    }

    private pipeline(code: string): Promise<GPUComputePipeline> {
        let p = this.pipelines.get(code);
        if (!p) {
            const module = this.device.createShaderModule({ code });
            p = this.device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
            this.pipelines.set(code, p);
        }
        return p;
    }

    // ---------------------------------------------------------------- resources

    private uniform(dims: number[], f: number[] = []): GPUBuffer {
        const data = new ArrayBuffer(32);
        new Uint32Array(data, 0, 4).set(dims);
        new Float32Array(data, 16, 4).set(f);
        const buffer = this.upload(new Uint32Array(data), GPUBufferUsage.UNIFORM);
        this.owned.push(buffer);
        return buffer;
    }

    /** Activation buffer with a one pixel border of zeros (0x80 bytes, see shaders.ts). */
    private tensor(name: string, w: number, h: number, c: number): Tensor {
        // slack past the last row for the matrix kernel, whose loads overrun the edge tiles
        const size = ((w + 2) * (h + 2 + MMA_SLACK.rows) + MMA_SLACK.pixels) * c;
        const limit = this.device.limits.maxStorageBufferBindingSize;
        if (size > limit)
            throw new Error(
                `OIDN 3: a ${this.width}x${this.height} frame needs a ${size} byte buffer, over this device's ` +
                    `maxStorageBufferBindingSize (${limit}). Request oidn3RequiredLimits(adapter) when creating the device.`,
            );
        const buffer = this.device.createBuffer({
            size,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true,
        });
        new Uint8Array(buffer.getMappedRange()).fill(0x80);
        buffer.unmap();
        this.owned.push(buffer);
        const tensor = { buffer, w, h, c };
        this.tensors.set(name, tensor);
        return tensor;
    }

    private texture(w: number, h: number, extraUsage = 0, format: GPUTextureFormat = 'rgba16float'): GPUTexture {
        const texture = this.device.createTexture({
            size: [w, h],
            format,
            usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | extraUsage,
        });
        this.owned.push(texture);
        return texture;
    }

    private release(): void {
        for (const r of this.owned) r.destroy();
        this.owned = [];
        this.steps = [];
        this.tensors.clear();
        this.textures.clear();
        this.features = [];
        this.output = null;
    }

    /** Free every GPU resource. */
    dispose(): void {
        this.release();
        for (const c of this.convs.values()) {
            c.weights.destroy();
            c.params.destroy();
        }
        for (const m of this.mmas.values()) {
            m.weights.destroy();
            m.params.destroy();
        }
        this.mmas.clear();
        for (const t of this.tiles.values()) {
            t?.weights.destroy();
            t?.params.destroy();
        }
        this.tiles.clear();
        for (const t of this.winos.values()) {
            t?.weights.destroy();
            t?.params.destroy();
        }
        this.winos.clear();
        this.convs.clear();
        this.embedWeights.destroy();
        this.embedBias.destroy();
        this.exposure.destroy();
        this.frame?.destroy();
        this.query?.set.destroy();
        this.query?.resolve.destroy();
        this.query?.read.destroy();
    }

    // ---------------------------------------------------------------- graph

    /**
     * Allocate buffers and compile pipelines for an output size (and, for the temporal filter, an
     * input size). Called by `denoise` as needed. Returns whether anything was rebuilt.
     */
    protected async build(width: number, height: number, inputWidth = width, inputHeight = height): Promise<boolean> {
        if (width === this.width && height === this.height && inputWidth === this.inputWidth && inputHeight === this.inputHeight && this.steps.length)
            return false;
        this.release();
        this.width = width;
        this.height = height;
        this.inputWidth = inputWidth;
        this.inputHeight = inputHeight;
        const temporal = this.temporal;
        const K = temporal ? 3 : 5;
        const device = this.device;
        const PW = Math.max(Math.ceil(width / ALIGN) * ALIGN, 2 * ALIGN);
        const PH = Math.ceil(height / ALIGN) * ALIGN;
        const lw = (l: number) => PW >> l;
        const lh = (l: number) => PH >> l;
        const groups = (n: number) => Math.ceil(n / 8);

        const pending: Promise<void>[] = [];
        const steps: Step[] = [];
        const add = (
            name: string,
            code: string,
            entries: Entry[],
            dispatch: [number, number, number],
            extra: Partial<Step> & { inputSlots?: Record<number, string> } = {},
        ) => {
            const step = { name, dispatch, ...extra } as Step;
            steps.push(step);
            pending.push(
                this.pipeline(code).then((pipeline) => {
                    step.pipeline = pipeline;
                    const make = (inputs?: InputTextures, parity = 0) =>
                        device.createBindGroup({
                            layout: pipeline.getBindGroupLayout(0),
                            entries: entries.map((e, binding) => {
                                const slot = extra.inputSlots?.[binding];
                                const r = slot ? inputs![slot]! : Array.isArray(e) ? e[parity] : e!;
                                return { binding, resource: 'createView' in r ? r.createView() : { buffer: r as GPUBuffer } };
                            }),
                        });
                    if (extra.inputSlots || entries.some((e) => Array.isArray(e))) step.inputs = make;
                    else step.bind = make();
                }),
            );
        };

        // One convolution of a block
        const conv = (
            name: string,
            src: Tensor,
            dst: GPUBuffer,
            options: { residual?: Tensor; scale?: number; pool?: boolean; out?: 'u8' | 'fe'; spat?: boolean },
        ) => {
            const tune = this.tuning;
            const wino = options.spat && tune.winograd && tune.kernel === 'float' && (!tune.matrix || tune.matrixWinograd) ? this.winogradConv(name, tune.winograd) : null;
            if (wino) {
                const entries = [this.uniform([src.w, src.h, 0, 0]), wino.weights, wino.params, src.buffer, dst];
                add(name, winogradShader(wino.spec), entries, winogradDispatch(wino.spec, src.w, src.h));
                return wino.spec.cout;
            }
            const matrix = tune.matrix ? this.mmaConfig() : null;
            if (matrix) {
                const fe = options.out === 'fe';
                const [th, ob] = fe ? tune.matrixHead : options.spat ? tune.matrixTile : tune.matrixPoint;
                const m = this.mmaConv(name, matrix, options.pool && th % 2 ? th + 1 : th, ob, fe);
                if (m) {
                    const spec = { ...m.spec, residual: !!options.residual, pool: options.pool, fe };
                    const entries = [this.uniform([src.w, src.h, 0, 0], [options.scale ?? 0]), m.weights, m.params, src.buffer, dst];
                    if (options.residual) entries.push(options.residual.buffer);
                    add(name, mmaConvShader(spec), entries, mmaDispatch(spec, src.w, src.h));
                    return spec.cout;
                }
            }
            const tile = options.spat && tune.tile ? this.floatConv(name, tune.tilePixels, tune.tileGroups, tune.tileThreads, tune.tileInt && tune.kernel === 'dot') : null;
            if (tile) {
                const entries = [this.uniform([src.w, src.h, 0, 0]), tile.weights, tile.params, src.buffer, dst];
                add(name, tileConvShader(tile.spec, tune.tileInt && tune.kernel === 'dot'), entries, tileDispatch(tile.spec, src.w, src.h));
                return tile.spec.cout;
            }
            const usePoint = !options.spat && options.out !== 'fe' && tune.point !== 'off' && src.w * src.h >= tune.pointMinPixels;
            // pooling takes whole 2x2 windows per thread
            const pointShape: [number, number] = options.pool ? [2, 2] : tune.pointPixels;
            if (options.out === 'fe' && tune.feShape) {
                const int = tune.pointInt && tune.kernel === 'dot';
                const head = this.floatConv(name, [tune.feShape[0], tune.feShape[1]], tune.feShape[2], [8, 8], int, true);
                if (head) {
                    const spec = { ...head.spec, stage: false, half: tune.halfWeights, fe: true };
                    add(name, pointConvShader(spec, int), [this.uniform([src.w, src.h, 0, 0]), head.weights, head.params, src.buffer, dst], tileDispatch(spec, src.w, src.h));
                    return spec.cout;
                }
            }
            const pointInt = tune.pointInt && tune.kernel === 'dot' && tune.point === 'direct';
            const point = usePoint ? this.floatConv(name, pointShape, options.pool ? tune.pointPoolGroups : tune.pointGroups, [8, 8], pointInt) : null;
            if (point) {
                const spec = { ...point.spec, stage: tune.point === 'staged', half: tune.halfWeights, residual: !!options.residual, pool: options.pool };
                const entries = [this.uniform([src.w, src.h, 0, 0], [options.scale ?? 0]), point.weights, point.params, src.buffer, dst];
                if (options.residual) entries.push(options.residual.buffer);
                add(name, pointConvShader(spec, pointInt), entries, tileDispatch(spec, src.w, src.h));
                return spec.cout;
            }
            const cw = this.conv(name, {
                kernel: tune.kernel,
                group: options.out === 'fe' ? 16 : options.spat ? tune.spatGroup : tune.pointGroup,
                block: options.pool ? 1 : options.out === 'fe' ? tune.feBlock : options.spat ? tune.spatBlock : tune.pointBlock,
                residual: !!options.residual,
                pool: options.pool,
                out: options.out ?? 'u8',
            });
            const W = options.pool ? src.w / 2 : Math.ceil(src.w / cw.spec.block!);
            const H = options.pool ? src.h / 2 : src.h;
            const entries = [this.uniform([src.w, src.h, 0, 0], [options.scale ?? 0]), cw.weights, cw.params, src.buffer, dst];
            if (options.residual) entries.push(options.residual.buffer);
            add(name, convShader(cw.spec), entries, [groups(W), groups(H), cw.spec.cout / cw.spec.group]);
            return cw.spec.cout;
        };
        const scalar = (name: string) => (this.weights.get(name)!.data as Float32Array)[0];
        const channels = (name: string) => this.weights.get(`${name}.weight`)!.shape[0];

        // Scratch tensors per level, shared by the encoder and decoder blocks of that level
        const spatScratch: Tensor[] = [];
        const expdScratch: Tensor[] = [];
        for (let l = 1; l <= 5; l++) {
            spatScratch[l] = this.tensor(`spat${l}`, lw(l), lh(l), l === 5 ? 128 : 128);
            if (l < 5) expdScratch[l] = this.tensor(`expd${l}`, lw(l), lh(l), 256);
        }
        const as = (t: Tensor, c: number): Tensor => ({ ...t, c });

        // spat (3x3) -> expd (1x1) -> proj (1x1, + residual): returns the block output
        const block = (name: string, level: number, x: Tensor, outName: string, pool: boolean): Tensor => {
            const c = channels(`${name}.spat_conv`);
            const spat = as(spatScratch[level], c);
            conv(`${name}.spat_conv`, x, spat.buffer, { spat: true });
            const expd = as(expdScratch[level], 2 * c);
            conv(`${name}.expd_conv`, spat, expd.buffer, {});
            const out = pool ? this.tensor(outName, lw(level + 1), lh(level + 1), c) : this.tensor(outName, lw(level), lh(level), c);
            conv(`${name}.proj_conv`, expd, out.buffer, { residual: spat, scale: scalar(`${name}.proj_conv.residual_scale`), pool });
            return out;
        };
        // Feature head of a block at `level`: features land one level finer
        const head = (name: string, level: number, x: Tensor) => {
            const count = channels(`${name}.fe_conv`) / 4;
            const words = Math.ceil(count / 4);
            const w = lw(level - 1);
            const h = lh(level - 1);
            const buffer = device.createBuffer({ size: w * h * words * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
            this.owned.push(buffer);
            this.features[level - 1] = { buffer, w, h, words, count };
            conv(`${name}.fe_conv`, x, buffer, { out: 'fe' });
        };
        const upAdd = (name: string, level: number, up: Tensor, skip: Tensor): Tensor => {
            const out = this.tensor(name, lw(level), lh(level), skip.c);
            add(name, upAddShader(skip.c), [this.uniform([skip.w, skip.h, 0, 0]), up.buffer, skip.buffer, out.buffer], [
                groups(skip.w),
                groups(skip.h),
                1,
            ]);
            return out;
        };

        // Autoexposure
        const nw = Math.ceil(inputWidth / 16);
        const nh = Math.ceil(inputHeight / 16);
        const bins = device.createBuffer({ size: nw * nh * 4, usage: GPUBufferUsage.STORAGE });
        this.owned.push(bins);
        const exposureDims = this.uniform([inputWidth, inputHeight, nw, nh]);
        add('exposure.bins', EXPOSURE_BINS_SHADER, [exposureDims, null, bins], [groups(nw), groups(nh), 1], {
            inputSlots: { 1: 'color' },
            auto: true,
        });
        add('exposure.reduce', EXPOSURE_REDUCE_SHADER, [exposureDims, bins, this.exposure], [1, 1, 1], { auto: true });

        // Network
        const skip0 = this.tensor('embed', lw(1), lh(1), 128);
        const embedEntries: Entry[] = [
            this.uniform([lw(1), lh(1), width, height], [PU_NORM]),
            this.exposure,
            this.embedWeights,
            null,
            null,
            null,
            skip0.buffer,
            this.embedBias,
        ];
        let warpedOutput: GPUTexture | null = null;
        let warpedHidden: GPUTexture | null = null;
        let historyOutput: GPUTexture | null = null;
        let historyHidden: GPUTexture | null = null;
        if (temporal) {
            // Dilated motion + disocclusion mask + depth slope, and the dilated depth of this and the last frame
            const dms = this.texture(inputWidth, inputHeight);
            const depthA = this.texture(inputWidth, inputHeight, 0, 'r32float');
            const depthB = this.texture(inputWidth, inputHeight, 0, 'r32float');
            this.textures.set('disocclusion', dms);
            add(
                'disocclusion',
                DISOCCLUSION_SHADER,
                [this.uniform([inputWidth, inputHeight, 0, 0]), this.frame, null, null, [depthA, depthB], dms, [depthB, depthA]],
                [groups(inputWidth), groups(inputHeight), 1],
                { inputSlots: { 2: 'motion', 3: 'depth' } },
            );
            historyOutput = this.texture(width, height);
            historyHidden = this.texture(width, height);
            warpedOutput = this.texture(width, height);
            warpedHidden = this.texture(width, height);
            this.textures.set('hidden', historyHidden);
            embedEntries.push(this.frame, null, null, null, dms, historyOutput, historyHidden, warpedOutput, warpedHidden);
        }
        add('embed', embedShader(temporal, this.apple, this.tuning.halfWeights), embedEntries, [groups(lw(1)), groups(lh(1)), 1], {
            inputSlots: temporal
                ? { 3: 'color', 4: 'diffuseAlbedo', 5: 'normal', 9: 'specularAlbedo', 10: 'roughness', 11: 'motion' }
                : { 3: 'color', 4: 'albedo', 5: 'normal' },
        });
        const skip1 = block('enc0', 1, skip0, 'skip1', true);
        const skip2 = block('enc1', 2, skip1, 'skip2', true);
        const skip3 = block('enc2', 3, skip2, 'skip3', true);
        const x4 = block('enc3', 4, skip3, 'enc3', true);
        const e4a = this.tensor('enc4a', lw(5), lh(5), channels('enc4a.spat_conv'));
        conv('enc4a.spat_conv', x4, e4a.buffer, { spat: true });
        const e4b = as(spatScratch[5], channels('enc4b.spat_conv'));
        conv('enc4b.spat_conv', e4a, e4b.buffer, { spat: true });
        head('enc4b', 5, e4b);
        const d3 = block('dec3', 4, upAdd('dec_add3', 4, e4b, skip3), 'dec3', false);
        head('dec3', 4, d3);
        const d2 = block('dec2', 3, upAdd('dec_add2', 3, d3, skip2), 'dec2', false);
        head('dec2', 3, d2);
        const d1 = block('dec1', 2, upAdd('dec_add1', 2, d2, skip1), 'dec1', false);
        head('dec1', 2, d1);
        // dec0 has no projection: the features come from the expansion
        const d0in = upAdd('dec_add0', 1, d1, skip0);
        const c0 = channels('dec0.spat_conv');
        const spat0 = as(spatScratch[1], c0);
        conv('dec0.spat_conv', d0in, spat0.buffer, { spat: true });
        const expd0 = as(expdScratch[1], 2 * c0);
        conv('dec0.expd_conv', spat0, expd0.buffer, {});
        head('dec0', 1, expd0);

        // Color pyramid and the filters, coarse to fine
        const pyramid: GPUTexture[] = [];
        for (let l = 0; l < 5; l++) pyramid.push(this.texture(lw(l), lh(l)));
        this.textures.set('level0', pyramid[0]);
        if (temporal) {
            // the finest features are [9 kernel, 4 upsample, 1 blend] for the filter, then 16 for this pass
            const f = this.features[0];
            add(
                'pyramid0',
                temporalPyramidShader(f.words, K * K + 5),
                [this.uniform([PW, PH, width, height]), this.frame, f.buffer, null, warpedOutput, warpedHidden, pyramid[0], historyHidden],
                [groups(PW), groups(PH), 1],
                { inputSlots: { 3: 'color' } },
            );
        } else {
            add('pyramid0', PYRAMID_BASE_SHADER, [this.uniform([PW, PH, width, height]), null, pyramid[0]], [groups(PW), groups(PH), 1], {
                inputSlots: { 1: 'color' },
            });
        }
        for (let l = 1; l < 5; l++)
            add(`pyramid${l}`, PYRAMID_DOWN_SHADER, [this.uniform([lw(l), lh(l), 0, 0]), pyramid[l - 1], pyramid[l]], [
                groups(lw(l)),
                groups(lh(l)),
                1,
            ]);
        this.output = this.texture(width, height, GPUTextureUsage.RENDER_ATTACHMENT);
        let coarse: GPUTexture | null = null;
        for (let l = 4; l >= 0; l--) {
            const f = this.features[l];
            const dst: GPUTexture = l === 0 ? this.output : this.texture(lw(l), lh(l));
            const ow = l === 0 ? width : lw(l);
            const oh = l === 0 ? height : lh(l);
            const entries: (GPUBuffer | GPUTexture)[] = [this.uniform([lw(l), lh(l), ow, oh]), f.buffer, pyramid[l], dst];
            if (coarse) entries.push(coarse);
            const history = l === 0 && !!historyOutput;
            if (history) entries.push(historyOutput!);
            add(`filter${l}`, filterShader({ K, featureWords: f.words, coarse: !!coarse, final: l === 0, history }), entries, [
                groups(ow),
                groups(oh),
                1,
            ]);
            coarse = dst;
        }

        await Promise.all(pending);
        this.steps = steps;
        return true;
    }

    // ---------------------------------------------------------------- run

    /** Encode and submit the passes of one frame (the graph must be built). */
    protected async run(inputs: InputTextures, options: RunOptions): Promise<GPUTexture> {
        const device = this.device;
        const auto = options.exposure === undefined;
        if (auto) device.queue.writeBuffer(this.exposure, 4, new Float32Array([options.smoothing]));
        else device.queue.writeBuffer(this.exposure, 0, new Float32Array([options.exposure!, 1, 0, 0]));
        if (options.embed) this.writeTensor('embed', options.embed);
        const steps = this.steps.filter((s) => (auto || !s.auto) && !(options.embed && s.name === 'embed'));
        const parity = options.parity;

        const encoder = device.createCommandEncoder();
        if (this.profile) {
            if (!this.query || this.query.capacity < steps.length * 2) {
                const capacity = steps.length * 2;
                this.query = {
                    set: device.createQuerySet({ type: 'timestamp', count: capacity }),
                    resolve: device.createBuffer({ size: capacity * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
                    read: device.createBuffer({ size: capacity * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
                    capacity,
                };
            }
            steps.forEach((s, i) => {
                const pass = encoder.beginComputePass({
                    timestampWrites: { querySet: this.query!.set, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 },
                });
                pass.setPipeline(s.pipeline);
                pass.setBindGroup(0, s.inputs ? s.inputs(inputs, parity) : s.bind);
                pass.dispatchWorkgroups(...s.dispatch);
                pass.end();
            });
            encoder.resolveQuerySet(this.query.set, 0, steps.length * 2, this.query.resolve, 0);
            encoder.copyBufferToBuffer(this.query.resolve, 0, this.query.read, 0, steps.length * 16);
            device.queue.submit([encoder.finish()]);
            await this.query.read.mapAsync(GPUMapMode.READ);
            const times = new BigUint64Array(this.query.read.getMappedRange().slice(0));
            this.query.read.unmap();
            this.lastProfile = steps.map((s, i) => ({ name: s.name, ms: Number(times[2 * i + 1] - times[2 * i]) / 1e6 }));
        } else {
            const pass = encoder.beginComputePass();
            for (const s of steps) {
                pass.setPipeline(s.pipeline);
                pass.setBindGroup(0, s.inputs ? s.inputs(inputs, parity) : s.bind);
                pass.dispatchWorkgroups(...s.dispatch);
            }
            pass.end();
            device.queue.submit([encoder.finish()]);
        }
        return this.output!;
    }

    // ---------------------------------------------------------------- debugging

    private writeTensor(name: string, data: Uint8Array): void {
        const t = this.tensors.get(name)!;
        const padded = new Uint8Array((t.w + 2) * (t.h + 2) * t.c).fill(0x80);
        for (let y = 0; y < t.h; y++) {
            const row = ((y + 1) * (t.w + 2) + 1) * t.c;
            for (let i = 0; i < t.w * t.c; i++) padded[row + i] = data[y * t.w * t.c + i] ^ 0x80;
        }
        this.device.queue.writeBuffer(t.buffer, 0, padded);
    }

    private async readBuffer(buffer: GPUBuffer, size: number): Promise<Uint8Array> {
        const read = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const encoder = this.device.createCommandEncoder();
        encoder.copyBufferToBuffer(buffer, 0, read, 0, size);
        this.device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const data = new Uint8Array(read.getMappedRange().slice(0));
        read.destroy();
        return data;
    }

    /** Names of the activation tensors that `readTensor` can return (for checking against a reference). */
    get tensorNames(): string[] {
        return [...this.tensors.keys()];
    }

    /** Read back an activation tensor of the last run as u8, HWC. */
    async readTensor(name: string): Promise<{ data: Uint8Array; width: number; height: number; channels: number }> {
        const t = this.tensors.get(name);
        if (!t) throw new Error(`OIDN 3: no tensor named ${name}`);
        const raw = await this.readBuffer(t.buffer, (t.w + 2) * (t.h + 2) * t.c);
        const data = new Uint8Array(t.w * t.h * t.c);
        for (let y = 0; y < t.h; y++) {
            const row = ((y + 1) * (t.w + 2) + 1) * t.c;
            for (let i = 0; i < t.w * t.c; i++) data[y * t.w * t.c + i] = raw[row + i] ^ 0x80;
        }
        return { data, width: t.w, height: t.h, channels: t.c };
    }

    /** Read back the decoded filter features of pyramid level 0 (finest) to 4 as float, HWC. */
    async readFeatures(level: number): Promise<{ data: Float32Array; width: number; height: number; channels: number }> {
        const f = this.features[level];
        const raw = await this.readBuffer(f.buffer, f.w * f.h * f.words * 4);
        const data = new Float32Array(f.w * f.h * f.count);
        const stride = f.words * 4;
        for (let p = 0; p < f.w * f.h; p++)
            for (let i = 0; i < f.count; i++) {
                const c = raw[p * stride + i];
                const e = (c >> 4) & 7;
                const m = c & 15;
                const mag = (e > 0 ? (16 + m) << (e - 1) : m) / 32;
                data[p * f.count + i] = c & 128 ? -mag : mag;
            }
        return { data, width: f.w, height: f.h, channels: f.count };
    }

    /** The exposure used by the last run. */
    async readExposure(): Promise<number> {
        return new Float32Array((await this.readBuffer(this.exposure, 16)).buffer)[0];
    }

    /** Names of the intermediate images that `readTexture` can return. */
    get textureNames(): string[] {
        return [...this.textures.keys()];
    }

    /** Read back an intermediate rgba16float image of the last run as float RGBA. */
    async readTexture(name: string): Promise<{ data: Float32Array; width: number; height: number }> {
        const texture = name === 'output' ? this.output : this.textures.get(name);
        if (!texture) throw new Error(`OIDN 3: no texture named ${name}`);
        const { width, height } = texture;
        const rowBytes = Math.ceil((width * 8) / 256) * 256;
        const read = this.device.createBuffer({ size: rowBytes * height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const encoder = this.device.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture }, { buffer: read, bytesPerRow: rowBytes }, [width, height]);
        this.device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const raw = new Uint16Array(read.getMappedRange().slice(0));
        read.destroy();
        const data = new Float32Array(width * height * 4);
        for (let y = 0; y < height; y++)
            for (let i = 0; i < width * 4; i++) {
                const h = raw[(y * rowBytes) / 2 + i];
                const e = (h >> 10) & 31;
                const m = h & 1023;
                const v = e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1024 + m) * 2 ** (e - 25);
                data[y * width * 4 + i] = h & 0x8000 ? -v : v;
            }
        return { data, width, height };
    }
}

/**
 * Open Image Denoise 3 (alpha) `RTViewportSpatialDenoise` on WebGPU: color + albedo + normal in,
 * denoised color out, one frame at a time.
 */
export class Oidn3SpatialDenoiser extends Oidn3Filter {
    static async create(device: GPUDevice, options: Oidn3Options): Promise<Oidn3SpatialDenoiser> {
        return new Oidn3SpatialDenoiser(device, await Oidn3Filter.load(options), options, false);
    }

    /** Allocate buffers and compile pipelines for a frame size. Called by `denoise` as needed. */
    async setSize(width: number, height: number): Promise<void> {
        await this.build(width, height);
    }

    /**
     * Denoise one frame. Encodes and submits; the result is `outputTexture` (also returned), valid
     * once the queue has run. Resolves when the pipelines for this size are ready and the work is
     * submitted (with `profile`, when the timings are read back).
     */
    async denoise(inputs: Oidn3Inputs, debug: { embed?: Uint8Array } = {}): Promise<GPUTexture> {
        await this.build(inputs.color.width, inputs.color.height);
        const { color, albedo, normal } = inputs;
        return this.run({ color, albedo, normal }, { exposure: inputs.exposure, smoothing: 1, parity: 0, embed: debug.embed });
    }
}

/**
 * Open Image Denoise 3 (alpha) `RTViewportTemporalDenoiseUpscale` on WebGPU: denoises a sequence of
 * frames using the previous output, and can upscale 1x to 3x. Call `denoise` once per frame, in
 * order; the history lives in this object.
 */
export class Oidn3TemporalDenoiser extends Oidn3Filter {
    private frameIndex = 0;
    private prevJitter: [number, number] = [0, 0];
    private prevAuto = false;

    static async create(device: GPUDevice, options: Oidn3Options): Promise<Oidn3TemporalDenoiser> {
        return new Oidn3TemporalDenoiser(device, await Oidn3Filter.load(options), options, true);
    }

    /** Drop the history: the next frame is denoised on its own (use at camera cuts). */
    reset(): void {
        this.frameIndex = 0;
        this.prevJitter = [0, 0];
        this.prevAuto = false;
    }

    /** Allocate buffers and compile pipelines ahead of the first frame. Changing sizes drops the history. */
    async setSize(inputWidth: number, inputHeight: number, outputWidth = inputWidth, outputHeight = inputHeight): Promise<void> {
        const tooBig = (i: number, o: number) => o < i || Math.floor(o / 3) > i;
        if (tooBig(inputWidth, outputWidth) || tooBig(inputHeight, outputHeight))
            throw new Error(`OIDN 3: the output (${outputWidth}x${outputHeight}) must be 1x to 3x the input (${inputWidth}x${inputHeight})`);
        if (await this.build(outputWidth, outputHeight, inputWidth, inputHeight)) this.reset();
    }

    /**
     * Denoise (and upscale) the next frame. Encodes and submits; the result is `outputTexture` (also
     * returned), valid once the queue has run.
     */
    async denoise(inputs: Oidn3TemporalInputs, debug: { embed?: Uint8Array } = {}): Promise<GPUTexture> {
        const w = inputs.color.width;
        const h = inputs.color.height;
        await this.setSize(w, h, inputs.outputWidth ?? w, inputs.outputHeight ?? h);
        if (inputs.resetHistory) this.reset();
        const first = this.frameIndex === 0;
        const scalar = (name: string) => (this.weights.get(name)!.data as Float32Array)[0];
        const clamp = (v: number) => (Number.isNaN(v) ? 0 : Math.min(Math.max(v, -0.5), 0.5));
        const jitter = [clamp(inputs.jitter?.[0] ?? 0), clamp(inputs.jitter?.[1] ?? 0)] as [number, number];
        const motionScale = first ? [0, 0] : (inputs.motionScale ?? [1, 1]);
        const f = Math.fround;
        const invScale = [f(f(w) / f(this.width)), f(f(h) / f(this.height))];
        let depthM = [0, 0];
        if (inputs.hwDepth) {
            // reverse-Z projection: hw = (z * m22 + m32) / z; a non-inverted buffer holds 1 - hw
            const { near, far, inverted } = inputs.hwDepth;
            const m22 = far === Infinity ? 0 : near / (near - far);
            const m32 = far === Infinity ? near : (near * far) / (far - near);
            depthM = inverted ? [m22, m32] : [1 - m22, -m32];
        }
        this.device.queue.writeBuffer(
            this.frame!,
            0,
            new Float32Array([
                ...jitter,
                ...this.prevJitter,
                ...motionScale,
                ...invScale,
                f(1 / invScale[0]),
                f(1 / invScale[1]),
                first ? 0 : scalar('accum_scale'),
                first ? 0 : scalar('disocclusion_threshold'),
                ...depthM,
                inputs.hwDepth ? 1 : 0,
                first ? 0 : 1,
            ]),
        );
        const { color, diffuseAlbedo, specularAlbedo, normal, roughness, depth, motion } = inputs;
        const auto = inputs.exposure === undefined;
        const output = await this.run(
            { color, diffuseAlbedo, specularAlbedo, normal, roughness, depth, motion },
            { exposure: inputs.exposure, smoothing: this.prevAuto ? 0.05 : 1, parity: this.frameIndex & 1, embed: debug.embed },
        );
        this.prevJitter = jitter;
        this.prevAuto = auto;
        this.frameIndex++;
        return output;
    }
}
