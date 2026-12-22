import { pathDecision } from '../frontend/warehouse-decision.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  trainFleet,
  testRouteFleet,
  routeSeeds,
  timedOnset,
  nearestPoint,
  sameSite,
  validateMission,
  DEFAULT_ROUTE,
  GOAL,
  ZONES,
  crosses,
  trainingSeeds,
  epochSeeds,
  evaluationSeeds,
  startingPolicy
} from '../frontend/warehouse.js'
import { navigator } from '../frontend/warehouse-physics.js'
import { withDetail } from '../frontend/warehouse-detail.js'
import detail from '../reports/warehouse-detail.json' with { type: 'json' }
import example from '../reports/warehouse.json' with { type: 'json' }
import transfer from '../reports/warehouse-transfer.json' with { type: 'json' }

const mission = { route: DEFAULT_ROUTE, fault: 'none', policy: startingPolicy, seed: 1 }
test('Factory fleet expands the same route schedule with distinct starts outside training', () => {
  const all = routeSeeds(20)
  assert.deepEqual(all.slice(0, 3), evaluationSeeds)
  assert.deepEqual(all.slice(0, 10), routeSeeds(10))
  assert.ok(all.every((s) => !epochSeeds(5).includes(s)))
  assert.equal(new Set(all.map(timedOnset)).size, 20)
  for (const invalid of [0, 4, 21, 3.1, '20'])
    assert.throws(() => routeSeeds(invalid), /paired tests/)
})
test('A wider evaluation freezes the existing settings and rejects a changed repeat', async () => {
  const report = withDetail(example, detail)
  let count = 0
  await assert.rejects(testRouteFleet(report, { pairCount: 3 }), /larger fleet/)
  await assert.rejects(
    testRouteFleet(report, {
      pairCount: 10,
      run: async (request) => {
        assert.deepEqual(request.policy, example.initial)
        assert.deepEqual(request.route, example.route)
        assert.equal(request.seed, evaluationSeeds[0])
        count++
        const trial = structuredClone(report.before[0])
        if (count === 2) trial.hash = '0'.repeat(64)
        return { ...trial, runtime: report.runtime }
      }
    }),
    /repeat changed/
  )
  assert.equal(count, 2)
})
test('Warehouse accepts only bounded policies, routes, sensor seeds and disturbances', () => {
  validateMission(mission)
  for (const change of [
    { route: [[0, 0], [0.1, 0.4], GOAL] },
    {
      route: [
        [0, 0],
        [0.87, 0]
      ]
    },
    { route: [[0, 0], [], GOAL] },
    { route: [[0, 0], [NaN, 0], GOAL] },
    { route: [[0, 0], ...DEFAULT_ROUTE, ...DEFAULT_ROUTE] },
    { seed: 0 },
    { seed: 1.1 },
    { fault: 'toString' },
    { policy: { speed: Infinity, gain: 2 } },
    { policy: { speed: 0.2, gain: 6 } }
  ])
    assert.throws(() => validateMission({ ...mission, ...change }), /Invalid path/)
})

test('Swept geofence detects through-crossings and corners while the example plan clears both', () => {
  assert.ok(crosses([0, 0], GOAL, ZONES[0]))
  assert.ok(crosses([0.37, 0.05], [0.35, 0.1], ZONES[0]))
  assert.ok(!crosses([0.37, 0.06], [0.52, 0.06], ZONES[0]))
  for (let i = 1; i < DEFAULT_ROUTE.length; i++)
    for (const zone of ZONES)
      assert.equal(crosses(DEFAULT_ROUTE[i - 1], DEFAULT_ROUTE[i], zone), false)
})

test('Noisy tag follower turns in the requested direction, clips yaw and stops only at its final waypoint', () => {
  const tags = [-20, 0, 20, 0]
  const follow = navigator(DEFAULT_ROUTE, { gain: 5, speed: 0.25 })
  assert.equal(follow(tags).yaw, 1.2)
  assert.equal(navigator([[0, 0], [0.29, -0.16], GOAL], startingPolicy)(tags).yaw < 0, true)
  const dock = [420, 0, 460, 0]
  assert.ok(follow(dock).speed > 0)
  assert.deepEqual(navigator([[0, 0], GOAL], startingPolicy)(dock), { speed: 0, yaw: 0 })
})

// Replay the actual worker outputs through the optimizer. Tests below
// mutate evidence only to check that mismatches fail closed.
function replay(change = () => {}) {
  const calls = example.epochs.flatMap((e) => e.trials)
  for (let i = 0; i < 3; i++)
    for (const trial of [example.before[i], example.after[i]]) calls.push(trial, trial)
  let n = 0
  return trainFleet({
    route: DEFAULT_ROUTE,
    fault: 'none',
    run: async (request) => {
      const trial = structuredClone({ ...calls[n], runtime: example.runtime })
      delete trial.repeat
      assert.equal(request.seed, trial.seed)
      assert.deepEqual(request.policy, trial.policy)
      change(trial, n++)
      return trial
    }
  })
}
test('Three epochs choose by training reward before any paired checks run', async () => {
  assert.deepEqual(await replay(), example)
  assert.deepEqual(
    example.epochs.map((e) => e.trials[0].seed),
    trainingSeeds
  )
  assert.deepEqual(
    example.before.map((t) => t.seed),
    evaluationSeeds
  )
  assert.ok(trainingSeeds.every((s) => !evaluationSeeds.includes(s)))
  for (const epoch of example.epochs) {
    assert.equal(epoch.reward, Math.max(...epoch.trials.map((t) => t.reward)))
    assert.equal(epoch.trials.length, 4)
  }
  assert.equal(example.verified, true)
})
test('Fleet budgets preserve the training prefix, reserve test seeds and report all repeats', async () => {
  for (const invalid of [0, 2, 4, 6, 1.5, '3', null, NaN])
    assert.throws(() => epochSeeds(invalid), /training epochs/)
  const five = epochSeeds(5)
  assert.equal(new Set(five).size, 5)
  assert.ok(five.every((s) => !evaluationSeeds.includes(s)))
  assert.deepEqual(epochSeeds(3), trainingSeeds)
  for (const epochCount of [1, 3, 5]) {
    const plan = epochSeeds(epochCount)
    assert.equal(plan.length, epochCount)
    assert.deepEqual(plan, five.slice(0, epochCount))
    // Use the recorded simulation up to the first unrecorded request.
    // One epoch changes the policy sent to evaluation. Five adds new seeds.
    const count = Math.min(epochCount, 3)
    const recorded = example.epochs.slice(0, count).flatMap((epoch) => epoch.trials)
    let attempts = 0,
      complete = 0
    await assert.rejects(
      trainFleet({
        route: DEFAULT_ROUTE,
        fault: 'none',
        epochCount,
        run: async ({ seed, policy }) => {
          if (!recorded.length) {
            assert.equal(seed, epochCount === 5 ? plan[3] : evaluationSeeds[0])
            throw Error('End of recorded prefix')
          }
          const trial = recorded.shift()
          assert.equal(seed, trial.seed)
          assert.deepEqual(policy, trial.policy)
          return { ...trial, runtime: example.runtime }
        },
        progress({ total, done, attempt, epochs }) {
          assert.equal(total, epochCount * 4 + 12)
          if (attempt) attempts++
          else complete++
          assert.equal(complete, epochs.length)
          assert.equal(done, attempts)
        }
      }),
      /End of recorded prefix/
    )
    assert.equal(attempts, 4 * count)
    assert.equal(complete, count)
  }
})
test('Warehouse rejects changed repeats, prefixes, runtime or missing values', async () => {
  await assert.rejects(
    replay((t, i) => {
      if (i === 13) t.hash = '1'.repeat(64)
    }),
    /repeat changed/
  )
  await assert.rejects(
    replay((t, i) => {
      if (i === 14 || i === 15) t.prefix = '1'.repeat(64)
    }),
    /Starting traces/
  )
  await assert.rejects(
    replay((t, i) => {
      if (i === 19) t.runtime.policy = 'other'
    }),
    /runtime changed/
  )
  await assert.rejects(
    replay((t) => {
      t.reward = NaN
    }),
    /Incomplete/
  )
  const same = await replay((t) => {
    t.forkOutput = '0'.repeat(64)
  })
  assert.equal(same.verified, false)
})
test('Path scoring rejects early timeouts, invalid docks and broken replay samples', async () => {
  for (const breakTrial of [
    (t) => Object.assign(t, { outcome: 'Timeout', reward: 0 }),
    (t) => t.reward++,
    (t) => t.reached--,
    (t) => (t.inBay = false),
    (t) => t.frames.at(-1).holdTicks--,
    (t) => (t.frames[1].x = Infinity),
    (t) => (t.frames[1].yaw = 1.21),
    (t) => t.frames.splice(1, 1)
  ])
    await assert.rejects(
      replay((trial, i) => {
        if (i === 0) breakTrial(trial)
      }),
      /Incomplete path trial/
    )
  // A plausible reward on a failed delivery still has to repeat exactly.
  await assert.rejects(
    replay((trial, i) => {
      if (i === 13) trial.reward -= 1
    }),
    /repeat changed/
  )
})
test('Policy transfer uses one fixed policy, repeats each condition and checks prefix at disturbance onset', async () => {
  const probe = (change) =>
    trainFleet({
      route: DEFAULT_ROUTE,
      fault: 'push',
      trainedOn: 'none',
      policy: example.policy,
      run: async (request) => {
        assert.deepEqual(request.policy, example.policy)
        const t = structuredClone({
          ...example.after.find((t) => t.seed === request.seed),
          runtime: example.runtime
        })
        if (request.fault === 'push') change(t)
        return t
      }
    })
  assert.equal((await probe(() => {})).verified, false)
  await assert.rejects(
    probe((t) => {
      t.eventPrefix = '0'.repeat(64)
    }),
    /Starting traces/
  )
})
test('Frozen transfer report preserves a loss as well as a gain', () => {
  assert.deepEqual(transfer.initial, example.policy)
  const totals = (rows) => rows.filter((t) => t.outcome === 'Docked').length
  assert.deepEqual(
    transfer.checks.map((c) => [c.fault, totals(c.before), totals(c.after)]),
    [
      ['push', 2, 3],
      ['slip', 1, 0],
      ['sticky', 3, 3],
      ['delay', 2, 2]
    ]
  )
  for (const c of transfer.checks) {
    assert.ok(c.verified)
    for (const group of [c.before, c.after]) {
      assert.deepEqual(
        group.map((t) => t.seed),
        evaluationSeeds
      )
      assert.ok(group.every((t) => t.effective && t.hash === t.repeat))
    }
  }
})

test('A hazard must lie on the route, including sloping segments and endpoints', () => {
  const point = nearestPoint(DEFAULT_ROUTE, [0.42, 0.2])
  assert.deepEqual(point, [0.42, 0.16])
  assert.ok(sameSite(nearestPoint(DEFAULT_ROUTE, [-0.12, -0.2]), [0, 0]))
  for (const position of [point, nearestPoint(DEFAULT_ROUTE, [0.21, 0.09]), GOAL])
    validateMission({ ...mission, fault: 'delay', position })
  for (const position of [[0.42, 0.2], [], [NaN, 0.16], [0, 0, 1]])
    assert.throws(() => validateMission({ ...mission, fault: 'push', position }), /Invalid path/)
  assert.throws(() => validateMission({ ...mission, position: point }), /Invalid path/)
})
test('Moving and replacing a hazard cannot isolate a cause, and a move needs a changed trigger tick', async () => {
  const trainedPosition = DEFAULT_ROUTE[1]
  const position = DEFAULT_ROUTE[2]
  const probe = {
    ...mission,
    policy: example.policy,
    trainedOn: 'push',
    trainedPosition,
    position,
    run: async (request) => {
      const t = example.after.find((t) => t.seed === request.seed)
      return { ...t, runtime: example.runtime, at: 112, effective: true }
    }
  }
  await assert.rejects(trainFleet({ ...probe, fault: 'delay' }), /separately/)
  assert.equal((await trainFleet({ ...probe, fault: 'push' })).verified, false)
  await assert.rejects(
    trainFleet({ ...probe, fault: 'push', position: trainedPosition }),
    /different disturbance/
  )
})
test('Tracker, joint sensor, requested angle and yaw evidence follow the inference clock', async () => {
  for (const trial of [...example.before, ...example.after]) {
    for (const frame of trial.frames) {
      const s = frame.sensors
      assert.equal(s.tick, Math.min(frame.tick, trial.tick - 1))
      assert.equal(s.trackerTick, 2 * Math.floor(s.tick / 2))
      assert.equal(s.lag, 0)
      assert.ok(Math.abs(s.knee - s.actual) < 0.00002)
      if (s.error !== null && frame.speed > 0) {
        const yaw = Math.max(-1.2, Math.min(1.2, trial.policy.gain * s.error))
        assert.ok(Math.abs(yaw - frame.yaw) < 0.00004)
      }
    }
  }
  await assert.rejects(
    replay((t) => {
      t.frames[1].sensors.gyro = NaN
    }),
    /Incomplete/
  )
  await assert.rejects(
    replay((t, i) => {
      if (i === 13) t.frames[1].sensors.request += 0.05
    }),
    /repeat changed/
  )
})

test('route recommendation cites a gained delivery and times only mutual finishes', () => {
  const verdict = pathDecision(example)
  assert.equal(verdict.promote, false)
  assert.equal(verdict.practice, true)
  assert.equal(verdict.focus, 0)
  assert.match(verdict.verdict, /Promising on 3 pairs.*before switching/)
  assert.match(verdict.reason, /Test 01 · Timeout → docked in 7.26 s/)
  assert.match(verdict.timing, /2.58 s faster .* 2 shared finishes/)
  assert.equal(
    pathDecision({ ...example, before: example.after, after: example.before, trainedOn: 'push' })
      .verdict,
    'Challenge failed'
  )
})

test('path timing leads only when the same deliveries finish and the comparison is verified', () => {
  const paired = { ...example, before: example.after.map((t) => ({ ...t, tick: t.tick + 75 })) }
  assert.equal(pathDecision(paired).headline, '1.50 s faster')
  const slower = { ...paired, before: paired.after, after: paired.before, startingFault: 'none' }
  assert.equal(pathDecision(slower).headline, '1.50 s slower')
  assert.equal(pathDecision(slower).verdict, 'Keep the saved controller')
  const missed = pathDecision({ ...paired, verified: false })
  assert.equal(missed.verdict, 'No decision')
  assert.equal(missed.timing, undefined)
  assert.equal(pathDecision({ ...paired, trainedOn: 'push' }).verdict, 'Challenge passed')
})

test('one lost delivery or new failure blocks a switch despite faster finishes or gains', () => {
  const after = example.after.map((t, i) => (i === 1 ? { ...t, outcome: 'Timeout' } : t))
  const loss = pathDecision({ ...example, after })
  assert.equal(loss.focus, 1)
  assert.match(loss.reason, /Test 02 .*1 gained elsewhere/)
  assert.equal(loss.verdict, 'Keep the starting controller')
  const crash = pathDecision({
    ...example,
    after: [{ outcome: 'Fell' }, ...example.after.slice(1)]
  })
  assert.equal(crash.headline, 'New failure · Fell')
  assert.equal(crash.verdict, 'Keep the starting controller')
})

test('equal finishes and equal time give no reason to change controllers', () => {
  const tie = pathDecision({ ...example, before: example.after })
  assert.equal(tie.headline, 'Same docking time')
  assert.equal(tie.verdict, 'Keep the starting controller')
  assert.equal(tie.promote, false)
  assert.equal(tie.focus, 0)
})

// These are synthetic decision inputs only. The worker walkthrough exercises
// the same gate with unmodified trajectories and the full seed schedule.
test('only a verified route with all 20 docks and added finishes earns a switch', () => {
  const paired = (count) => {
    const after = routeSeeds(count).map((seed) => ({
      seed,
      outcome: 'Docked',
      tick: 400,
      hash: 'b' + seed,
      repeat: 'b' + seed,
      prefix: 'start' + seed
    }))
    const before = after.map((t, i) => ({
      ...t,
      outcome: i ? 'Docked' : 'Timeout',
      tick: i ? 420 : 600,
      hash: 'a' + i,
      repeat: 'a' + i
    }))
    return { before, after, verified: true, initial: example.initial, policy: example.policy }
  }
  for (const n of [3, 10]) {
    const early = pathDecision(paired(n))
    assert.equal(early.promote, false)
    assert.equal(early.practice, true)
    assert.match(early.verdict, new RegExp('Promising on ' + n + ' pairs'))
  }
  const full = paired(20)
  assert.equal(pathDecision(full).promote, true)
  assert.match(pathDecision(full).verdict, /Switch .* on this path/)
  for (const change of [
    (t) => {
      t.after[1].repeat = 'wrong'
    },
    (t) => {
      t.before[1].prefix = 'different'
    },
    (t) => {
      t.after[1].seed = t.before[1].seed = t.before[0].seed
    },
    (t) => {
      t.before[2].outcome = t.after[2].outcome = 'Timeout'
    },
    (t) => {
      t.after[2].outcome = 'Keep out'
    },
    (t) => {
      t.trainedOn = 'none'
    },
    (t) => {
      t.verified = false
    }
  ]) {
    const trial = paired(20)
    change(trial)
    assert.equal(pathDecision(trial).promote, false)
  }
  full.before[0].outcome = 'Docked'
  for (const [startingFault, label] of [
    [undefined, 'starting'],
    ['none', 'saved']
  ]) {
    const faster = pathDecision({ ...full, startingFault })
    assert.match(faster.headline, /faster/)
    assert.match(faster.timing, /20 shared finishes/)
    assert.equal(
      faster.verdict,
      'Keep the ' +
        label +
        ' controller. Both docked on all 20 starts. Faster runs added no deliveries.'
    )
    assert.equal(faster.promote, false)
  }
})
