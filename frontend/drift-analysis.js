import { END } from './contract.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }

const scenarios = Object.keys(protocol.conditions).filter((s) => s !== 'clean')
const tidy = (n) => Number(n.toFixed(10))

function weightsFor(lagPercent) {
  if (!Number.isFinite(lagPercent) || lagPercent < 0 || lagPercent > 100)
    throw Error('Lag share must be a percentage')
  // Lag means the delay-only slice. The combined slice includes a smaller lag.
  const other = (100 - lagPercent) / (100 * (scenarios.length - 1))
  return Object.fromEntries(scenarios.map((s) => [s, s === 'delay' ? lagPercent / 100 : other]))
}

function checkCoverage(slices) {
  if (
    slices.length !== scenarios.length ||
    scenarios.some((name) => !slices.some((s) => s.scenario === name))
  )
    throw Error('Expected one slice per disturbed condition')
}

export function sliceRate(slice, policy) {
  const count = slice[policy]
  if (
    !['base', 'candidate'].includes(policy) ||
    slice.n !== protocol.locked.length ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > slice.n
  )
    throw Error('Invalid completion count')
  return count / slice.n
}

// Standardization over fixed measured outcomes. Even a failed attempt runs
// all 300 controller steps, so work per completion includes those attempts.
export function project(slices, lagPercent, extraCheck = false) {
  checkCoverage(slices)
  if (typeof extraCheck !== 'boolean') throw Error('Expected a boolean check setting')
  const weights = weightsFor(lagPercent)
  const callsPerAttempt = END * (extraCheck ? 2 : 1)
  function summarize(policy) {
    const rate = slices.reduce((sum, s) => sum + weights[s.scenario] * sliceRate(s, policy), 0)
    return {
      rate: tidy(rate),
      callsPerSuccess: rate === 0 ? null : tidy(callsPerAttempt / rate)
    }
  }
  return { weights, base: summarize('base'), candidate: summarize('candidate'), callsPerAttempt }
}

// Fix the order explicitly. Moving the mix first assigns its interaction
// with the controller to the policy term, evaluated under the new mix.
export function effects(reference, shifted) {
  const start = reference.base.rate
  const middle = shifted.base.rate
  const finish = shifted.candidate.rate
  return {
    mixPp: tidy(100 * (middle - start)),
    policyPp: tidy(100 * (finish - middle)),
    totalPp: tidy(100 * (finish - start))
  }
}

// Replicate the moderate study's onset bootstrap. Each draw takes the same
// onset across all four conditions and both policies. Reweight only after
// resampling. The interval describes onset sensitivity for a fixed mix.
export function pairedInterval(slices, lagPercent) {
  checkCoverage(slices)
  const weights = weightsFor(lagPercent)
  const n = protocol.locked.length
  const blocks = new Float64Array(n)
  for (const s of slices) {
    sliceRate(s, 'base')
    sliceRate(s, 'candidate')
    const { winTicks, lossTicks, wins, losses } = s
    const ticks = [...winTicks, ...lossTicks]
    if (
      winTicks.length !== wins ||
      lossTicks.length !== losses ||
      new Set(ticks).size !== ticks.length ||
      ticks.some((t) => !protocol.locked.includes(t)) ||
      losses > s.base ||
      wins > n - s.base ||
      s.candidate - s.base !== wins - losses
    )
      throw Error('Inconsistent matched outcomes')
    for (const tick of ticks)
      blocks[protocol.locked.indexOf(tick)] +=
        (winTicks.includes(tick) ? 1 : -1) * weights[s.scenario]
  }
  return onsetInterval(blocks)
}

// One block per start, preserving all conditions and the matched pair together.
// The caller constructs the blocks from its own study's schedule.
export function onsetInterval(blocks) {
  const n = blocks.length
  if (n < 2 || blocks.some(v => !Number.isFinite(v) || Math.abs(v) > 1))
    throw Error('Invalid onset differences')
  let seed = protocol.bootstrapSeed
  const draws = new Float64Array(10_000)
  for (let i = 0; i < draws.length; i++) {
    let sum = 0
    for (let j = 0; j < n; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      sum += blocks[Math.floor((seed * n) / 2 ** 32)]
    }
    draws[i] = sum
  }
  draws.sort()
  const percentile = (q) => tidy((100 * draws[Math.ceil(q * draws.length) - 1]) / n)
  return { lowPp: percentile(0.025), highPp: percentile(0.975) }
}
