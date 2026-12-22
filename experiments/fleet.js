// Re-integrate the published walks. Only the map gets rounded 10 Hz samples.
// The release decision and mission endpoints always use the full locked records.
import { readFileSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { setup } from './local.js'
import { describe } from '../frontend/evidence.js'
import { studyData } from '../frontend/study-data.js'
import { studies } from '../frontend/studies.js'
import { verify } from '../frontend/comparison.js'

const path = 'reports/fleet-tracks.json'
const jobs = ['moderate', 'followup'].flatMap((study) =>
  studyData(study)
    .find((p) => p.policy === 'candidate')
    .pairs.filter(({ run }) => run.scenario !== 'clean')
    .flatMap(({ base, run }) => [base, run].map((trial) => ({ study, trial })))
)

if (isMainThread) {
  const workers = Array.from(
    { length: 2 },
    (_, i) =>
      new Promise((resolve, reject) => {
        const w = new Worker(new URL(import.meta.url), { workerData: i })
        let result
        w.on('message', (data) => {
          result = data
        })
        w.on('error', reject)
        w.on('exit', (code) =>
          code || !result ? reject(Error('Incomplete fleet run')) : resolve(result)
        )
      })
  )
  const tracks = Object.fromEntries(
    (await Promise.all(workers)).flat().sort(([a], [b]) => (a < b ? -1 : 1))
  )
  if (Object.keys(tracks).length !== jobs.length) throw Error('Duplicate fleet trace')
  const json = JSON.stringify({ version: 1, hz: 10, unit: 'mm', tracks }) + '\n'
  if (process.argv[2] === '--write') writeFileSync(path, json)
  else if (readFileSync(path, 'utf8') !== json)
    throw Error('Track data differs from checked-in walks')
  console.log('Verified ' + jobs.length + ' locked traces and endpoints · ' + path)
} else {
  const { run } = await setup()
  const result = []
  for (let j = workerData; j < jobs.length; j += 2) {
    const { study, trial: t } = jobs[j]
    const spec = studies[study]
    const walk = await run(t.scenario, {
      at: t.at,
      weights: spec.weights[t.policy],
      ...spec.conditions[t.scenario]
    })
    await verify(walk)
    const end = describe(walk.rows)
    if (
      walk.traceHash !== t.traceHash ||
      end.x !== t.x ||
      end.lateral !== t.y ||
      end.fall !== t.fallAt ||
      end.completed !== t.success
    )
      throw Error(
        'Unverified fleet episode ' + study + '/' + t.scenario + '/' + t.policy + '/' + t.at
      )
    const xy = walk.rows
      .filter((r) => r.tick % 5 === 0)
      .flatMap((r) => r.qpos.slice(0, 2).map((n) => Math.round(n * 1000)))
    result.push([walk.traceHash, xy])
    if (result.length % 20 === 0)
      console.log('Lane', workerData, result.length, 'of', jobs.length / 2)
  }
  parentPort.postMessage(result)
}
