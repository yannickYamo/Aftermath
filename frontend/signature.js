// The gait trace measures ankle BODY ORIGINS. Neither trace estimates
// foot contact or clearance. Both signals share the same scale and clock.
import { landmarks } from './motion-print.js'
import { alignRange, plotCursor, scaleTicks } from './telemetry.js'
import { feedbackChart } from './feedback.js'
import { names, seconds } from './evidence.js'
import joints from './joints.json' with { type: 'json' }
import { HZ } from './contract.js'
import { missionData } from './study-data.js'

export function ankleHeights(rows) {
  return landmarks.slice(1).map(([id]) => rows.map((r) => {
    // Body positions are in world space. A moving deck shifts ground level too.
    const mm = 1000 * (r.xpos[3 * id + 2] - (r.platform?.[1] ?? 0))
    if (!Number.isFinite(mm)) throw Error('Missing ankle height')
    return mm
  }))
}

// Draw the two ankle positions or one motor at the same tick as the robot.
// A zoom is a change of axes only. No interpolation or extra samples.
export function gait(host, { original, alternative, selected }, seek, selectJoint) {
  host.replaceChildren()
  host.hidden = !!(alternative || selected)
  if (host.hidden) return
  const lines = ankleHeights(original.rows)
  const last = original.rows.length - 1
  const peak = Math.max(...lines.flat())
  const side = lines.findIndex((line) => line.includes(peak))
  const peakTick = lines[side].indexOf(peak)
  const name = (key) => key[0].toUpperCase() + key.slice(1).replaceAll('_', ' ')
  host.innerHTML = `<figcaption>
      <select id="gaitSignal" aria-label="Ankle height or motor angle">
        <option value="">Ankle height (mm)</option>
        <optgroup label="Motor angles">${joints.map((key) =>
          `<option value="${key}">${name(key)} (°)</option>`).join('')}</optgroup>
      </select>
      <button id="gaitPlay" type="button">Play</button>
      <button id="gaitPeak">Peak ${side ? 'right' : 'left'} · ${seconds(peakTick)} ↗</button>
      <button id="gaitZoom" aria-pressed="false">Focus 1 s</button>
    </figcaption>
    <div class="ankles"><span><b></b> <output aria-live="off"></output></span>
      <span><b></b> <output aria-live="off"></output></span><time></time></div>
    <div class="chart">
      <svg aria-hidden="true"></svg>
      <input id="gaitTick" type="range" class="scrubber" aria-label="Inspect walk time" step="1">
    </div>`
  const get = (s) => host.querySelector(s)
  const chart = get('.chart')
  const svg = get('svg')
  const slider = get('#gaitTick')
  const picker = get('#gaitSignal')
  const zoom = get('#gaitZoom')
  const jump = get('#gaitPeak')
  const clock = get('time')
  const outputs = host.querySelectorAll('output')
  const labels = host.querySelectorAll('.ankles b')
  alignRange(slider)
  let tick = 0, start = 0, end = last, cursor, motor
  function draw() {
    const width = chart.clientWidth || 640
    const height = chart.clientHeight || 200
    slider.min = start
    slider.max = end
    const close = end - start < last
    zoom.setAttribute('aria-pressed', String(close))
    zoom.textContent = close ? 'Full walk' : 'Focus 1 s'
    jump.hidden = !!picker.value
    host.toggleAttribute('data-motor', !!picker.value)
    labels[0].textContent = picker.value ? 'Target' : 'Left'
    labels[1].textContent = picker.value ? 'Actual' : 'Right'
    if (picker.value) {
      // Reuse the Control loop's validated command queue and held target.
      motor = feedbackChart(original, picker.value, width, start, end, height - 24)
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      svg.innerHTML = `<path class="appliedLine" d="${motor.path}"/>` + motor.markup
      const group = get('.cursor')
      const dot = group.querySelector('circle')
      const target = dot.cloneNode()
      target.setAttribute('class', 'targetDot')
      group.prepend(target)
      const y = (rad) => motor.y(180 * rad / Math.PI)
      cursor = (i) => {
        group.setAttribute('transform', 'translate(' + motor.x(i) + ' 0)')
        const { applied, actual } = motor.samples[i]
        dot.setAttribute('cy', y(actual))
        target.setAttribute('visibility', applied === null ? 'hidden' : 'visible')
        if (applied !== null) target.setAttribute('cy', y(applied))
      }
    } else {
      motor = null
      const { at, secondAt } = original.identity
      const onset = [at, secondAt].find((i) => Number.isInteger(i) && i >= start && i <= end)
      const data = {
        lines, start, end, signal: {},
        // Use the observed range of both ankles. Their origins sit well
        // above the floor even when a foot is in contact.
        ticks: scaleTicks(lines.flatMap((line) => line.slice(start, end + 1)), false),
        at: original.scenario === 'clean' ? null : onset ?? null,
        secondAt: onset === at ? secondAt : null,
        event: onset === secondAt ? 'Push 2' : names[original.scenario]
      }
      cursor = plotCursor(svg, data, width, true, height)
    }
    show(tick)
  }
  const angle = (r) => r === null ? '—' : (180 * r / Math.PI).toFixed(1) + '°'
  function show(i) {
    tick = i
    if (tick < start || tick > end) {
      start = 0
      end = last
      return draw()
    }
    cursor(i)
    slider.value = i
    clock.textContent = seconds(i)
    const values = motor
      ? [angle(motor.samples[i].applied), angle(motor.samples[i].actual)]
      : lines.map((line) => line[i].toFixed(1))
    outputs.forEach((o, j) => { o.textContent = values[j] })
    const detail = motor
      ? name(picker.value) + ' · Target ' + values[0] + ', actual ' + values[1]
      : 'Left ' + values[0] + ' mm, right ' + values[1] + ' mm'
    slider.setAttribute('aria-valuetext', seconds(i) + ' · ' + detail)
  }
  picker.onchange = () => {
    selectJoint(picker.value)
    draw()
  }
  jump.onclick = () => seek(peakTick)
  slider.oninput = () => seek(Number(slider.value))
  zoom.onclick = () => {
    const close = end - start === last
    start = close ? Math.max(0, Math.min(last - HZ, tick - HZ / 2)) : 0
    end = close ? start + HZ : last
    draw()
  }
  draw()
  show.resize = () => { if (chart.clientWidth) draw() }
  return show
}

// A fixed study result, kept separate from the completed playground walk.
export function releasePreview(host, intro, open) {
  const data = missionData('moderate')
  const base = data.find((c) => c.policy === 'base')
  const next = data.find((c) => c.policy === 'candidate')
  const row = (name, { n, completed }) =>
    `<span>${name}<i><i style="width:${100 * completed / n}%"></i></i><b>${completed}/${n}</b></span>`
  const button = document.createElement('button')
  button.id = 'releasePreview'
  button.setAttribute('aria-haspopup', 'dialog')
  button.innerHTML = `<small>Fleet test · ${base.n} published walks</small>
    <strong>Would you ship it? →</strong>
    ${row('Current', base)}${row('Update', next)}
    <span>Update gained ${next.gained} finishes but lost ${next.lost} that Current finished.</span>`
  button.onclick = open
  host.querySelector('.finishLine').after(button)
  // The result rail is hidden during a clean walk on narrow screens.
  const shortcut = document.createElement('button')
  shortcut.id = 'mobileFleet'
  shortcut.setAttribute('aria-haspopup','dialog')
  shortcut.textContent = `Fleet test · ${base.n} published walks ↗ Update gained ${next.gained} walks, lost ${next.lost}.`
  shortcut.onclick = open
  intro.append(shortcut)
}
