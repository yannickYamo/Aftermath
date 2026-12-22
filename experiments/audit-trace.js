// Audit the lab's fixed model only. Never load code or assets named by a trace.
import { responseEvidence } from '../frontend/response.js'
import { motionMetrics, LONG, horizon } from '../frontend/horizon.js'
import { runModel } from '../frontend/run-physics.js'
import {
  compoundTrial, compoundBranch, verifyCompoundOriginal, verifyCompoundPair
} from '../frontend/compound.js'
import { runSession, verifyRunOriginal, verifyRunPair, outcome } from '../frontend/run-session.js'
import { longSetup, localModel } from './long-local.js'
import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { setup } from './local.js'
import { compare, verify } from '../frontend/lab-replay.js'
import { AT, HZ } from '../frontend/contract.js'
import { balance, recovery, checkBalance, checkRecovery } from '../frontend/balance.js'
import { atStep, levelFor } from '../frontend/levels.js'
import { assertStudyTrace, examples } from '../frontend/studies.js'
import { distribution } from '../frontend/run-log.js'

// Raw physical recordings need no UI labels. When present, verify those labels
// independently of the physical digest, which excludes the export envelope.
function checkLabels(trace) {
  const { original, levelKey, selected, alternative, source, diagnostics } = trace
  if (source !== undefined || diagnostics !== undefined) {
    if (!['recorded', 'worker'].includes(source) || (diagnostics && diagnostics.source !== source))
      throw Error('Invalid trace source')
  }
  if (original.scenario === 'compound' || 'compound' in trace) {
    if (
      original.scenario !== 'compound' || levelKey !== undefined || selected !== undefined ||
      !isDeepStrictEqual(trace.compound, original.identity.input)
    )
      throw Error('Compound disturbance label mismatch')
    if (diagnostics?.version !== 2) throw Error('Invalid compound motion report')
  } else if (selected !== undefined) {
    const index = examples.findIndex((cell) => isDeepStrictEqual(selected, cell))
    if (index < 0 || levelKey !== undefined || alternative) throw Error('Invalid study selection')
    assertStudyTrace(index, original)
  } else if (levelKey !== undefined) {
    const level = levelFor(levelKey)
    if (level === balance) return checkBalance(trace)
    if (level === recovery) return checkRecovery(trace)
    const id = original.identity
    const options = atStep(levelKey, id.at)
    if (
      original.scenario !== level.scenario ||
      id.weights !== null ||
      (source === 'recorded' && id.at !== AT) ||
      Object.entries(options).some(([name, value]) => id[name] !== value)
    )
      throw Error('Disturbance label mismatch')
  }
}

// Inference time varies across machines. Check arithmetic, never compare
// wall-clock samples with the rerun or treat them as authenticated timings.
function checkInference(source, record, report) {
  const live = source === 'worker'
  const samples = record.latency
  const expected =
    live && Array.isArray(samples) && samples.length === horizon(record) ? distribution(samples) : null
  if (
    (live ? !expected : samples !== undefined) ||
    !isDeepStrictEqual(expected, report.inferenceMs)
  )
    throw Error('Inference timing mismatch')
}

// The run export also has an independent display summary. Recompute it
// and every physical digest locally, ignoring all browser timing fields.
export async function auditRun(trace) {
  const { original, control, alternative, first } = trace
  const single = trace.kind === 'run-trial'
  if (trace.version !== 1) throw Error('Unknown Run version')
  if (single) {
    if (['control', 'alternative', 'first', 'without'].some((key) => key in trace))
      throw Error('Unexpected branch on a single trial')
    await verifyRunOriginal(original)
  } else if (trace.kind !== 'run-comparison' || first !== await verifyRunPair(original, control, alternative))
    throw Error('Invalid Run mode comparison')
  const { at, ...input } = original.identity.event
  if (!single && !isDeepStrictEqual(trace.without, { ...outcome(alternative.rows, at), first }))
    throw Error('Alternative outcome mismatch')
  const { mj, files, infer } = await localModel()
  const send = runSession(await runModel(mj, files, infer))
  await send({ op: 'start' })
  for (let i = 0; i < at; i += 5) await send({ op: 'step', steps: Math.min(5, at - i) })
  let packet = await send({ op: 'step', steps: 5, input })
  while (!packet.done) packet = await send({ op: 'step', steps: 5 })
  if (single) {
    if (!isDeepStrictEqual(trace.disturbed, packet.summary) || packet.summary.traceHash !== original.traceHash)
      throw Error('Run replay mismatch')
    return [{ role: 'original', scenario: original.scenario, frames: original.rows.length, sha256: original.traceHash }]
  }
  const replay = await send({ op: 'review' })
  if (!isDeepStrictEqual(trace.disturbed, packet.summary) || replay.first !== first)
    throw Error('Run outcome or split mismatch')
  return ['original', 'control', 'alternative'].map((role) => {
    const { scenario, traceHash, rows } = replay[role]
    if (traceHash !== trace[role].traceHash) throw Error('Run replay mismatch in ' + role)
    return { role, scenario, frames: rows.length, sha256: traceHash }
  })
}

// Compound walks use the Run model, including its moving deck and sticky
// contacts. Recompute all three trajectories from reset, even the null run.
async function replayCompound(input, paired) {
  const { mj, files, infer } = await localModel()
  const model = await runModel(mj, files, infer)
  const original = await compoundTrial(model, input)
  return paired ? { original, ...await compoundBranch(model, input) } : { original }
}

export async function auditTrace(trace, run) {
  const { original, control, alternative, first, diagnostics, source } = trace
  const compound = original.scenario === 'compound'
  if (control != null || alternative != null || first != null) {
    if (!control || !alternative || !Number.isInteger(first)) throw Error('Incomplete comparison')
    const checkPair = compound ? verifyCompoundPair : compare
    if ((await checkPair(original, control, alternative)) !== first)
      throw Error('Wrong divergence tick')
  } else if (compound) {
    await verifyCompoundOriginal(original)
  } else {
    await verify(original)
  }
  checkLabels(trace)
  const { at, weights, forceN, lagTicks, friction } = original.identity
  const options = { at, weights, forceN, lagTicks, friction, secondAt: original.identity.secondAt }
  const result = []
  const runs = Object.entries({ original, control, alternative }).filter(([, r]) => r)
  if (
    diagnostics !== undefined &&
    (![1, 2].includes(diagnostics?.version) ||
      (diagnostics.version === 1 && 'response' in diagnostics) ||
      diagnostics.hz !== HZ ||
      !diagnostics.runs ||
      Object.keys(diagnostics.runs).length !== runs.length)
  )
    throw Error('Invalid motion report')
  const regenerated = compound ? await replayCompound(trace.compound, !!alternative) : {}
  if (!compound && !run) run = horizon(original) === LONG ? await longSetup() : (await setup()).run
  for (const [role, record] of runs) {
    if (!compound) regenerated[role] = await run(record.scenario, options)
    const next = regenerated[role]
    if (next.traceHash !== record.traceHash) {
      const index = record.rows.findIndex(
        (row, i) => JSON.stringify(row) !== JSON.stringify(next.rows[i])
      )
      const location = index < 0 ? 'metadata' : 'tick ' + index
      const label = compound ? 'compound ' + role : record.scenario
      throw Error('Replay mismatch in ' + label + ' at ' + location)
    }
    if (diagnostics !== undefined) {
      const report = diagnostics.runs[role]
      if (
        report?.traceHash !== next.traceHash ||
        !isDeepStrictEqual(report.motion, motionMetrics(next))
      )
        throw Error('Motion report mismatch for ' + role)
      checkInference(source, record, report)
    }
    const summary = { scenario: record.scenario, frames: next.rows.length, sha256: next.traceHash }
    result.push(compound ? { role, ...summary } : summary)
  }
  if (diagnostics?.version === 2) {
    const expected = alternative ? responseEvidence({ ...regenerated, first }) : null
    if (!isDeepStrictEqual(diagnostics.response, expected))
      throw Error('Controller response mismatch')
  }
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Usage: npm run audit:trace -- path/to/export.json')
  const trace = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  if (trace.kind === 'run-comparison' || trace.kind === 'run-trial') {
    console.log(JSON.stringify(await auditRun(trace), null, 2))
  } else {
    console.log(JSON.stringify(await auditTrace(trace), null, 2))
  }
}
