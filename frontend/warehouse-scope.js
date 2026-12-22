import { shortName } from './warehouse-editor.js'
import { HZ } from './contract.js'
import { servoTarget } from './servo.js'

const degrees = (r) => (r * 180) / Math.PI
const time = (tick) => (tick / HZ).toFixed(2) + ' s'
const signals = {
  yaw: {
    label: 'Turn request',
    unit: 'rad/s',
    read: (f) => f.yaw,
    low: -1.2,
    high: 1.2,
    places: 2
  },
  speed: {
    label: 'Speed request',
    unit: 'cm/s',
    read: (f) => 100 * f.speed,
    low: 0,
    high: 32,
    places: 1
  },
  tilt: { label: 'Body lean', unit: '°', read: (f) => degrees(f.tilt), low: 0, places: 1 },
  joint: { label: 'Motor angle', unit: '°', places: 1 }
}

export const scopeMarkup = `
<div id="warehousePlayback" hidden>
  <div class="whTransport">
    <select id="scopePair" aria-label="Replay test and controller" hidden></select>
    <button id="warehousePlay">Play</button>
    <span id="warehouseTime"></span>
    <select id="routeSignal" aria-label="Graph signal">${Object.entries(signals)
      .map(([key, s]) => `<option value="${key}">${s.label}</option>`)
      .join('')}</select>
    <select id="scopeMotor" aria-label="Motor in graph" hidden></select>
    <button id="pathOnset" hidden>Jump to hazard</button>
    <span id="scopeGuide"></span>
    <div class="whLegend"></div>
    <button id="scopeExpand" aria-label="Enlarge graph" title="Enlarge graph" aria-pressed="false">
      <span>Graph</span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15"/></svg>
    </button>
  </div>
  <div class="whTimeline chart">
    <div class="whPlot">
      <svg id="warehouseSteering" viewBox="0 0 1000 100" preserveAspectRatio="none" role="img"></svg>
      <div class="whAxis"></div>
      <span id="scopeEnd" hidden></span><div class="whCursor"></div><span id="scopeEvent" hidden></span>
      <div class="whPoints"></div>
      <div class="whPeek" hidden><span></span></div>
      <input id="warehouseScrub" class="scrubber" type="range" min="0" step="1" aria-label="Mission time" aria-describedby="scopeHint">
    </div>
  </div>
  <div class="whData">
    <button id="warehouseSelected" title="Jump to this run’s last pose"></button>
    <span id="scopeSpan" hidden></span>
    <span id="warehouseSettings"></span>
    <span id="warehouseCommands"></span>
  </div>
  <small id="scopeHint">Drag the graph or use arrow keys. Values use the latest recorded sample. Coral lines mark hazards on the selected run.</small>
</div>`

// A terminal pose can come one control period after the final command.
// Keep both timestamps, never extend one duck's trace to the other finish.
export function traceData(rows, selected, labels, signal, motor) {
  const def = signals[signal]
  const current = rows[selected]
  const series = []
  function line(trial, label, read, command) {
    const samples = trial.frames
      .map((f) => ({
        tick: command ? f.sensors?.tick : f.tick,
        value: read(f)
      }))
      .filter((p) => Number.isFinite(p.tick) && Number.isFinite(p.value))
    series.push({ label, end: trial.tick, samples })
  }
  if (signal === 'joint') {
    line(current, 'Actual', (f) => degrees(f.qpos?.[7 + 2 * motor]), false)
    line(current, 'Applied target', (f) => degrees(servoTarget(f.sensors?.ctrl?.[motor])), true)
  } else {
    const add = (i) => line(rows[i], labels[i], def.read, signal !== 'tilt')
    add(selected)
    if (rows.length === 2) add(1 - selected)
  }
  const magnitude = Math.max(0, ...series.flatMap((s) => s.samples.map((p) => Math.abs(p.value))))
  const step = magnitude > 40 ? 10 : magnitude > 12 ? 5 : 1
  const high = def.high ?? Math.max(1, Math.ceil(magnitude / step) * step)
  const low = def.low ?? -high
  const end = Math.max(...rows.map((t) => t.tick))
  const events = (current.hazards ?? []).filter((h) => h.at != null)
  const x = (t) => (100 * t) / end
  const y = (v) => (100 * (high - v)) / (high - low)
  const format = (v) => v.toFixed(def.places) + (def.unit === '°' ? '' : ' ') + def.unit
  return { series, end, high, low, x, y, format, events }
}

const grid =
  '<path class="whGraticule" d="M0 0H1000 M0 50H1000 M0 100H1000 M250 0V100 M500 0V100 M750 0V100"/>'

// Only rebind geometry on a new trial, signal or joint. The SVG uses
// percentages for the plot and HTML for labels so phones keep the same type.
export function factoryScope(root) {
  const get = (s) => root.querySelector(s)
  const signal = get('#routeSignal')
  const motor = get('#scopeMotor')
  const sensorMotor = get('.psSelect select')
  motor.innerHTML = sensorMotor.innerHTML
  const plot = get('#warehouseSteering')
  const scrub = get('#warehouseScrub')
  const cursor = get('.whCursor')
  const event = get('#scopeEvent')
  const hover = get('.whPeek')
  const expand = get('#scopeExpand')
  let rows, index, labels, data, channels
  function render() {
    if (!rows) return
    const joint = signal.value === 'joint'
    motor.hidden = !joint
    motor.value = sensorMotor.value
    data = traceData(rows, index, labels, signal.value, +motor.value)
    const { series, end, low, high, x, y, events } = data
    // Mark the actual end on the shared clock. A shorter command history
    // retains its own last timestamp and never gets an invented final point.
    const marker = get('#scopeEnd')
    const span = get('#scopeSpan')
    const first = rows.length === 2 ? rows.findIndex((r) => r.tick < end) : -1
    marker.hidden = span.hidden = first < 0
    if (first >= 0) {
      marker.style.left = x(rows[first].tick) + '%'
      marker.toggleAttribute('data-peer', first !== index)
      span.textContent =
        labels[first] +
        ' ends at ' +
        time(rows[first].tick) +
        ' · ' +
        labels[1 - first] +
        ' continues to ' +
        time(end)
    }
    const def = signals[signal.value]
    get('#scopeGuide').textContent =
      signal.value === 'yaw' ? ' + Left / − Right · Drag to inspect' : 'Drag to inspect'
    plot.setAttribute(
      'aria-label',
      def.label +
        ' in ' +
        def.unit +
        '. ' +
        series.map((s) => s.label).join(' and ') +
        (signal.value === 'yaw' ? '. Positive turns left. Negative turns right.' : '')
    )
    const line = (s, i) =>
      `<polyline data-line="${i}" points="${s.samples.map((p) => [(10 * x(p.tick)).toFixed(3), y(p.value).toFixed(3)].join(',')).join(' ')}"/>`
    plot.innerHTML =
      grid +
      events.map((h) => `<path class="whTriggerLine" d="M${10 * x(h.at)} 0V100"/>`).join('') +
      series.map(line).reverse().join('')
    const axis = (v) => +v.toFixed(2) + (def.unit === '°' ? '°' : '')
    get('.whAxis').innerHTML =
      [high, (high + low) / 2, low]
        .map((v, i) => `<span style="top:${i * 50}%">${axis(v)}</span>`)
        .join('') +
      [0, 1, 2, 3, 4]
        .map((i) => `<time style="left:${25 * i}%">${+((end * i) / (4 * HZ)).toFixed(2)} s</time>`)
        .join('')
    const legend = get('.whLegend')
    const points = get('.whPoints')
    legend.replaceChildren()
    points.replaceChildren()
    channels = series.map((s) => {
      const label = document.createElement('span')
      const name = document.createElement('em')
      name.textContent = s.label
      const stamp = document.createElement('time')
      const output = document.createElement('b')
      label.append(name, output, stamp)
      legend.append(label)
      const point = document.createElement('i')
      points.append(point)
      return { ...s, output, point, stamp }
    })
    hover.hidden = true
    seek(+scrub.value)
  }
  function seek(tick) {
    const { x, y, format } = data
    cursor.style.left = x(tick) + '%'
    // The event name stays up for the first half-second of simulation,
    // including while paused on the trigger. Always show the actual onset.
    const recent = data.events.filter((h) => tick >= h.at && tick - h.at < HZ / 2)
    const onset = Math.max(...recent.map((h) => h.at))
    event.hidden = !recent.length
    if (recent.length) {
      event.textContent =
        recent
          .filter((h) => h.at === onset)
          .map((h) => shortName(h.kind))
          .join(' + ') +
        ' · ' +
        time(onset)
      event.style.left = x(onset) + '%'
      event.style.transform = x(onset) > 50 ? 'translateX(-100%)' : 'none'
    }
    for (const s of channels) {
      const sample = tick > s.end ? null : s.samples.findLast((p) => p.tick <= tick)
      if (s.last === sample && s.output.textContent) continue
      s.last = sample
      s.stamp.textContent = sample
        ? time(sample.tick)
        : tick > s.end
          ? 'at ' + time(s.end)
          : 'No sample yet'
      s.point.hidden = !sample
      s.output.textContent = sample ? format(sample.value) : tick > s.end ? 'Ended' : '—'
      if (sample) {
        s.point.style.left = x(sample.tick) + '%'
        s.point.style.top = y(sample.value) + '%'
      }
    }
  }
  // Hover is a preview only. Clicking or dragging the native range changes
  // the actual replay, preserving its keyboard and touch semantics.
  scrub.onpointermove = (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || !data) return
    const rect = scrub.getBoundingClientRect()
    if (!rect.width) return
    if (rect.width < 460) return
    const tick = Math.round(
      data.end * Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    )
    hover.style.left = data.x(tick) + '%'
    hover.firstElementChild.textContent =
      time(tick) +
      ' · ' +
      channels
        .map((s) => {
          const p = s.samples.findLast((p) => p.tick <= tick)
          return tick > s.end
            ? 'Ended'
            : !p
              ? 'No sample yet'
              : data.format(p.value) + (p.tick === tick ? '' : ' @ ' + time(p.tick))
        })
        .join(' / ')
    hover.hidden = false
    const width = hover.firstElementChild.offsetWidth
    const left = (rect.width * tick) / data.end
    hover.firstElementChild.style.left =
      Math.min(rect.width - width / 2, Math.max(width / 2, left)) - left + 'px'
  }
  scrub.onpointerleave = scrub.onpointerdown = () => {
    hover.hidden = true
  }
  let opener = expand
  function enlarge(active, moveFocus = true) {
    root.toggleAttribute('data-wide-plot', active)
    expand.setAttribute('aria-pressed', String(active))
    expand.title = active ? 'Back to replay' : 'Enlarge graph'
    expand.querySelector('span').textContent = active ? 'Back to replay' : 'Graph'
    expand.setAttribute('aria-label', expand.title)
    if (!moveFocus) return
    if (active) {
      root.scrollIntoView?.({ block: 'start' })
      expand.focus({ preventScroll: true })
    } else {
      opener.focus()
      // Rotating to desktop width can hide the compact result shortcut.
      if (root.ownerDocument.activeElement !== opener) expand.focus()
      opener = expand
    }
  }
  expand.onclick = () => enlarge(!root.hasAttribute('data-wide-plot'))
  const shortcut = get('#routeGraph')
  shortcut.onclick = () => {
    opener = shortcut
    enlarge(true)
  }
  root.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      root.hasAttribute('data-wide-plot') &&
      !e.target.closest?.('#searchZoom')
    ) {
      e.preventDefault()
      enlarge(false)
    }
  })
  signal.onchange = render
  const updateJoint = sensorMotor.onchange
  sensorMotor.onchange = () => {
    updateJoint()
    if (signal.value === 'joint') render()
  }
  motor.onchange = () => {
    sensorMotor.value = motor.value
    sensorMotor.onchange()
  }
  get('#plotJoint').onclick = () => {
    signal.value = 'joint'
    render()
    opener = get('#plotJoint')
    enlarge(true)
    scrub.focus({ preventScroll: true })
  }
  return {
    seek,
    restore(state) {
      if (state.signal) signal.value = state.signal
      render()
      enlarge(!!state.expanded, false)
    },
    show(trials, selected, names) {
      rows = trials
      index = selected
      labels = names
      const available = rows[index].frames.every((f) => f.qpos && f.sensors?.ctrl)
      signal.querySelector('[value="joint"]').disabled = !available
      signal.querySelector('[value="joint"]').textContent = available
        ? 'Motor angle'
        : 'Motor angle · unavailable'
      if (!available && signal.value === 'joint') signal.value = 'yaw'
      render()
    }
  }
}
