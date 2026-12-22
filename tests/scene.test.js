import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { compactSTL, pose, separated } from '../frontend/scene.js'

function check(source) {
  const packed = compactSTL(source)
  const input = source.attributes.position.array,
    output = packed.attributes.position.array
  assert.equal(packed.index.count * 3, input.length)
  for (let i = 0; i < input.length; i++) {
    if (input[i] !== output[packed.index.array[Math.floor(i / 3)] * 3 + (i % 3)])
      assert.fail('Changed vertex or triangle winding at coordinate ' + i)
  }
  return packed
}

test('packing shares vertices without merging sub-micron detail or reversing winding', () => {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1e-9], 3)
  )
  const packed = check(geometry)
  assert.equal(packed.attributes.position.count, 4)
  assert.deepEqual([...packed.index.array], [0, 1, 2, 2, 1, 3])
})

test('MuJoCo world slot is skipped and wxyz becomes xyzw', () => {
  const root = new T.Group()
  root.add(new T.Group(), new T.Group())
  const row = { xpos: [0, 0, 0, 1, 2, 3, 4, 5, 6], xquat: [1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0] }
  pose(root, row)
  assert.deepEqual(root.children[1].position.toArray(), [4, 5, 6])
  assert.deepEqual(root.children[1].quaternion.toArray(), [1, 0, 0, 0])
  assert.throws(() => pose(root, { ...row, xpos: row.xpos.slice(3) }), /count mismatch/)
})

const assets = '.artifacts/rl/src/mjlab_microduck/robot/microduck/assets'
test(
  'source CAD maintains all triangles and uses less than half of STL attribute bytes',
  { skip: !existsSync(assets) },
  (ctx) => {
    const loader = new STLLoader()
    let before = 0,
      after = 0,
      triangles = 0
    for (const file of readdirSync(assets).filter((f) => f.endsWith('.stl'))) {
      const data = readFileSync(assets + '/' + file)
      const geometry = loader.parse(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
      )
      const packed = check(geometry)
      triangles += packed.index.count / 3
      before +=
        geometry.attributes.position.array.byteLength + geometry.attributes.normal.array.byteLength
      after += packed.attributes.position.array.byteLength + packed.index.array.byteLength
    }
    ctx.diagnostic(JSON.stringify({ triangles, before, after }))
    assert.ok(after < before * 0.5)
  }
)

test('ghost stays hidden for quaternion sign flips and appears for physical separation', () => {
  const a = { xpos: [0, 0, 0, 1, 2, 3], xquat: [1, 0, 0, 0, 1, 0, 0, 0] }
  const b = structuredClone(a)
  b.xquat[4] = -1
  assert.equal(separated(a, b), false)
  b.xquat.splice(4, 4, 0, 1, 0, 0)
  assert.equal(separated(a, b), true)
  b.xquat = a.xquat
  b.xpos[4] += 0.001
  assert.equal(separated(a, b), true)
})
