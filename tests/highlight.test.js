import { test } from 'node:test'
import assert from 'node:assert/strict'
import { highlight } from '../frontend/highlight.js'

test('the guided clock holds the true first difference and stops at the synchronized gap', () => {
  for (const first of [101, 102]) {
    const { frame, start, duration } = highlight(100, first, 224)
    assert.equal(start, 75)
    assert.deepEqual(frame(-3), { tick: 75, phase: 'walk' })
    assert.deepEqual(frame(400), { tick: 95, phase: 'slow' })
    assert.deepEqual(frame(800), { tick: 100, phase: 'slow' })
    const ms = 800 + 80 * (first - 100)
    assert.deepEqual(frame(ms - 1), { tick: first - 1, phase: 'slow' })
    assert.deepEqual(frame(ms), { tick: first, phase: 'split' })
    assert.deepEqual(frame(ms + 599), { tick: first, phase: 'split' })
    assert.deepEqual(frame(ms + 680), { tick: first + 1, phase: 'slow' })
    assert.deepEqual(frame(duration + 60000), { tick: 224, phase: 'stop' })
    const samples = Array.from({ length: duration + 1 }, (_, i) => frame(i).tick)
    assert.deepEqual(
      [...new Set(samples)],
      Array.from({ length: 150 }, (_, i) => i + 75)
    )
    assert.ok(samples.every((x, i) => !i || x >= samples[i - 1]))
  }
})
test('short highlights cannot run beyond the gap or start before reset', () => {
  for (const gap of [1, 2, 5, 21, 300]) {
    const { start, frame, duration } = highlight(0, 1, gap)
    assert.equal(start, 0)
    assert.equal(frame(0).tick, 0)
    assert.ok(frame(duration - 1).tick <= gap)
    assert.deepEqual(frame(duration), { tick: gap, phase: 'stop' })
  }
  for (const input of [
    [2, 1, 3],
    [0, 1, 301],
    [0, 2, 1],
    [0, 0, 1],
    [0, null, 4],
    [0, 1.5, 2]
  ])
    assert.throws(() => highlight(...input), /landmarks/)
})
