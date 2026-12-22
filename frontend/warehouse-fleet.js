// Deliberately no walk-study imports. This view lives only as long as the
// current route report and reads the very same pairs as Mission control.
import { speed, endpoint } from './warehouse-format.js'
import { shortName, magnitude } from './warehouse-editor.js'
import { pairSummary, docked } from './warehouse-pairs.js'
import { routePlot, highlight, testStrip } from './warehouse-fleet-plot.js'

export function fleetNavigation(get, editing) {
  const reference = get('#routeReference')
  const destination = get(editing ? '.whRunLine' : '#routeLinks')
  if (reference.parentNode !== destination) destination.append(reference)
  get('#routeOverview').hidden = editing
}

function scope(report, stats) {
  if (!stats.valid)
    return 'Pair or repeat check incomplete. Inspect individual runs before comparing.'
  if (report.trainedOn != null)
    return 'Same controller, different hazards. This test cannot change the controller.'
  if (!report.verified) return 'Inspect the trials individually. No verified comparison.'
  return 'Switch only with 20 verified pairs, 20 docks, extra finishes and no new falls, exits or zone crossings.'
}

function breakdown(stats, labels) {
  const { gained, lost, gaps, neither, unsafe } = stats
  const flags = unsafe.length
    ? ' · ! ' + unsafe.length + ' new safety ' + (unsafe.length === 1 ? 'failure' : 'failures')
    : ''
  return `<b>${gained.length} ${labels[1]} only</b> · <b>${lost.length} ${labels[0]} only</b> · ${gaps.length} both docked · ${neither} both failed${flags}`
}

function failures(after, label) {
  const groups = new Map()
  after.forEach((trial, index) => {
    if (docked(trial)) return
    if (!groups.has(trial.outcome)) groups.set(trial.outcome, [])
    groups.get(trial.outcome).push(index)
  })
  if (!groups.size) return ''
  const names = {
    Fell: 'Falls',
    'Keep out': 'Zone entries',
    'Off map': 'Exits',
    Timeout: 'Timeouts'
  }
  return `<div class="rf-misses"><strong>${label} misses</strong>
  ${Array.from(groups, ([kind, ids]) => `<button type="button" data-misses="${ids.join(',')}">${names[kind]} · ${ids.length} ↗</button>`).join('')}
  <span>Select a miss to see its paths. Use Inspect below to replay.</span></div>`
}

function layout(report, labels, stats, comparable) {
  const { before, after, route } = report
  return `<div class="rf-top"><strong>Factory route / Fleet results</strong><button id="rfBack" type="button">← Back to route</button></div>
 <div class="rf-brief">
  <div><small id="rfSource"></small>
   <h2 id="rfTitle"></h2><p id="rfAdvice"></p></div>
  <button type="button" id="rfWiden" hidden></button>
 </div>
 ${comparable ? `<strong class="rf-rates">Docked · ${labels[0]} ${stats.prior}/${stats.count} (${Math.round((100 * stats.prior) / stats.count)}%) → ${labels[1]} ${stats.next}/${stats.count} (${Math.round((100 * stats.next) / stats.count)}%)</strong>` : ''}
 <details class="rf-checks"><summary>How we checked this result</summary>
 <div class="rf-notes">${scope(report, stats)} <span>${stats.matched}/${stats.count} starts matched · ${stats.repeats}/${2 * stats.count} repeats matched</span>
 Repeats check whether the same run produces the same result. They do not count as extra deliveries.</div></details>
 ${failures(after, labels[1])}
 <div class="rf-summary">${comparable ? breakdown(stats, labels) : 'Observed runs only'} <span id="rfTiming"></span></div>
 <div class="rf-strip" role="group" aria-label="Select a paired test">
 ${testStrip(report, labels, stats.unsafe, comparable)}</div>
 <div class="rf-selection"><strong id="rfReading" role="status"></strong>
 <span>Dashed plan · Select a test to highlight both paths</span></div>
 <div class="rf-maps">${routePlot(route, before, 0, labels[0])}${routePlot(route, after, 1, labels[1])}</div>
 <div class="rf-foot"><span id="rfConditions"></span>
 <button type="button" id="rfSave" hidden>Save trials · JSON ↓</button></div>`
}

// The experimental variable is different for a challenge. A shared
// controller with two hazard programs must never look like two policies.
function comparisonLabels(report) {
  if (report.trainedOn != null)
    return [report.trainedHazards ?? [], report.hazards].map(
      (list) =>
        list.map((h) => shortName(h.kind) + ' · ' + magnitude(h)).join(' / ') || 'Clear floor'
    )
  return [report.initial, report.policy].map(
    (policy) =>
      'Cruise ' + speed(policy.speed) + ' · Steering gain ' + +policy.gain.toFixed(3) + ' /s'
  )
}

function bindSelection(dialog, report, { labels, selected, inspect }) {
  const buttons = dialog.querySelectorAll('[data-test]')
  const plots = dialog.querySelectorAll('.rf-plot')
  comparisonLabels(report).forEach(
    (label, i) => (plots[i].querySelector('.rf-config').textContent = label)
  )
  let current
  function choose(i) {
    current = i
    buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(j === i)))
    const trials = [report.before[i], report.after[i]]
    dialog.querySelector('#rfReading').textContent =
      'Test ' +
      String(i + 1).padStart(2, '0') +
      ' · Seed ' +
      trials[0].seed +
      ' · ' +
      labels[0] +
      ' ' +
      endpoint(trials[0]) +
      ' · ' +
      labels[1] +
      ' ' +
      endpoint(trials[1])
    plots.forEach((plot, side) => {
      highlight(plot, i, labels[side], trials[side])
      plot.querySelector('button').onclick = () => {
        dialog.close('inspect')
        inspect(i * 2 + side)
      }
    })
  }
  buttons.forEach((button, i) => (button.onclick = () => choose(i)))
  for (const filter of dialog.querySelectorAll('[data-misses]')) {
    const ids = filter.dataset.misses.split(',').map(Number)
    filter.onclick = () => {
      const i = ids[(ids.indexOf(current) + 1) % ids.length]
      choose(i)
      const selection = dialog.querySelector('.rf-selection')
      selection.scrollIntoView?.({ block: 'center' })
    }
  }
  choose(Math.floor(selected / 2))
}

function bindActions(dialog, { widen, download }) {
  dialog.querySelector('#rfBack').onclick = () => dialog.close()
  if (widen) {
    const test = dialog.querySelector('#rfWiden')
    test.hidden = false
    test.textContent = widen.textContent.trim()
    test.onclick = () => {
      dialog.close('widen')
      widen.click()
    }
  }
  if (download) {
    const save = dialog.querySelector('#rfSave')
    save.hidden = false
    save.onclick = () => download.click()
  }
}

export function showFleet(opener, report, options) {
  const doc = opener.ownerDocument
  if (doc.getElementById('routeFleetDialog')) return
  const stats = pairSummary(report)
  const comparable = stats.valid && report.verified && !report.program
  const { labels, source, headline, verdict, decision, conditions } = options
  const dialog = doc.createElement('dialog')
  dialog.id = 'routeFleetDialog'
  dialog.setAttribute('aria-labelledby', 'rfTitle')
  dialog.innerHTML = layout(report, labels, stats, comparable)
  const get = (s) => dialog.querySelector(s)
  const included = report.fleet?.previousPairs
  get('#rfSource').textContent =
    source +
    ' · ' +
    stats.count +
    ' paired tests' +
    (included ? ' · Includes the first ' + included : '')
  get('#rfConditions').textContent = [
    report.trainedOn != null ? 'Fixed controller' : conditions,
    'Paired simulations on this route only · Same tracker noise per pair'
  ]
    .filter(Boolean)
    .join(' · ')
  get('#rfTitle').textContent = stats.valid ? headline : 'Comparison withheld'
  get('#rfAdvice').textContent = stats.valid ? verdict : 'No decision'
  get('#rfTiming').textContent = comparable ? (decision.timing ?? '') : ''
  bindSelection(dialog, report, options)
  bindActions(dialog, options)
  // Escape returns to the same view and cursor. Inspect and widen already
  // have their own focus destinations and must not lose them on close.
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove()
      if (!dialog.returnValue) opener.focus({ preventScroll: true })
    },
    { once: true }
  )
  doc.body.append(dialog)
  dialog.showModal()
  get('#rfBack').focus()
}
