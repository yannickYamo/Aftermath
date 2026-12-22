import followup from '../reports/followup.json' with { type: 'json' }
import { followupLosses } from './studies.js'
import pilot from '../reports/balance.json' with { type: 'json' }
import { motionMetrics } from './motion-metrics.js'
import { seconds } from './evidence.js'

// A descriptive example selected after the pilot. Keep it out of policy scores.
const returns = pilot.trials
  .filter((r) => r.motion.stableTick !== null)
  .sort((a, b) => a.motion.stabilizationS - b.motion.stabilizationS)
const example = returns[Math.floor((returns.length - 1) / 2)]
export const balance = {
  key: 'balance',
  scenario: 'push',
  label: 'Balance pilot · ' + pilot.forceN + ' N',
  cleanKey: 'balance-clean',
  options: { at: example.at, forceN: pilot.forceN }
}

export function checkBalance({ original, control, alternative, first }) {
  const m = motionMetrics(original)
  if (
    original.traceHash !== example.originalHash ||
    m.stableTick !== example.motion.stableTick ||
    m.lossTick !== example.motion.lossTick ||
    m.falls !== 0 ||
    ((control || alternative || first != null) &&
      (control?.traceHash !== example.nullHash ||
        alternative?.traceHash !== example.cleanHash ||
        first !== example.first))
  )
    throw Error('This replay differs from the balance pilot.')
}

export function balanceStory(host, original, seekSignal) {
  const motion = motionMetrics(original)
  const { summary } = pilot
  const section = document.createElement('section')
  section.className = 'pilot'
  const description = document.createElement('p')
  const atReturn = original.rows[motion.stableTick].qpos[0] - original.rows[0].qpos[0]
  description.textContent = `Microduck regained stable progress ${motion.stabilizationS.toFixed(2)} s after the lean began. It reached ${(atReturn * 100).toFixed(1)} cm, then moved back to ${(motion.forwardM * 100).toFixed(1)} cm by the finish. The goal was 45 cm.`
  const recovered = motion.fallRecoveryTick !== null
  if (recovered)
    description.textContent = `Microduck crossed the fall threshold. It regained stable progress ${motion.fallRecoveryS.toFixed(2)} s later and finished ${(motion.forwardM * 100).toFixed(1)} cm forward. The fall still counts.`
  section.append(description)
  for (const [tick, label, key] of [
    [motion.lossTick, 'Sustained lean', 'tilt'],
    ...(recovered ? [[motion.fallTick, 'Fall threshold', 'tilt']] : []),
    [motion.stableTick, 'Stable progress', 'tilt'],
    [original.rows.at(-1).tick, 'Forward at finish', 'travel']
  ]) {
    const button = document.createElement('button')
    button.dataset.tick = tick
    button.textContent = seconds(tick) + ' · ' + label
    button.onclick = () => seekSignal(key, tick)
    section.append(button)
  }
  const note = document.createElement('p')
  note.className = 'note'
  note.textContent = `Exploratory pilot · ${summary.n} push timings. ${summary.balanceLoss} walks lost balance, ${summary.stabilized} regained stable progress, and ${summary.completed} finished on course. This example had the middle return time. See Motion & timing for the rule.`
  if (recovered) {
    const base = followup.summary.overall[0]
    note.textContent = `Current crossed the fall threshold in ${base.falls} of ${base.n} disturbed walks. Only this one returned to stable progress. A threshold crossing measures tilt. It cannot establish a get-up from the ground.`
  }
  section.append(note)
  host.querySelector('.moments, #test').after(section)
  return motion.stableTick
}

// The only baseline walk in the follow-up with confirmed progress after a
// threshold fall. Selected retrospectively, with the original score preserved.
export const returnCase = followup.rows.find((r) => r.role === 'base' && r.afterFall !== null)
export const recovery = {
  key: 'recovery',
  scenario: returnCase.scenario,
  label: 'After a fall · ' + followup.plan.settings.forceN + ' N',
  cleanKey: 'recovery-clean',
  options: { at: returnCase.at, ...followup.plan.settings }
}
export function checkRecovery({ original, control, alternative, first }) {
  const m = motionMetrics(original)
  if (
    original.traceHash !== returnCase.original ||
    m.fallTick !== returnCase.fall ||
    m.fallRecoveryTick !== returnCase.afterFall ||
    m.forwardM !== returnCase.x ||
    ((control || alternative || first != null) &&
      (control?.traceHash !== returnCase.control ||
        alternative?.traceHash !== returnCase.clean ||
        first !== returnCase.first))
  )
    throw Error('This replay differs from the frozen recovery study.')
}

export function recoveryFindings() {
  const [base, rule, candidate] = followup.summary.overall
  const firstFall = followupLosses
    .filter((r) => r.scenario === 'delay' && r.candidate.fallAt !== null)
    .sort((a, b) => a.at - b.at)[0]
  return `<h3>What happened on new timings?</h3>
    <p>At 20 more timings with a 5 N push, 0.30 friction or 60 ms lag, Current completed ${base.completed}/${base.n}, Rule ${rule.completed}/${rule.n} and Update ${candidate.completed}/${candidate.n}. Update lost ${candidate.losses} walks that Current finished.</p>
    <button id="followupFall" data-cell="${firstFall.index + 1}">See Update fall with 60 ms lag →</button>
    <button data-level="recovery" class="returnLink">See stable steps after a fall →</button>`
}
