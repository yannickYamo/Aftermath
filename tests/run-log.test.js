import test from 'node:test'
import assert from 'node:assert/strict'
import { distribution, investigationLog } from '../frontend/run-log.js'
import { diagnostics, exportTrial } from '../frontend/run-details.js'
import { END, HZ } from '../frontend/contract.js'

test('an investigation keeps bounded spans and scrub samples on a separate clock', async () => {
  let time = 0
  const log = investigationLog(() => time)
  const result = await log.measure('init', async () => {
    time += 10
    return log.measure('parse', () => {
      time += 5
      return 'ready'
    })
  })
  assert.equal(result, 'ready')
  assert.deepEqual(log.report().spans, [
    { name: 'init', spanId: 1, startMs: 0, durationMs: 15, status: 'ok' },
    { name: 'parse', spanId: 2, startMs: 10, durationMs: 5, status: 'ok' }
  ])
  const saved = log.report()
  await assert.rejects(
    log.measure('replay', async () => {
      throw Error('failed')
    }),
    /failed/
  )
  assert.throws(
    () =>
      log.measure('compare', () => {
        throw Error('mismatch')
      }),
    /mismatch/
  )
  assert.equal(saved.spans.length, 2)
  assert.deepEqual(
    log
      .report()
      .spans.slice(2)
      .map((s) => s.status),
    ['error', 'error']
  )
  for (let i = 0; i < 100; i++) log.measure('switch', () => {})
  for (let i = 0; i < 500; i++)
    log.scrub(() => {
      time += i < 244 ? 1000 : 1
    })
  const report = log.report()
  assert.equal(report.spans.length, 64)
  assert.equal(report.omittedSpans, 40)
  assert.equal(report.totalScrubs, 500)
  assert.deepEqual(report.scrubHandlerMs, { n: 256, p50: 1, p95: 1, p99: 1 })
  assert.equal(report.investigationId, saved.investigationId)
  assert.notEqual(investigationLog().investigationId, saved.investigationId)
})

test('recorded traces never claim live inference and reports preserve all three physical hashes', () => {
  const log = investigationLog()
  const latency = Array.from({ length: END }, (_, i) => END - i)
  const record = {
    identity: { command: [0.2, 0, 0] },
    latency,
    rows: Array.from({ length: END + 1 }, (_, tick) => ({
      tick,
      tilt: 0,
      qpos: [(tick / HZ) * 0.2, 0],
      qvel: [0.2]
    }))
  }
  const original = { ...record, traceHash: 'one' }
  const context = {
    log,
    source: 'recorded',
    original,
    control: original,
    alternative: { ...record, traceHash: 'two' }
  }
  const trace = exportTrial(context)
  assert.equal(trace.log, undefined)
  assert.deepEqual(
    Object.values(trace.diagnostics.runs).map((r) => r.traceHash),
    ['one', 'one', 'two']
  )
  assert.equal(trace.diagnostics.runs.original.inferenceMs, null)
  assert.equal(trace.diagnostics.runs.original.motion.stabilizationS, null)
  const live = diagnostics({ ...context, source: 'worker' })
  assert.deepEqual(live.runs.original.inferenceMs, { n: 300, p50: 150, p95: 285, p99: 297 })
  assert.equal(latency[0], 300)
  assert.equal(distribution([]), null)
  assert.equal(distribution([NaN]), null)
})

test('draw costs are bounded by view and failed attempts do not expose raw errors', () => {
  let t = 0
  const log = investigationLog(() => t)
  for (let i = 0; i < 300; i++)
    log.render('webgl', () => {
      t += i < 44 ? 500 : 2
    })
  log.render('overhead', () => {
    t += 3
  })
  assert.throws(
    () =>
      log.render('webgl', () => {
        throw Error('private-url')
      }),
    /private-url/
  )
  const failure = log.failure('worker')
  assert.equal(failure.kind, 'failed-attempt')
  assert.equal(failure.spans.at(-1).name, 'draw.webgl')
  assert.equal(failure.spans.at(-1).status, 'error')
  assert.doesNotMatch(JSON.stringify(failure), /private-url/)
  log.render('overhead', () => {
    t += 7
  })
  assert.deepEqual(failure.totalRenders, { webgl: 300, overhead: 1 })
  assert.deepEqual(failure.drawHandlerMs.webgl, { n: 256, p50: 2, p95: 2, p99: 2 })
  assert.equal(failure.drawHandlerMs.overhead.p95, 3)
})
