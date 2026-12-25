import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import path from 'node:path';

export default {
    input: './src/index.ts',
    output: [
        { file: 'dist/index.mjs', format: 'es', sourcemap: true, exports: 'named' },
        { file: 'dist/index.cjs', format: 'cjs', sourcemap: true, exports: 'named' },
    ],
    plugins: [
        nodeResolve(),
        commonjs(),
        typescript({ tsconfig: path.resolve('tsconfig.json') }),
    ],
};
