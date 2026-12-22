import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { pose, separated, frameCamera, labCamera } from '../frontend/scene.js'
import { warehouseScene } from '../frontend/warehouse-scene.js'
import { ZONES, DEFAULT_ROUTE } from '../frontend/warehouse.js'

function fixture() {
  const solid = new T.Group(),
    body = new T.Group()
  const plate = new T.Mesh(new T.BoxGeometry(0.08, 0.08, 0.1), new T.MeshBasicMaterial())
  solid.rotation.x = -Math.PI / 2
  solid.add(body)
  body.add(plate)
  const stage = warehouseScene({ solid, ghost: solid, pose, separated, frameCamera })
  const camera = labCamera()
  const frame = (tick, x, y = 0) => ({
    tick,
    x,
    y,
    xpos: [0, 0, 0, x, y, 0.12],
    xquat: [1, 0, 0, 0, 1, 0, 0, 0]
  })
  const trials = [
    { tick: 10, frames: [frame(0, 0), frame(5, 0.01), frame(10, 0.02)] },
    {
      tick: 15,
      frames: [
        frame(0, 0),
        frame(3, 0.006),
        frame(5, 0.01),
        frame(10, 0.02, 0.01),
        frame(15, 0.03, 0.015)
      ],
      hazards: [
        { kind: 'push', at: 3, hit: [0.006, 0], effective: true, position: [0.06, 0], fromDeg: 90 },
        { kind: 'delay', at: 10, hit: [0.02, 0.01], effective: true, position: null }
      ]
    }
  ]
  const seek = (tick, index = 1, view = 'wide') =>
    stage.seek({ route: DEFAULT_ROUTE, trials, index, tick, view }, camera)
  return { ...stage, seek, camera, plate, solid }
}

test('path replay shares CAD, hides a ghost on unmatched ticks and preserves both terminal poses', () => {
  const { world, plate, solid, seek, camera, dispose } = fixture()
  const selected = world.getObjectByName('Selected delivery'),
    other = world.getObjectByName('Paired delivery')
  const model = selected.children[0].children[0]
  assert.equal(model.geometry, plate.geometry)
  assert.equal(model.material, plate.material)
  const arrow = world.children.find((n) => n instanceof T.ArrowHelper)
  const hits = () =>
    world.children.filter((n) => n.geometry?.type === 'CircleGeometry' && n.visible)
  seek(0)
  assert.equal(hits().length, 0)
  seek(4)
  assert.equal(arrow.visible, true)
  assert.equal(hits().length, 1)
  assert.equal(other.visible, false)
  assert.equal(selected.children[0].position.x, 0.006)
  seek(8)
  assert.equal(arrow.visible, false)
  assert.equal(seek(11, 1, 'follow'), camera)
  assert.equal(other.visible, true)
  assert.equal(hits().length, 2)
  seek(15, 0)
  assert.equal(selected.children[0].position.x, 0.02)
  assert.equal(other.children[0].position.x, 0.03)
  seek(0)
  assert.equal(other.visible, false)
  assert.equal(hits().length, 0)
  assert.deepEqual(solid.children[0].position.toArray(), [0, 0, 0])
  plate.geometry.addEventListener('dispose', assert.fail)
  plate.material.addEventListener('dispose', assert.fail)
  let released = false
  world.children
    .find((n) => n.isInstancedMesh)
    .addEventListener('dispose', () => {
      released = true
    })
  dispose()
  assert.ok(released)
})

test('the renderer reuses unchanged samples until the cue, camera or canvas changes', () => {
  const { seek, invalidate, dispose } = fixture()
  assert.ok(seek(5))
  assert.equal(seek(7), null)
  assert.ok(seek(8))
  assert.ok(seek(8, 1, 'follow'))
  assert.equal(seek(9, 1, 'follow'), null)
  invalidate()
  assert.ok(seek(9, 1, 'follow'))
  dispose()
})

test('cargo stays inside the keep-out footprints, with stable framing across aspect ratios', () => {
  const { world, camera, seek, dispose } = fixture()
  const crates = world.children.find((n) => n.isInstancedMesh)
  const matrix = new T.Matrix4()
  crates.geometry.computeBoundingBox()
  const zones = new Set()
  for (let i = 0; i < crates.count; i++) {
    crates.getMatrixAt(i, matrix)
    const { min, max } = crates.geometry.boundingBox.clone().applyMatrix4(matrix)
    const zone = ZONES.find(
      ([a, b, c, d]) => min.x >= a && max.x <= c && min.z >= -d && max.z <= -b
    )
    assert.ok(zone)
    zones.add(zone)
  }
  assert.equal(zones.size, ZONES.length)
  for (const aspect of [0.9, 5 / 3, 2.3]) {
    camera.aspect = aspect
    const wide = seek(0)
    const projection = wide.projectionMatrix.clone()
    seek(12)
    assert.ok(projection.equals(wide.projectionMatrix))
    const clip = projection.multiply(wide.matrixWorldInverse)
    const { min, max } = new T.Box3().setFromObject(crates).applyMatrix4(clip)
    assert.ok(min.x > -1 && min.y > -1 && max.x < 1 && max.y < 1)
  }
  dispose()
})
