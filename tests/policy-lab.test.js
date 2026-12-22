import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from '../experiments/local.js'
import { benchmark, developmentAt } from '../frontend/policy-lab-benchmark.js'
import { identify, exportSupervisor, inspectSupervisor } from '../experiments/policy-lab/index.js'
import { modelBytes } from '../frontend/policy-lab-model.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import cautious from '../reports/policy-lab-cautious.json' with { type: 'json' }
import rule from '../reports/policy-lab-rule.json' with { type: 'json' }

test('the SDK and browser use the same two canonical ONNX examples and development cases', async () => {
  assert.equal(modelBytes, 164)
  assert.ok(protocol.train.includes(developmentAt))
  assert.ok(!protocol.locked.includes(developmentAt))
  for (const { evidence, velstandInferenceMs } of [rule, cautious]) {
    const bytes = exportSupervisor(evidence.model.gains)
    const embedded = Buffer.concat([Buffer.of(2), bytes, Buffer.of(3)]).subarray(1, 1 + modelBytes)
    assert.deepEqual(await identify(embedded), evidence.model)
    assert.equal(evidence.results.length, 5)
    for (const r of evidence.results) {
      assert.deepEqual(r.condition, protocol.conditions[r.scenario])
      for (const role of ['base', 'candidate']) {
        const row = r[role]
        assert.equal(row.hash, row.repeat)
        assert.equal(
          row.completed,
          row.fall === null && row.x >= 0.45 && Math.abs(row.lateral) < 0.2
        )
        assert.equal(row.samples.length, 61)
        assert.deepEqual(row.samples.at(-1), [
          Math.round(1000 * row.x),
          Math.round(1000 * row.lateral)
        ])
        assert.equal(velstandInferenceMs[role].n, 3000)
      }
    }
  }
  assert.deepEqual(
    rule.evidence.results.map((r) => r.base),
    cautious.evidence.results.map((r) => r.base)
  )
  const delay = cautious.evidence.results.find((r) => r.scenario === 'delay')
  assert.equal(delay.change, 'gain')
  assert.equal((1000 * (delay.candidate.x - 0.45)).toFixed(1), '4.4')
  assert.deepEqual([delay.firstRequest, delay.firstMotion], [2, 4])
})

test('reject out-of-contract gains, alternate ONNX operators and additional graph fields', () => {
  for (const gains of [
    [1],
    [1.36, 1, 0],
    [1, 0, 0.13],
    [1, NaN, 0.04],
    [1, 1, Infinity],
    [1, 1, -0.1]
  ])
    assert.throws(() => exportSupervisor(gains))
  assert.deepEqual(inspectSupervisor(exportSupervisor([1.35, 0, 0])), [1.35, 0, 0])
  const model = Buffer.from(exportSupervisor())
  const op = model.indexOf('Gemm')
  assert.ok(op > 0)
  const wrong = Buffer.from(model)
  wrong.write('Relu', op)
  const malformed = Buffer.from(model)
  const bias = Buffer.alloc(8)
  bias.writeDoubleLE(1.15)
  malformed.writeDoubleLE(NaN, model.indexOf(bias))
  for (const bytes of [
    null,
    [],
    wrong,
    malformed,
    model.subarray(1),
    Buffer.concat([model, Buffer.of(0)])
  ])
    assert.throws(() => inspectSupervisor(bytes))
})

test('a local IMU profile replays under MuJoCo with independent repeats, inspectable motion and measured timings', async () => {
  const bytes = exportSupervisor(cautious.evidence.model.gains)
  const { run } = await setup()
  const calls = []
  const simulate = async (scenario, options) => {
    const record = await run(scenario, options)
    calls.push(record)
    return record
  }
  const report = await benchmark(bytes, simulate, { selection: 'delay' })
  assert.equal(calls.length, 4)
  assert.equal(report.velstandInferenceMs.candidate.n, 600)
  assert.deepEqual(
    report.evidence.results,
    cautious.evidence.results.filter((r) => r.scenario === 'delay')
  )
  assert.equal(report.evidence.outcome.base, 0)
  assert.equal(report.evidence.outcome.candidate, 1)
  const reject = () => assert.fail('Unexpected simulator call')
  await assert.rejects(benchmark(bytes, reject, { selection: 'unregistered' }), /Unknown/)
  await assert.rejects(benchmark(bytes, reject, { active: () => false }), /cancelled/)
  await assert.rejects(
    benchmark(bytes, async () => calls[0], { selection: 'delay' }),
    /Unexpected policy/
  )
  await assert.rejects(
    benchmark(bytes, async () => calls[0], { selection: 'push' }),
    /Unexpected policy/
  )
  calls[1].rows[0].qvel[0] = 1
  await assert.rejects(
    benchmark(bytes, async () => calls.shift(), { selection: 'delay' }),
    /digest/
  )
})
