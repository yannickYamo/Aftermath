import test from 'node:test'
import assert from 'node:assert/strict'
import { personalWalk, policySplit, testWalk, walkSetup } from '../frontend/policy-lab-walk.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { localModel, longSetup } from '../experiments/long-local.js'
import { setup } from '../experiments/local.js'
import { compoundTrial } from '../frontend/compound.js'
import { runModel } from '../frontend/run-physics.js'
import { runSession } from '../frontend/run-session.js'
import { surfaceView } from '../frontend/surface-view.js'
import reference from '../reports/slick-push-policy.json' with { type: 'json' }
import cautious from '../reports/policy-lab-cautious.json' with { type: 'json' }

const bytes = exportSupervisor(cautious.evidence.model.gains)
test('Policy lab uses the exact original slick + push, even with a removal replay open', async () => {
  const { mj, files, infer } = await localModel()
  const deck = await runModel(mj, files, infer)
  const input = {
    events: [
      { kind: 'slip', friction: 0.2 },
      { kind: 'push', forceN: 3.5, fromDeg: 315 }
    ],
    remove: 'push'
  }
  const original = await compoundTrial(deck, input)
  const context = { original, compound: input, alternative: { scenario: 'clean' } }
  assert.equal(personalWalk(context), true)
  for (const locked of [
    { selected: {} },
    { pair: {} },
    { levelKey: 'recovery' },
    { levelKey: 'balance' }
  ])
    assert.equal(personalWalk({ ...context, ...locked }), false)
  const info = walkSetup(original)
  assert.equal(info.title, 'Slick floor + Push')
  assert.match(info.settings[1], /3.5 N.*2.00 s.*315°.*8.00 s.*315°/)
  const calls = []
  const report = await testWalk(context, bytes, async (s, request) => {
    assert.equal(s, 'run')
    assert.equal(request.op, 'compound')
    assert.deepEqual(request.input, input)
    calls.push(request.weights)
    return compoundTrial(deck, request.input, undefined, request.weights)
  })
  // The production worker export is also a golden test for the Node path.
  assert.deepEqual(JSON.parse(JSON.stringify(report)), reference)
  assert.deepEqual(calls, [null, report.model.gains, report.model.gains])
  assert.equal(report.base.hash, original.traceHash)
  assert.equal(report.candidate.hash, report.candidate.repeat)
  assert.deepEqual([report.firstRequest, report.firstMotor, report.firstMotion], [2, 3, 4])
  assert.equal(report.speeds.length, 121)
  assert.equal(report.end, 600)
  const surface = runSession(deck)
  const platform = await surface({ op: 'surface', input: { kind: 'platform', yMm: -15, zMm: 5 } })
  const moving = await testWalk(surfaceView({ original: platform }), bytes, (_, opts) =>
    surface(opts)
  )
  assert.equal(moving.base.hash, platform.traceHash)
  assert.equal(moving.identity.event.yMm, -15)
  assert.equal(moving.base.samples[23][1], Math.round(1000 * platform.rows[115].xpos[4]))
})

test('custom timing, the second impulse and a rule with no speed effect survive a policy rerun', async () => {
  const run = await longSetup()
  const original = await run('push', { at: 119, forceN: 4, secondAt: 419 })
  const report = await testWalk({ original }, exportSupervisor([1, 0, 0]), run)
  assert.equal(report.firstRequest, null)
  assert.equal(report.firstMotion, null)
  assert.equal(report.onsetTick, 119)
  assert.equal(report.identity.secondAt, 419)
  assert.deepEqual(report.base.samples, report.candidate.samples)
})

test('wrong strength, stale rule results, cancellation and invalid motion fail closed', async () => {
  const { run } = await setup()
  const original = await run('delay', { lagTicks: 4, at: 112 })
  await assert.rejects(
    testWalk({ original }, bytes, () => run('delay')),
    /settings/
  )
  await assert.rejects(
    testWalk({ original }, bytes, async () => original),
    /controller/
  )
  let n = 0
  await assert.rejects(
    testWalk(
      { original },
      bytes,
      async () => {
        n++
        return original
      },
      { active: () => !n }
    ),
    /cancelled/
  )
  assert.equal(n, 1)
  const bad = structuredClone(original)
  bad.rows[0].obs[48] = 0.1
  bad.rows[1].qpos[0] += 0.1
  assert.throws(() => policySplit(original, bad), /Motion changed/)
  const report = await testWalk({ original }, bytes, run)
  assert.equal(report.identity.lagTicks, 4)
  assert.equal(report.base.repeat, original.traceHash)
})
