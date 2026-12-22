import test from 'node:test'
import assert from 'node:assert/strict'
import { split } from '../experiments/evaluate.js'
import { setup } from '../experiments/local.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import followup from '../experiments/recovery/followup.json' with { type: 'json' }
import {
  controllerConfig,
  controllerPair,
  developmentTick,
  previewSpeed
} from '../frontend/controller-lab.js'
import { speedCommand } from '../frontend/contract.js'

test('manual development stays outside locked timings and inside gain bounds', () => {
  assert.ok(protocol.train.includes(developmentTick))
  assert.ok(![...split.locked, ...protocol.locked, ...followup.onsets].includes(developmentTick))
  const rule = protocol.controls.rule
  const config = controllerConfig('push', rule)
  assert.equal(config.options.forceN, 3)
  assert.equal(config.options.at, 78)
  for (const values of [
    [0, 0, 0],
    [1.4, 2, 0.05],
    [1, NaN, 0],
    [1, 4, 0.13],
    [1, 0],
    [1, 0, 0, 0]
  ])
    assert.throws(() => controllerConfig('push', values))
  assert.throws(() => controllerConfig('clean', rule))
  assert.equal(previewSpeed([1, 0, 0], 45), Math.fround(0.2) * 100)
  assert.equal(previewSpeed([1, 4, 0.12], 45), 0)
})

test('manual comparison reruns VelStand from reset and rejects relabeled records', async () => {
  const { run } = await setup()
  const config = controllerConfig('push', protocol.controls.rule)
  const altered = structuredClone(config)
  altered.options.at = protocol.locked[0]
  await assert.rejects(controllerPair(altered, run), /development settings/)
  const pair = await controllerPair(config, run)
  assert.equal(pair.base.identity.weights, null)
  assert.deepEqual(pair.candidate.identity.weights, protocol.controls.rule)
  assert.equal(pair.base.rows[developmentTick].force, 3)
  assert.notEqual(pair.base.traceHash, pair.candidate.traceHash)
  assert.ok(
    pair.candidate.rows.every((r) => r.obs[48] === speedCommand(r.obs, 0.2, protocol.controls.rule))
  )
  await assert.rejects(
    controllerPair(config, async () => pair.base),
    /match/
  )
  await assert.rejects(
    controllerPair(controllerConfig('delay', protocol.controls.rule), async () => pair.base),
    /match/
  )
  let calls = 0
  const stopped = await controllerPair(
    config,
    async () => {
      calls++
      return pair.base
    },
    () => calls === 0
  )
  assert.equal(stopped, undefined)
  assert.equal(calls, 1)
})
