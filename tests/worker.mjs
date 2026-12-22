import { extendedOptions } from '../frontend/push-schedule.js'
import longReport from '../reports/playground-long.json' with { type: 'json' }
import { lossGroups, trial } from '../frontend/studies.js'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import lock from '../backend/assets.lock.json' with { type: 'json' }
const files = new Map(
  Object.keys(lock.sha256)
    .filter((p) => p.startsWith('src/'))
    .map((p) => [p.split('/microduck/')[1], new Uint8Array(readFileSync('.artifacts/rl/' + p))])
)
const reference = JSON.parse(readFileSync('.artifacts/trials.json'))
let response
const stages = []
const preview = []
let nestedWorkers = 0
// Exercise the web branch of the Emscripten loader. Node otherwise supplies
// worker_threads even when the browser would need a nested worker to start.
const nodeProcess = globalThis.process
Object.assign(globalThis, {
  WorkerGlobalScope: class {},
  Worker: class {
    constructor() {
      nestedWorkers++
      throw Error('Model loading must not depend on nested workers')
    }
  },
  self: globalThis,
  postMessage: (v) => {
    if (v.stage) stages.push(v.stage)
    if (v.poses) preview.push(...v.poses)
    response = v
  },
  fetch: async (path) => new Response(readFileSync('dist/' + path))
})
try {
  globalThis.process = undefined
  await import('../dist/worker.js')
  const altered = new Map(files).set('robot_allcollisions_backlash.xml', new Uint8Array([1]))
  await self.onmessage({ data: { files: altered, requestId: 1 } })
  assert.match(response.error, /Robot XML digest mismatch/)
  await self.onmessage({ data: { files, progress: true, requestId: 2, horizon: 600 } })
} finally {
  globalThis.process = nodeProcess
}
assert.equal(nestedWorkers, 0)
assert.deepEqual(stages, ['assets', 'wasm', 'compile'])
assert.equal(response.requestId, 2)
assert.ok(response.ready, response.error)
console.log('Web loader compiled the verified model without nested workers')
for (const scenario of ['clean', 'push', 'slip', 'delay']) {
  preview.length = 0
  await self.onmessage({ data: { scenario, options: extendedOptions(scenario), preview: true } })
  assert.ok(response.record, response.error)
  const expected = scenario === 'clean'
    ? longReport.clean.traceHash
    : longReport.trials.find((r) => r.key === scenario).original
  assert.equal(response.record.traceHash, expected)
  assert.equal(response.record.rows.length, 601)
  if (scenario === 'push') {
    assert.deepEqual(response.record.rows.filter(r => r.force).map(r => r.tick),
      [100,101,102,103,104,400,401,402,403,404])
  }
  assert.equal(preview.length, 600)
  for (const [i, pose] of preview.entries()) {
    const row = response.record.rows[i]
    assert.equal(pose.tick, i)
    for (const key of ['xpos', 'xquat', 'tilt', 'force', 'lag', 'slick'])
      assert.deepEqual(pose[key], row[key])
    assert.ok(!('ctrl' in pose || 'action' in pose))
  }
}
assert.equal(nestedWorkers, 0)
for (const scenario of ['clean', 'push', 'slip', 'delay']) {
  await self.onmessage({ data: { scenario } })
  assert.ok(response.record, response.error)
  assert.deepEqual(
    JSON.parse(JSON.stringify(response.record.rows)),
    reference[scenario].original.rows
  )
  console.log('Worker matched', scenario)
}
for (const key of ['push-4', 'slip-0.2', 'delay-2', 'recovery']) {
  const episode = reference[key]
  for (const r of [episode.original, episode.control, episode.alternative]) {
    await self.onmessage({ data: { scenario: r.scenario, options: r.identity } })
    assert.ok(response.record, response.error)
    assert.equal(response.record.traceHash, r.traceHash)
  }
  console.log('Worker reproduced original, control and clean alternative for', key)
}
const regressions = Object.values(lossGroups).flat()
for (const { scenario, index, base, candidate } of regressions) {
  for (const [offset, expected] of [base, candidate].entries()) {
    const { options } = trial(index + offset)
    await self.onmessage({ data: { scenario, options } })
    assert.ok(response.record, response.error)
    assert.equal(response.record.traceHash, expected.traceHash)
  }
}
console.log('Worker matched both locked digests for', regressions.length, 'regressions')

// Check both ends of the live timing range in the actual WASM worker.
const { atStep } = await import('../frontend/levels.js')
const { compare } = await import('../frontend/lab-replay.js')
const { motionPrint } = await import('../frontend/motion-print.js')
for (const at of [50, 200]) {
  for (const disturbance of ['push', 'slip', 'delay']) {
    const options = atStep(disturbance, at)
    async function simulate(scenario) {
      await self.onmessage({ data: { scenario, options } })
      assert.ok(response.record, response.error)
      assert.equal(response.record.identity.at, at)
      return response.record
    }
    const original = await simulate(disturbance)
    const control = await simulate(disturbance)
    const alternative = await simulate('clean')
    const first = await compare(original, control, alternative)
    assert.ok(first > at)
    const print = motionPrint({ original, control, alternative, first, source: 'worker' })
    assert.ok(!/NaN|Infinity|undefined/.test(print))
  }
}
console.log('Worker verified all three disturbance types at 1.00 s and 4.00 s')
