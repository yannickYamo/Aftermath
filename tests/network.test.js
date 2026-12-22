import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, digest } from '../backend/inspect.js'
import { network } from '../frontend/velstand.js'
import { HOME } from '../frontend/contract.js'
import runtime from '../backend/runtime.lock.json' with { type: 'json' }

const { meta, tensors, ops } = inspect()
test('VelStand graph matches fixed evaluator shapes and affine conventions', () => {
  assert.equal(runtime['velstand.onnx'][1], digest)
  const dims = [61, 512, 256, 128, 14]
  for (let i = 0; i < 4; i++) {
    assert.equal(tensors['mlp.' + 2 * i + '.weight'].length, dims[i] * dims[i + 1])
    assert.equal(tensors['mlp.' + 2 * i + '.bias'].length, dims[i + 1])
    assert.deepEqual(ops[2 + 2 * i], [
      'Gemm',
      [
        ['alpha', 1],
        ['beta', 1],
        ['transB', 1]
      ]
    ])
    if (i < 3) assert.deepEqual(ops[3 + 2 * i], ['Elu', [['alpha', 1]]])
  }
  assert.equal(tensors['onnx::Div_24'].length, 61)
  assert.ok(tensors['onnx::Div_24'].every((v) => v > 0))
  for (const t of Object.values(tensors)) assert.ok(t.every(Number.isFinite))
})

test('actuator order, rounded rest pose and command slots match ONNX metadata', () => {
  const xml = readFileSync(
    '.artifacts/rl/src/mjlab_microduck/robot/microduck/robot_allcollisions_backlash.xml',
    'utf8'
  )
  const order = [...xml.matchAll(/<position\b[^>]*\bjoint="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(meta.joint_names.split(','), order)
  assert.deepEqual(
    meta.default_joint_pos.split(',').map(Number),
    Array.from(HOME, (v) => Number(v.toFixed(3)))
  )
  assert.equal(meta.command_names, 'twist,head_pose,body_pose')
})

test('home + 0.2 m/s matches NumPy float32 reference and results survive buffer reuse', () => {
  const obs = new Float32Array(61)
  obs[5] = -1
  obs[48] = 0.2
  const infer = network(tensors)
  const actual = infer(obs)
  infer(new Float32Array(61))
  const expected = [
    -0.0767227, 0.00901017, 0.05009498, 0.15258455, -0.25936133, -0.10627371, -0.07867455,
    0.02277967, -0.05413714, 0.08326748, 0.08433666, -0.08491425, -0.10374907, 0.20118877
  ]
  assert.equal(actual.length, expected.length)
  expected.forEach((v, i) => assert.ok(Math.abs(actual[i] - v) < 1e-5, 'action ' + i))
  assert.deepEqual(infer(obs), actual)
})
