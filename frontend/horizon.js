// Study traces predate the duration field. Never infer a shorter duration from
// the rows received. A missing final interval must fail validation.
import { END } from './contract.js'
import { END as LONG } from '../.artifacts/long/frontend/contract.js'
import { motionMetrics as studyMetrics } from './motion-metrics.js'
import { motionMetrics as longMetrics } from '../.artifacts/long/frontend/motion-metrics.js'
import { traceHash } from './replay.js'

export { LONG }
export function horizon(record) {
  const limit = record?.identity?.horizon
  if (limit === undefined) return END
  if (limit !== LONG) throw Error('Unknown trial duration')
  return LONG
}

export function motionMetrics(record) {
  return (horizon(record) === LONG ? longMetrics : studyMetrics)(record)
}

// Bind the duration into the physical digest before releasing a new run.
// The simulator has integrated all intervals in one continuous MjData.
export function longRunner(run) {
  return async (scenario, options) => {
    const record = await run(scenario, options)
    if (record.rows.length !== LONG + 1) throw Error('Incomplete playground recording')
    record.identity.horizon = LONG
    record.traceHash = await traceHash(record)
    return record
  }
}
