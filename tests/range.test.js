import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { positionLabel } from '../frontend/range.js'
import { testFloor } from '../frontend/test-floor.js'
import { wordmark } from '../frontend/identity.js'

test('the view rail reads signed world coordinates and full 3D trunk separation', () => {
  const row = (x, y, z) => ({ xpos: [0, 0, 0, x, y, z] })
  const a = row(0.5, -0.04, 0.126)
  assert.equal(positionLabel(a), 'X +50.0   Y −4.0 cm')
  assert.equal(positionLabel(row(0, -1e-8, 1)), 'X 0.0   Y 0.0 cm')
  assert.equal(positionLabel(a, a), 'Trunk gap 0 mm')
  assert.equal(positionLabel(a, row(0.5, -0.043, 0.122)), 'Trunk gap 5.00 mm')
  assert.equal(positionLabel(a, row(0.5, -0.04, 0.226)), 'Trunk gap 10.0 cm')
})

test('the floor is a single static survey grid with the finish boundary in metres', () => {
  const floor = testFloor()
  assert.ok(floor.isLineSegments)
  const { position, color } = floor.geometry.attributes
  assert.equal(position.count, color.count)
  const segments = new Set()
  for (let i = 0; i < position.count; i += 2) {
    assert.equal(Math.abs(position.getY(i)) + Math.abs(position.getY(i + 1)), 0)
    const coords = [position.getX(i), position.getZ(i), position.getX(i + 1), position.getZ(i + 1)]
    assert.ok(coords.every(Number.isFinite))
    segments.add(coords.map((x) => Math.round(x * 1000)).join(','))
  }
  assert.ok(segments.has('100,6000,100,-6000'))
  for (const side of [-200, 200]) assert.ok(segments.has([450, side, 462, side].join(',')))
  assert.equal(floor.material.depthWrite, false)
  floor.material.dispose()
  floor.geometry.dispose()
})

test('the offline header and motion print use the same original vector lettering', () => {
  assert.equal(wordmark(), readFileSync('docs/aftermath.svg', 'utf8').trim())
  assert.ok(wordmark(true).includes('viewBox="0 0 48 40"'))
  assert.doesNotMatch(wordmark(), /href=|<script|<image/)
})
