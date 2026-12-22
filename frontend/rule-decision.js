import slick from '../reports/policy-lab-slick.json' with { type: 'json' }
// A portable decision on the exact development rule. The published rollout
// uses its own study and release criteria in decision-record.js.
import { insignia, lettering } from './identity.js'
import { compoundInput } from './compound.js'
import { names, seconds } from './evidence.js'
import { exportSupervisor, identify } from './policy-lab-model.js'
import { decideFleet, regression, savedFleet } from './policy-lab-fleet.js'
import { savedMissions } from './policy-lab-missions.js'
import { schedule, scenarios, starts } from './policy-lab-schedule.js'
import early from '../reports/policy-lab-cautious.json' with { type: 'json' }
import gentle from '../reports/policy-lab-rule.json' with { type: 'json' }

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const check = (ok) => {
  if (!ok) throw Error('Decision page does not match the development evidence')
}

function outcome(side) {
  if (side.fall !== null) return 'fell at ' + seconds(side.fall)
  if (side.completed) return 'finished'
  return side.x < 0.45 ? 'short' : 'off course'
}

// Resolve combined disturbances from the original input, never the branch
// with one condition removed. Only known, short labels enter the SVG.
function walkName(original) {
  if (original.scenario !== 'compound') return names[original.scenario]
  const { events, horizon } = compoundInput(original.identity.input)
  check(original.end === (horizon ?? 600))
  const labels = { push: 'Push', slip: 'Slick', delay: 'Lag', sticky: 'Sticky', platform: 'Deck' }
  return events.map(({ kind }) => labels[kind]).join(' + ')
}

// Recompute, including the separate tests that can veto a positive fleet
// score. These checks detect stale summaries. They cannot authenticate a file
// supplied by a third party or substitute for rerunning a custom rule.
async function validate({ evidence, original, decision, source, examples }) {
  const model = await identify(exportSupervisor(evidence.model.gains))
  const saved = savedFleet(model)
  check(source === (saved ? 'recorded' : 'live'))
  const d = decideFleet(evidence, model, original, examples)
  check(same(d, decision) && examples && Object.hasOwn(verdict, d.action))
  if (saved) {
    check(same(saved.results.slice(0, d.n), evidence.results))
    const checks = savedMissions(model)
    if (checks) check(same(checks.evidence, examples))
  }
  if (original !== null) {
    check(original.suite === 'aftermath-current-walk-v1' && Object.hasOwn(names, original.scenario))
    check(original.hz === evidence.hz && [300, 600].includes(original.end))
    for (const side of [original.base, original.candidate]) {
      check(
        /^[a-f0-9]{64}$/.test(side.hash) && Number.isFinite(side.x) && Number.isFinite(side.lateral)
      )
      check(
        side.fall === null ||
          (Number.isInteger(side.fall) && side.fall >= 0 && side.fall <= original.end - 4)
      )
      check(
        side.completed === (side.fall === null && side.x >= 0.45 && Math.abs(side.lateral) < 0.2)
      )
    }
  }
  return d
}

const verdict = {
  hold: 'Keep Current',
  continue: 'Test more starts',
  'no-gain': 'Keep Current · No extra finishes',
  'independent-test': 'Advance to independent testing'
}
const ink = '#172022',
  muted = '#48585c',
  mint = '#00685e',
  amber = '#96540b',
  rust = '#923217'
const id = (n) => String(n).padStart(2, '0')
const points = (v) => (v > 0 ? '+' : '') + v
const text = (x, y, t, size = 16, color = ink, bold = false, end = false) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}"${bold ? ' font-weight="bold"' : ''}${end ? ' text-anchor="end"' : ''}>${t}</text>`
const line = (y) => `<path d="M36 ${y}H814" stroke="#acbbbc"/>`
const name = (model) =>
  model.sha256 === early.evidence.model.sha256
    ? 'Early slowdown'
    : model.sha256 === gentle.evidence.model.sha256
      ? 'Gentler slowdown'
      : model.sha256 === slick.evidence.model.sha256
        ? 'Low tilt gain'
        : 'Custom speed rule'

// Fixed grid includes every mission ID, even on a rule with dozens of
// regressions. Untested positions stay empty during the 4 and 20 stages.
function missionGrid(rows, d) {
  const cols = starts.length
  const pitch = 620 / cols
  const labels = d.byCondition.map(({ scenario, current, rule }, i) => {
    const y = 366 + 35 * i
    return (
      text(36, y, names[scenario], 14, ink, true) +
      text(182, y, current + ' → ' + rule, 14, muted, false, true)
    )
  })
  const marks = schedule.map((_, i) => {
    const x = 194 + Math.floor(i / scenarios.length) * pitch
    const y = 347 + (i % scenarios.length) * 35
    const row = rows[i]
    if (!row) return `<path d="M${x + 10} ${y + 13}h8" stroke="#acbbbc"/>`
    const loss = row.change === 'loss'
    const gain = row.change === 'gain'
    const fall = row.base.fall === null && row.candidate.fall !== null
    const color = loss ? rust : gain ? mint : muted
    const label = fall
      ? 'New fall'
      : loss
        ? 'Lost finish'
        : gain
          ? 'Gained finish'
          : 'Same finish result'
    return `<g data-mission="${id(i + 1)}" data-current="${row.base.hash}" data-rule="${row.candidate.hash}" transform="translate(${x} ${y})">
      <title>${id(i + 1)} · ${names[row.scenario]} at ${seconds(row.at)} · ${label}</title>
      <rect width="28" height="27" fill="${loss ? '#fbe6dc' : gain ? '#d3f0e7' : '#edf2f0'}"${fall ? ' stroke="' + rust + '" stroke-width="2"' : ''}/>
${gain ? '      <path d="M6 4h16" stroke="' + mint + '" stroke-width="3"/>' : ''}${loss ? '      <path d="M6 23h16" stroke="' + rust + '" stroke-width="3"/>' : ''}
      <text x="14" y="18" text-anchor="middle" font-size="13" font-weight="bold" fill="${color}">${id(i + 1)}</text>
    </g>`
  })
  return `${text(36, 291, 'FINISHES    /    CURRENT → RULE', 16, ink, true)}
  ${text(814, 291, d.n / scenarios.length + ' of ' + cols + ' start times per condition', 15, muted, false, true)}
  ${text(36, 323, 'Mission ID', 14, muted, true)}
  <path d="M194 311h21" stroke="${mint}" stroke-width="3"/>${text(222, 323, 'Gain', 14, mint, true)}
  <path d="M302 325h21" stroke="${rust}" stroke-width="3"/>${text(330, 323, 'Loss', 14, rust, true)}
  <rect x="403" y="310" width="15" height="15" stroke="${rust}" stroke-width="2" fill="none"/>${text(429, 323, 'New fall', 14, rust, true)}
  ${text(814, 323, 'Earlier starts → Later starts', 14, muted, false, true)}
  ${labels.join('')}${marks.join('')}
  ${text(36, 503, 'Loss means Current finished and the rule missed. A new fall can also count as a loss.', 15, muted)}`
}

// Pair the first regression with an observed gain where possible. Select
// both plots before scaling so equal distances have equal lengths.
function paths(rows) {
  const first = rows.find(regression) ?? rows.find((r) => r.change === 'gain') ?? rows[0]
  const others = rows.filter((r) => r !== first)
  const gain = (r) => r.change === 'gain'
  const second =
    others.find((r) => r.at === first.at && gain(r)) ??
    others.find(gain) ??
    others.find(regression) ??
    others[0]
  const selected = [first, second]
  const points = selected.flatMap((r) => [...r.base.samples, ...r.candidate.samples])
  const min = Math.min(0, ...points.map((p) => p[0])) - 34
  const max = Math.max(670, ...points.map((p) => p[0])) + 34
  const extent = Math.max(210, ...points.map((p) => Math.abs(p[1]))) + 28
  const k = Math.min(351 / (max - min), 145 / (2 * extent))
  const x = (v) => +((v - (min + max) / 2) * k + 189).toFixed(2)
  const y = (v) => +(112 - v * k).toFixed(2)
  function trace(samples, color, dashed) {
    const [a, b] = samples.at(-1)
    return `<polyline fill="none" stroke="${color}" stroke-width="2.5"${dashed ? ' stroke-dasharray="6 4"' : ''} points="${samples.map(([u, v]) => x(u) + ',' + y(v)).join(' ')}"/>
      <circle cx="${x(a)}" cy="${y(b)}" r="${dashed ? 5 : 3.5}" fill="${dashed ? '#fff' : color}" stroke="${color}" stroke-width="2"/>`
  }
  return selected
    .map((row, i) => {
      const [mark, color] = regression(row)
        ? [row.change === 'loss' ? 'Lost finish' : 'New fall', rust]
        : gain(row)
          ? ['Gained finish', mint]
          : [row.base.completed ? 'Both finished' : 'Both missed', muted]
      return `<g transform="translate(${36 + i * 400} 556)">
      ${text(0, 20, id(rows.indexOf(row) + 1) + ' · ' + names[row.scenario] + ' · ' + seconds(row.at), 15, ink, true)}
      ${text(378, 20, mark, 15, color, true, true)}
      <rect y="32" width="378" height="160" fill="#f3f6f5"/>
      <rect x="${x(450)}" y="${y(200)}" width="${x(max) - x(450)}" height="${y(-200) - y(200)}" fill="#d6e6de" stroke="#879f95"/>
      <path d="M10 112h358" stroke="#b3bfbe"/>
      ${trace(row.base.samples, mint, true)}${trace(row.candidate.samples, amber, false)}
      ${text(0, 216, 'Current ' + outcome(row.base) + ' · Rule ' + outcome(row.candidate), 14)}
    </g>`
    })
    .join('')
}

function nextStep(d, rows) {
  if (d.action === 'continue')
    return (
      'Test the next ' +
      (d.n === 4 ? 16 : 60) +
      ' missions with the same gains. Check for lost finishes and new falls.'
    )
  if (d.action === 'independent-test')
    return 'Freeze this rule. Repeat the comparison on unseen start times before considering release.'
  if (d.action === 'no-gain')
    return 'No extra finishes. Inspect a missed goal and try changing one gain on that walk.'
  if (d.personalLoss)
    return 'Repeat your original walk with one gain changed. Preserve the same disturbances.'
  if (d.exampleLoss)
    return 'Inspect the failed example. Repeat it with one gain changed and check all five again.'
  const worst = d.byCondition.reduce((a, b) => (a.regressions >= b.regressions ? a : b))
  const index = rows.findIndex((r) => r.scenario === worst.scenario && regression(r))
  return (
    names[worst.scenario] +
    ' · ' +
    worst.regressions +
    ' flagged. Inspect mission ' +
    id(index + 1) +
    ' before changing one gain.'
  )
}

export async function ruleDecision(report) {
  const { evidence, examples, original, source } = report
  const d = await validate(report)
  const { results, model } = evidence
  const title = verdict[d.action]
  const identity = name(model)
  const score = (x, key, value, color) =>
    text(x, 181, key, 15, muted, true) + text(x, 216, value, 28, color, true)
  const interval = d.interval
    ? `Completion change ${points((100 * (d.rule - d.current)) / d.n)} percentage points · Paired 95% interval ${points(d.interval.lowPp)} to ${points(d.interval.highPp)} points`
    : 'Interim result. The remaining starts are untested and excluded from the counts.'
  const walk = original
    ? walkName(original) +
      ' · Current ' +
      outcome(original.base) +
      ' · Rule ' +
      outcome(original.candidate)
    : 'No personal walk in this comparison'
  // Uploaded rules can carry more precision than the interactive sliders.
  const [bias, tilt, gyro] = model.gains.map((v) =>
    String(v).length > 8 ? '≈' + Number(v.toPrecision(4)) : String(v)
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" width="178mm" height="238mm" viewBox="0 0 850 1137" role="img" aria-labelledby="title description" font-family="DejaVu Sans,sans-serif">
  <title id="title">${identity} · ${title} · Aftermath</title>
  <desc id="description">Development fleet. ${d.n} matched missions. Current finished ${d.current}, the rule finished ${d.rule}. Lost finishes ${d.losses.join(', ') || 'none'}. New falls ${d.falls.join(', ') || 'none'}.</desc>
  <rect width="850" height="1137" fill="#fff"/>
  <rect width="850" height="65" fill="${ink}"/>
  <g transform="translate(36 16) scale(.8)" fill="#fff">${insignia}${lettering}</g>
  ${text(814, 39, 'DEVELOPMENT FLEET    /    SPEED RULE    /    SIMULATION', 15, '#fff', true, true)}
  ${text(36, 111, title, 32, ink, true)}
  ${text(36, 140, identity + ' · ' + (source === 'recorded' ? 'Recorded pairs' : 'Live pairs') + ' · ' + d.n + ' of 80 missions · Both controllers repeated from reset', 16, muted)}
  ${score(36, 'Current finishes', d.current + ' of ' + d.n, mint)}
  ${score(244, 'Rule finishes', d.rule + ' of ' + d.n, amber)}
  ${score(452, 'Gained', d.gains.length, mint)}
  ${score(579, 'Lost', d.losses.length, d.losses.length ? rust : ink)}
  ${score(690, 'New falls', d.falls.length, d.falls.length ? rust : ink)}
  ${text(36, 245, interval, 15, muted)}
  ${line(261)}
  ${missionGrid(results, d)}
  ${line(519)}
  ${text(36, 545, 'PAIRED PATHS    /    TOP VIEW', 16, ink, true)}
  <path d="M546 540h36" stroke="${mint}" stroke-width="3" stroke-dasharray="6 4"/>${text(592, 545, 'Current', 15, mint, true)}
  <path d="M693 540h36" stroke="${amber}" stroke-width="3"/>${text(739, 545, 'Rule', 15, amber, true)}
  ${paths(results)}
  ${text(36, 802, 'Finish in the shaded zone at 6 s · At least 45 cm forward, under 20 cm off center and no fall.', 15, muted)}
  ${line(818)}
  ${text(36, 845, 'SEPARATE CHECKS    /    EXCLUDED FROM FLEET TOTALS', 16, ink, true)}
  ${text(36, 873, 'Your walk', 15, muted, true)}${text(182, 873, walk, walk.length > 70 ? 13 : 15, d.personalLoss ? rust : ink)}
  ${text(36, 899, 'Five examples', 15, muted, true)}${text(182, 899, 'Current ' + examples.outcome.base + '/5 · Rule ' + examples.outcome.candidate + '/5' + (d.exampleLoss ? ' · Regression' : ''), 15, d.exampleLoss ? rust : ink)}
  ${line(916)}
  ${text(36, 945, 'NEXT TEST', 16, ink, true)}
  ${text(36, 972, nextStep(d, results), 16)}
  ${text(36, 998, 'A single lost finish or new fall blocks advancement. The published release study stays separate.', 15, muted)}
  ${line(1015)}
  <g><title>IMU v1 · Exact gains ${model.gains.join(' / ')}</title>
  ${text(36, 1044, 'IMU v1 · Bias ' + bias + ' · Tilt ' + tilt + ' · Gyro ' + gyro + ' · Frozen VelStand', 15, ink, true)}</g>
  ${text(36, 1071, 'Model SHA-256 · ' + model.sha256, 13, muted)}
  ${line(1102)}
  ${text(36, 1124, 'AFTERMATH    /    MICRODUCK    /    DEVELOPMENT ONLY', 13, muted, true)}
  ${text(814, 1124, '01 / 01', 13, muted, true, true)}
</svg>`
}
