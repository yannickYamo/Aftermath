// Replay the full exploratory screen in the order used. The archive
// contains single simulations. Only the selected walk was repeated here
// in the separate slick-rule verification.
import { deepStrictEqual } from 'node:assert/strict'
import { longSetup } from './long-local.js'
import { describe } from '../frontend/evidence.js'
import { verify } from '../frontend/lab-replay.js'
import screen from '../reports/slick-screen.json' with { type: 'json' }

const long = await longSetup()
for (const result of screen.results) {
  const { weights } = result
  const trial = await long('slip', { at: screen.at, friction: screen.friction, weights })
  await verify(trial)
  const { fall, x, lateral, completed } = describe(trial.rows)
  deepStrictEqual({ weights, fall, x, lateral, completed, trace: trial.traceHash }, result)
}
console.log('Verified', screen.results.length, 'tapes including Current')
