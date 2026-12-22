import { AT, HZ } from './contract.js'
import { defaults, designStudy, designWalk } from './design-space-model.js'

const amount = (v) => String(+v.toFixed(2))
const time = (tick) => (tick / HZ).toFixed(2) + ' s'
const targets = (point) => 'μ ' + point.grip.toFixed(2) + ' · ' + point.lagMs + ' ms'
const credits = (v) => amount(v) + (amount(v) === '1' ? ' credit' : ' credits')

function decision({ guarded, unrestricted, points, pick, assumptions }) {
  const choice = points[pick]
  const cheap = points[unrestricted]
  const diff = points[guarded].totalPerWalk - cheap.totalPerWalk
  const tradeoff =
    diff === 0
      ? 'at the same cost'
      : 'for ' + credits(diff) + (assumptions.excludeFalls ? ' less' : ' more') + ' per walk'
  const reading =
    guarded === unrestricted
      ? 'The cheapest design already had zero observed falls. The fall rule leaves the pick unchanged.'
      : assumptions.excludeFalls
        ? 'Allow falls and the pick changes to ' +
          targets(cheap) +
          ' ' +
          tradeoff +
          ', with ' +
          cheap.falls +
          ' falls in ten tests.'
        : 'Exclude falls and the pick changes to ' +
          targets(points[guarded]) +
          ' ' +
          tradeoff +
          ', with zero falls in ten tests.'
  return `<small>Lowest estimated cost · ${credits(choice.totalPerWalk)} per walk</small>
    <strong>Grip ${choice.grip.toFixed(2)} · ${choice.lagMs} ms lag</strong>
    <span>${choice.completionPct}% weighted completion · ${choice.falls} falls in ten tests</span>
    <p>${reading}</p>`
}

// One spend index identifies a design on both charts. Rows and columns
// combine rates from separate tests, never a joint grip-and-lag trial.
function matrix({ points, pick, assumptions: { settings } }) {
  const width = settings.delay.values.length
  const rows = settings.slip.values.map((grip, i) => {
    const cells = points.slice(i * width, (i + 1) * width).map((p) => {
      const recommended = p.spend === pick
      const name = [
        'Grip ' + p.grip.toFixed(2),
        p.lagMs + ' ms lag',
        p.completionPct + '% weighted completion',
        credits(p.totalPerWalk) + ' per walk',
        p.falls + ' falls in ten tests',
        recommended ? 'Lowest cost pick' : p.eligible ? 'Eligible' : 'Excluded'
      ].join(', ')
      return `<td><button data-design="${p.spend}" aria-label="${name}"
        data-pick="${recommended}" data-excluded="${!p.eligible}" tabindex="-1">
        ${recommended ? '◆ ' : ''}${p.eligible ? p.completionPct + '%' : p.falls + (p.falls === 1 ? ' fall' : ' falls')}
      </button></td>`
    })
    return `<tr><th scope="row">${grip.toFixed(2)}</th>${cells.join('')}</tr>`
  })
  return `<table><caption>Grip by sensor lag (ms) · Select a design</caption><thead><tr><th>Grip μ</th>
    ${points
      .slice(0, width)
      .map((p) => `<th scope="col">${p.lagMs}</th>`)
      .join('')}
    </tr></thead><tbody>${rows.join('')}</tbody></table>`
}

function comparison(p, pick) {
  if (p.spend === pick.spend) return 'Lowest total cost under your settings.'
  if (!p.eligible) return 'Excluded by the fall rule. ' + p.falls + ' falls in ten tests.'
  const cost = p.totalPerWalk - pick.totalPerWalk
  const change = p.completionPct - pick.completionPct
  const price = cost === 0 ? 'Same cost' : credits(cost) + ' more per walk'
  return (
    price +
    (change === 0
      ? ' for the same completion rate as the pick.'
      : ' for ' +
        Math.abs(change) +
        ' percentage ' +
        (Math.abs(change) === 1 ? 'point' : 'points') +
        (change > 0 ? ' higher' : ' lower') +
        ' completion than the pick.')
  )
}

function chart({ points, pick }) {
  // Steps show the attainable maximum with *at most* this budget. No
  // connecting line interpolates the outcome of an untested configuration.
  const steps = points
    .filter((p) => p.frontier)
    .map((p, i) => (i ? 'H' + p.spend + ' V' : 'M' + p.spend + ' ') + (100 - p.completionPct))
  return `<svg viewBox="0 0 15 100" preserveAspectRatio="none">
      <path d="${steps.join(' ')} H15" fill="none" stroke="currentColor"
        vector-effect="non-scaling-stroke" stroke-width="2"/>
    </svg>
    ${points
      .map((p) => {
        const kind = !p.eligible ? 'excluded' : p.frontier ? 'efficient' : ''
        return `<i class="${kind} ${p.spend === pick ? 'pick' : ''}"
        style="left:${(p.spend * 100) / 15}%;bottom:${p.completionPct}%"></i>`
      })
      .join('')}`
}

function observationTable(slip, delay) {
  function cell(t) {
    const flagged = t.fallAt !== null
    const label = flagged ? 'Fall ' + time(t.fallAt) : t.success ? 'Finish' : 'Miss'
    return `<td><b class="${flagged ? 'fall' : t.success ? 'pass' : ''}">${label}</b>
      <span>${(100 * t.x).toFixed(1)} / ${(100 * Math.abs(t.y)).toFixed(1)}</span></td>`
  }
  return `<table><caption>Six-second walks · forward / off center in cm</caption>
    <thead><tr><th>Onset</th><th>Grip only</th><th>Lag only</th></tr></thead>
    <tbody>${slip.trials
      .map(
        (t, i) => `<tr><th scope="row">${time(t.at)}</th>${cell(t)}${cell(delay.trials[i])}</tr>`
      )
      .join('')}</tbody>
  </table>`
}

export function renderDesign(host, { openWalk, download, live, designState = {}, measure }) {
  const panel = document.createElement('section')
  panel.id = 'designSpace'
  panel.innerHTML = `
    <h2>Which upgrade is worth the cost?</h2>
    <p>Compare stronger grip and faster sensing with the same controller. Turn off the fall rule. What do you save, and how many walks end in a fall?</p>
    <div class="designBrief">
      <div id="designPick" role="status" aria-atomic="true"></div>
      <div class="designControls">
        <label for="designShare">Mission mix <span id="designMix"></span></label>
        <input id="designShare" type="range" min="0" max="100" step="5" value="${defaults.gripShare}">
        <label for="designMiss">Cost per miss <span id="designPrice"></span></label>
        <input id="designMiss" type="range" min="0" max="60" value="${defaults.missCost}">
        <label class="designGuard"><input id="designGuard" type="checkbox" checked>Exclude any design with a fall</label>
      </div>
    </div>
    <p class="designNote">Separate study · 40 simulated walks with Current (VelStand). Each design combines five grip tests and five separate lag tests. Prices and mission mix are assumptions.</p>
    <div class="designCompare">
      <div>
        <div id="designMatrix"></div>
        <div class="designKey"><span>◆ Lowest cost</span><span>% Completion</span><span id="designMatrixKey">Falls in 10 tests</span></div>
      </div>
      <div class="designInspect">
        <div class="designReading">
          <div id="designSample" role="status" aria-atomic="true"></div>
          <button id="designReturn">Back to pick</button>
        </div>
        <div id="designCounts"></div>
        <div class="designReplay">
          <label for="designStart">Change at</label>
          <select id="designStart"></select>
          <button id="designGripWalk"></button>
          <button id="designDelayWalk"></button>
        </div>
        <p class="designNote">${
          live
            ? 'Select a start time and rerun either test in the live lab.'
            : 'Recorded examples start at 2.00 s, separate from the five measured starts. The live lab can rerun the exact timings.'
        }</p>
      </div>
    </div>
    <details><summary>Which designs finish more walks within budget?</summary>
    <figure id="designChart">
      <figcaption><label for="designPoint">Inspect a design</label><span>Weighted completion</span></figcaption>
      <div class="designPlot">
        <div aria-hidden="true">
          ${[0, 25, 50, 75, 100].map((y) => `<span class="designY" style="bottom:${y}%">${y}%</span>`).join('')}
          ${[0, 3, 6, 9, 12, 15].map((x) => `<span class="designX" style="left:${(x / 15) * 100}%">${x}</span>`).join('')}
          <div id="designMarks"></div>
          <span id="designProbe"></span>
        </div>
        <input id="designPoint" type="range" min="0" max="15" step="1" aria-describedby="designHint">
      </div>
      <div class="designKey"><span>◆ Pick</span><span>━ Best within budget</span>
        <span>○ Other</span><span id="designCross">× Excluded</span></div>
      <p id="designHint">Drag or use arrow keys. The horizontal axis shows upgrade credits per walk.</p>
    </figure>
    </details>
    <details><summary>Inspect the ten walks</summary>
      <div id="designWalks"></div>
      <p>Finish at least 45 cm forward, under 20 cm either side, without a sustained fall. Position is measured even after a fall.</p>
    </details>
    <details><summary id="designStability"></summary>
      <p>Drop one start time from every setting and repeat the choice. The fall check and mission score use the remaining eight walks per design.</p>
      <div id="designSensitivity"></div>
      <p>This tests sensitivity to timing in a small sample. It cannot predict reliability in the field.</p>
    </details>
    <details><summary>Costs, assumptions and limits</summary>
      <p>Grip is the sliding friction coefficient μ at foot contact. Targets 0.05, 0.20, 0.40 and 0.80 cost 0, 4, 8 and 12 illustrative credits. Added sensor delays of 160, 120, 80 and 40 ms cost 0, 1, 2 and 3 credits respectively.</p>
      <p>Each walk carries both upgrade costs. Add the miss cost times the weighted miss rate. A fall counts as a miss. Ties favor lower upgrade cost. The fall check covers all ten walks even if the mix gives one group zero weight.</p>
      <p>These are fixed VelStand trials at five matched start times. The stair line shows the best eligible completion at each budget. A dominated design costs more than one with equal or better completion. No field frequency, vendor price or result with simultaneous faults was measured. This exercise cannot approve a controller.</p>
    </details>
    <div class="designActions"><button id="designExport">Export design study · JSON ↓</button>
      </div>`
  host.replaceChildren(panel)
  const $ = (id) => panel.querySelector('#' + id)
  const selector = $('designPoint')
  const start = $('designStart')
  let study
  function selected() {
    const p = study.points[+selector.value]
    const grip = study.evidence.slip.find((g) => g.value === p.grip)
    const lag = study.evidence.delay.find((g) => (g.value * 1000) / HZ === p.lagMs)
    return { p, grip, lag }
  }
  function inspect() {
    const { p, grip, lag } = selected()
    const label = !p.eligible ? 'Excluded' : p.frontier ? 'Pareto frontier' : 'Dominated'
    const price = 'Upgrade ' + p.spend + ' + misses ' + amount(p.totalPerWalk - p.spend)
    $('designProbe').style.left = (p.spend * 100) / 15 + '%'
    $('designProbe').style.setProperty('--finish', p.completionPct + '%')
    for (const button of panel.querySelectorAll('[data-design]')) {
      const current = Number(button.dataset.design) === p.spend
      button.tabIndex = current ? 0 : -1
      button.setAttribute('aria-pressed', String(current))
    }
    $('designSample').innerHTML =
      `<strong>Grip ${p.grip.toFixed(2)} · ${p.lagMs} ms lag · ${p.completionPct}%</strong>
      <p>${comparison(p, study.points[study.pick])}</p>
      <p>${price} = ${credits(p.totalPerWalk)} per walk</p>`
    selector.setAttribute(
      'aria-valuetext',
      `${targets(p)}, ${p.completionPct}% finish, ${p.falls} falls in ten tests, ${label}, ${credits(p.spend)} upgrade, ${credits(p.totalPerWalk)} total`
    )
    $('designReturn').disabled = p.spend === study.pick
    $('designCounts').innerHTML = [grip, lag]
      .map(
        (group, i) =>
          `<div><b>${i ? 'Lag only' : 'Grip only'}</b><span>${group.success}/5 finished</span><span>${group.falls} fell</span></div>`
      )
      .join('')
    $('designWalks').innerHTML = observationTable(grip, lag)
    const verb = live ? 'Run' : 'Replay'
    $('designGripWalk').textContent = verb + ' grip ' + p.grip.toFixed(2) + ' ↗'
    $('designDelayWalk').textContent = verb + ' lag ' + p.lagMs + ' ms ↗'
  }
  function inspectPick() {
    selector.value = String(study.pick)
    inspect()
  }
  function update() {
    const gripShare = +$('designShare').value
    const missCost = +$('designMiss').value
    const excludeFalls = $('designGuard').checked
    study = measure('design.rank', () => designStudy({ gripShare, missCost, excludeFalls }))
    const mix = gripShare + '% grip · ' + (100 - gripShare) + '% lag'
    $('designMix').textContent = mix
    $('designShare').setAttribute('aria-valuetext', mix)
    $('designPrice').textContent = credits(missCost)
    $('designMiss').setAttribute('aria-valuetext', credits(missCost))
    $('designPick').innerHTML = decision(study)
    const changed = study.sensitivity.filter((row) => row.pick !== study.pick)
    $('designStability').textContent =
      'Timing check · same pick in ' + (study.sensitivity.length - changed.length) + ' of 5 subsets'
    $('designSensitivity').innerHTML = study.sensitivity
      .map(
        (row) =>
          `<p>Omit ${time(row.omitted)} → <strong>${targets(study.points[row.pick])}</strong> · ${row.completionPct}%${row.pick !== study.pick ? ' · Changed pick' : ''}</p>`
      )
      .join('')
    $('designMatrix').innerHTML = matrix(study)
    $('designMatrixKey').hidden = !excludeFalls
    $('designMarks').innerHTML = chart(study)
    $('designCross').hidden = !excludeFalls
    inspectPick()
  }
  for (const name of ['designShare', 'designMiss', 'designGuard']) $(name).oninput = update
  // The grid is one tab stop. Clamp arrows at each edge so switching
  // sensor lag horizontally never changes the selected grip by accident.
  const grid = $('designMatrix')
  const choose = (index) => {
    selector.value = String(index)
    inspect()
    grid.querySelector('[aria-pressed=true]').focus()
  }
  grid.onclick = (event) => {
    const cell = event.target.closest('[data-design]')
    if (cell) choose(+cell.dataset.design)
  }
  grid.onkeydown = (event) => {
    const index = +selector.value
    const width = study.assumptions.settings.delay.values.length
    const column = index % width
    const move = {
      ArrowLeft: column ? -1 : 0,
      ArrowRight: column < width - 1 ? 1 : 0,
      ArrowUp: -width,
      ArrowDown: width
    }
    if (!Object.hasOwn(move, event.key)) return
    event.preventDefault()
    const next = index + move[event.key]
    if (study.points[next]) choose(next)
  }
  selector.oninput = inspect
  $('designReturn').onclick = () => {
    inspectPick()
    grid.querySelector('[aria-pressed=true]').focus()
  }
  // Preserve only local input values across a trip to the measured walk.
  // Recompute every recommendation rather than persisting derived results.
  if (designState.settings) {
    const { share, penalty, guard } = designState.settings
    $('designShare').value = share
    $('designMiss').value = penalty
    $('designGuard').checked = guard
  }
  update()
  const times = live ? study.evidence.slip[0].trials.map((t) => t.at) : [AT]
  start.innerHTML = times.map((tick) => `<option value="${tick}">${time(tick)}</option>`).join('')
  start.disabled = !live
  for (const [name, field] of [
    ['designGripWalk', 'grip'],
    ['designDelayWalk', 'lag']
  ])
    $(name).onclick = () => openWalk(designWalk(selected()[field], +start.value, live))
  $('designExport').onclick = () =>
    download(
      JSON.stringify({ ...study, selected: +selector.value, exampleTick: +start.value }, null, 2) +
        '\n',
      'application/json',
      'json',
      '-design-v1'
    )
  if (designState.settings) {
    selector.value = designState.settings.point
    start.value = designState.settings.at
    inspect()
  }
  return () => {
    designState.settings = {
      share: $('designShare').value,
      penalty: $('designMiss').value,
      guard: $('designGuard').checked,
      point: selector.value,
      at: start.value
    }
  }
}
