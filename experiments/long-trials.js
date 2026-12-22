import { writeArtifact } from './write-artifact.js'
import { extendedOptions } from '../frontend/push-schedule.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { longSetup } from './long-local.js'
import { compare, verify } from '../frontend/lab-replay.js'
import { LONG, motionMetrics } from '../frontend/horizon.js'
import { levels } from '../frontend/levels.js'
import { END, HZ } from '../frontend/contract.js'
import { findings } from '../frontend/evidence.js'

// Compare the canonical JSON representation used by the SHA-256 records.
const same = (a, b) =>
  assert.ok(JSON.stringify(a) === JSON.stringify(b), 'Walk changed before the study endpoint')
const run = await longSetup()
const study = JSON.parse(readFileSync('.artifacts/trials.json', 'utf8'))
const trials = {}
const clean = await run('clean')
await verify(clean)
same(clean.rows.slice(0, END), study.clean.original.rows.slice(0, END))
const report = {
  duration: LONG / HZ,
  clean: { traceHash: clean.traceHash, motion: motionMetrics(clean) },
  trials: []
}
trials.clean = { original: clean }
for (const { key, scenario, options: settings } of levels) {
  const options = extendedOptions(scenario, settings)
  const original = await run(scenario, options)
  const control = await run(scenario, options)
  const alternative = key === scenario && !options.secondAt ? clean : await run('clean', options)
  const first = await compare(original, control, alternative)
  // At tick 300 the short study has a terminal pose and no interval.
  for (const [long, short] of [
    [original, study[key].original],
    [alternative, study[key].alternative ?? study.clean.original]
  ]) {
    same(long.rows.slice(0, END), short.rows.slice(0, END))
    for (const field of ['qpos', 'qvel', 'warm', 'xpos', 'xquat', 'sensed'])
      same(long.rows[END][field], short.rows[END][field])
  }
  assert.equal(first, study[key].first)
  const { gap, before, after } = findings(original, alternative, first)
  trials[key] = { original, control, ...(alternative === clean ? {} : { alternative }) }
  report.trials.push({
    key,
    first,
    ...(options.secondAt && { pushTicks: [options.at, options.secondAt] }),
    peakGapTick: gap.tick,
    peakGapRad: gap.tilt,
    sixSecond: {
      completed: findings(study[key].original).before.completed,
      lateralM: study[key].original.rows[END].qpos[1]
    },
    lateralM: before.lateral,
    original: original.traceHash,
    control: control.traceHash,
    alternative: alternative.traceHash,
    completed: before.completed,
    cleanCompleted: after.completed,
    motion: motionMetrics(original)
  })
  console.log(key, first, gap.tick, before.fall, before.x, before.completed)
}
writeArtifact('.artifacts/long-trials.json', JSON.stringify(trials))
writeArtifact('reports/playground-long.json', JSON.stringify(report, null, 2) + '\n')
