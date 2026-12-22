import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { incidentLimit, serializeIncident, replayIncident } from '../frontend/incident-core.js'
import { incidentRunner } from '../experiments/incident-check.js'
import { compare } from '../frontend/lab-replay.js'
import { atStep } from '../frontend/levels.js'
import { surfaceView } from '../frontend/surface-view.js'
import { surfaceTrial, surfaceBranch } from '../frontend/surface-trials.js'

const pinned = readFileSync('tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath', 'utf8')
const encode = (packet) => JSON.stringify(packet, null, 2) + '\n'
const simulate = incidentRunner()

test('Black box rejects unknown code, changes to the runtime and ambiguous files before dispatch', async () => {
  let calls = 0
  const never = {
    simulate() {
      calls++
    }
  }
  for (const text of [
    pinned.replace('"version": 1', '"version": 2'),
    pinned.replace('"version": 1', '"version": 1, "version": 1'),
    pinned.replace('"candidate",', '"<svg>",'),
    pinned.replace('"study":', '"url": "http://invalid", "study":'),
    pinned.replace('"hz": 50', '"hz": 60'),
    pinned.replace('"completed": false', '"completed": 1'),
    pinned.replace('"at": 69', '"at": 999'),
    'x'.repeat(incidentLimit + 1),
    'null',
    '{}',
    '[]',
    ''
  ])
    await assert.rejects(replayIncident(text, never))
  assert.equal(calls, 0)
})

test('paired regression keeps both controller traces and checks the reported endpoint', async () => {
  const { context, tick } = await replayIncident(pinned, { simulate })
  assert.equal(tick, 300)
  assert.equal(context.pair.reference.at, 69)
  assert.equal(context.selected.policy, 'candidate')
  assert.equal(context.alternative, undefined)
  assert.equal(serializeIncident(context), pinned)
  const edited = JSON.parse(pinned)
  edited.evidence.candidate.completed = true
  const cached = async (_, scenario, options) =>
    options.weights ? context.pair.candidate : context.pair.base
  await assert.rejects(
    replayIncident(encode(edited), { simulate: cached }),
    /differs from the file/
  )
})

test('a custom-onset lab walk and branch replay from reset and guard the split and unchanged run', async () => {
  const options = atStep('push-4', 119)
  const original = await simulate(null, 'push', options)
  const context = { original, levelKey: 'push-4' }
  const single = serializeIncident(context)
  assert.equal(serializeIncident((await replayIncident(single, { simulate })).context), single)
  await assert.rejects(replayIncident(single, { archive: {} }), /live lab/)
  const control = await simulate(null, 'push', options)
  const alternative = await simulate(null, 'clean', options)
  const first = await compare(original, control, alternative)
  const text = serializeIncident({ ...context, control, alternative, first })
  const checked = await replayIncident(text, { simulate })
  assert.equal(checked.tick, 120)
  assert.equal(checked.context.control.traceHash, original.traceHash)
  const edited = JSON.parse(text)
  edited.evidence.first++
  const cached = async (_, scenario) => (scenario === 'push' ? original : alternative)
  await assert.rejects(
    replayIncident(encode(edited), { simulate: cached }),
    /differs from the file/
  )
  edited.evidence.repeat = 'a'.repeat(64)
  await assert.rejects(replayIncident(encode(edited), {}), /unmodified/)
})

test('a platform case binds the raw deck frame and human-facing world endpoints', async () => {
  const send = async (request) => simulate(null, 'run', request)
  const original = await surfaceTrial(null, send, { kind: 'platform', yMm: -15, zMm: 25 })
  const tape = await surfaceBranch(null, send, original)
  const text = serializeIncident(surfaceView(tape))
  const { context, tick } = await replayIncident(text, { simulate })
  assert.equal(tick, 101)
  assert.equal(context.surface.original.traceHash, original.traceHash)
  assert.equal(context.original.rows[115].qpos[2], original.rows[115].xpos[5])
  const edited = JSON.parse(text)
  edited.recipe.setting.zMm = -500
  await assert.rejects(replayIncident(encode(edited), {}), /disturbance/)
})

test('a live fleet mission outside the recorded examples requires the correct studied policy', async () => {
  const { fleetStudy, verifiedMissionOptions } = await import('../frontend/fleet.js')
  const { examples } = await import('../frontend/studies.js')
  const study = 'followup',
    policy = 'candidate'
  const { run } = fleetStudy(study).missions.find(
    ({ run, replay }) =>
      !replay &&
      !examples.some(
        (row) => row.study === study && row.scenario === run.scenario && row.at === run.at
      )
  )
  const selected = { study, policy, scenario: run.scenario, at: run.at }
  const { options } = verifiedMissionOptions(selected)
  const original = await simulate(null, run.scenario, options)
  const text = serializeIncident({ original, selected })
  const { context } = await replayIncident(text, { simulate })
  assert.equal(context.original.traceHash, run.traceHash)
  await assert.rejects(replayIncident(text, { archive: {} }), /live lab/)
  await assert.rejects(
    replayIncident(text.replace('"candidate"', '"base"'), { simulate: async () => original }),
    /differs from its study/
  )
})
