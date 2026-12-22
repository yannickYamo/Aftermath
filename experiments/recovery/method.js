import plan from './protocol.json' with { type: 'json' }
import { AT, END } from '../../frontend/contract.js'

export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
}

export const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length

export function initialPool(draw) {
  return Array.from({ length: plan.initial }, (_, id) => ({
    id,
    weights: plan.bounds.map(([lo, hi]) => lo + (hi - lo) * draw())
  }))
}

export function refine(ranked, draw) {
  const elite = ranked.slice(0, plan.elite)
  const parameters = plan.bounds.map(([lo, hi], k) => {
    const values = elite.map((c) => c.weights[k])
    const mu = mean(values)
    const sigma = Math.max(0.1 * (hi - lo), Math.sqrt(mean(values.map((x) => (x - mu) ** 2))))
    return { lo, hi, mu, sigma }
  })
  return Array.from({ length: plan.refine }, (_, i) => ({
    id: plan.initial + i,
    weights: parameters.map(({ lo, hi, mu, sigma }) => {
      const normal = Math.sqrt(-2 * Math.log(1 - draw())) * Math.cos(2 * Math.PI * draw())
      return Math.max(lo, Math.min(hi, mu + sigma * normal))
    })
  }))
}

export function tasks(stage, policy, weights) {
  if (!['train', 'validation', 'locked'].includes(stage)) throw Error('Unknown study stage')
  return Object.entries(plan.conditions).flatMap(([scenario, options]) => {
    if (scenario === 'combined' && stage !== 'locked') return []
    return (scenario === 'clean' ? [AT] : plan[stage]).map((at) => ({
      scenario,
      policy,
      at,
      options: { ...options, weights, at }
    }))
  })
}

export function trainingReturn(rows) {
  if (rows.length !== END + 1) throw Error('Incomplete training episode')
  const last = rows.at(-1).qpos
  const progress = last[0] - rows[0].qpos[0]
  const tilt = mean(rows.map((row) => row.tilt))
  const reduction = mean(rows.slice(0, -1).map((row) => 1 - row.obs[48] / Math.fround(0.2)))
  const value = Math.min(1.2, progress) - Math.abs(last[1]) - tilt - 0.5 * reduction
  if (!Number.isFinite(value)) throw Error('Invalid training return')
  return value
}

export const rank = (a, b) => b.reward - a.reward || a.id - b.id
