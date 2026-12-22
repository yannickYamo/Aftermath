import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setup } from '../local.js'
import { score, split } from '../evaluate.js'
import { motionMetrics } from '../../frontend/motion-metrics.js'
import { compare } from '../../frontend/comparison.js'
import { AT } from '../../frontend/contract.js'
import plan from './followup.json' with { type: 'json' }
import old from './protocol.json' with { type: 'json' }
import moderate from '../../reports/recovery.json' with { type: 'json' }
import pilot from '../../reports/balance.json' with { type: 'json' }
import sweep from '../../reports/severity.json' with { type: 'json' }

const { onsets, conditions, settings, weights } = plan
const roles = Object.keys(weights)
const used = new Set([
  AT,
  ...Object.values(split).flat(),
  ...old.train,
  ...old.validation,
  ...old.locked,
  ...pilot.onsets,
  ...sweep.onsets
])
assert.deepEqual(weights, { base: null, rule: old.controls.rule, candidate: moderate.weights })
assert.equal(new Set(onsets).size, 20)
assert.ok(onsets.every((t) => !used.has(t)))
const paths = [
  'experiments/recovery/followup.json',
  'experiments/recovery/followup.js',
  'experiments/evaluate.js',
  'experiments/local.js',
  'frontend/runtime.js',
  'frontend/comparison.js',
  'frontend/replay.js',
  'frontend/contract.js',
  'frontend/velstand.js',
  'frontend/motion-metrics.js',
  'backend/assets.lock.json',
  'backend/runtime.lock.json'
]
const hashes = Object.fromEntries(
  paths.map((path) => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])
)
const part = (role) => '.artifacts/followup-' + role + '.json'
async function evaluate(role) {
  const { run } = await setup()
  const rows = []
  let cleanTask
  for (const at of onsets) {
    const options = { ...settings, at, weights: weights[role] }
    const clean = await run('clean', options)
    const outcome = score(clean.rows)
    cleanTask ??= outcome
    assert.deepEqual(outcome, cleanTask)
    for (const scenario of conditions) {
      const original = await run(scenario, options)
      const control = await run(scenario, options)
      const first = await compare(original, control, clean)
      const task = score(original.rows)
      const m = motionMetrics(original)
      assert.equal(task.fallAt, m.fallTick)
      rows.push({
        role,
        at,
        scenario,
        original: original.traceHash,
        control: control.traceHash,
        clean: clean.traceHash,
        first,
        success: task.success,
        x: task.x,
        y: task.y,
        loss: m.lossTick,
        stable: m.stableTick,
        stabilizationS: m.stabilizationS,
        fall: m.fallTick,
        afterFall: m.fallRecoveryTick,
        velocityRmseMps: m.velocityRmseMps
      })
    }
    console.log(role, at, rows.length)
  }
  writeFileSync(part(role), JSON.stringify({ hashes, cleanTask, rows }))
}
async function main() {
  const jobs = roles.map(
    (role) =>
      new Promise((resolve, reject) => {
        const child = fork(fileURLToPath(import.meta.url), [role], { stdio: 'inherit' })
        child.on('error', reject)
        child.on('exit', (code) =>
          code === 0 ? resolve() : reject(Error('Failed ' + role + ' with ' + code))
        )
      })
  )
  await Promise.all(jobs)
  const rows = [],
    clean = {}
  for (const role of roles) {
    const data = JSON.parse(readFileSync(part(role)))
    assert.deepEqual(data.hashes, hashes)
    clean[role] = data.cleanTask
    rows.push(...data.rows)
  }
  const { summarizeFollowup } = await import('./followup-summary.js')
  const summary = summarizeFollowup(rows)
  writeFileSync(
    'reports/followup.json',
    JSON.stringify({ node: process.version, hashes, plan, clean, summary, rows }, null, 2) + '\n'
  )
  console.table(summary.overall)
}
mkdirSync('.artifacts', { recursive: true })
if (roles.includes(process.argv[2])) await evaluate(process.argv[2])
else await main()
