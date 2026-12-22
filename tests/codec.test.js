import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blockRows, encodeBlock, decodeBlock } from '../frontend/codec.js'
import { recording } from '../frontend/archive.js'
import { END } from '../frontend/contract.js'

test('block format preserves JSON byte order, binary64 vectors and variable contacts', () => {
  const rows = [
    {
      tick: 0,
      slick: false,
      qpos: [Math.PI, Number.MIN_VALUE, -0],
      act: [],
      contacts: [],
      action: [1]
    },
    { tick: 1, slick: true, qpos: [Number.MAX_VALUE, -1e-30, 0], act: [], contacts: [0.05, 0.05] }
  ]
  const bytes = encodeBlock(rows)
  const buffer = new Uint8Array(bytes.length + 4)
  buffer.set(bytes, 1)
  const restored = decodeBlock(buffer.subarray(1, bytes.length + 1))
  assert.deepEqual(restored, rows)
  assert.equal(JSON.stringify(restored), JSON.stringify(rows))
  assert.equal(new DataView(bytes.buffer).getFloat64(bytes.length - 8, true), 0.05)
  restored[1].contacts[0] = 100
  assert.deepEqual(decodeBlock(bytes), rows)
})

test('codec rejects invalid shapes, nonfinite values, truncation and surplus payload', () => {
  const invalid = /Invalid recording block/
  assert.throws(() => encodeBlock([]), invalid)
  assert.throws(() => encodeBlock(Array(blockRows + 1).fill({})), invalid)
  assert.throws(() => encodeBlock([{ tick: NaN }]), invalid)
  assert.throws(() => encodeBlock([{ qpos: [Infinity] }]), invalid)
  assert.throws(() => encodeBlock([{ action: [null] }]), invalid)
  const sample = encodeBlock([{ tick: 0, qpos: [1] }])
  for (const len of [0, 3, 4, sample.length - 1])
    assert.throws(() => decodeBlock(sample.slice(0, len)), invalid)
  assert.throws(() => decodeBlock(new Uint8Array([...sample, 0])), invalid)
  new DataView(sample.buffer).setFloat64(sample.length - 8, NaN, true)
  assert.throws(() => decodeBlock(sample), invalid)
})

test('the public reader rejects missing blocks and incomplete manifests', async () => {
  const samples = { id: [] }
  const archive = { runs: { clean: { id: 'id' } }, samples, blocks: {} }
  await assert.rejects(recording(archive, 'clean'), /Invalid recording manifest/)
  samples.id = Array(Math.ceil((END + 1) / blockRows)).fill('missing')
  await assert.rejects(recording(archive, 'clean'), /Missing recording block/)
})
