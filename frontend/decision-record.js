// A printable record of the fixed study. A rehearsal can stop after a small
// cohort, so show its status separately and never extrapolate its score.
import { startFleet, rehearse, orders } from './fleet.js'
import { releaseDecision } from './release-decision.js'
import { insignia, lettering } from './identity.js'
import { names, seconds } from './evidence.js'
import { lateralLimit } from './paired.js'
import { studies } from './studies.js'

const id = (n) => String(n).padStart(2, '0')
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const points = (v) => (v > 0 ? '+' : '') + Number(v.toFixed(2))

// Rebuild the stage from the pinned mission order and the actions taken.
// Do not let a stale summary, a different order or partial live batch print.
function checked({ fleet, history }) {
  let reference = startFleet(fleet.study, fleet.order)
  if (!equal(fleet, reference.fleet) || !equal(history[0], reference.history[0]))
    throw Error('Decision record does not match the study')
  for (const stage of history.slice(1)) {
    const previous = reference.history.at(-1)
    reference = rehearse(reference, stage.action)
    const expected = reference.history.at(-1)
    if (stage.action === 'advance' && stage.source === 'verified') {
      expected.source = 'verified'
      expected.verifiedAdded = expected.missionNumbers.slice(previous.active)
    }
    if (
      !equal(stage, expected) ||
      (previous.active && stage.action === 'advance' && previous.source !== stage.source)
    )
      throw Error('Decision record does not match the rehearsal')
  }
  return reference
}

function rehearsal(history) {
  const stage = history.at(-1)
  if (stage.action === 'shadow') return 'Full saved study. No staged test started.'
  const stopped = stage.action === 'withdraw'
  const cohort = stopped ? history.at(-2) : stage
  const result = stopped ? 'Stopped manually' : stage.rollback ? 'Rolled back' : 'Test in progress'
  const source = cohort.source === 'verified' ? 'Verified reruns' : 'Saved walks'
  const flags =
    cohort.alerts.length === 1
      ? 'Mission ' + id(cohort.alerts[0]) + ' flagged'
      : cohort.alerts.length + ' flagged'
  return `${result} · ${cohort.n} of ${history[0].n} tested · ${flags} · ${source}`
}

// Keep the position columns aligned. If a miss rounds to the lane boundary,
// give the margin in the outcome column using the unrounded simulation result.
const cm = (metres) => (metres * 100).toFixed(1)
function reason({ run, extraFall }) {
  if (extraFall) return 'Fell at ' + seconds(run.fallAt)
  const offset = Math.abs(run.y)
  if (run.x < 0.45) return offset >= lateralLimit ? 'Short and wide' : 'Short'
  if (cm(offset) === cm(lateralLimit)) {
    const mm = (offset - lateralLimit) * 1000
    if (mm === 0) return 'At lane limit'
    return (mm < 0.005 ? '&lt;0.01' : mm.toFixed(2)) + ' mm outside'
  }
  return 'Off course'
}

const ink = '#172022',
  muted = '#48585c',
  mint = '#00685e',
  amber = '#96540b',
  rust = '#923217'
const text = (x, y, value, size = 16, fill = ink, bold = false, anchor = 'start') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="bold"' : ''}>${value}</text>`
const line = (y) => `<path d="M36 ${y}H814" stroke="#acbbbc"/>`

// Include every lost finish and every new fall. A single mission with both
// flags gets one row. Keep the unrounded trace identifiers with that row.
function alertTable(alerts, top) {
  const pitch = (904 - top) / alerts.length
  const size = pitch < 24 ? 14 : 16
  if (pitch < 18) throw Error('Too many alerts for one decision page')
  const cells = (y, cols, header = false, lost = false) =>
    cols
      .map((value, i) =>
        text(
          [40, 86, 268, 383, 493, 604, 626][i],
          y,
          value,
          header ? 13 : size,
          header ? muted : [ink, ink, muted, mint, amber, amber, rust][i],
          header || i === 0 || (i === 6 && lost),
          i >= 2 && i <= 5 ? 'end' : 'start'
        )
      )
      .join('')
  return `${cells(top - 10, ['ID', 'Condition', 'Start', 'Current', 'Update', 'Forward', 'Update outcome'], true)}
  ${line(top)}
  ${alerts
    .map((m, i) => {
      const { base, run, number } = m
      const y = top + i * pitch
      const offset = (trial) => cm(Math.abs(trial.y))
      return `<g data-mission="${id(number)}" data-current="${base.traceHash}" data-update="${run.traceHash}">
      ${i % 2 === 0 ? `<rect x="36" y="${y + 1}" width="778" height="${pitch - 1}" fill="#edf2f0"/>` : ''}${cells(y + pitch / 2 + size * 0.35, [id(number), names[run.scenario], seconds(run.at), offset(base), offset(run), cm(run.x), reason(m) + (m.outcome === 'loss' ? ' *' : '')], false, m.outcome === 'loss')}
    </g>`
    })
    .join('')}`
}

export function decisionRecord(state) {
  const { fleet, history } = checked(state)
  const full = history[0]
  const moderate = fleet.study === 'moderate'
  const report = releaseDecision()
  const { interval } = report.studies[fleet.study]
  const alerts = fleet.missions.filter((m) => m.alert)
  const title = fleet.release === 'Hold' ? 'Keep the current controller' : 'Review the update'
  const study = studies[fleet.study].label
  const score = (x, label, value, color) =>
    text(x, 183, label, 15, muted, true) + text(x, 218, value, 29, color, true)
  const net = full.candidate - full.base
  const total = full.n
  const top = moderate ? 540 : 444
  return `<svg xmlns="http://www.w3.org/2000/svg" width="178mm" height="238mm" viewBox="0 0 850 1137" role="img" aria-labelledby="title description" font-family="DejaVu Sans,sans-serif">
  <title id="title">${title} · ${study} simulation · Aftermath</title>
  <desc id="description">Release decision and all flagged missions. Current finished ${full.base} of ${total}. Update finished ${full.candidate} of ${total}. ${full.losses} walks were lost.</desc>
  <rect width="850" height="1137" fill="#fff"/>
  <rect width="850" height="65" fill="${ink}"/>
  <g transform="translate(36 16) scale(.8)" fill="#fff">${insignia}${lettering}</g>
  ${text(814, 39, 'RELEASE DECISION    /    ' + study.toUpperCase() + '    /    SIMULATION', 15, '#fff', true, 'end')}
  ${text(36, 111, title, 34, ink, true)}
  ${text(814, 108, fleet.release.toUpperCase(), 22, rust, true, 'end')}
  ${text(36, 140, moderate ? 'Update gained ' + full.gains + ' walks but lost ' + full.losses + ' that Current finished. One loss blocks release.' : 'Separate stress test. The moderate study determines the release decision.', 17)}
  ${score(36, 'Current finishes', full.base + ' of ' + total, mint)}
  ${score(260, 'Update finishes', full.candidate + ' of ' + total, amber)}
  ${score(483, 'Net change', points(net), ink)}
  ${score(655, 'New falls', full.newFalls, ink)}
  ${text(36, 247, full.gains + ' gains · ' + full.losses + ' losses · Completion change ' + points(interval.deltaPp) + ' points (paired 95% interval ' + points(interval.lowPp) + ' to ' + points(interval.highPp) + ')', 15, muted)}
  ${line(264)}
  ${text(36, 292, 'FULL STUDY    /    ' + total + ' MATCHED MISSIONS', 17, ink, true)}
  ${text(36, 318, 'Current requests 20 cm/s. Update adds a learned speed rule. Both use VelStand.', 16)}
  ${text(36, 342, 'Finish at 6 s with at least 45 cm forward, under 20 cm off center and no fall.', 16)}
  ${
    moderate
      ? `<g>${full.groups
          .map((group, i) => {
            const x = 36 + i * 198
            return (
              text(x, 377, names[group.scenario], 15, muted, true) +
              text(x, 403, group.base + ' → ' + group.candidate + ' of ' + group.n, 18, ink, true)
            )
          })
          .join(
            ''
          )}${text(36, 430, 'Finishes by condition · Current → Update · Clean reference excluded.', 15, muted)}</g>`
      : ''
  }
  ${text(36, top - 68, alerts.length + ' FLAGGED MISSIONS', 17, ink, true)}
  ${text(814, top - 68, '* Lost finish', 15, rust, true, 'end')}
  ${text(36, top - 40, 'Current and Update show cm off center. Forward shows Update travel in cm.', 15, muted)}
  ${alertTable(alerts, top)}
  ${text(36, 925, 'Start is the condition onset. Positions include motion after a fall. Scores use unrounded values.', 14, muted)}
  ${line(942)}
  ${text(36, 972, 'YOUR REHEARSAL    /    ' + orders[fleet.order].toUpperCase(), 16, ink, true)}
  ${text(36, 1000, rehearsal(history), 17)}
  ${text(36, 1039, 'Rollback rule', 17, ink, true)}
  ${text(36, 1064, 'Stop on any lost finish or new fall. Return every mission to Current.', 16)}
  ${text(36, 1087, 'Replay flagged missions before testing another update on fresh timings.', 16)}
  ${line(1102)}
  ${text(36, 1124, 'AFTERMATH    /    MICRODUCK    /    SIMULATED WALKS ONLY', 13, muted, true)}
  ${text(814, 1124, '01 / 01', 13, muted, true, 'end')}
</svg>`
}
