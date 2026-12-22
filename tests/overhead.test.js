import test from 'node:test'
import assert from 'node:assert/strict'
import { projectTracks, overhead } from '../frontend/overhead.js'
import { runMap } from '../frontend/run-map.js'

const make = (...points) => ({ rows: points.map((qpos) => ({ qpos })) })
const walking = make([0, 0], [0.25, 0.0625], [0.5, 0])
const falling = make([0, 0], [0.25, 0.0625], [-0.25, -0.5])

test('both overhead views track the original scheduled pulse across replay and rewind', () => {
  const element = () => ({
    setAttribute(key, value) {
      this[key] = String(value)
    }
  })
  const arrow = element()
  const host = {
    querySelector: (name) => (name === '[data-push]' ? arrow : element()),
    querySelectorAll: () => [element(), element()]
  }
  const rows = Array.from({ length: 601 }, (_, tick) => ({
    tick,
    qpos: [tick / 100, 0.1],
    xpos: [0, 0, 0, tick / 100, 0.1, 0.11],
    force: tick === 100 || tick === 400 ? 4 : 0
  }))
  const event = { kind: 'push', at: 100, seed: 43, forceN: 4 }
  const original = { identity: { event }, scenario: 'push', rows }
  const replay = overhead(host, { original })
  const live = runMap(host)
  for (const seek of [replay, (tick) => live(rows[tick], null, { original })]) {
    seek(400)
    assert.equal(arrow.visibility, 'visible')
    assert.match(arrow.transform, /^translate\(400 -10\) rotate\(155\)/)
    seek(200)
    assert.equal(arrow.visibility, 'hidden')
    seek(100)
    assert.equal(arrow.opacity, '1')
    assert.match(arrow.transform, /^translate\(100 -10\) rotate\(90\)/)
    seek(99)
    assert.ok(+arrow.opacity < 1)
  }
  live(rows[100], null, { original: { ...original, scenario: 'clean' } })
  assert.equal(arrow.visibility, 'hidden')
})

test('overhead projection shows forward and left in centimetres within one shared frame', () => {
  const frame = projectTracks(falling, walking)
  assert.deepEqual(frame.tracks[0][1], [25, -6.25])
  assert.deepEqual(frame.tracks[0][2], [-25, 50])
  assert.ok(frame.left < -25 && frame.right > 50 && frame.top < -20 && frame.bottom > 50)
  assert.equal(projectTracks(walking).tracks.length, 1)
})

test('scrubbing updates both markers and hides the future again on rewind', () => {
  function elements() {
    return [0, 1].map(() => ({
      setAttribute(key, value) {
        this[key] = String(value)
      }
    }))
  }
  const lines = elements(),
    markers = elements()
  const host = {
    querySelectorAll(name) {
      return name === 'polyline' ? lines : markers
    }
  }
  const seek = overhead(host, { original: falling, alternative: walking })
  seek(2)
  assert.equal(markers[0].cx, '-25')
  assert.equal(markers[1].cx, '50')
  assert.notEqual(lines[0].points, lines[1].points)
  seek(1)
  assert.equal(markers[0].cy, markers[1].cy)
  assert.equal(lines[0].points, lines[1].points)
  assert.equal(lines[0].points.split(' ').length, 2)
  seek(0)
  assert.equal(lines[0].points.split(' ').length, 1)
})
