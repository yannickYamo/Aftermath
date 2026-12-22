// Optional DOM parser for a graphics-free CAD projection audit. No page scripts run.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Box3, Matrix4 } from 'three'
import { robot, pose, frameCamera, labCamera } from '../frontend/scene.js'
import lock from '../backend/assets.lock.json' with { type: 'json' }

const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
globalThis.DOMParser = new Window().DOMParser
const files = new Map(
  Object.keys(lock.sha256)
    .filter((p) => p.startsWith('src/'))
    .map((p) => [p.split('/microduck/')[1], readFileSync('.artifacts/rl/' + p)])
)
const solid = robot(files.get('robot_allcollisions_backlash.xml').toString(), files)
const ghost = solid.clone()
const camera = labCamera()

// Transform the eight corners of each mesh's local bounding box. Conservatively
// includes empty space at the edges of irregularly shaped meshes.
const clip = new Matrix4(),
  transform = new Matrix4(),
  box = new Box3()
function include(target, extent) {
  target.updateMatrixWorld()
  target.traverse(({ geometry, matrixWorld }) => {
    if (!geometry) return
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    extent.union(
      box.copy(geometry.boundingBox).applyMatrix4(transform.multiplyMatrices(clip, matrixWorld))
    )
  })
}

export function checkFraming(scenes) {
  const summary = []
  for (const [w, h] of [
    [1280, 390],
    [749, 594],
    [464, 594],
    [390, 412],
    [390, 364],
    [320, 140],
    [320, 222],
    [320, 270],
    [320, 578]
  ]) {
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    let clearance = Infinity,
      frames = 0
    for (const [name, rows, paired] of scenes) {
      for (const row of rows) {
        pose(solid, row)
        if (paired) pose(ghost, paired[row.tick])
        const focus = solid.children[0].position
        frameCamera(camera, focus, paired ? ghost.children[0].position : focus)
        camera.updateMatrixWorld()
        clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        const extent = new Box3()
        include(solid, extent)
        if (paired) include(ghost, extent)
        const { min, max } = extent
        const margin = Math.min(
          ((1 + min.x) * w) / 2,
          ((1 - max.x) * w) / 2,
          ((1 + min.y) * h) / 2,
          ((1 - max.y) * h) / 2
        )
        assert.ok(
          margin > 0 && min.z > -1 && max.z < 1,
          'Clipping ' + name + ' tick ' + row.tick + ' at ' + w + 'x' + h
        )
        clearance = Math.min(clearance, margin)
        frames++
      }
    }
    summary.push({ w, h, frames, minimumClearancePx: +clearance.toFixed(2) })
  }
  console.table(summary)
}
