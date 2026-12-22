import test from 'node:test'
import assert from 'node:assert/strict'
import { workerClient } from '../frontend/worker-client.js'
import { investigationLog } from '../frontend/run-log.js'

function harness(reply) {
  const workers = []
  const log = investigationLog()
  const simulate = workerClient(() => {
    const worker = {
      terminated: 0,
      terminate() {
        this.terminated++
      },
      postMessage({ files, requestId, scenario }) {
        if (files) this.onmessage({ data: { requestId, ready: true } })
        else reply(this, requestId, scenario)
      }
    }
    workers.push(worker)
    return worker
  }, 20)
  return { workers, log, run: (scenario = 'push') => simulate(log, {}, scenario, {}) }
}

test('a busy simulator rejects overlap, then reuses the initialized worker', async () => {
  const { workers, run } = harness((w, requestId, scenario) =>
    w.onmessage({ data: { requestId, record: { scenario } } })
  )
  const first = run()
  await assert.rejects(run(), /busy/)
  assert.deepEqual(await first, { scenario: 'push' })
  assert.deepEqual(await run('delay'), { scenario: 'delay' })
  assert.equal(workers.length, 1)
  assert.equal(workers[0].terminated, 0)
  assert.equal(workers[0].onmessage, null)
})

for (const [description, reply, expected] of [
  [
    'wrong request',
    (w, id) => w.onmessage({ data: { requestId: id - 1, record: {} } }),
    /Unmatched/
  ],
  ['missing result', (w, requestId) => w.onmessage({ data: { requestId } }), /Incomplete/],
  [
    'simulator error',
    (w, requestId) => w.onmessage({ data: { requestId, error: 'sim failed' } }),
    /sim failed/
  ],
  ['worker error', (w) => w.onerror({ message: 'worker failed' }), /worker failed/],
  ['decode failure', (w) => w.onmessageerror(), /Could not read/],
  [
    'post failure',
    () => {
      throw Error('clone failed')
    },
    /clone failed/
  ]
]) {
  test('worker is retired and error recorded on ' + description, async () => {
    const { workers, run, log } = harness(reply)
    await assert.rejects(run(), expected)
    assert.equal(workers[0].terminated, 1)
    assert.equal(workers[0].onmessageerror, null)
    assert.equal(log.report().spans.at(-1).status, 'error')
  })
}

test('a late reply after timeout cannot terminate a new worker or settle its request', async () => {
  let late
  const { workers, run } = harness((w, requestId) => {
    if (!late) {
      late = w.onmessage
      return
    }
    late({ data: { requestId: 0, error: 'late' } })
    w.onmessage({ data: { requestId, record: { recovered: true } } })
  })
  await assert.rejects(run(), /timed out/)
  assert.deepEqual(await run(), { recovered: true })
  assert.deepEqual(
    workers.map((w) => w.terminated),
    [1, 0]
  )
})

test('a stalled compiler is identified in both the UI and the failure log', async () => {
  const log = investigationLog()
  const progress = []
  const worker = {
    postMessage({ requestId }) {
      for (const stage of ['assets', 'wasm', 'compile'])
        this.onmessage({ data: { requestId, stage } })
    },
    terminate() {}
  }
  const run = workerClient(() => worker, 20, (stage) => progress.push(stage))
  await assert.rejects(run(log, {}, 'clean'), /Building Microduck timed out/)
  assert.equal(progress.at(-1), 'Building Microduck')
  assert.deepEqual(
    log.failure('worker').spans.map(({ name, status }) => [name, status]),
    [
      ['worker.init', 'error'],
      ['worker.start', 'ok'],
      ['worker.assets', 'ok'],
      ['worker.wasm', 'ok'],
      ['worker.compile', 'error']
    ]
  )
})

test('untrusted progress cannot supply arbitrary log names or skip startup steps', async () => {
  for (const stage of ['unsafe-detail', 'compile']) {
    const log = investigationLog()
    const run = workerClient(() => ({
      postMessage({ requestId }) {
        this.onmessage({ data: { requestId, stage } })
      },
      terminate() {}
    }))
    await assert.rejects(run(log, {}, 'clean'), /Unexpected simulator progress/)
    assert.ok(!JSON.stringify(log.report()).includes(stage))
  }
})
