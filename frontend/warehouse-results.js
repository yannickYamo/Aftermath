import { roundName } from './warehouse-learning.js'
import { policySummary, deliveryGate } from './warehouse-workspace.js'
import { hazardNames, shortName, magnitude } from './warehouse-editor.js'
import { seconds, speed, settings, endpoint } from './warehouse-format.js'
import { docked, pairSummary } from './warehouse-pairs.js'

function showFinding(get, result, decision, labels) {
  const { verified, before, after } = result
  const focus = decision.focus
  const number = String(focus + 1).padStart(2, '0')
  // Never promote an unverified pair to an explanation. Preserve the
  // decision rationale in the export and surface exceptions on screen.
  get('#warehouseFinding').textContent =
    verified &&
    !result.program &&
    (before.some(docked) || after.some(docked) || decision.regression)
      ? 'Delivery ' +
        number +
        ' · ' +
        labels[0] +
        ' ' +
        endpoint(before[focus]) +
        '. ' +
        labels[1] +
        ' ' +
        endpoint(after[focus]) +
        '.'
      : decision.reason
  if (decision.regression) {
    const gains = pairSummary(result).gained.length
    if (gains) get('#warehouseFinding').textContent += ' ' + gains + ' gained elsewhere.'
  }

  return number
}

export function runPlan(result) {
  const turns = result.route.length - 2
  return (
    turns +
    (turns === 1 ? ' turn · ' : ' turns · ') +
    (result.fleet
      ? 'Frozen settings'
      : result.epochs.length
        ? roundName(result.epochs.length) + ' of training'
        : 'Saved policy challenge') +
    ' · ' +
    (result.after.length === 1 ? '1 paired test' : result.after.length + ' paired tests')
  )
}

function completionText(totals, { prior, next, count }, labels, trainedOn) {
  if (!totals) return ''
  if (!trainedOn && count > 1 && prior === count && next === count)
    return `Both controllers docked on all ${count} starts`
  return totals.replace('Docked ·', labels.join(' vs ') + ' · docked')
}

export function showResult(get, result, decision, labels, { recorded, source, widen }) {
  const { initial, policy, verified } = result
  get('#whRunPlan').textContent = runPlan(result)
  get('#routeLearning').innerHTML = policySummary(result)
  get('#routeGate').innerHTML = deliveryGate(result, labels)
  get('#warehouseIntro').hidden = true
  get('#warehouseScore').hidden = false
  const context =
    source + ' · ' + (result.trainedOn ? 'Same policy · ' : '') + hazardNames(result.hazards)
  get('#warehouseSource').textContent = context
  const fleet = get('#routeFleet'),
    nextStep = get('#pathNext')
  // When evidence is preliminary the next decision is to widen the
  // schedule. A practice challenge is still available beside the replay.
  fleet.classList.toggle('whPrimary', !!(widen && decision.practice))
  nextStep.classList.toggle('whPrimary', !decision.regression && !(widen && decision.practice))
  const stats = pairSummary(result)
  const partialGain =
    verified &&
    stats.valid &&
    stats.full &&
    !result.program &&
    result.trainedOn == null &&
    !decision.regression &&
    stats.gained.length &&
    stats.next < stats.count
  const headline = partialGain
    ? `${labels[1]} docked ${stats.next} of ${stats.count} times`
    : decision.headline === 'New failure · Keep out'
      ? 'New keep-out zone violation'
      : decision.headline
  get('#warehouseResult').textContent = headline
  get('#pathAdvice').textContent = decision.practice
    ? 'This route only ·'
    : result.trainedOn || !verified
      ? 'On this path only ·'
      : decision.promote
        ? 'Recommendation ·'
        : 'Recommendation for this path ·'
  // Retaining a controller after a regression does not establish that
  // the route can be completed. Surface this beside the recommendation.
  if (verified && decision.regression && !result.before.some(docked) && !result.after.some(docked))
    get('#pathAdvice').textContent = 'No deliveries finished. Recheck this route.'
  const verdict = partialGain
    ? `Keep the ${labels[0].toLowerCase()} controller. ${stats.gained.length} more ${stats.gained.length === 1 ? 'delivery' : 'deliveries'}, but ${stats.count - stats.next} still failed. All ${stats.count} must dock.`
    : recorded && decision.practice
      ? 'Promising on 3 pairs. Open the live lab to test more starts'
      : decision.verdict
  get('#pathVerdict').textContent = verdict
  get('#warehouseScore').toggleAttribute('data-loss', !!decision.regression)
  get('#routeDecisive').classList.toggle('whReview', !!decision.regression)
  const conditions = result.hazards
    .map((h) => shortName(h.kind) + ' · ' + magnitude(h))
    .join('  /  ')
  get('#pathBoundary').textContent = conditions
  get('#pathTotals').textContent = completionText(decision.totals, stats, labels, result.trainedOn)
  const test = showFinding(get, result, decision, labels)
  get('#routeDecisive').textContent = 'Inspect delivery ' + test + ' →'
  get('#warehouseFaster').textContent = decision.timing ?? ''
  showSettings(get, result.trainedOn, initial, policy)
  return { source: context, headline, verdict, conditions }
}

function showSettings(get, trainedOn, initial, policy) {
  get('#warehouseContrast').textContent = trainedOn
    ? 'Same settings · ' + settings(policy)
    : 'Cruise ' +
      speed(initial.speed) +
      ' → ' +
      speed(policy.speed) +
      ' · Steering gain ' +
      +initial.gain.toFixed(3) +
      ' → ' +
      +policy.gain.toFixed(3)
}

export function renderPairs(get, { before, after }, labels) {
  get('#warehousePairs').innerHTML =
    `<div><span>Test</span><span>${labels[0]}</span><span>${labels[1]}</span></div>` +
    after
      .map(
        (trial, i) =>
          `<div><span>${String(i + 1).padStart(2, '0')}</span>${[before[i], trial]
            .map(
              (t, j) =>
                `<button aria-pressed="false" aria-label="Test ${i + 1}, ${labels[j]}, ${t.outcome} · ${seconds(t.tick)}">${t.outcome} · ${seconds(t.tick)}</button>`
            )
            .join('')}</div>`
      )
      .join('')
  const buttons = get('#warehousePairs').querySelectorAll('button')
  const picker = get('#scopePair')
  picker.innerHTML = [...buttons]
    .map(
      (button, n) =>
        `<option value="${n}">Test ${Math.floor(n / 2) + 1} · ${labels[n % 2]}</option>`
    )
    .join('')
  picker.onchange = () => buttons[+picker.value].click()
  return { buttons, picker }
}
