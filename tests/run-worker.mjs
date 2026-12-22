// Exercise the built worker. Reference trials come from the unchanged
// six-second runner, which uses no adhesion actuators or platform logic.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { auditRun } from '../experiments/audit-trace.js'
import { Group } from 'three'
import { surfaceArt } from '../frontend/platform-art.js'
import { disturbanceArt } from '../frontend/disturbance-art.js'
import assets from '../backend/assets.lock.json' with { type: 'json' }
import { verifyRunPair, outcome } from '../frontend/run-session.js'
import { traceHash } from '../frontend/replay.js'

const files = new Map(Object.keys(assets.sha256).filter((p) => p.startsWith('src/'))
  .map((p) => [p.split('/microduck/')[1], new Uint8Array(readFileSync('.artifacts/rl/' + p))]))
let reply
Object.assign(globalThis, {
  self: globalThis, postMessage: (message) => { reply = message },
  fetch: async (path) => new Response(readFileSync('dist/' + path))
})
await import('../dist/worker.js')
await self.onmessage({ data: { files, horizon: 600 } })
assert.ok(reply.ready, reply.error)
async function send(op, steps, input) {
  reply = null
  await self.onmessage({ data: { scenario: 'run', options: { op, steps, input } } })
  assert.ok(reply.record, reply.error)
  return reply.record
}
const ref = JSON.parse(readFileSync('.artifacts/trials.json'))
const plans = [
  { kind: 'push', forceN: 8 },
  { kind: 'slip', friction: .05 },
  ...[.5, 4, 8].map((adhesionN) => ({ kind: 'sticky', adhesionN })),
  ...[[40,15], [-60,0], [0,-30]].map(([yMm,zMm]) => ({ kind: 'platform', yMm, zMm }))
]
const reports = []
const scenes = process.argv.includes('--framing') ? [] : null
const surface = surfaceArt(new Group(), new Group())
const effects = disturbanceArt()
function checkArt(original, alternative) {
  const { kind, at } = original.identity.event
  const [hand, water] = effects.group.children
  const sticky = surface.group.getObjectByName('Sticky floor')
  const plate = surface.group.getObjectByName('Moving platform')
  for (const i of [at, at + 15, at + 3, at - 1, at + 30]) {
    const a = original.rows[i], b = alternative.rows[i]
    effects.seek(a, original, b)
    surface.seek(a, original, b)
    assert.equal(sticky.visible, kind === 'sticky' && i >= at)
    assert.equal(plate.parent.visible, kind === 'platform' && i >= at)
    if (plate.parent.visible) assert.deepEqual(plate.position.toArray(), [0, a.platform[1], -a.platform[0]])
    assert.equal(water.visible, a.slick)
    if (a.slick) assert.equal(water.material.uniforms.age.value, (i - at) / 50)
    if (a.force) {
      assert.ok(hand.visible)
      assert.ok([...hand.position, ...hand.scale].every(Number.isFinite))
    }
  }
}
await send('start')
for (const input of plans) {
  // Deliberately vary batch sizes across the stream. Verification reruns
  // the outcome from reset without waiting for any animation callbacks.
  for (let i = 0; i < 25; i++) await send('step', 4)
  let packet = await send('step', 1, input)
  assert.equal(packet.event.at, 100)
  while (!packet.done) packet = await send('step', 5)
  const { original, control, alternative, first } = await send('review')
  checkArt(original, alternative)
  if (scenes) {
    const name = JSON.stringify(input)
    scenes.push([name, original.rows], [name + ' comparison', alternative.rows, original.rows])
  }
  assert.equal(first, await verifyRunPair(original, control, alternative))
  assert.equal(original.traceHash, packet.summary.traceHash)
  assert.equal(original.end, 300)
  for (const trial of [original, alternative]) {
    const baseline = ref[trial.scenario]?.original
    if (!baseline) continue
    for (const key of ['qpos','qvel','obs','action','xpos']) {
      const project = (run) => JSON.stringify(run.rows.map((r) => r[key]))
      assert.ok(project(trial) === project(baseline), trial.scenario + ' ' + key)
    }
  }
  if (input.kind === 'sticky') {
    assert.ok(original.rows.some((row) => row.adhesion.includes(input.adhesionN)))
    assert.ok(alternative.rows.every((row) => row.adhesion.every((v) => !v)))
  }
  if (input.kind === 'platform') {
    assert.deepEqual(original.rows[115].platform, [input.yMm * .001, input.zMm * .001])
    assert.deepEqual(original.rows[130].platform, [0, 0])
  }
  if (input.kind === 'push') {
    const tampered = structuredClone(alternative)
    tampered.rows[99].qvel[1] += .01
    tampered.traceHash = await traceHash(tampered)
    await assert.rejects(verifyRunPair(original, control, tampered), /before intervention/)
    const drift = structuredClone(control)
    drift.rows[100].action[3] += .01
    drift.traceHash = await traceHash(drift)
    await assert.rejects(verifyRunPair(original, drift, alternative), /Unchanged replay/)
    const miss = structuredClone(original)
    miss.rows[105].qpos[0] = NaN
    miss.traceHash = await traceHash(miss)
    await assert.rejects(verifyRunPair(miss, miss, alternative), /Invalid run qpos/)
  }
  const pair = {
    ...packet.summary, first, controlHash: control.traceHash,
    without: { ...outcome(alternative.rows, 100), traceHash: alternative.traceHash }
  }
  if (input.kind === 'platform' && input.zMm === 15) {
    const proof = JSON.parse(JSON.stringify({
      kind: 'run-comparison', version: 1, original, control, alternative, first,
      disturbed: packet.summary, without: { ...outcome(alternative.rows, 100), first }
    }))
    assert.equal((await auditRun(proof)).length, 3)
    proof.without.forwardCm += 1
    await assert.rejects(auditRun(proof), /Alternative outcome mismatch/)
  }
  reports.push(pair)
  console.log(input, first, pair.fallTick, pair.lateralCm, pair.forwardCm)
  await send('next')
}
// The last available tick still gets a complete follow-up. No reset or
// UI batch may truncate a late intervention to the clean lap boundary.
for (let i = 0; i < 119; i++) await send('step', 5)
await send('step', 4)
let late = await send('step', 5, { kind: 'sticky', adhesionN: 2.5 })
assert.equal(late.event.at, 599)
while (!late.done) late = await send('step', 5)
assert.equal(late.summary.end, 799)
await send('next')
await send('step', 3)
const retained = await send('review')
assert.equal(retained.original.traceHash, late.summary.traceHash)
assert.equal(retained.alternative.end, 799)
// A paused boundary must expose the original state without consuming
// the first disturbed action. A fresh reference lap drops the old tape.
const paused = await send('align')
assert.equal(paused.rows.at(-1).tick, 100)
assert.equal(paused.rows.at(-1).action, undefined)
let exact = await send('step', 5, plans[3])
while (!exact.done) exact = await send('step', 5)
assert.equal(exact.summary.traceHash, reports[3].traceHash)
const data = JSON.stringify({
  scope: 'One simulated onset per condition. 50 Hz, 2.00 s onset, 4.00 s follow-up. No statistical or hardware inference.',
  pairs: reports
}, null, 2) + '\n'
const path = 'reports/run-pairs.json'
if (process.argv.includes('--write')) writeFileSync(path, data)
else assert.equal(data, readFileSync(path, 'utf8'))
if (scenes) {
  scenes.push(['late adhesion', retained.original.rows],
    ['late adhesion comparison', retained.alternative.rows, retained.original.rows])
  const { checkFraming } = await import('./check-framing.mjs')
  checkFraming(scenes)
}
