// The fused gradient passes (D4) must not wrap their cooperative tile fill in a loop (pmndrs/pathtracer#176): SwiftShader
// never finishes compiling `for (var k = i32(li); k < TN; k += 64) { <a-trous iteration> }` (its GPU process dies after
// about 60 s with "A valid external Instance reference no longer exists"). The fill is straight-line, one block per round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradientAtrousLambdaPassV2, gradientAtrousPairPassV2 } from '../src/shaders/gradient';

for (const [name, pass, tn] of [['pair', gradientAtrousPairPassV2, 144], ['lambda', gradientAtrousLambdaPassV2, 100]] as const) {
  for (const chroma of [false, true]) {
    test(`gradient ${name} pass (chroma ${chroma}): tile fill is unrolled and covers every slot`, () => {
      const { code } = pass(2, chroma ? { chroma: true } : {});
      assert.doesNotMatch(code, /for \(var k = i32\(li\)/, 'the tile fill must not be a loop');
      const rounds = [...code.matchAll(/let k = i32\(li\) \+ (\d+);/g)].map((m) => Number(m[1]));
      assert.deepEqual(rounds, Array.from({ length: Math.ceil(tn / 64) }, (_, r) => r * 64));
      assert.match(code, new RegExp(`if \\(k < ${tn}\\) `), 'the last round is guarded');
      assert.ok(code.indexOf('workgroupBarrier();') > code.lastIndexOf('let k = i32(li)'), 'the barrier follows the fill');
    });
  }
}
