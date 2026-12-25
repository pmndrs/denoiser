// TZA v3: the weights container of Open Image Denoise 3. Same header as v2 (see denoiser-core's
// parseTZA), but each table entry adds a compression byte and a byte size, and tensors can be
// int8 / uint8 (the quantized layers) besides float32 / float16.

export type Oidn3TensorData = Float32Array | Int8Array | Uint8Array;

export interface Oidn3Tensor {
    shape: number[];
    /** 'f' float32, 'h' float16 (expanded to Float32Array here), 'b' int8, 'B' uint8 */
    dtype: 'f' | 'h' | 'b' | 'B';
    data: Oidn3TensorData;
}

export type Oidn3Weights = Map<string, Oidn3Tensor>;

const MAGIC = 0x41d7;

function halfToFloat(h: number): number {
    const s = h & 0x8000 ? -1 : 1;
    const e = (h >> 10) & 0x1f;
    const m = h & 0x3ff;
    if (e === 0) return s * m * 2 ** -24;
    if (e === 31) return m ? NaN : s * Infinity;
    return s * (1 + m / 1024) * 2 ** (e - 15);
}

export function parseTZA3(buffer: ArrayBuffer): Oidn3Weights {
    const view = new DataView(buffer);
    if (view.getUint16(0, true) !== MAGIC) throw new Error('OIDN 3 weights: not a TZA file');
    const major = view.getUint8(2);
    if (major !== 3) throw new Error(`OIDN 3 weights: expected TZA version 3, got ${major}`);
    let p = Number(view.getBigUint64(4, true));
    const count = view.getUint32(p, true);
    p += 4;

    const text = new TextDecoder();
    const tensors: Oidn3Weights = new Map();
    for (let i = 0; i < count; i++) {
        const nameLen = view.getUint16(p, true);
        p += 2;
        const name = text.decode(new Uint8Array(buffer, p, nameLen));
        p += nameLen;
        const ndims = view.getUint8(p);
        p += 1;
        const shape: number[] = [];
        for (let d = 0; d < ndims; d++, p += 4) shape.push(view.getUint32(p, true));
        p += ndims; // layout characters (oihw / x)
        const dtype = String.fromCharCode(view.getUint8(p)) as Oidn3Tensor['dtype'];
        const compression = view.getUint8(p + 1);
        p += 2;
        const offset = Number(view.getBigUint64(p, true));
        p += 16; // offset, then the byte size
        if (compression !== 0) throw new Error(`OIDN 3 weights: ${name} is compressed, which is not supported`);

        const n = shape.reduce((a, b) => a * b, 1);
        let data: Oidn3TensorData;
        if (dtype === 'f') data = new Float32Array(buffer.slice(offset, offset + 4 * n));
        else if (dtype === 'h') {
            const half = new Uint16Array(buffer.slice(offset, offset + 2 * n));
            data = Float32Array.from(half, halfToFloat);
        } else if (dtype === 'b') data = new Int8Array(buffer.slice(offset, offset + n));
        else if (dtype === 'B') data = new Uint8Array(buffer.slice(offset, offset + n));
        else throw new Error(`OIDN 3 weights: ${name} has unknown data type '${dtype}'`);
        tensors.set(name, { shape, dtype, data });
    }
    return tensors;
}
