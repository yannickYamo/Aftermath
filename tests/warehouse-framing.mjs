// A numerical projection audit for the path cameras. Uses the original
// local CAD and the actual MuJoCo trajectories, with no WebGL dependency.
import assert from 'node:assert/strict'
import { Box3, Matrix4 } from 'three'
import { robot, pose, frameCamera, labCamera, separated } from '../frontend/scene.js'
import { warehouseScene } from '../frontend/warehouse-scene.js'
import { localModel } from '../experiments/long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { DEFAULT_ROUTE } from '../frontend/warehouse.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'
import { defaults } from '../frontend/warehouse-hazards.js'
const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const route = DEFAULT_ROUTE,
  policy = { speed: 0.25, gain: 4.047 }
const trials = []
for (const kinds of [[], ['push'], ['slip', 'sticky', 'delay', 'push']]) {
  const result = await warehouseTrial(model, {
    route,
    policy,
    seed: 1601,
    hazards: kinds.map(defaults),
    detailed: true
  })
  trials.push(result)
  console.log(
    kinds,
    result.fault,
    result.outcome,
    result.frames.length,
    result.frames[0].xpos.length
  )
}
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
globalThis.DOMParser = new Window().DOMParser
const solid = robot(new TextDecoder().decode(files.get('robot_allcollisions_backlash.xml')), files)
const stage = warehouseScene({ solid, ghost: solid, pose, separated, frameCamera })
const perspective = labCamera()
const clip = new Matrix4(),
  transform = new Matrix4(),
  box = new Box3()
for (const [w, h] of [
  [320, 192],
  [580, 348],
  [320, 333],
  [320, 140],
  [768, 315],
  [950, 258]
]) {
  perspective.aspect = w / h
  perspective.updateProjectionMatrix()
  for (const view of ['wide', 'follow']) {
    let clearance = Infinity,
      frames = 0
    for (const [index, trial] of trials.entries()) {
      for (const { tick } of trial.frames) {
        const camera = stage.seek({ route, trials, index, tick, view }, perspective)
        camera.updateMatrixWorld()
        clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        const duck = stage.world.getObjectByName('Selected delivery'),
          extent = new Box3()
        duck.updateMatrixWorld()
        duck.traverse(({ geometry, matrixWorld }) => {
          if (!geometry) return
          if (!geometry.boundingBox) geometry.computeBoundingBox()
          extent.union(
            box
              .copy(geometry.boundingBox)
              .applyMatrix4(transform.multiplyMatrices(clip, matrixWorld))
          )
        })
        const { min, max } = extent
        clearance = Math.min(
          clearance,
          ((1 + min.x) * w) / 2,
          ((1 - max.x) * w) / 2,
          ((1 + min.y) * h) / 2,
          ((1 - max.y) * h) / 2
        )
        assert.ok(
          min.z > -1 && max.z < 1 && clearance > 0,
          'Clipped ' + view + ' camera on trial ' + index + ' at tick ' + tick
        )
        frames++
      }
    }
    console.log({ w, h, view, clearance, frames })
  }
}
stage.dispose()
