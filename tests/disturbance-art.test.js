import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ, disturbance } from '../frontend/contract.js'
import { disturbanceArt } from '../frontend/disturbance-art.js'
import { groundTrail, labCamera, frameCamera } from '../frontend/scene.js'
import { Box3, Vector3 } from 'three'

function example(scenario, forceN = 8) {
  const identity = { at: 119, forceN, lagTicks: 8, friction: 0.05 }
  const rows = Array.from({ length: 301 }, (_, tick) => ({
    tick,
    xpos: [0, 0, 0, tick * 0.002, tick * 0.001, 0.115],
    ...disturbance(scenario, tick, identity)
  }))
  return { scenario, identity, rows }
}
for (const force of [2, 4, 6, 8]) {
  test('pressure marks track the entire ' + force + ' N tape and rewind exactly', () => {
    const trial = example('push', force),
      art = disturbanceArt()
    const hand = art.group.getObjectByName('Push')
    const marks = art.group.getObjectByName('Force applied')
    for (const row of trial.rows) {
      art.seek(row, trial)
      assert.equal(marks.visible, row.force > 0)
      if (row.force) {
        assert.ok(hand.visible)
        assert.ok(hand.position.z > -row.xpos[4])
      }
    }
    const hit = trial.rows[119]
    art.seek(hit, trial)
    const then = hand.position.clone()
    const camera = labCamera()
    camera.aspect = 320 / 578
    camera.updateProjectionMatrix()
    const focus = { x: hit.xpos[3], y: hit.xpos[4], z: hit.xpos[5] }
    frameCamera(camera, focus, focus)
    camera.updateMatrixWorld()
    const bounds = new Box3()
      .setFromObject(hand)
      .applyMatrix4(camera.matrixWorldInverse)
      .applyMatrix4(camera.projectionMatrix)
    assert.ok(bounds.min.x > -1 && bounds.max.x < 1)
    art.seek(trial.rows[126], trial)
    assert.ok(hand.position.z > then.z)
    art.seek(hit, trial)
    assert.deepEqual(hand.position, then)
    art.seek()
    assert.ok(!hand.visible)
  })
}

test('each selectable bearing places the wrist and fingertip on the source side', () => {
  const art = disturbanceArt()
  const hand = art.group.getObjectByName('Push')
  const trial = example('compound')
  const row = trial.rows[trial.identity.at]
  row.force = 4
  for (let deg = 0; deg < 360; deg++) {
    trial.identity = { at: row.tick, fromDeg: deg, forceN: row.force }
    art.seek(row, trial)
    const radians = (deg * Math.PI) / 180
    const source = new Vector3(Math.cos(radians), 0, Math.sin(radians))
    const wrist = new Vector3(0, 0, 1).applyQuaternion(hand.quaternion)
    const tip = new Vector3(hand.position.x - row.xpos[3], 0, hand.position.z + row.xpos[4])
    assert.ok(wrist.distanceTo(source) < 1e-12)
    assert.ok(tip.normalize().distanceTo(source) < 1e-12)
  }
})

test('the seeded second push rewinds to the first and stays off the clean control', () => {
  const art = disturbanceArt()
  const hand = art.group.getObjectByName('Push')
  const pressure = art.group.getObjectByName('Force applied')
  const event = { kind: 'push', at: 100, forceN: 4, seed: 43 }
  const rows = Array.from({ length: 601 }, (_, tick) => ({
    tick,
    xpos: [0, 0, 0, tick * 0.002, 0, 0.115],
    force: (tick >= 100 && tick < 105) || (tick >= 400 && tick < 405) ? 4 : 0
  }))
  const trial = { scenario: 'push', rows, identity: { event } }
  // The streaming lap exposes the event directly. A verified replay nests it.
  art.seek(rows[100], { ...trial, identity: event })
  const first = hand.position.clone()
  assert.ok(first.z > 0 && first.x === rows[100].xpos[3])
  art.seek(rows[399], trial)
  assert.ok(hand.visible && !pressure.visible)
  // The first push can leave a low trunk at the second intervention.
  rows[400].xpos[5] = 0.03
  art.seek(rows[400], trial)
  assert.ok(hand.position.x < rows[400].xpos[3] && pressure.visible)
  assert.ok(new Box3().setFromObject(hand).min.y > 0)
  art.seek(rows[405], trial)
  assert.ok(hand.visible && !pressure.visible)
  art.seek(rows[300], trial)
  assert.ok(!hand.visible)
  art.seek(rows[100], trial)
  assert.deepEqual(hand.position, first)
  art.seek(rows[100], { ...trial, scenario: 'clean' })
  assert.ok(!hand.visible && !pressure.visible)
})

test('the water cue is fixed at onset, tracks original friction, and clears on rewind', () => {
  const art = disturbanceArt(),
    trial = example('slip')
  const water = art.group.getObjectByName('Slick floor')
  const uniforms = water.material.uniforms
  const clean = example('clean')
  art.seek(trial.rows[140], trial, clean.rows[140])
  assert.equal(water.visible, true)
  assert.deepEqual(uniforms.onset.value.toArray(), [119 * 0.002, -119 * 0.001])
  assert.equal(uniforms.age.value, 21 / HZ)
  assert.equal(uniforms.traction.value, 0.05)
  assert.deepEqual(uniforms.other.value.toArray(), [0.28, -0.14])
  art.seek(trial.rows[118], trial)
  assert.equal(water.visible, false)
  art.seek(clean.rows[120], clean)
  assert.ok(art.group.children.every((node) => !node.visible))
})

test('clock hands separate by the actual number of delayed samples', () => {
  const art = disturbanceArt(),
    trial = example('delay')
  const clock = art.group.getObjectByName('Sensor lag')
  art.seek(trial.rows[150], trial)
  assert.ok(clock.visible)
  const [, , now, input] = clock.children
  assert.ok(Math.abs(input.rotation.z - now.rotation.z - (2 * Math.PI * 8) / HZ) < 1e-12)
  art.seek(trial.rows[118], trial)
  assert.ok(!clock.visible)
})

test('a longer comparison can reuse the same ground trail after a short experiment', () => {
  const trail = groundTrail(true)
  for (const end of [300, 750, 300]) {
    const rows = Array.from({ length: end + 1 }, (_, tick) => ({ tick, qpos: [tick / 100, 0] }))
    trail.seek({ rows }, end, 101)
    const [path, ring] = trail.group.children
    assert.equal(ring.position.x, end / 100)
    assert.equal(path.geometry.drawRange.count, HZ + 1)
    assert.equal(path.geometry.drawRange.start, end - HZ)
  }
})
