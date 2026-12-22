import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { indexedMesh, packSTL, unpackSTL } from '../frontend/mesh-codec.js'

test('binary STL roundtrip keeps header, normals, signed zero, winding and attribute bytes', () => {
  const source = new Uint8Array(184).fill(42)
  const view = new DataView(source.buffer)
  view.setUint32(80, 2, true)
  for (const [i, value] of [0, -0, 1, 1, -0, 0].entries())
    view.setFloat32(96 + 50 * Math.floor(i / 3) + (i % 3) * 12, value, true)
  const packed = packSTL(source)
  const restored = unpackSTL(packed)
  assert.deepEqual(restored, source)
  const mesh = indexedMesh(restored)
  if (mesh) assert.deepEqual([...mesh.indices], [0, 1, 2, 2, 1, 0])
  assert.throws(() => packSTL(source.subarray(1)), /size/)
  assert.throws(() => unpackSTL(packed.subarray(0, -1)), /size/)
  packed[88 + 14 * 2] = 8
  assert.throws(() => unpackSTL(packed), /index/)
})

const assets = '.artifacts/rl/src/mjlab_microduck/robot/microduck/assets'
test(
  'packed Microduck preserves physics bytes and visual vertices',
  { skip: !existsSync(assets) },
  (t) => {
    let before = 0,
      after = 0
    for (const name of readdirSync(assets).filter((file) => file.endsWith('.stl'))) {
      const source = readFileSync(assets + '/' + name)
      const packed = packSTL(source)
      const restored = unpackSTL(packed)
      assert.ok(source.equals(restored), name)
      before += gzipSync(source).length
      after += gzipSync(packed).length
      const mesh = indexedMesh(restored)
      if (!mesh) continue
      const bits = new Uint32Array(mesh.floats.buffer)
      const count = source.readUInt32LE(80)
      assert.equal(mesh.indices.length, 3 * count)
      for (let i = 0; i < mesh.indices.length; i++) {
        const offset = 96 + 50 * Math.floor(i / 3) + 12 * (i % 3)
        for (let j = 0; j < 3; j++)
          if (bits[mesh.indices[i] * 3 + j] !== source.readUInt32LE(offset + j * 4))
            assert.fail('Changed visual vertex ' + i + ' of ' + name)
      }
    }
    t.diagnostic(JSON.stringify({ before, after }))
    assert.ok(after < before * 0.65)
  }
)
