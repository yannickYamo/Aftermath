import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

export const liveRuntime = ['worker.js', 'tensors.json', 'mujoco.js', 'mujoco.wasm']

export function browserBuild(mode, read = readFileSync) {
  assert.ok(['recorded', 'live'].includes(mode))
  const files = mode === 'recorded' ? ['index.html'] : ['live.html', ...liveRuntime]
  const hash = createHash('sha256').update(mode)
  function include(path) {
    hash.update(path).update(createHash('sha256').update(read(path)).digest())
  }
  include('tests/browser.mjs')
  if (mode === 'live') include('backend/serve.py')
  for (const file of files) {
    include('dist/' + file)
    if (mode === 'live' && file !== 'worker.js') include('dist/' + file + '.gz')
  }
  return hash.digest('hex')
}

// Validate the sample schedule and shape only. These are renderer-isolate
// measurements and cannot establish GPU, worker or WASM memory stability.
function checkHeap(samples) {
  assert.ok(Array.isArray(samples) && samples.length === 6, 'Missing desktop heap observations')
  for (const [i, sample] of samples.entries()) {
    assert.equal(sample.resetsAfterWarmup, i * 2)
    for (const key of ['usedSize', 'totalSize', 'nodes', 'jsEventListeners'])
      assert.ok(Number.isSafeInteger(sample[key]) && sample[key] >= 0, 'Invalid heap field ' + key)
    assert.ok(sample.usedSize > 0 && sample.usedSize <= sample.totalSize)
  }
}

export function browserStats(proof, mode, expectedBuild) {
  assert.ok(['recorded', 'live'].includes(mode))
  assert.match(expectedBuild, /^[a-f0-9]{64}$/)
  assert.equal(proof.build, expectedBuild, 'Stale browser receipt')
  assert.equal(proof.touch, true)
  assert.ok(Array.isArray(proof.views) && proof.views.length === 3)
  const latencies = []
  for (const [width, height] of [
    [1440, 900],
    [900, 900],
    [390, 844]
  ]) {
    const view = proof.views.find((v) => v.width === width && v.height === height)
    assert.ok(view && view.mode === mode && view.webgl === true)
    assert.ok(typeof view.browser === 'string' && view.browser.trim())
    assert.equal(view.browser, proof.views[0].browser)
    if (width === 1440) checkHeap(view.rendererHeap)
    assert.ok(Number.isFinite(view.readyMs) && view.readyMs > 0)
    for (const plot of [view.view3d, view.overhead]) {
      assert.ok(Array.isArray(plot.samples) && plot.samples.length === 20)
      for (const [i, { tick, handlerMs, elapsedMs }] of plot.samples.entries()) {
        assert.equal(tick, (83 * (i + 2) + 103) % 601)
        assert.ok(
          Number.isFinite(handlerMs) &&
            handlerMs >= 0 &&
            Number.isFinite(elapsedMs) &&
            elapsedMs > 0 &&
            elapsedMs >= handlerMs
        )
      }
      const p95 = (key) => plot.samples.map((s) => s[key]).sort((a, b) => a - b)[18]
      assert.equal(plot.handlerP95Ms, p95('handlerMs'))
      assert.equal(plot.twoFrameP95Ms, p95('elapsedMs'))
      latencies.push(plot.twoFrameP95Ms)
    }
  }
  return {
    worstP95Ms: Math.max(...latencies),
    slowestReadyMs: Math.max(...proof.views.map((v) => v.readyMs))
  }
}
