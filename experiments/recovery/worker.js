import { parentPort } from 'node:worker_threads'
import { setup } from '../local.js'
import { trainingReturn } from './method.js'

const { run } = await setup()
parentPort.on('message', async ({ scenario, policy, at, options }) => {
  const { rows, identity, traceHash } = await run(scenario, options)
  if (identity.at !== at || identity.command[0] !== 0.2) throw Error('Trial identity mismatch')
  if (scenario !== 'clean') {
    const combined = scenario === 'combined'
    const onset = rows[at]
    if ((combined || scenario === 'push') && onset.force !== options.forceN)
      throw Error('Force mismatch')
    if ((combined || scenario === 'delay') && onset.lag !== options.lagTicks)
      throw Error('Lag mismatch')
    if (combined || scenario === 'slip') {
      const friction = rows.slice(at, -1).flatMap((r) => r.contacts)
      if (!friction.length || friction.some((f) => Math.abs(f - options.friction) > 1e-9))
        throw Error('Contact mismatch')
    }
  }
  // Reuse the original external score on the parent thread. Keep transport small.
  parentPort.postMessage({
    scenario,
    policy,
    at,
    traceHash,
    reward: typeof policy === 'number' ? trainingReturn(rows) : undefined,
    samples: rows.map(({ tick, tilt, qpos }) => ({ tick, tilt, qpos: qpos.slice(0, 2) }))
  })
})
