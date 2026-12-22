import { releaseDecision } from './release-decision.js'
import { missionData, studyData } from './study-data.js'
import { names, seconds } from './evidence.js'
import { studies, trial } from './studies.js'
import { HZ } from './contract.js'
import { centimetres } from './paired.js'

// Build the close-up from paired outcomes. An identical aggregate can hide
// a lost task when another task improves. No simulation or interpolation.
export function changedFinishes(report) {
  const { moderate } = report.studies
  const slice = moderate.slices.find((s) => s.scenario === 'combined' && s.base.completed === s.candidate.completed && s.losses)
  if (!slice) return null
  const pairs = studyData('moderate').find((p) => p.policy === 'candidate').pairs
    .filter((p) => p.run.scenario === slice.scenario)
  const lost = pairs.findIndex((p) => p.outcome === 'loss')
  const replay = moderate.replays.find((r) => r.scenario === slice.scenario && r.at === pairs[lost]?.run.at)
  if (!replay || slice.n !== pairs.length) throw Error('Missing paired finish evidence')
  return { slice, pairs, lost, replay }
}

function finishStrip({ slice, pairs }) {
  const { forceN, friction, lagTicks } = studies.moderate.conditions[slice.scenario]
  const row = (key, label) => {
    const marks = pairs.map((p) =>
      `<i class="${p[key].success ? 'made' : 'missed'}">${p[key].success ? '' : '×'}</i>`).join('')
    return `<div><b>${label}</b><span>${marks}</span><b>${slice[key === 'base' ? 'base' : 'candidate'].completed}/${slice.n}</b></div>`
  }
  return `<figure id="pairedFinishes" style="--pairs:${pairs.length}">
    <figcaption>${names[slice.scenario]} disturbances · ${pairs.length} start times</figcaption>
    <p>With a ${forceN} N push, friction ${friction.toFixed(2)} and ${lagTicks * 1000 / HZ} ms of sensor lag, both controllers finished ${slice.base.completed} of ${slice.n} walks.</p>
    <h3>Same score. Different misses.</h3>
    <div id="finishMarks" aria-hidden="true">${row('base', 'Current')}${row('run', 'Update')}</div>
    <label for="finishTime">Disturbance time <span>× Missed goal</span></label>
    <div id="finishScale"><div><input id="finishTime" type="range" min="0" max="${pairs.length - 1}" step="1"></div></div>
    <output for="finishTime" aria-live="off"></output>
    <button id="inspectLoss"></button>
  </figure>`
}

function interval({ lowPp, highPp, n }) {
  const pp = (v) => String(+v.toFixed(2)).replace('-', '−')
  return `${pp(lowPp)} to ${pp(highPp)} percentage points across ${n} disturbed pairs`
}

export function decisionSheet(dialog, launch, back, download) {
  const report = releaseDecision()
  const { moderate: m, followup: f } = report.studies
  const detail = changedFinishes(report)
  const section = document.createElement('section')
  section.id = 'decisionSheet'
  const counts = (study) => {
    const data = missionData(study)
    const current = data.find(d=>d.policy==='base')
    const update = data.find(d=>d.policy==='candidate')
    return { base: current.completed, next: update.completed, n: current.n }
  }
  const totals = counts('moderate')
  const line = ({base,next,n}) => `${base} → ${next} of ${n}`
  section.innerHTML = `
    <button id="backStudies">← Policy studies</button>
    <small>Release decision / Simulated walking</small>
    <h2 tabindex="-1">${report.decision === 'Hold' ? 'Keep the current controller' : 'Review the update'}</h2>
    <p>Current (VelStand) finished ${totals.base} of ${totals.n} walks. Update added learned speed control and finished ${totals.next}.
      Update gained ${m.wins} walks and lost <strong>${m.losses} that Current finished.</strong> Losing even one blocks release.</p>
    ${detail ? finishStrip(detail) : ''}
    <h3>Why hold the update?</h3>
    <p>Completion dropped for the side push and sensor lag. A follow-up on new timings also favored Current.</p>
    <dl id="studyCounts"><div><dt>Moderate</dt><dd>${line(totals)}</dd></div>
      <div><dt>Follow-up</dt><dd>${line(counts('followup'))}</dd></div></dl>
    <p class="note">Completed walks · Current → Update. Each study has its own test conditions.</p>
    <details><summary>Release criteria and uncertainty</summary>
      <ul>${report.gates.map((g) => `<li><b class="${g.passed ? 'met' : 'failed'}">${g.passed ? 'Pass' : 'Fail'}</b> ${g.id === 'preserved' ? 'Keep every Current finish' : g.label}</li>`).join('')}</ul>
      <p>All criteria apply to the original moderate study. Both passed the separate clean check. The archived JSON includes that check in its totals. The follow-up tested three disturbances at different timings.</p>
      <p>Paired 95% bootstrap intervals for the change in completion reflect timing variation. Moderate was ${interval(m.interval)}. Follow-up was ${interval(f.interval)}.</p>
      <p>Follow-up repeats matched on ${f.controls.matched} of ${f.controls.total} runs. The original study did not retain individual repeat hashes. These are simulated outcomes.</p>
    </details>
    <h3>Next investment</h3>
    <p>First check whether slowing down recovers balance at the cost of forward progress. Keep all ${m.losses} moderate and ${f.losses} follow-up losses as regression tests.</p>
    <button id="exportDecision">Download decision · JSON ↓</button>`
  const $ = (selector) => section.querySelector(selector)
  if (detail) {
    const { lost, pairs, replay } = detail
    const slider = $('#finishTime')
    const marks = [...section.querySelectorAll('#finishMarks span')]
    function inspect(index) {
      const { base, run } = pairs[index]
      const time = seconds(run.at)
      const offsets = [base, run].map((p) => centimetres(Math.abs(p.y)) + ' cm')
      const outcome = (p) => p.success ? 'finished' : 'missed'
      const reading = time + ' · Current ' + outcome(base) + ' · Update ' + outcome(run)
      slider.value = String(index)
      slider.setAttribute('aria-valuetext', reading + '. Off center ' + offsets.join(' and '))
      const comparison = base.success === run.success
        ? (base.success ? 'Both finished.' : 'Both missed.')
        : (base.success ? 'Only Current finished.' : 'Only Update finished.')
      $('#pairedFinishes output').textContent = time + ' · ' + comparison +
        ' Current vs Update at 6 s · ' + offsets.join(' vs ') + ' off center. Limit 20 cm.'
      for (const strip of marks)
        for (const [i, mark] of [...strip.children].entries()) mark.toggleAttribute('data-selected', index === i)
    }
    slider.oninput = () => inspect(+slider.value)
    inspect(lost)
    $('#inspectLoss').textContent = 'Replay the loss at ' + seconds(replay.at) + ' →'
    $('#inspectLoss').onclick = () => {
      dialog.close()
      launch(replay.scenario, trial(replay.index).cell.partner)
    }
  }
  $('#backStudies').onclick = back
  $('#exportDecision').onclick = () => download(report)
  dialog.querySelector('article').replaceChildren(section)
  dialog.scrollTop = 0
  $('h2').focus({ preventScroll: true })
}
