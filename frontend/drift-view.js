import report from '../reports/drift.json' with { type: 'json' }
import { effects, pairedInterval, project } from './drift-analysis.js'
import { regressions } from './studies.js'

const { slices, reference } = report
const plotStart = 48
const plotWidth = 412

export function shareFromPosition(fraction) {
  if (!Number.isFinite(fraction)) throw Error('Invalid plot position')
  return Math.max(0, Math.min(100, Math.round(((480 * fraction - plotStart) * 100) / plotWidth)))
}

const ends = [0, 100].map((n) => project(slices, n))
const pct = (n) => Number((n * 100).toFixed(2)) + '%'
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Number(Math.abs(n).toFixed(2))
const baseColor = '#006f68'
const newColor = '#955000'

export function driftFigure(share) {
  const at = project(slices, share)
  const x = (p) => plotStart + (plotWidth * p) / 100
  const y = (rate) => 222 - 300 * (rate - 0.2)
  const line = (key, name, color, left, dashed) => {
    const dash = dashed ? 'stroke-dasharray="8 5"' : ''
    const marker = dashed ? '<path d="M0 -7L7 0 0 7 -7 0Z"/>' : '<circle r="6"/>'
    return `<g stroke="${color}" stroke-width="3.5" fill="none" ${dash}>
      <path d="M${left} 20h32 M48 ${y(ends[0][key].rate)}L460 ${y(ends[1][key].rate)}"/></g>
      <text x="${left + 40}" y="26" fill="${color}" font-size="18" font-weight="bold">${name}  ${pct(at[key].rate)}</text>
      <g transform="translate(${x(share)} ${y(at[key].rate)})" fill="${color}" stroke="#fffef9" stroke-width="2">${marker}</g>`
  }
  const grid = [20, 35, 50, 65]
    .map(
      (n) => `<path d="M48 ${y(n / 100)}h412" stroke="#cedbd4"/>
    <text x="40" y="${y(n / 100) + 5}" text-anchor="end">${n}%</text>`
    )
    .join('')
  const ticks = [0, 25, 50, 75, 100]
    .map((n) => `<text x="${x(n)}" y="245" text-anchor="middle">${n}%</text>`)
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 282" width="960" height="564" role="img" aria-label="At ${share}% sensor lag alone, Current completes ${pct(at.base.rate)} and Update ${pct(at.candidate.rate)}" font-size="15" font-family="system-ui, sans-serif" fill="#122e30">
  <rect width="480" height="282" fill="#fffef9"/>
  <text x="48" y="58">Walks completed</text>${grid}${ticks}
  <path d="M${x(25)} 66V222" stroke="#677c76" stroke-dasharray="3 5"/>
  <path d="M${x(share)} 66V222" stroke="#ffcb30" stroke-width="6"/>
  ${line('base', 'Current', baseColor, 48, false)}${line('candidate', 'Update', newColor, 277, true)}
  <text x="254" y="274" text-anchor="middle">Share with sensor lag alone</text></svg>`
}

export function showDrift(dialog, launch, back) {
  const article = dialog.querySelector('article')
  const find = (selector) => article.querySelector(selector)
  const lost = regressions.find((r) => r.scenario === 'delay' && r.at === 129)
  article.innerHTML = `<button id="driftBack">← Policy results</button>
    <section class="drift">
    <h2>Same walks, different mix</h2>
    <p>What if more walks face 40 ms of sensor lag? Move the yellow line to change how often that happens. Push, slick floor and combined split the rest equally.</p>
    <div id="mixPlot"></div>
    <label for="mixShare">Sensor lag alone <b id="shareValue"></b></label>
    <input id="mixShare" type="range" min="0" max="100" value="70">
    <div id="projection" aria-live="polite"></div>
    <button id="lagLoss">Inspect a lost walk with lag →</button>
    <details><summary>How much work per completed walk?</summary>
    <label><input id="duplicate" type="checkbox"> Estimate two policy calls per decision</label>
    <p id="work" aria-live="polite"></p>
    <p>Estimated policy calls include failed attempts. The extra result is discarded, so the outcome stays the same.</p></details>
    <p>Projection from 80 matched disturbed walks per controller. The dashed vertical line marks the original 25% mix. The interval resamples 20 shared timings. It excludes uncertainty in how often lag occurs.</p></section>`
  const slider = find('#mixShare')
  const duplicate = find('#duplicate')
  const intervals = new Map()
  function update() {
    const share = Number(slider.value)
    const mix = project(slices, share, duplicate.checked)
    const { mixPp, policyPp } = effects(reference, mix)
    if (!intervals.has(share)) intervals.set(share, pairedInterval(slices, share))
    const { lowPp, highPp } = intervals.get(share)
    find('#mixPlot').innerHTML = driftFigure(share)
    find('#shareValue').textContent = share + '%'
    slider.setAttribute('aria-valuetext', share + ' percent of disturbed walks')
    find('#projection').innerHTML =
      `<p>Current starts at ${pct(reference.base.rate)}. Changing the mix alone gives ${pct(mix.base.rate)} (${signed(mixPp)} points).</p>
    <p><strong>Switching to Update at this mix gives ${pct(mix.candidate.rate)} (${signed(policyPp)} points).</strong> The paired 95% interval runs from ${signed(lowPp)} to ${signed(highPp)} points.</p>`
    find('#work').textContent =
      `${mix.callsPerAttempt} calls per walk. Per completion, Current needs about ${Math.round(mix.base.callsPerSuccess)} calls and Update needs ${Math.round(mix.candidate.callsPerSuccess)}.`
  }
  const plot = find('#mixPlot')
  function move(event) {
    const { left, width } = plot.getBoundingClientRect()
    if (!width) return
    const share = shareFromPosition((event.clientX - left) / width)
    if (share === Number(slider.value)) return
    slider.value = String(share)
    update()
  }
  plot.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return
    plot.setPointerCapture(event.pointerId)
    move(event)
  }
  plot.onpointermove = (event) => {
    if (plot.hasPointerCapture(event.pointerId)) move(event)
  }
  slider.oninput = duplicate.onchange = update
  find('#driftBack').onclick = back
  find('#lagLoss').onclick = () => {
    dialog.close()
    launch(lost.scenario, lost.index + 1)
  }
  update()
  dialog.scrollTop = 0
  find('#driftBack').focus()
}
