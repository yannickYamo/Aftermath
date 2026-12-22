import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ankleHeights } from '../frontend/signature.js'

test('ankle signature reads world z in mm at both original body addresses', () => {
  const frames = [0, 1].map((i) => {
    const xpos = Array(48).fill(1)
    xpos[20] = 0.01 + i * 0.01
    xpos[47] = 0.05 - i * 0.01
    return { xpos }
  })
  assert.deepEqual(ankleHeights(frames), [[10, 20], [50, 40]])
  assert.throws(() => ankleHeights([{ xpos: [] }]), /Missing ankle/)
})

test('vertical platform travel alone cannot raise the ankle trace above the floor', () => {
  const rows = [-0.03, 0, 0.015].map((z) => {
    const xpos = Array(48).fill(0)
    xpos[20] = z + 0.02
    xpos[47] = z + 0.04
    return { xpos, platform: [0.04, z] }
  })
  assert.deepEqual(ankleHeights(rows).map((line) => line.map(Math.round)), [[20, 20, 20], [40, 40, 40]])
})
