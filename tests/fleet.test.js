import { fleetPrint } from '../frontend/fleet-print.js'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  verifiedMissionOptions,
  advanceVerified,
  orders,
  orderReview,
  focusMission,
  cohort,
  startFleet,
  rehearse,
  fleetReport
} from '../frontend/fleet.js'
import { trial } from '../frontend/studies.js'
import tracks from '../reports/fleet-tracks.json' with { type: 'json' }

test('every map track belongs to an exact measured walk, with 20 complete blocks in each schedule', () => {
  assert.deepEqual([tracks.version, tracks.hz, tracks.unit], [1, 10, 'mm'])
  const ids = new Set()
  for (const study of ['moderate', 'followup']) {
    const { fleet } = startFleet(study)
    assert.equal(fleet.starts.length, 20)
    for (const at of fleet.starts)
      assert.deepEqual(
        fleet.missions.filter((m) => m.run.at === at).map((m) => m.run.scenario),
        fleet.conditions
      )
    for (const m of fleet.missions) {
      assert.equal(m.outcome === 'loss', m.replay != null)
      if (m.replay != null) assert.equal(trial(m.replay).cell.at, m.run.at)
      for (const r of [m.base, m.run]) {
        const track = tracks.tracks[r.traceHash]
        assert.equal(track.length, 122)
        assert.ok(
          track.every(
            (v, i) => Number.isInteger(v) && (i % 2 ? Math.abs(v) < 540 : v >= -40 && v <= 800)
          )
        )
        assert.deepEqual(
          track.slice(-2),
          [r.x, r.y].map((n) => Math.round(1000 * n) + 0)
        )
        ids.add(r.traceHash)
      }
    }
  }
  assert.equal(ids.size, 280)
  assert.deepEqual(new Set(Object.keys(tracks.tracks)), ids)
})

test('a better total conceals a lost walk at 25% and forces rollback', () => {
  const initial = startFleet()
  const small = rehearse(initial, 'advance')
  const held = rehearse(small, 'advance')
  assert.equal(initial.history.length, 1)
  assert.equal(small.history.at(-1).active, 4)
  const report = fleetReport(held)
  assert.deepEqual(
    report.history.map((r) => [r.percent, r.base, r.candidate, r.active]),
    [
      [0, 41, 47, 0],
      [5, 1, 2, 4],
      [25, 7, 11, 0]
    ]
  )
  assert.deepEqual(report.history.at(-1).alerts, [8])
  assert.equal(report.missions[7].at, 69)
  assert.equal(report.missions[7].scenario, 'combined')
  assert.equal(report.release, 'Hold')
  assert.throws(() => rehearse(held, 'advance'), /rollback/)
  assert.deepEqual(rehearse(held, 'reset'), initial)
  assert.equal(rehearse(small, 'withdraw').history.at(-1).active, 0)
  assert.throws(() => cohort(initial.fleet, 60))
})

test('follow-up rolls back at the first stage, and a new fall alone also triggers withdrawal', () => {
  const { fleet, history } = rehearse(startFleet('followup'), 'advance')
  assert.deepEqual(
    history.map((r) => [r.percent, r.n, r.newFalls, r.losses, r.active]),
    [
      [0, 60, 10, 19, 0],
      [5, 3, 1, 2, 0]
    ]
  )
  const m = fleet.missions.find((p) => p.extraFall && p.outcome !== 'loss')
  assert.ok(m.alert)
  assert.ok(history[0].alerts.includes(m.number))
  assert.equal(new Set(history[0].alerts).size, history[0].alerts.length)
})

test('fleet recipe pins model identity, controller, timing and conditions', () => {
  const { fleet } = startFleet()
  const request = { study: 'moderate', ...fleet.missions[7].run }
  const { expectedHash, options } = verifiedMissionOptions(request)
  assert.equal(expectedHash, request.traceHash)
  assert.deepEqual(
    [options.at, options.forceN, options.lagTicks, options.friction],
    [69, 2, 1, 0.5]
  )
  for (const change of [
    { at: 0 },
    { study: 'unknown' },
    { policy: 'learned' },
    { scenario: 'clean' }
  ])
    assert.throws(() => verifiedMissionOptions({ ...request, ...change }))
})

test('mission prints track only selected episodes and reproduce the public example', () => {
  const session = rehearse(rehearse(startFleet(), 'advance'), 'advance')
  assert.equal(fleetPrint(session, 8), readFileSync('docs/mission-control.svg', 'utf8'))
  assert.throws(() => fleetPrint(session, 21))
  for (const state of [startFleet(), startFleet('followup')]) {
    for (const m of state.fleet.missions) {
      const svg = fleetPrint(state, m.number)
      assert.ok(svg.includes(m.base.traceHash.slice(0, 12)))
      assert.ok(svg.includes(m.run.traceHash.slice(0, 12)))
      assert.doesNotMatch(svg, /undefined|NaN|Infinity/)
    }
  }
})

test('changing test order changes exposure, never the locked evidence or mission numbers', () => {
  for (const study of ['moderate', 'followup']) {
    const reference = startFleet(study).fleet
    for (const order of Object.keys(orders)) {
      let state = startFleet(study, order)
      assert.deepEqual(state.fleet.missions, reference.missions)
      assert.equal(state.fleet.release, 'Hold')
      assert.equal(
        new Set(state.fleet.ordered.map((m) => m.number)).size,
        reference.missions.length
      )
      let previous = []
      for (const percent of [5, 25, 100]) {
        state = rehearse(state, 'advance')
        const stage = state.history.at(-1)
        assert.equal(stage.n, (reference.missions.length * percent) / 100)
        assert.equal(stage.n, stage.missionNumbers.length)
        assert.deepEqual(stage.missionNumbers.slice(0, previous.length), previous)
        assert.equal(
          stage.groups.reduce((n, group) => n + group.candidate, 0),
          stage.candidate
        )
        assert.equal(
          stage.groups.reduce((n, group) => n + group.base, 0),
          stage.base
        )
        assert.ok(stage.groups.every((group) => group.n === stage.n / reference.conditions.length))
        assert.ok(stage.missionNumbers.slice(previous.length).includes(focusMission(state).number))
        if (stage.rollback) {
          assert.ok(focusMission(state).alert)
          assert.equal(stage.active, 0)
          break
        }
        previous = stage.missionNumbers
      }
      assert.equal(state.history.at(-1).rollback, true)
      assert.deepEqual(rehearse(state, 'reset'), startFleet(study, order))
    }
  }
  assert.throws(() => startFleet('moderate', 'lucky'), /timing order/)
})

test('the rehearsal explains why a small sample can hide a regression', () => {
  const shadow = startFleet()
  const small = rehearse(shadow, 'advance')
  const stopped = rehearse(small, 'advance')
  assert.deepEqual(
    [shadow, small, stopped].map((s) => focusMission(s).number),
    [22, 3, 8]
  )
  const report = fleetReport(stopped)
  assert.deepEqual(report.timingReview, orderReview('moderate'))
  assert.deepEqual(
    report.timingReview.map((r) => [r.order, r.n, r.alerts.length]),
    [
      ['early', 20, 1],
      ['late', 20, 1],
      ['spread', 80, 7]
    ]
  )
  const late = rehearse(startFleet('moderate', 'late'), 'advance')
  assert.deepEqual(late.history.at(-1).missionNumbers, [77, 78, 79, 80])
  assert.match(fleetPrint(late, 77), /4 OF 80 MISSIONS/)
  assert.throws(() => fleetPrint(late, 1), /cohort/)
  assert.equal(focusMission(rehearse(late, 'advance')).number, 61)
})

test('live stages require both role hashes and only re-run newly added missions', async () => {
  const initial = startFleet()
  const calls = []
  // Tiny row fixtures exercise the commit boundary. live:dom separately
  // drives the real MuJoCo worker through all eight first-stage walks.
  const load = async (scenario, { at, weights }) => {
    const m = initial.fleet.missions.find((p) => p.run.scenario === scenario && p.run.at === at)
    const walk = weights ? m.run : m.base
    calls.push(walk.traceHash)
    return {
      scenario,
      identity: { at },
      traceHash: walk.traceHash,
      rows: [
        { tilt: 0, qpos: [0, 0] },
        { tilt: 0, qpos: [walk.x, walk.y] }
      ]
    }
  }
  const active = () => true
  const silent = () => {}
  const first = await advanceVerified(initial, load, active, silent)
  assert.equal(calls.length, 8)
  assert.deepEqual(first.history.at(-1).verifiedAdded, [1, 2, 3, 4])
  const next = await advanceVerified(first, load, active, silent)
  assert.equal(calls.length, 40)
  assert.deepEqual(next.history.at(-1).verifiedAdded, next.history.at(-1).missionNumbers.slice(4))
  assert.equal(next.history.at(-1).rollback, true)
  assert.equal(fleetReport(next).history[2].source, 'verified')
  await assert.rejects(
    advanceVerified(rehearse(initial, 'advance'), load, active, silent),
    /fresh live/
  )
  for (const change of [
    { traceHash: 'wrong' },
    { scenario: 'other' },
    { identity: { at: -1 } },
    { rows: [{ tilt: 0, qpos: [0, 0] }] }
  ]) {
    await assert.rejects(
      advanceVerified(
        initial,
        async (...args) => ({ ...(await load(...args)), ...change }),
        active,
        silent
      ),
      /differs/
    )
  }
  let running = true
  const cancelled = await advanceVerified(
    initial,
    async (...args) => {
      running = false
      return load(...args)
    },
    () => running,
    silent
  )
  assert.equal(cancelled, undefined)
  assert.equal(initial.history.length, 1)
})

test('fleet alerts catch every lost finish or new fall in the two archived schedules', () => {
  // Reconstruct completion from the endpoints without using the release
  // classifier or its success flags. Count overlapping failures once.
  const finishes = (r) => r.fallAt == null && r.x >= 0.45 && Math.abs(r.y) < 0.2
  for (const [study, expected] of [
    ['moderate', 7],
    ['followup', 24]
  ]) {
    const { missions } = startFleet(study).fleet
    const critical = missions.filter(
      ({ base, run }) =>
        (finishes(base) && !finishes(run)) || (base.fallAt == null && run.fallAt != null)
    )
    assert.equal(critical.length, expected)
    assert.deepEqual(
      missions.filter((m) => m.alert).map((m) => m.number),
      critical.map((m) => m.number)
    )
  }
})
