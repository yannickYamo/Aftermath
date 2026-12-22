import test from 'node:test'
import assert from 'node:assert/strict'
import { livePreview } from '../frontend/live-preview.js'
import { sessionWalks } from '../frontend/session-walks.js'
import { investigationLog } from '../frontend/run-log.js'
import { workerClient } from '../frontend/worker-client.js'

const pose = (tick) => ({ tick, xpos: Array(48).fill(0), xquat: Array(64).fill(0), tilt: 0 })

test('preview waits for its lead-in and never invents a sample between worker batches', () => {
  const preview = livePreview('push', { at: 4 }, 10, 2)
  preview.append([pose(0), pose(1)])
  assert.equal(preview.sample(0), undefined)
  preview.append([pose(2), pose(3)])
  assert.equal(preview.sample(300).tick, 2)
  assert.equal(preview.sample(310), undefined)
  assert.equal(preview.sample(800).tick, 3)
  preview.append([pose(4), pose(5)])
  assert.equal(preview.sample(820).tick, 4)
  assert.equal(preview.tick, 4)
})

test('invalid preview batches fail closed', () => {
  for (const batch of [[], [pose(1)], [{ ...pose(0), tilt: NaN }],
    [{ ...pose(0), xquat: [1] }], [pose(0), pose(1), pose(2)]]) {
    const preview = livePreview('push', {}, 2, 0)
    assert.throws(() => preview.append(batch), /preview/)
  }
})

test('preview never settles the worker request or passes a result through a pose message', async () => {
  for (const mixed of [false, true]) {
    const seen = []
    const worker = {
      terminate() {},
      postMessage({ files, requestId, preview }) {
        const send = data => this.onmessage({ data: { requestId, ...data } })
        if (files) return send({ ready: true })
        assert.equal(preview, true)
        send({ poses: [pose(0)], ...(mixed && { record: {} }) })
        if (!mixed) send({ record: { complete: true } })
      }
    }
    const run = workerClient(() => worker)
    const result = run(investigationLog(), {}, 'push', {}, batch => seen.push(...batch))
    if (mixed) await assert.rejects(result, /Unexpected simulator preview/)
    else assert.deepEqual(await result, { complete: true })
    assert.equal(seen.length, mixed ? 0 : 1)
  }
})

test('only an exact session walk can be replayed, hits are rechecked and storage is bounded', async () => {
  let computed = 0, checked = 0
  const remember = sessionWalks(2)
  const get = (scenario, opts) => remember(investigationLog(), scenario, opts,
    async () => ++computed, () => { checked++ })
  const input = { at: 100, forceN: 4 }
  assert.equal(await get('push', input), 1)
  assert.equal(await get('push', { ...input }), 1)
  assert.equal(await get('push', { ...input, horizon: 600 }), 2)
  assert.equal(await get('push', { ...input, at: 101 }), 3)
  assert.equal(await get('push', input), 4)
  assert.equal(await get('clean', input), 5)
  assert.equal(checked, 1)
  await assert.rejects(remember(investigationLog(), 'clean', input, null, () => {
    throw Error('corrupt')
  }), /corrupt/)
  assert.equal(await get('clean', input), 6)
})

test('desktop model warmup is independent, reuses bytes and retries a failed surface worker', async () => {
  const { labWorkers } = await import('../frontend/lab-workers.js')
  let count = 0, fail
  const shared = { wasmBinary: new Uint8Array([1]), json: new Uint8Array([2]) }
  const send = labWorkers(() => {
    const id = ++count
    return {
      terminate() {},
      postMessage({ files, requestId, surfaceOnly, shared: bytes, scenario }) {
        const reply = data => this.onmessage({ data: { requestId, ...data } })
        if (!files) return reply({ record: { id, scenario } })
        if (id === 1) return reply({ ready: true, shared })
        assert.ok(surfaceOnly)
        assert.equal(bytes, shared)
        if (id === 2) fail = () => reply({ error: 'Background compilation failed' })
        else reply({ ready: true })
      }
    }
  }, undefined, true)
  const log = investigationLog()
  await send(log, {}, 'clean', {})
  assert.deepEqual(await send(log, {}, 'push', {}), { id: 1, scenario: 'push' })
  fail()
  const result = await send(log, {}, 'run', { op: 'start' })
  assert.equal(result.id, 3)
  assert.ok(log.report().spans.some(s => s.name === 'surface.warm' && s.status === 'error'))
})
