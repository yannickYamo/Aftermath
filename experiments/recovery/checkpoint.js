import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import plan from './protocol.json' with { type: 'json' }
import { inputs } from './pool.js'
import { random, initialPool, refine, mean, tasks, rank } from './method.js'

export function digest(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function verifyTraining(record) {
  assert.deepEqual(record.hashes, inputs(), 'Changed training inputs')
  const { training, validation, id, weights } = record
  assert.equal(training.length, plan.initial + plan.refine)
  assert.equal(validation.length, plan.finalists)
  function verifyRank(stage, ranked, pool) {
    assert.deepEqual(ranked.toSorted(rank), ranked, 'Wrong rank order')
    assert.deepEqual(
      ranked.map((c) => c.id).sort(),
      pool.map((c) => c.id).sort(),
      'Unexpected finalists'
    )
    for (const c of ranked) {
      assert.deepEqual(
        c.weights,
        pool.find((p) => p.id === c.id).weights,
        'Weights do not match search'
      )
      const expected = tasks(stage, c.id, c.weights)
      assert.equal(c.episodes.length, expected.length)
      c.episodes.forEach((episode, i) => {
        const { at, scenario, policy } = expected[i]
        assert.deepEqual(
          [episode.at, episode.scenario, episode.policy],
          [at, scenario, policy],
          'Wrong selection schedule'
        )
        assert.ok(Number.isFinite(episode.reward))
        assert.match(episode.traceHash, /^[0-9a-f]{64}$/)
      })
      assert.equal(c.reward, mean(c.episodes.map((t) => t.reward)), 'Wrong average reward')
    }
  }
  const draw = random(plan.searchSeed)
  const pool = initialPool(draw)
  const initial = training.filter((c) => c.id < plan.initial)
  verifyRank('train', initial, pool)
  verifyRank('train', training, [...pool, ...refine(initial, draw)])
  verifyRank('validation', validation, training.slice(0, plan.finalists))
  assert.equal(id, validation[0].id, 'Candidate was not selected by validation')
  assert.deepEqual(weights, validation[0].weights, 'Changed frozen weights')
}

export function studyInputs() {
  return Object.fromEntries(
    [
      'reports/recovery-training.json',
      ...['checkpoint.js', 'analysis.js', 'locked.js'].map((f) => 'experiments/recovery/' + f)
    ].map((file) => [file, digest(file)])
  )
}
