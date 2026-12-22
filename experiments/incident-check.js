import { compoundTrial, compoundBranch } from '../frontend/compound.js'
// Offline only. File contents may choose a known experiment but never what
// code to load, what to fetch or where to write a promoted regression.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setup } from './local.js'
import { localModel, longSetup } from './long-local.js'
import { runModel } from '../frontend/run-physics.js'
import { runSession } from '../frontend/run-session.js'
import { LONG } from '../frontend/horizon.js'
import { incidentLimit, replayIncident } from '../frontend/incident-core.js'

const suite = 'tests/incidents'

export function incidentRunner() {
  let deck, step, short, long
  return async (_, scenario, options) => {
    if (scenario === 'run') {
      if (!step) {
        const { mj, files, infer } = await localModel()
        deck = await runModel(mj, files, infer)
        step = runSession(deck)
      }
      if (options.op === 'compound') return compoundTrial(deck, options.input)
      if (options.op === 'compound-branch') return compoundBranch(deck, options.input)
      return step(options)
    }
    if (options.horizon === LONG) {
      long ??= await longSetup()
      return long(scenario, options)
    }
    short ??= (await setup()).run
    return short(scenario, options)
  }
}

export async function checkIncidents(args) {
  const promote = args[0] === '--promote'
  if ((promote && args.length !== 2) || (!promote && args.length > 1))
    throw Error('Usage: npm run incident:check -- [--promote] [case.aftermath]')
  const cases = args.length
    ? [args.at(-1)]
    : readdirSync(suite)
        .filter((file) => file.endsWith('.aftermath'))
        .sort()
        .map((file) => join(suite, file))
  if (!cases.length) throw Error('No incident fixtures found')
  const simulate = incidentRunner()
  for (const file of cases) {
    const info = statSync(file)
    if (!file.endsWith('.aftermath') || !info.isFile() || info.size > incidentLimit)
      throw Error('Choose a regular .aftermath file of at most 8 KiB.')
    const text = readFileSync(file, 'utf8')
    const { context, tick } = await replayIncident(text, { simulate })
    const id = createHash('sha256').update(text).digest('hex').slice(0, 24)
    if (!args.length && file !== join(suite, id + '.aftermath'))
      throw Error('The saved case no longer matches its fixture ID.')
    const result = { id, scenario: context.original.scenario, tick, verified: true }
    if (promote) {
      const path = join(suite, id + '.aftermath')
      writeFileSync(path, text, { flag: 'wx' })
      result.promoted = path
    }
    console.log(JSON.stringify(result))
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkIncidents(process.argv.slice(2)).catch((error) => {
    console.error('Incident check failed · ' + error.message)
    process.exitCode = 1
  })
}
