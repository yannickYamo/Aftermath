import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeCost } from '../frontend/warehouse-cost.js'
import { pathDecision } from '../frontend/warehouse-decision.js'
import clear from '../reports/warehouse.json' with { type: 'json' }

// Synthetic tests isolate the arithmetic. Decisions are always supplied
// by pathDecision, independently of any cost assumptions.
function fixture(outcomes) {
  return outcomes.map(([outcome, tick], i) => ({
    seed: i + 1,
    outcome,
    tick,
    hash: 'test',
    repeat: 'test',
    prefix: 'start',
    eventPrefix: 'trigger'
  }))
}

test('factory cost counts the timeout, excludes training and repeat checks and leaves the trials intact', () => {
  const {
    rows: [a, b],
    tie
  } = routeCost(clear)
  assert.equal(a.docks, 2)
  assert.equal(a.seconds, 31.64)
  assert.equal(a.reset, 10)
  assert.equal(a.perDock, 20.82)
  assert.equal(b.docks, 3)
  assert.equal(b.reset, 0)
  assert.equal(b.perDock, 1087 / 150)
  assert.equal(tie, null)
  assert.equal(routeCost(clear, 0).rows[0].perDock, 15.82)
  assert.equal(routeCost(clear, 60).rows[0].perDock, 45.82)
  assert.equal(clear.before[0].tick, 600)
  for (const bad of [-1, 61, 0.5, NaN, Infinity, '3'])
    assert.throws(() => routeCost(clear, bad), /Invalid/)
})

test('an early fall can lower apparent cost without passing the route gate', () => {
  const report = {
    verified: true,
    before: fixture([
      ['Docked', 500],
      ['Docked', 500]
    ]),
    after: fixture([
      ['Docked', 250],
      ['Fell', 100]
    ])
  }
  assert.equal(routeCost(report, 0).delta, -3)
  assert.equal(routeCost(report, 10).delta, 7)
  assert.equal(routeCost(report).tie, 3)
  assert.equal(routeCost(report, 3).delta, 0)
  assert.equal(pathDecision(report).promote, false)
  assert.equal(pathDecision(report).regression, true)
})

test('two misses cannot buy a zero cost per delivery, and equal completion keeps the cost gap fixed', () => {
  const before = fixture([
    ['Timeout', 600],
    ['Keep out', 226]
  ])
  const after = fixture([
    ['Timeout', 600],
    ['Fell', 80]
  ])
  const empty = routeCost({ verified: true, before, after })
  assert.equal(empty.delta, null)
  assert.equal(empty.tie, null)
  assert.ok(empty.rows.every((r) => r.perDock === null))
  const mixed = routeCost({
    verified: true,
    before,
    after: fixture([
      ['Docked', 340],
      ['Fell', 80]
    ])
  })
  assert.equal(mixed.delta, null)
  assert.equal(mixed.rows[1].perDock, 18.4)
  const report = {
    verified: true,
    before: fixture([
      ['Docked', 450],
      ['Timeout', 600]
    ]),
    after: fixture([
      ['Docked', 400],
      ['Timeout', 600]
    ])
  }
  assert.equal(routeCost(report, 0).delta, -1)
  assert.equal(routeCost(report, 60).delta, -1)
  assert.equal(routeCost(report).tie, null)
})

test('the challenge checks the event prefix and rejects unverified, unpaired or edited results', () => {
  const before = fixture([
    ['Docked', 380],
    ['Docked', 450]
  ])
  const after = fixture([
    ['Docked', 390],
    ['Timeout', 600]
  ])
  after[0].prefix = 'distinct hazard'
  const report = { verified: true, before, after, trainedOn: 'none', fault: 'slip' }
  assert.equal(routeCost(report).rows[1].docks, 1)
  assert.equal(pathDecision(report).promote, false)
  for (const change of [
    { verified: false },
    { program: true },
    { trainedOn: undefined },
    { after: after.slice(1) }
  ])
    assert.equal(routeCost({ ...report, ...change }), null)
  for (const change of [
    { eventPrefix: 'other' },
    { repeat: 'mismatch' },
    { tick: NaN },
    { outcome: 'unknown' },
    { seed: 42 }
  ]) {
    const changed = [{ ...after[0], ...change }, after[1]]
    assert.equal(routeCost({ ...report, after: changed }), null)
  }
})
