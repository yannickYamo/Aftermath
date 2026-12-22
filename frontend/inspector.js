import {
  alignRange,
  comparisonPlots,
  responsePlots,
  sensorTimes,
  plotCursor,
  readings
} from './telemetry.js'
import { seconds } from './evidence.js'
import { responseSummary } from './response.js'

export function inspectSignals(dialog, snapshot, seek, save, response = null) {
  const { context, tick } = snapshot
  const panels = response ? responsePlots(context, response) : comparisonPlots(context)
  const joint = response?.joint.replaceAll('_', ' ')
  const intro = response
    ? `<h2>Inside the ${joint}</h2>
    <p class="sequence">${responseSummary(response).order}</p>
    <p>At ${seconds(response.input)} the displayed input came from ${seconds(response.sourceTicks[0])}. The other walk used ${seconds(response.sourceTicks[1])}. Raw sensors first differed at ${seconds(response.sensed)}.</p>`
    : '<h2>Compare signals</h2>'
  const note = response
    ? 'This joint had the largest output difference at the first changed decision. That does not identify a faulty motor. The displayed sensor changed most within its group. The controller adds its offset to the home angle. The simulator applies that target one tick later. The last plot shows the measured hinge angle.'
    : 'Dashed orange lines mark the fall threshold (1.2 rad, about 68.8°, for five samples) and finish limits (at least 45 cm forward and less than 20 cm sideways).'

  const jumps = []
  if (response) {
    jumps.push(['inputTick', 'Input', response.input], ['targetTick', 'Target', response.target])
  }
  jumps.push(['splitTick', 'Motion split', context.first])
  inspectPlots(dialog, {
    panels,
    tick,
    intro,
    note,
    jumps,
    seek,
    save,
    source: context.source === 'worker' ? 'Live simulation' : 'Recorded trials',
    saveLabel: response ? 'Save response' : 'Save all three',
    sensors: response ? (i) => sensorTimes(context, i, response) : null
  })
}

// A native range spans all the plots, including a touch on the bottom plot.
// Recorded analyses omit seek and keep the lab's controller and clock intact.
export function inspectPlots(
  dialog,
  { panels, tick, intro, note, jumps, source, seek, save, saveLabel, sensors }
) {
  const { start, end } = panels[0]
  const article = dialog.querySelector('article')
  article.innerHTML = `<section id="inspector" class="dual">
    <small>${panels[0].event} · ${source}</small>
    ${intro}
    <div class="signalRow">
      <strong id="instant"></strong><span>${panels[0].labels[0]}</span><span>${panels[0].labels[1]}</span>
    </div>
    <div id="panels">
      ${panels
        .map(
          ({ signal }) => `<div>
        <div class="signalRow"><b>${signal.name}</b><span></span><span></span></div>
        <div class="chart"><svg aria-hidden="true"></svg></div>
      </div>`
        )
        .join('')}
      <input class="scrubber" id="inspectTick" type="range" min="${start}" max="${end}" step="1" aria-label="All signals at the same instant">
    </div>
    ${sensors ? '<p id="sensorTimes"></p>' : ''}
    <div class="signalActions">
      ${jumps.map(([id, label, i]) => `<button id="${id}">${label} · ${seconds(i)}</button>`).join('')}
      ${save ? `<button id="saveSignals">${saveLabel} ↓</button>` : ''}
    </div>
    <p>Drag any plot or use the arrow keys. ${seek ? 'Close to see the same instant in the lab.' : 'Close to return to the paused walk.'}</p>
    <p>${note}</p>
  </section>`
  const inspector = article.querySelector('#inspector')
  dialog.addEventListener('close', () => inspector.remove(), { once: true })
  const area = article.querySelector('#panels')
  const scrub = area.querySelector('input')
  const clock = article.querySelector('#instant')
  const rows = [...area.querySelectorAll('.signalRow')]
  const times = article.querySelector('#sensorTimes')
  let time = tick
  let cursors
  function draw() {
    const width = area.clientWidth || 640
    cursors = panels.map((data, i) =>
      plotCursor(area.querySelectorAll('svg')[i], data, width, i === 0)
    )
    show(time)
  }
  function show(i) {
    time = i
    scrub.value = i
    clock.textContent = seconds(i)
    if (times) times.textContent = 'Sensor times · ' + sensors(i)
    const descriptions = panels.map((data, j) => {
      cursors[j](i)
      const values = readings(data, i)
      const cells = rows[j].querySelectorAll('span')
      cells[0].textContent = values[0]
      cells[1].textContent = values[1]
      return data.signal.name + ', ' + values.map((v, k) => data.labels[k] + ' ' + v).join(', ')
    })
    if (times) descriptions.push(times.textContent)
    scrub.setAttribute('aria-valuetext', [seconds(i), ...descriptions].join('. '))
  }
  function move(i) {
    show(i)
    seek?.(i)
  }
  alignRange(scrub)
  scrub.oninput = () => move(Number(scrub.value))
  for (const [id, , i] of jumps) article.querySelector('#' + id).onclick = () => move(i)
  if (save) article.querySelector('#saveSignals').onclick = () => save(time)
  dialog.showModal()
  dialog.scrollTop = 0
  draw()
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(draw)
    observer.observe(area)
    dialog.addEventListener('close', () => observer.disconnect(), { once: true })
  }
  scrub.focus({ preventScroll: true })
}
