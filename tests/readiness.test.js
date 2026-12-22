import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { browserBuild, browserStats } from '../experiments/browser-evidence.js'
import { localChecks, publishedChecks, readinessExit, snapshot } from '../experiments/readiness.js'

test('evidence table matches reports and preserves both controller holds', () => {
  assert.equal(readFileSync('reports/readiness.md', 'utf8'), snapshot())
  assert.deepEqual(
    publishedChecks()
      .filter((r) => r.goal.startsWith('New controller'))
      .map((r) => r.status),
    ['HOLD', 'HOLD']
  )
})

function example(mode = 'live') {
  // Synthetic measurements only for testing aggregation and missing cases.
  const samples = Array.from({ length: 20 }, (_, i) => ({
    tick: (83 * (i + 2) + 103) % 601,
    handlerMs: 1,
    elapsedMs: 10 + i
  }))
  const chart = () => ({ samples: structuredClone(samples), handlerP95Ms: 1, twoFrameP95Ms: 28 })
  const heap = Array.from({ length: 6 }, (_, i) => ({
    resetsAfterWarmup: i * 2,
    usedSize: 100,
    totalSize: 200,
    nodes: 20,
    jsEventListeners: 5
  }))
  return {
    touch: true,
    build: 'a'.repeat(64),
    views: [
      [1440, 900],
      [900, 900],
      [390, 844]
    ].map(([width, height]) => ({
      width,
      height,
      mode,
      rendererHeap: width === 1440 ? heap : undefined,
      readyMs: width,
      webgl: true,
      browser: 'fixture',
      view3d: chart(),
      overhead: chart()
    }))
  }
}
test('scrub gate uses worst local nearest-rank p95 instead of pooling across viewports', () => {
  const proof = example()
  proof.views[2].overhead.samples[18].elapsedMs = 100
  proof.views[2].overhead.samples[19].elapsedMs = 120
  proof.views[2].overhead.twoFrameP95Ms = 100
  assert.deepEqual(browserStats(proof, 'live', proof.build), {
    worstP95Ms: 100,
    slowestReadyMs: 1440
  })
})
test('stale, incomplete and internally inconsistent browser results are rejected', () => {
  for (const change of [
    (p) => (p.touch = false),
    (p) => (p.build = 'b'.repeat(64)),
    (p) => p.views.pop(),
    (p) => (p.views[0].webgl = false),
    (p) => p.views[0].rendererHeap.pop(),
    (p) => (p.views[0].rendererHeap[1].usedSize = 201),
    (p) => (p.views[0].rendererHeap[2].resetsAfterWarmup = 2),
    (p) => (p.views[1].browser = 'another build'),
    (p) => (p.views[2].mode = 'recorded'),
    (p) => (p.views[1].view3d.handlerP95Ms = 0),
    (p) => (p.views[1].view3d.twoFrameP95Ms = 4),
    (p) => p.views[1].overhead.samples.pop(),
    (p) => (p.views[1].view3d.samples[0].elapsedMs = NaN)
  ]) {
    const proof = example()
    change(proof)
    assert.throws(() => browserStats(proof, 'live', 'a'.repeat(64)))
  }
})

test('browser receipts bind the served runtime, gzip artifacts and server only in live mode', () => {
  const read = (path) => Buffer.from(path)
  for (const file of [
    'dist/worker.js',
    'dist/mujoco.wasm.gz',
    'dist/live.html.gz',
    'backend/serve.py'
  ]) {
    const changed = (path) => (path === file ? Buffer.from('altered') : read(path))
    assert.notEqual(browserBuild('live', read), browserBuild('live', changed))
    assert.equal(browserBuild('recorded', read), browserBuild('recorded', changed))
  }
})

test('software CI requires both valid journeys and retains separate study and visitor decisions', () => {
  const build = () => 'a'.repeat(64)
  const read = (file) =>
    file.includes('visitors') ? null : example(file.includes('live') ? 'live' : 'recorded')
  const published = publishedChecks()
  const complete = [...published, ...localChecks(read, build)]
  assert.equal(readinessExit(complete, '--software'), 0)
  assert.equal(readinessExit(complete, '--strict'), 1)
  assert.throws(() => readinessExit(complete, '--strcit'))
  for (const mode of ['live', 'recorded']) {
    for (const invalid of [null, {}, { ...example(mode), build: 'b'.repeat(64) }]) {
      const checks = localChecks((file) => (file.includes(mode) ? invalid : read(file)), build)
      assert.equal(readinessExit([...published, ...checks], '--software'), 1)
      assert.deepEqual(
        checks.map((c) => c.status),
        mode === 'live'
          ? ['PASS', 'PASS', 'OPEN', 'OPEN', 'OPEN', 'OPEN']
          : ['OPEN', 'OPEN', 'PASS', 'PASS', 'OPEN', 'OPEN']
      )
    }
  }
})

test('invalid published evidence cannot manufacture a pass by changing summary fields', () => {
  for (const [target, change] of [
    ['recovery', (r) => (r.comparisons.find((c) => c.policy === 'base').losses = 0)],
    ['performance', (r) => (r.timingsMs.control.n = 1)],
    ['performance', (r) => (r.timingsMs.inference.p95 = '1')],
    ['performance', (r) => (r.realtimeFactor = Infinity)],
    ['claims', (r) => (r.supported = r.accepted = 1)],
    ['claims', (r) => r.trials.push(r.trials[0])],
    ['claims', (r) => (r.unsupported = 1)]
  ]) {
    assert.throws(() =>
      publishedChecks((name) => {
        const report = JSON.parse(readFileSync('reports/' + name + '.json', 'utf8'))
        if (name === target) change(report)
        return report
      })
    )
  }
})
