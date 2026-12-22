import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordedClaims, resolveClaim, claimReviewer } from '../frontend/claims.js'
import { investigation } from '../frontend/investigation.js'

// Minimal synthetic rows exercise only the UI's post-verification projection.
// experiments/claims.js separately tests complete, verified MuJoCo recordings.
function observationPair() {
  const rows = Array.from({ length: 301 }, (_, tick) => ({
    tick,
    lag: 0,
    tilt: 0,
    qpos: [tick / 500, 0],
    qvel: [0.1],
    sensed: Array(34).fill(tick),
    obs: Array(61).fill(tick),
    action: [0],
    ctrl: [0]
  }))
  const original = {
    scenario: 'delay',
    identity: { at: 100, command: [0.2, 0, 0] },
    traceHash: 'a'.repeat(64),
    rows
  }
  const alternative = { ...structuredClone(original), scenario: 'clean', traceHash: 'b'.repeat(64) }
  rows[100].lag = 8
  rows[100].obs.fill(92, 0, 34)
  rows[100].action[0] = 0.1
  rows[101].ctrl[0] = 0.1
  for (let i = 130; i < 135; i++) rows[i].tilt = 1.3
  return { original, control: structuredClone(original), alternative, first: 102 }
}

test('delay evidence cites the sensor row and the paired angles, even after the robot stands back up', () => {
  const context = observationPair()
  const claims = recordedClaims(context)
  assert.deepEqual(
    claims.map((c) => [c.code, c.tick, c.value, c.reference]),
    [
      ['source', 100, 92, 100],
      ['lean', 130, 1.3, 0],
      ['finish', 300, 'fall', 'pass']
    ]
  )
  const review = resolveClaim(claims, { ...claims[0] })
  assert.deepEqual(review, { tick: 100, label: 'Sensor time · 1.84 s vs 2.00 s', kind: 'source' })
  assert.equal(resolveClaim(claims, claims[1]).kind, 'tilt')
  context.original.rows[92].sensed[33] = 0
  assert.throws(() => recordedClaims(context), /sensor evidence/)
})

test('untrusted candidates cannot replace a measurement or supply prose, inherited fields or getters', () => {
  const claims = recordedClaims(observationPair())
  const fact = claims[0]
  const getter = {
    ...fact,
    get value() {
      throw Error('Getter must never run')
    }
  }
  for (const invalid of [
    null,
    1,
    'sensor',
    [],
    Object.create(fact),
    getter,
    { ...fact, code: 'constructor' },
    { ...fact, tick: '100' },
    { ...fact, text: 'Faulty servo' },
    { ...fact, value: NaN },
    { ...fact, value: 92.0001 },
    { ...fact, reference: null },
    { ...fact, alternativeHash: fact.originalHash }
  ]) {
    assert.equal(resolveClaim(claims, invalid), null)
  }
})

test('reviewers with no evidence or unverified recordings abstain even on plausible claims', async () => {
  const context = observationPair()
  const fact = recordedClaims(context)[0]
  for (const invalid of [
    undefined,
    {},
    context,
    { original: context.original },
    { ...context, control: null }
  ]) {
    const review = await claimReviewer(invalid)
    assert.equal(review(fact), null)
  }
})

test('one trace cannot establish a comparison, and false summaries cannot override the recorded outcome', () => {
  const context = observationPair()
  const { original, alternative } = context
  const wrong = { fall: null, completed: true }
  const single = { original }
  const before = investigation(original, wrong, undefined, undefined, single)
  assert.match(before.heading, /fall/)
  assert.match(before.rival, /fresh measurements/)
  assert.match(before.unknown, /which delayed sensor/)
  assert.equal(resolveClaim(recordedClaims(single), recordedClaims(context)[0]), null)
  assert.throws(
    () => investigation(original, wrong, alternative, wrong, single),
    /another investigation/
  )
  const after = investigation(original, wrong, alternative, wrong, context)
  assert.match(after.interpretation, /Only the disturbed walk fell/)
  assert.deepEqual(
    after.references.map((r) => r.tick),
    [100, 130]
  )
})

test('a floor setting without contact cannot be cited as measured foot friction', () => {
  const { original } = observationPair()
  original.scenario = 'slip'
  for (const row of original.rows) Object.assign(row, { contacts: [], slick: row.tick >= 100 })
  const hasContact = () => recordedClaims({ original }).find((c) => c.code === 'contact')
  assert.equal(hasContact(), undefined)
  original.rows[123].contacts = [0.2]
  assert.equal(hasContact().tick, 123)
  assert.equal(hasContact().value, 0.2)
})
