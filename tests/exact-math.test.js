import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acos } from '../frontend/exact-math.js'

test('the portable arccosine keeps its reference values on every engine', () => {
  // Literals, not Math.acos: a browser's built-in may differ in the last bit.
  assert.equal(acos(1), 0)
  assert.equal(acos(-1), 3.141592653589793)
  assert.equal(acos(0), 1.5707963267948966)
  assert.equal(acos(0.5), 1.0471975511965979)
  assert.equal(acos(-0.5), 2.0943951023931957)
  assert.equal(acos(0.9987654321), 0.04969551307673291)
  assert.equal(acos(-0.75), 2.4188584057763776)
  assert.equal(acos(0.123456789), 1.4470237543681796)
  assert.ok(Number.isNaN(acos(1.5)))
  let seed = 42
  for (let i = 0; i < 20000; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const x = (seed / 2 ** 32 - 0.5) * 2
    assert.ok(Math.abs(acos(x) - Math.acos(x)) < 1e-15)
  }
})
