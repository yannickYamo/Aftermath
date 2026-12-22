// Reproduce a negative development screen, not a release study. Each group
// names one counterexample for every listed [bias, tilt, gyro] setting.
// The remaining settings require checking every possible new finish.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { setup } from './local.js'
import { speedCommand } from '../frontend/contract.js'
import { describe } from '../frontend/evidence.js'
import { identify, exportSupervisor } from '../frontend/policy-lab-model.js'
import { pairOptions, validateRun } from '../frontend/policy-lab-benchmark.js'
import { contract, measureFleet, schedule } from '../frontend/policy-lab-schedule.js'
import protocol from './recovery/protocol.json' with { type: 'json' }
import prior from '../reports/rule-fleet.json' with { type: 'json' }

// prettier-ignore
const settings = {
  39: [
    [1.01, 0, 0.01], [1.01, 0, 0.02], [1.01, 0.2, 0], [1.01, 0.3, 0],
    [1.01, 0.4, 0], [1.02, 0, 0.02], [1.01, 0.2, 0.005], [1, 0, 0.01],
    [1, 0, 0.03], [1, 0.1, 0], [1, 0.2, 0], [1, 0.3, 0],
    [1, 0.4, 0], [1, 0.5, 0], [1, 1.5, 0], [1, 0.01, 0],
    [1, 0.02, 0]
  ],
  6: [
    [1.01, 0, 0.015], [1.02, 0.5, 0], [1, 0, 0.005], [1, 0, 0.08],
    [1, 0.75, 0], [1, 1, 0]
  ],
  65: [
    [1.02, 0.2, 0.01], [1.34, 0, 0.1], [1.25, 0, 0.08], [1.28, 0, 0.1],
    [1, 0, 0.12], [1, 3, 0], [1.3, 0, 0.1], [1.27, 0, 0.1],
    [1.2, 2, 0], [1.2, 0, 0.08], [1.23, 2, 0], [1.1, 1, 0],
    [1.15, 0.8, 0.04], [1.12, 0.6, 0.03], [1.1, 0, 0.04], [1.09, 0, 0.04],
    [1.05, 0, 0.02], [1.05, 0.5, 0], [1.05, 0.4, 0.01]
  ],
  4: [
    [1.32, 0, 0.1], [1.24, 0, 0.08], [1.35, 0, 0.12], [1.2, 0, 0.07],
    [1, 0, 0.015], [1, 0, 0.1], [1, 2, 0], [1, 0.06, 0],
    [1.25, 0, 0.1], [1.25, 2, 0], [1.15, 0.5, 0.04], [1.1, 0.6, 0.02]
  ],
  12: [
    [1.26, 0, 0.1], [1, 0, 0.04], [1, 0, 0.06], [1, 0, 0.001],
    [1, 0.05, 0], [1.15, 0, 0.06]
  ],
  noGain: [
    [1.33, 1.5, 0], [1.35, 1.35, 0.04], [1.35, 1.2, 0.05], [1.3, 1, 0.04],
    [1.34, 1, 0.05], [1.27, 0, 0.05], [1.3, 0, 0.08], [1.24, 0, 0.06],
    [1.2, 0, 0.05], [1.35, 0, 0.1]
  ],
  54: [
    [1, 0, 0.02], [1, 0, 0.002], [1, 0.04, 0], [1, 0.08, 0],
    [1.23, 0, 0.1]
  ],
  46: [
    [1, 0.03, 0]
  ],
}

const { run } = await setup()
async function trial(index, model = null) {
  const { scenario, at } = schedule[index]
  const options = pairOptions(model, model ? 'candidate' : 'base', scenario, at)
  const result = await run(scenario, options)
  await validateRun(result, scenario, options)
  return result
}

// A fast independent check of the worked example, including repeats even
// when a rule is too conservative to produce a different request.
async function demo() {
  for (const bias of [1.3, 1.2]) {
    const gains = [bias, 0, 0.08]
    const {
      results: [pair]
    } = await measureFleet(exportSupervisor(gains), run, {
      offset: 64,
      end: 65
    })
    const { base, candidate, firstRequest, firstMotion, change } = pair
    assert.equal(base.hash, prior[0].results[64].base.hash)
    assert.equal(firstRequest, bias === 1.3 ? null : 124)
    assert.equal(firstMotion, bias === 1.3 ? null : 126)
    assert.equal(change, bias === 1.3 ? 'same' : 'loss')
    assert.equal(candidate.fall, null)
    console.log({
      mission: 65,
      gains,
      firstRequest,
      firstMotion,
      change,
      currentMeters: base.x,
      ruleMeters: candidate.x
    })
  }
}

async function screen() {
  const current = []
  for (const [index, { at }] of schedule.entries()) {
    assert(![protocol.train, protocol.validation, protocol.locked].some((s) => s.includes(at)))
    const record = await trial(index)
    const { base } = prior[0].results[index]
    assert.equal(record.traceHash, base.hash)
    assert.equal(base.hash, base.repeat)
    assert.equal(describe(record.rows).completed, base.completed)
    // Keep exactly the policy inputs. The terminal sample never reaches an action.
    current.push(record.rows.slice(0, -1).map((r) => r.obs.slice(0, 6)))
  }

  const cases = []
  for (const [key, group] of Object.entries(settings)) {
    for (const gains of group) {
      const model = await identify(exportSupervisor(gains))
      // No change to any command on Current's observations implies the same
      // deterministic evolution by induction. A single differing command means
      // we must run fresh closed-loop physics, even for a tiny adjustment.
      const affected = current.map((rows) =>
        rows.findIndex((obs) => speedCommand(obs, 0.2, gains) !== Math.fround(0.2))
      )
      const noGain = key === 'noGain'
      const checks = []
      for (const [i, tick] of affected.entries()) {
        if (tick < 0 || (!noGain && i + 1 !== Number(key))) continue
        const { base } = prior[0].results[i]
        const record = await trial(i, model)
        const { completed, fall, x, lateral } = describe(record.rows)
        if (noGain) assert.equal(completed, base.completed)
        else assert(base.completed && !completed)
        assert.equal(fall, null)
        checks.push({
          mission: i + 1,
          firstCommandChange: tick,
          completed,
          fall,
          x,
          lateral,
          hash: record.traceHash
        })
      }
      if (!noGain) assert.equal(checks.length, 1)
      cases.push({ gains, reason: noGain ? 'no-gain' : 'lost-finish', checks })
    }
    console.log('Verified', cases.length, 'settings')
  }
  assert.equal(new Set(cases.map((c) => String(c.gains))).size, cases.length)
  const report = {
    screen: 'development-speed-rule-screen-v1',
    contract,
    current: prior[0].results.map(
      ({ at, scenario, base: { completed, x, lateral, fall, hash } }) => ({
        at,
        scenario,
        completed,
        x,
        lateral,
        fall,
        hash
      })
    ),
    cases
  }
  const file = 'reports/rule-example.json'
  if (process.argv.includes('--write')) writeFileSync(file, JSON.stringify(report) + '\n')
  assert.deepEqual(report, JSON.parse(readFileSync(file)))
}

if (process.argv.includes('--demo')) await demo()
else await screen()
