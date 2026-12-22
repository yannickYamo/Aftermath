// One successful worked example selected on the playground. Keep its
// evidence independent from the published release and the search itself.
import { writeFileSync, readFileSync } from 'node:fs'
import { deepStrictEqual, equal } from 'node:assert/strict'
import { setup } from './local.js'
import { longSetup } from './long-local.js'
import { testWalk } from '../frontend/policy-lab-walk.js'
import { measureFleet } from '../frontend/policy-lab-schedule.js'
import { benchmark } from '../frontend/policy-lab-benchmark.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'

function record(name, value) {
  const path = 'reports/' + name + '.json'
  const data = JSON.stringify(value)
  if (process.argv.includes('--write')) writeFileSync(path, data + '\n')
  else deepStrictEqual(JSON.parse(data), JSON.parse(readFileSync(path)))
}
const bytes = exportSupervisor([1, 0.25, 0.12])
const long = await longSetup()
const original = await long('slip', { at: 100, friction: 0.05 })
const walk = await testWalk({ original }, bytes, (_, { weights }) =>
  long('slip', { at: 100, friction: 0.05, weights })
)
equal(walk.base.fall, 215)
equal(walk.candidate.completed, true)
record('slick-walk', walk)
console.log('Walk verified', walk.base.hash, walk.candidate.hash)
const { run } = await setup()
const { evidence } = await benchmark(bytes, run)
record('policy-lab-slick', { evidence })
console.log(evidence.outcome)
const fleet = await measureFleet(bytes, run, {
  progress: ({ index, role, repeat }) => {
    if (index % 10 === 0 && role === 'base' && !repeat) console.log(index, 'of 80')
  }
})
record('slick-fleet', fleet)
console.log(
  'Finished',
  fleet.results.filter((r) => r.candidate.completed).length,
  'Lost',
  fleet.results.filter((r) => r.change === 'loss').length
)
