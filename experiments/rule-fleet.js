// Generate both fixed rules from MuJoCo and verify the checked-in evidence.
// Single process to reuse the compiled robot and bound memory.
import { readFileSync, writeFileSync } from 'node:fs'
import { deepStrictEqual } from 'node:assert'
import { setup } from './local.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { measureFleet } from '../frontend/policy-lab-schedule.js'
import early from '../reports/policy-lab-cautious.json' with { type: 'json' }
import gentle from '../reports/policy-lab-rule.json' with { type: 'json' }
const { run } = await setup()
const reports = []
for (const preset of [early, gentle]) {
  const bytes = exportSupervisor(preset.evidence.model.gains)
  const report = await measureFleet(bytes, run, {
    progress: ({ index, role, repeat }) => {
      if (index % 10 === 0 && role === 'base' && !repeat)
        console.log('Rule', reports.length + 1, '·', index, 'of 80')
    }
  })
  deepStrictEqual(report.model, preset.evidence.model)
  if (reports.length)
    deepStrictEqual(
      report.results.map((r) => r.base),
      reports[0].results.map((r) => r.base)
    )
  reports.push(report)
}
const file = 'reports/rule-fleet.json'
const json = JSON.stringify(reports) + '\n'
if (process.argv.includes('--write')) writeFileSync(file, json)
if (readFileSync(file, 'utf8') !== json) throw Error('Development fleet evidence changed')
console.log('Verified both rules · 160 matched pairs including 320 unchanged repeats')
