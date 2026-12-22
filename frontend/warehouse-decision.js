import { HZ } from './contract.js'
import { docked, pairSummary } from './warehouse-pairs.js'

const number = (i) => String(i + 1).padStart(2, '0')

function exceptions(
  { before, after, trainedOn, fault, initial, policy, program, verified },
  { count, next }
) {
  const challenge = trainedOn != null
  // An unconfirmed intervention cannot support even a speed claim.
  if (program) {
    return {
      headline: next + ' of ' + count + ' docked under stress',
      verdict: 'Multiple changes · no single cause',
      focus: Math.max(
        0,
        after.findIndex((t) => !docked(t))
      ),
      promote: false,
      reason: 'Review each trigger. Retrain to compare controllers with the whole route held fixed.'
    }
  }
  if (!verified) {
    const missed = after.findIndex((t, i) =>
      [t, before[i]].some(
        (v) => v.hazards?.some((h) => h.position && !h.hit) ?? (v.position && !v.hit)
      )
    )
    const simultaneous =
      trainedOn === fault &&
      after.some(
        (t, i) =>
          t.hazards?.some((h) =>
            before[i].hazards?.some(
              (a) =>
                h.kind === a.kind &&
                JSON.stringify(h.position) !== JSON.stringify(a.position) &&
                h.at === a.at
            )
          ) ?? t.at === before[i].at
      )
    const identical = !challenge && initial.speed === policy.speed && initial.gain === policy.gain
    return {
      headline:
        missed >= 0
          ? 'Some ducks missed the hazard'
          : identical
            ? 'Training kept the starting settings'
            : 'Comparison unverified',
      verdict: 'No decision',
      promote: false,
      focus: Math.max(0, missed),
      reason:
        missed >= 0
          ? 'Move the marker closer to the measured paths.'
          : simultaneous
            ? 'At least one pair triggered at the same instant. Move the marker farther along the path.'
            : identical
              ? 'The selected speed and steering gain did not change.'
              : 'Inspect the runs before drawing a conclusion.'
    }
  }
}

function timing(gaps) {
  const mean = gaps.length ? gaps.reduce((sum, x) => sum + x, 0) / gaps.length / HZ : 0
  const time =
    mean === 0
      ? 'Same docking time'
      : Math.abs(mean).toFixed(2) + ' s ' + (mean > 0 ? 'faster' : 'slower')
  const sample =
    'on average across ' + gaps.length + ' shared ' + (gaps.length === 1 ? 'finish' : 'finishes')

  return { mean, time, sample }
}

function finding({ before, after }, { lost, gained, next }, focus, regression, time) {
  let headline, reason
  if (regression) {
    headline = lost.length
      ? lost.length === 1
        ? 'One delivery lost'
        : lost.length + ' deliveries lost'
      : 'New failure · ' + after[focus].outcome
    reason =
      'Test ' + number(focus) + ' · ' + before[focus].outcome + ' → ' + after[focus].outcome + '.'
    if (gained.length) reason += ' ' + gained.length + ' gained elsewhere.'
  } else if (gained.length) {
    headline =
      gained.length === 1
        ? 'One more delivery finished'
        : gained.length + ' more deliveries finished'
    reason =
      'Test ' +
      number(focus) +
      ' · ' +
      before[focus].outcome +
      ' → docked in ' +
      (after[focus].tick / HZ).toFixed(2) +
      ' s.'
  } else if (!next) {
    headline = 'No deliveries finished'
    reason = after.every((t) => t.outcome === 'Keep out')
      ? 'Every run entered a red zone. Try a wider turn.'
      : 'Inspect where each attempt stopped.'
  } else {
    headline = time
    reason = 'Both finished the same ' + (next === 1 ? 'delivery.' : next + ' deliveries.')
  }

  return { headline, reason }
}

function recommendation(
  { startingFault, trainedOn },
  { next, prior, count, full, valid },
  { regression, promising, promote }
) {
  const current = startingFault ? 'saved' : 'starting'
  const change = startingFault ? 'retrained' : 'trained'
  const challenge = trainedOn != null
  let verdict = 'Keep the ' + current + ' controller'
  if (challenge) {
    verdict = regression
      ? 'Challenge failed'
      : next === count
        ? 'Challenge passed'
        : 'Same controller'
  } else if (!next && !prior && !regression) {
    verdict = 'Revise the path or controller'
  } else if (promote) {
    verdict = 'Switch to the ' + change + ' controller on this path'
  } else if (promising && !full) {
    verdict = 'Promising on ' + count + ' pairs. Test more starts before switching'
  } else if (promising && !valid) {
    verdict = 'No decision · Check the paired starts and repeats'
  } else if (promising && next < count) {
    verdict += ' · ' + change + ' missed ' + (count - next) + ' of ' + count
  } else if (promising) {
    verdict += '. Both docked on all ' + count + ' starts. Faster runs added no deliveries.'
  }

  return verdict
}

// This recommendation is limited to the current simulated route.
export function pathDecision(report) {
  const stats = pairSummary(report)
  const exception = exceptions(report, stats)
  if (exception) return exception
  const { count, prior, next, lost, unsafe, gained, gaps, full, valid } = stats
  const { time, mean, sample } = timing(gaps)
  const totals = 'Docked · ' + prior + ' of ' + count + ' → ' + next + ' of ' + count
  const { after } = report
  const challenge = report.trainedOn != null
  const focus = lost[0] ?? unsafe[0] ?? gained[0] ?? after.findIndex(docked)
  const regression = lost.length > 0 || unsafe.length > 0
  const improved = gained.length > 0 || mean > 0
  const promising = !challenge && !regression && improved
  const checked = full && valid
  // A speed saving has no agreed business value. Show it, but only extra
  // deliveries with a perfect route result earn a recommendation.
  const promote = promising && checked && next === count && gained.length > 0

  const { headline, reason } = finding(report, stats, focus, regression, time)
  const verdict = recommendation(report, stats, { regression, promising, promote })
  return {
    headline,
    promote,
    ...(promising && !promote && (!full || checked) && { practice: true }),
    totals,
    reason,
    verdict,
    focus: Math.max(0, focus),
    regression,
    timing: gaps.length
      ? headline === time
        ? 'Mean across ' + gaps.length + ' shared ' + (gaps.length === 1 ? 'finish' : 'finishes')
        : time + ' ' + sample
      : ''
  }
}
