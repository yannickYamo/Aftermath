// Rounds search for settings. Paired deliveries evaluate the frozen winner.
// Two sides and a repeat of each side cost four simulations per test start.
import { HZ } from './contract.js'
import { pairSummary } from './warehouse-pairs.js'
import { sameHazards } from './warehouse-hazards.js'

export const longerSearch = (rounds) => ({ 1: 3, 3: 5 })[rounds]
export const roundName = (n) => n + (n === 1 ? ' round' : ' rounds')

export function trainingPlan(rounds, pairs, challenge = false) {
  const attempts = challenge ? 0 : rounds * 4
  const tests = pairs * 4
  const purpose = { 3: 'Quick check', 10: 'Check more starts', 20: 'Full route check' }[pairs]
  const training = challenge
    ? 'Keep settings fixed'
    : 'Tune speed and steering · ' + attempts + ' attempts + ' + tests + ' checks'
  return {
    total: attempts + tests,
    plan: training + ' · ' + (attempts + tests) + ' simulations',
    help:
      purpose +
      ' · ' +
      pairs +
      ' starts × 2 ' +
      (challenge ? 'conditions' : 'controllers') +
      ' × 2 runs = ' +
      tests +
      ' simulations. ' +
      (challenge
        ? 'Change hazards, keep the controller fixed.'
        : pairs === 20
          ? 'A switch requires all 20 docks and more finishes.'
          : 'Test fixed settings on new starts. Only 20 pairs can support a switch.')
  }
}

function verifySchedule(previous, current) {
  const consistent =
    previous.epochs.length < current.epochs.length &&
    previous.searchSeed === current.searchSeed &&
    JSON.stringify(previous.initial) === JSON.stringify(current.initial) &&
    previous.before.length === current.before.length &&
    JSON.stringify(previous.route) === JSON.stringify(current.route) &&
    sameHazards(previous.hazards, current.hazards) &&
    JSON.stringify(previous.runtime) === JSON.stringify(current.runtime) &&
    previous.epochs.every(
      (round, i) =>
        round.trials.length === 4 &&
        round.trials.every((t, j) => t.hash && t.hash === current.epochs[i].trials[j]?.hash)
    ) &&
    previous.before.every((t, i) => t.hash && t.hash === current.before[i].hash) &&
    [previous, current].every((r) => r.trainedOn == null && !r.program && pairSummary(r).valid)
  if (!consistent) throw Error('The earlier search or test starts did not repeat.')
}

// The main verdict still compares against the original starting controller.
// This separate, descriptive comparison is between the two search winners.
// Keep trial identities in the export without retaining another set of poses.
export function trainingContrast(previous, current) {
  verifySchedule(previous, current)
  const before = previous.after,
    after = current.after
  const { count, prior, next, gained, lost, unsafe, gaps, valid } = pairSummary({ before, after })
  if (!valid) throw Error('The winners did not share the same test starts.')
  const same =
    previous.policy.speed === current.policy.speed && previous.policy.gain === current.policy.gain
  if (same && before.some((t, i) => t.hash !== after[i].hash))
    throw Error('Unchanged settings did not repeat.')
  const verified =
    previous.verified &&
    current.verified &&
    !same &&
    before.every(
      (t, i) =>
        t.forkInput &&
        after[i].forkInput &&
        t.forkOutput &&
        after[i].forkOutput &&
        t.forkInput !== after[i].forkInput &&
        t.forkOutput !== after[i].forkOutput
    )
  return {
    from: previous.epochs.length,
    to: current.epochs.length,
    count,
    prior,
    next,
    same,
    verified,
    gained: gained.length,
    lost: lost.length,
    unsafe: unsafe.length,
    shared: gaps.length,
    secondsSaved:
      gaps.length && verified ? gaps.reduce((a, b) => a + b, 0) / HZ / gaps.length : null,
    previousPolicy: previous.policy,
    previousRuns: before.map(({ seed, hash, repeat, outcome, tick }) => ({
      seed,
      hash,
      repeat,
      outcome,
      tick
    }))
  }
}

export function contrastText(c) {
  if (c.same) return 'Both searches chose the same settings. All test runs repeated.'
  if (!c.verified) return 'The control change could not be verified on every start.'
  const summary = [c.gained + ' gained', c.lost + ' lost']
  if (c.unsafe) summary.push(c.unsafe + ' new safety ' + (c.unsafe === 1 ? 'failure' : 'failures'))
  if (c.shared) {
    const time = Math.abs(c.secondsSaved).toFixed(2)
    summary.push(
      (time === '0.00'
        ? 'Same mean time to 0.01 s'
        : time + ' s ' + (c.secondsSaved > 0 ? 'faster' : 'slower')) +
        ' on average across ' +
        c.shared +
        ' shared ' +
        (c.shared === 1 ? 'finish' : 'finishes')
    )
  }
  return summary.join(' · ')
}

export function nextExperiment(report, decision) {
  const stats = pairSummary(report)
  if (!stats.valid) return 'Check the starts and repeats before comparing settings.'
  if (report.program) return 'Several hazards changed. Retrain with them fixed to compare settings.'
  if (!report.verified) return decision.reason
  if (report.trainedOn != null)
    return decision.regression
      ? 'The settings stayed fixed. Retrain under the same hazards to test a recovery.'
      : stats.full
        ? 'All 20 starts were tested. Try one different hazard with these settings.'
        : 'The settings stayed fixed. Try another hazard or check more starts.'
  if (!stats.next && !stats.prior)
    return 'Neither controller docked. Inspect the first miss and try a wider path.'
  if (decision.regression)
    return (
      'Inspect delivery ' +
      String(decision.focus + 1).padStart(2, '0') +
      ' before training again. A faster finish elsewhere cannot clear this loss.'
    )
  if (!stats.full && stats.next === stats.count)
    return (
      (report.startingFault ? 'Retrained' : 'Trained') +
      ' settings docked on all ' +
      stats.count +
      ' starts. Test more starts before training again.'
    )
  if (stats.next < stats.count)
    return longerSearch(report.epochs.length)
      ? 'Some tests missed the dock. Try a longer search in Policy lab on these same starts.'
      : 'Five rounds still left misses. Inspect the path and the hazard timing.'
  return 'Challenge the controller with one new hazard to isolate its effect.'
}
