// Same controller, physics and learner as the live worker. No test data
// enters the optimizer. Leave the signed-off locomotion study untouched.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { localModel } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { trainFleet, DEFAULT_ROUTE } from '../frontend/warehouse.js'
import { warehouseTrial } from '../frontend/warehouse-physics.js'

const { mj, files, infer } = await localModel()
const model = await runModel(mj, files, infer)
const run = (request) => warehouseTrial(model, request)
const fault = process.argv.find((value) => value.startsWith('--fault='))?.slice(8) ?? 'none'
const report = await trainFleet({ route: DEFAULT_ROUTE, fault, run })
const output = JSON.stringify(report) + '\n'
if (process.argv.includes('--check')) {
  assert.ok(
    readFileSync('reports/warehouse.json', 'utf8') === output,
    'Warehouse example needs review'
  )
  console.log('Warehouse example reproduced including all fleet repeats.')
} else process.stdout.write(output)
