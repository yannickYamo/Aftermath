import test from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { surfaceArt } from '../frontend/platform-art.js'
import { disturbanceArt } from '../frontend/disturbance-art.js'
import { groundTrail } from '../frontend/scene.js'

function fixture(scenario) {
  const grid = new Group(), floor = new Group()
  const art = surfaceArt(grid, floor)
  const rows = Array.from({ length: 5 }, (_, tick) => {
    const xpos = Array.from({ length: 48 }, () => 0)
    xpos.splice(3, 3, 0.4 + 0.02 * tick, -0.06, 0.13)
    xpos.splice(18, 3, 0.42, 0.02, 0.03)
    xpos.splice(45, 3, 0.39, -0.08, 0.03)
    return { tick, xpos, platform: [0, 0], adhesion: [0, 0] }
  })
  const original = { scenario, identity: { at: 1, adhesionN: 4 }, rows }
  const seek = (tick, other) => art.seek(rows[tick], original, other)
  const find = (name) => art.group.getObjectByName(name)
  return { grid, floor, art, rows, original, seek, find }
}

test('deck motion is measured from the fixed onset reference, including negative Y and Z', () => {
  const { grid, floor, art, rows, seek, find } = fixture('platform')
  const deck = find('Moving platform')
  const datum = find('Fixed reference')
  rows[2].platform = [0.04, 0.015]
  rows[3].platform = [-0.06, -0.03]
  seek(0)
  assert.ok(!deck.parent.visible)
  for (const tick of [1, 2, 3, 4, 2]) {
    seek(tick)
    assert.ok(deck.parent.visible)
    const [y, z] = rows[tick].platform
    assert.deepEqual(grid.position.toArray(), [0, z, -y])
    assert.deepEqual(floor.position, grid.position)
    assert.deepEqual(deck.position, grid.position)
    assert.deepEqual(datum.parent.position.toArray(), [rows[1].xpos[3], 0, -rows[1].xpos[4]])
    assert.equal(datum.position.length(), 0)
  }
  seek(2, rows[0])
  assert.equal(grid.position.length(), 0)
  assert.equal(floor.position.length(), 0)
  assert.deepEqual(deck.position.toArray(), [0, 0.015, -0.04])
  seek(3)
  art.seek()
  assert.equal(floor.position.length(), 0)
  assert.equal(grid.position.length(), 0)
  assert.ok(art.group.children.every((child) => !child.visible))
})

test('adhesion highlights only measured loading, including isolated and double support', () => {
  const { rows, seek, find } = fixture('sticky')
  const surface = find('Sticky floor')
  const left = find('Left adhesion'), right = find('Right adhesion')
  rows[2].adhesion = [4, 0]
  rows[3].adhesion = [0, 4]
  rows[4].adhesion = [4, 4]
  seek(0)
  assert.ok(!surface.visible)
  for (const tick of [1, 2, 3, 4, 2, 1]) {
    seek(tick, rows[0])
    assert.ok(surface.visible)
    assert.equal(left.visible, rows[tick].adhesion[0] > 0)
    assert.equal(right.visible, rows[tick].adhesion[1] > 0)
    if (left.visible) assert.deepEqual(left.position.toArray(), [0.42, 0.001, -0.02])
    if (right.visible) assert.deepEqual(right.position.toArray(), [0.39, 0.001, 0.08])
  }
  seek(0)
  assert.ok(!surface.visible)
})

test('friction and adhesion stay registered to the moving deck during replay and rewind', () => {
  const { original, rows, seek, find, grid } = fixture('compound')
  Object.assign(original.identity, { yMm: 40, zMm: 15, friction: 0.05 })
  const effects = disturbanceArt()
  const water = effects.group.getObjectByName('Slick floor')
  const sticky = find('Sticky floor')
  const film = sticky.children[0]
  const left = find('Left adhesion')
  const right = find('Right adhesion')
  const start = rows[1].xpos
  rows[2].platform = [0.04, 0.015]
  rows[3].platform = [-0.06, -0.03]
  for (const tick of [2, 3, 4, 2]) {
    const row = rows[tick]
    const [y, z] = row.platform
    row.slick = true
    row.adhesion = [4, 4]
    // The comparison removes the platform. The shared grid stays at rest
    // while both surface cues still show the original support height.
    seek(tick, rows[0])
    effects.seek(row, original, rows[0])
    assert.equal(grid.position.length(), 0)
    assert.ok(sticky.visible && water.visible && left.visible && right.visible)
    assert.deepEqual(film.position.toArray(), [row.xpos[3], z + 0.0004, -row.xpos[4]])
    assert.deepEqual(water.position, film.position)
    assert.equal(film.material.uniforms.deckY.value, y)
    assert.deepEqual(water.material.uniforms.onset.value.toArray(), [start[3], -start[4] - y])
    assert.deepEqual(left.position.toArray(), [0.42, z + 0.001, -0.02])
    assert.deepEqual(right.position.toArray(), [0.39, z + 0.001, 0.08])
  }
  seek(0)
  effects.seek(rows[0], original)
  assert.ok(!sticky.visible && !water.visible)
})

test('comparison trail follows world trunk coordinates above the recorded support height', () => {
  const { original, rows } = fixture('platform')
  rows[2].platform = [0.04, 0.015]
  const trail = groundTrail(true)
  trail.seek(original, 2, 2)
  const [path, ring] = trail.group.children
  assert.deepEqual(ring.position.toArray(), [rows[2].xpos[3], 0.016, 0.06].map(Math.fround))
  assert.ok(path.geometry.getAttribute('lineDistance').array.every(Number.isFinite))
})
