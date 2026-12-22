import { limit, servoTarget, supportedServo } from './servo.js'
import { servoPoint, servoScope, servoMarkup } from './feedback-servo.js'
export { servoPoint } from './feedback-servo.js'
import { sampleTick } from './faults.js'
import { HOME, HZ } from './contract.js'
import joints from './joints.json' with { type: 'json' }
import { describe, traceLabels, names, seconds } from './evidence.js'
import { responseEvidence, responseSummary } from './response.js'
import { alignRange, drawing } from './telemetry.js'
import { studyLabel } from './study.js'
import { loopStrips, jointOverview } from './loop-scope.js'

const degrees = (rad) => (180 * rad) / Math.PI
const angle = (rad) => (rad === null ? '—' : degrees(rad).toFixed(1) + '°')
const jointName = (key) => key[0].toUpperCase() + key.slice(1).replaceAll('_', ' ')

// Caller provides a verified recording. Angles are in radians until display.
// The observed joint is an offset from home. qpos alternates driven and
// passive backlash joints. The last row has a pose but no control interval.
export function feedbackSample(record, tick, joint) {
  const { rows, identity } = record
  const k = joints.indexOf(joint)
  const row = rows[tick]
  if (k < 0 || row?.tick !== tick || identity.lagSteps !== 4 || identity.decimation !== 4)
    throw Error('Unknown control step')
  const terminal = tick === rows.length - 1
  const source = terminal ? null : sampleTick(row, 6 + k)
  const observed = terminal ? null : HOME[k] + row.obs[6 + k]
  const requested = terminal ? null : Math.fround(HOME[k] + row.action[k])
  const queued = terminal ? null : row.ctrl[k]
  const actual = row.qpos[7 + 2 * k]
  if (![observed, requested, queued, actual].every((v) => v === null || Number.isFinite(v)))
    throw Error('Missing joint sample')
  if (!terminal) {
    const expected = tick ? Math.fround(HOME[k] + rows[tick - 1].action[k]) : HOME[k]
    if (
      row.obs[6 + k] !== Math.fround(rows[source]?.sensed[6 + k]) ||
      queued !== expected ||
      [1, 2, 3].some((i) => row.ctrl[i * joints.length + k] !== queued)
    )
      throw Error('Inconsistent sensor or actuator queue')
  }
  // Verify the exact unmodified command tape first. The servo's input
  // clamp acts inside MuJoCo, after the request has left the queue.
  const applied = !terminal && supportedServo(identity) ? servoTarget(queued) : queued
  return { source, observed, requested, applied, actual }
}

function signed(v, digits = 1) {
  const n = +v.toFixed(digits)
  return (n > 0 ? '+' : '') + n.toFixed(digits)
}

const stages = [
  ['Sensor', 'Encoder', 'Joint reading', 'M4 18a8 8 0 1 1 16 0M12 14l5-5M7 14H4m8-8V3m5 11h3'],
  ['Decision', 'Gait network', 'Requested angle', 'M3 4l17 8L3 20M3 4l8 16 9-8-9-8-8 16M3 12h17'],
  ['Applied', '20 ms queue', 'Applied target', 'M2 12h4V5h5v14h5v-7h6'],
  [
    'Angle',
    'Position servo',
    'Joint angle',
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 12l-6-6M12 2v4'
  ]
]

// Each selectable signal opens a probe of the exact same tick and joint.
// Reserve a fixed angle scale for the dial so pose changes do not alter it.
function controlBlocks(paired) {
  return `<dl>${stages
    .map(
      ([id, title, signal, path]) =>
        `<div>
      <dt><button class="probeKey" aria-controls="loopProbe" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${title}</button>
        <span>${signal}</span></dt>
      <dd id="feedback${id}"></dd><dd></dd>${paired ? '<dd class="otherWalk"></dd>' : ''}
      <dd><svg class="loopTrace" viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true">
        <polyline/><path d="M0 0V34"/>
      </svg></dd>
    </div>`
    )
    .join('')}</dl>
    <div class="loopReturn">Joint feedback to the next sensor sample</div>
    <section id="loopProbe" aria-labelledby="probeTitle">
      <div class="servoShaft" aria-hidden="true">
        <svg viewBox="0 0 80 80">
          <circle cx="40" cy="40" r="34"/>
          ${Array.from({ length: 24 }, (_, i) => `<path d="M40 6v${i % 6 === 0 ? 7 : 3}" transform="rotate(${i * 15} 40 40)"/>`).join('')}
          <path class="shaftTarget" d="M40 40V4"/>
          <path class="shaftAngle" d="M40 40V13"/>
          <circle cx="40" cy="40" r="5"/>
        </svg>
      </div>
      <div class="probeReadout">
        <strong id="probeTitle"></strong>
        <div class="probeChain">${Array.from({ length: 3 }, () => '<div><span></span><b></b></div>').join('')}</div>
        <p id="probeExplanation"></p>
      </div>
    </section>`
}

const motorKeys = [
  'LY',
  'LR',
  'LP',
  'LK',
  'LA',
  'NP',
  'HP',
  'HY',
  'HR',
  'RY',
  'RR',
  'RP',
  'RK',
  'RA'
]
function torquePanel() {
  return `<section class="motorBank" aria-label="Choose a motor by its reconstructed torque">
    <div><strong>Simulated torque · Select a motor</strong><span>±0.96 N·m</span></div>
    <div class="motorMeters">${joints
      .map(
        (key, i) =>
          `<button data-servo="${key}" aria-label="${jointName(key)}"><span><i></i></span>${motorKeys[i]}</button>`
      )
      .join('')}</div>
  </section>`
}

function motorInspector(root, select, read) {
  const keys = [...root.querySelectorAll('.probeKey')]
  const meters = [...root.querySelectorAll('[data-servo]')].map((button) => ({
    button,
    bar: button.querySelector('i')
  }))
  const targetNeedle = root.querySelector('.shaftTarget')
  const jointNeedle = root.querySelector('.shaftAngle')
  const probe = root.querySelector('#loopProbe')
  const title = probe.querySelector('#probeTitle')
  const explanation = root.querySelector('#probeExplanation')
  const fields = [...probe.querySelectorAll('.probeChain div')].map((field) => ({
    label: field.querySelector('span'),
    value: field.querySelector('b')
  }))
  let block = 3
  keys.forEach(
    (key, i) =>
      (key.onclick = () => {
        block = i
        read()
      })
  )
  meters.forEach(({ button }) => (button.onclick = () => select(button.dataset.servo)))

  function chain(labels, values, text) {
    fields.forEach(({ label, value }, i) => {
      if (label.textContent !== labels[i]) label.textContent = labels[i]
      value.textContent = values[i]
    })
    if (explanation.textContent !== text) explanation.textContent = text
  }
  return (record, tick, key, sample) => {
    const k = joints.indexOf(key)
    const row = record.rows[tick]
    const servo = servoPoint(record, tick, k)
    // Keep the chosen stage while visiting the pose after the final interval.
    // A hinge angle exists there, but there is no more inference or torque.
    const final = sample.source === null
    const active = final ? 3 : block
    probe.dataset.stage = stages[active][0]
    title.textContent = (final ? 'Final pose' : stages[active][1]) + ' at ' + seconds(tick)
    keys.forEach((button, i) => {
      button.disabled = final && i !== 3
      button.setAttribute('aria-pressed', String(i === active))
    })
    const move = (needle, radians) => {
      needle.setAttribute('visibility', radians == null ? 'hidden' : 'visible')
      if (radians != null)
        needle.setAttribute('transform', 'rotate(' + -degrees(radians) + ' 40 40)')
    }
    move(targetNeedle, servo?.target ?? sample.applied)
    move(jointNeedle, sample.actual)
    for (const [i, { button, bar }] of meters.entries()) {
      const value = i === k ? servo : servoPoint(record, tick, i)
      const fraction = value ? value.torque / limit : 0
      bar.style.height = 50 * Math.abs(fraction) + '%'
      bar.style.bottom = 50 + 50 * Math.min(fraction, 0) + '%'
      button.toggleAttribute('data-limited', !!value?.limited)
      button.setAttribute('aria-pressed', String(k === i))
      const label =
        jointName(joints[i]) +
        (value ? ' · ' + signed(value.torque, 3) + ' N·m' : ' · No torque sample')
      button.title = label
      button.setAttribute('aria-label', label)
    }
    if (final) {
      chain(
        ['Target', 'Drive', 'Final angle'],
        ['—', '—', angle(sample.actual)],
        'The gold line ends at the measured hinge angle. The dashed target ends with the last control interval.'
      )
    } else if (block === 0) {
      const age = (index) => 20 * (tick - sampleTick(row, index)) + ' ms'
      chain(
        ['Body gyro', 'Joint speed', 'Angle age'],
        [
          Math.hypot(...row.obs.slice(0, 3)).toFixed(2) + ' rad/s',
          signed(row.obs[20 + k], 2) + ' rad/s',
          age(6 + k)
        ],
        'Joint reading in degrees. Sensor ages · Gyro ' +
          age(0) +
          ' · Velocity ' +
          age(20 + k) +
          '. The gait network also reads gravity and joint angles.'
      )
    } else if (block === 1) {
      chain(
        ['Walk command', 'Home angle', 'Output offset'],
        [+(row.obs[48] * 100).toFixed(1) + ' cm/s', angle(HOME[k]), angle(row.action[k])],
        'The network reads 61 values at 50 Hz. Home plus the new offset gives the requested angle in degrees.'
      )
    } else if (block === 2) {
      chain(
        ['Applied now', 'New request', 'Apply at'],
        [
          angle(sample.applied),
          angle(sample.requested),
          tick + 2 < record.rows.length ? seconds(tick + 1) : 'Walk ends'
        ],
        'The motor follows the previous angle request while the new one waits for four 5 ms physics steps.'
      )
    } else if (servo) {
      chain(
        ['Target − angle', 'Servo torque', 'Motion · 20 ms'],
        [
          signed(degrees(servo.error)) + '°',
          signed(servo.torque, 3) + ' N·m',
          signed(degrees(servo.movement)) + '°'
        ],
        'First 5 ms step · Angular error ' +
          signed(servo.error, 3) +
          ' rad × 0.55 N·m/rad ' +
          (servo.limited ? '→ limited to ' : '≈ ') +
          signed(servo.torque, 3) +
          ' N·m'
      )
    } else {
      chain(
        ['Target', 'Torque', 'Joint angle'],
        [angle(sample.applied), '—', angle(sample.actual)],
        'No verified servo model for this recording.'
      )
    }
  }
}

// Keep the approach and the measured response on one axis. The fall
// detector labels the first sustained lean, before the later impact spikes.
// For a repeated push inspect the pulse nearest the current investigation.
export function feedbackWindow(record, tick) {
  if (record.scenario === 'clean') return null
  const { rows, identity } = record
  const { fall } = describe(rows)
  const { secondAt } = identity
  const second =
    Number.isInteger(secondAt) && tick >= secondAt && (fall === null || fall > secondAt)
  const at = second ? secondAt : identity.at
  const last = rows.length - 1
  const from = Math.max(0, at - 10)
  const throughFall = fall !== null && fall > at
  const to = throughFall ? fall : Math.min(last, at + HZ)
  return { from, to, at, throughFall }
}

// One coordinate system, two sampling conventions. The target is held
// through the last interval. No decision or control point exists at end.
export function feedbackChart(record, joint, width, start = 0, end = record.rows.length - 1, bottom = 149) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end >= record.rows.length ||
    end <= start
  )
    throw Error('Invalid control window')
  const samples = record.rows.map(({ tick }) => feedbackSample(record, tick, joint))
  const angleLine = samples.map((p) => degrees(p.actual))
  const targets = samples.slice(0, -1).map((p) => degrees(p.applied))
  const values = [...angleLine.slice(start, end + 1), ...targets.slice(start, end + 1)]
  const extent = Math.max(...values) - Math.min(...values)
  const step = [1, 2, 5, 10, 15, 30, 45, 90, 180].find((s) => s * 4 >= extent) ?? 360
  const low = Math.floor(Math.min(...values) / step)
  const high = Math.max(low + 1, Math.ceil(Math.max(...values) / step))
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => (low + i) * step)
  const second = record.identity.secondAt
  const secondOnly = record.identity.at < start && second >= start
  const onset = secondOnly ? second : record.identity.at
  const at = record.scenario !== 'clean' && onset >= start && onset <= end ? onset : null
  const data = {
    signal: {},
    start,
    end,
    ticks,
    at,
    secondAt: secondOnly ? null : second,
    lines: [angleLine],
    event: secondOnly ? 'Push 2' : names[record.scenario]
  }
  const { markup, x, y } = drawing(data, width, bottom)
  const path = targets
    .slice(start, end + 1)
    .map((v, i) => (i ? 'V' : 'M' + x(start) + ' ') + y(v) + 'H' + x(Math.min(start + i + 1, end)))
    .join('')
  return { markup, path, samples, x, y, start, end }
}

function changeLinks(response) {
  const { order, samples } = responseSummary(response)
  const events = [
    [response.input, 'Input', 'Policy input'],
    [response.target, 'Target', 'Motor target'],
    [response.motion, 'Motion', 'Body motion']
  ]
  return `<div class="feedbackChanges">
    <strong>What changed first between the walks?</strong>
    <p>${order} ${samples}</p>
    <div>${events
      .sort(([a], [b]) => a - b)
      .map(
        ([i, id, title]) =>
          `<button id="feedback${id}" data-change="${i}">${title} · ${seconds(i)}</button>`
      )
      .join('')}</div>
    <p>Times cover the whole robot. ${jointName(response.joint)} had the largest change in policy output at the first different decision. This alone cannot identify a faulty joint.</p>
  </div>`
}

export function openFeedback(dialog, context, initialTick, seek, selection, moving = false, motorsFirst = false, initialJoint) {
  const { original, alternative, selected } = context
  const response = alternative && responseEvidence(context)
  const last = original.rows.length - 1
  const focus = feedbackWindow(original, initialTick)
  // Walks without an incident usually land on the final pose. There is
  // no inference there. Keep explicit motor selections and all scrubs.
  const outside = focus && (initialTick < focus.from || initialTick > focus.to)
  const openingTick =
    outside && !initialJoint && !motorsFirst && !selection && (moving || initialTick === last) ? focus.at : initialTick
  const source = context.source === 'worker' ? 'Live simulation' : 'Recorded simulation'
  const walk = selected
    ? studyLabel(selected, false)
    : original.scenario === 'compound'
      ? traceLabels(original)[0]
      : names[original.scenario]
  const article = dialog.querySelector('article')
  article.innerHTML = `<section id="feedback">
    <div class="feedbackHead">
      ${selection ? '<button id="feedbackReturn">← Motor response</button>' : ''}
      <div>
        <small>${source} · ${walk}</small>
        <h2>Follow a motor request</h2>
      </div>
      <button id="feedbackView"></button>
      ${focus ? `<div class="feedbackActions">
        <button id="feedbackAt" data-change="${focus.at}">${focus.at === original.identity.secondAt ? 'Push 2' : 'Disturbance'} · ${seconds(focus.at)}</button>
        <button id="feedbackWatch">Watch event · ¼×</button>
        <button id="feedbackFull">Full timeline</button>
      </div>` : '<button id="feedbackFull" hidden>Full timeline</button>'}
    </div>
    ${selection ? '<p id="feedbackOrigin"></p>' : ''}
    <div class="feedbackBar">
      <label>Joint <select id="feedbackJoint">${joints
        .map((key) => `<option value="${key}">${jointName(key)}</option>`)
        .join('')}</select></label>
      ${
        alternative
          ? `<label>Walk <select id="feedbackWalk">
        <option value="original">${traceLabels(original)[0]}</option>
        <option value="alternative">${traceLabels(original)[1]}</option>
      </select></label>`
          : ''
      }
      <button id="feedbackPlay">Play walk</button>
      <div><button id="feedbackPrev" aria-label="Previous step, 20 milliseconds">−20 ms</button>
        <strong id="feedbackTime"></strong>
        <button id="feedbackNext" aria-label="Next step, 20 milliseconds">+20 ms</button></div>
      <button id="feedbackFollow" aria-describedby="feedbackNote">Follow this request →</button>
      <button id="feedbackLast" aria-describedby="feedbackNote" hidden>Inspect last command</button>
    </div>
    <p id="feedbackNote"></p>
    <div class="feedbackPanel">
      ${controlBlocks(alternative)}
      <div class="feedbackLegend">
        <button id="feedbackTracePlay" type="button">Play graph · ¼×</button>
        <strong id="feedbackPlotTitle"></strong>
        <span class="targetKey">Applied target <b id="motorTarget"></b></span><span>Actual angle <b id="motorAngle"></b></span>
        <span id="feedbackWindow"></span><span id="feedbackGap"></span>
      </div>
      <div class="chart">
        <svg aria-hidden="true"></svg>
        <input type="range" class="scrubber" id="feedbackTick" min="0" max="${last}" value="${initialTick}" aria-label="Control step" aria-describedby="feedbackPlotTitle">
      </div>
      <div id="motorBank" role="group" aria-label="Actual angles on the selected walk" hidden></div>
    </div>
    ${servoMarkup}
    <details id="feedbackAll">
      <summary>${alternative ? 'Which requests changed?' : 'Which joints are off target?'} · All 14 joints</summary>
      ${torquePanel()}
      <p>${alternative ? 'Absolute difference between the two walks’ requested angles.' : 'Absolute gap between each motor target and the joint angle before the target acts.'} Bars share one scale for the visible interval. Select a joint to trace it above.</p>
      <div class="loopJoints">${joints
        .map(
          (key) =>
            `<button data-joint="${key}"><span>${jointName(key)}</span><b></b><i aria-hidden="true"></i></button>`
        )
        .join('')}</div>
    </details>
    ${response ? changeLinks(response) : ''}
    <details><summary>What does the simulation leave out?</summary>
      <p>The walking network sets 14 targets at 50 Hz. Each simulated servo corrects its own error at 200 Hz.</p>
      <p><b>Model limits.</b> The simulated servo applies torque directly through a unit gear. We cannot infer hardware firmware, motor current or temperature. Contacts, friction, joint damping and play in the transmission all affect motion.</p>
      <p><b>Read the signals.</b> Teal on the dial marks the target, gold the driven hinge. All four small curves share one angle scale. The dial wraps each turn, so use the numbers for large errors. The motor bars show the first of four physics steps. Positive torque points up. Orange means the model clipped the torque.</p>
      <p><b>What the network knows.</b> VelStand takes 61 inputs and returns 14 offsets from home. We show absolute angles. The network may see an older reading, while the servo uses the current hinge angle. A request alone cannot tell us why it changed or if it prevented a fall.</p>
    </details>
  </section>`
  const root = article.querySelector('#feedback')
  const get = (selector) => root.querySelector(selector)
  if (selection) {
    const { setting, joint, tick, channel, gap } = selection
    get('#feedbackOrigin').textContent =
      `Selected at ${seconds(tick)} · ${setting} · ${jointName(joint)} · ${channel} ${gap}° vs clean. ` +
      'The difference uses unrounded angles.'
  }
  const joint = get('#feedbackJoint')
  joint.value = selection?.joint ?? initialJoint ?? response?.joint ?? 'left_knee'
  const walkChoice = get('#feedbackWalk')
  const slider = get('#feedbackTick')
  const chart = get('.chart')
  const svg = chart.querySelector('svg')
  const strips = root.querySelectorAll('.loopTrace')
  const bank = get('#motorBank')
  const switchView = get('#feedbackView')
  const overview = get('#feedbackAll')
  const motors = root.querySelectorAll('.loopJoints button')
  const play = get('#feedbackPlay')
  const tracePlay = get('#feedbackTracePlay')
  const full = get('#feedbackFull')
  const watch = get('#feedbackWatch')
  const win = dialog.ownerDocument.defaultView
  const follow = get('#feedbackFollow')
  const prev = get('#feedbackPrev')
  const next = get('#feedbackNext')
  const inspectLast = get('#feedbackLast')
  const note = get('#feedbackNote')
  const cells = root.querySelectorAll('dd[id]')
  const otherCells = root.querySelectorAll('.otherWalk')
  const jumps = root.querySelectorAll('[data-change]')
  alignRange(slider)
  let time = initialTick,
    plot,
    cursor,
    measured,
    target,
    followed = false,
    frame = null,
    active = null,
    zoom = focus && openingTick >= focus.from && openingTick <= focus.to,
    gaps,
    eventPeak,
    traces
  const inspectMotor = motorInspector(
    root,
    (key) => {
      joint.value = key
      selectChannel()
    },
    () => show(time, followed)
  )
  const drive = servoScope(root, jump)
  // Both views own the same sample, interval, joint picker and transport.
  // Build the overview only on demand. A scrub moves cursors, never the axes.
  let bankRecord, bankStart, bankEnd, tiles
  function setView(expanded) {
    root.toggleAttribute('data-motors', expanded)
    bank.hidden = !expanded
    get('h2').textContent = expanded ? 'Motor graphs' : 'Follow a motor request'
    switchView.textContent = expanded ? 'Control loop →' : 'Motor graphs →'
  }
  setView(motorsFirst)
  switchView.onclick = () => {
    setView(bank.hidden)
    draw()
    dialog.scrollTop = 0
  }
  function bindBank(record, start, end) {
    if (bank.hidden) return
    if (!tiles) {
      bank.innerHTML = joints.map((key) =>
        `<button data-motor-trace="${key}"><span>${jointName(key)}</span><b></b>
          <svg viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true">
            <polyline/><path d="M0 0V34"/>
          </svg></button>`
      ).join('')
      tiles = Array.from(bank.querySelectorAll('button'), (button) => {
        button.onclick = () => {
          joint.value = button.dataset.motorTrace
          selectChannel()
        }
        return {button, reading: button.querySelector('b'), line: button.querySelector('polyline'), marker: button.querySelector('path')}
      })
    }
    for (const {button} of tiles)
      button.setAttribute('aria-pressed', String(button.dataset.motorTrace === joint.value))
    if (record === bankRecord && start === bankStart && end === bankEnd) return
    const rows = record.rows.slice(start, end + 1)
    tiles.forEach(({line}, k) => {
      const values = rows.map((row) => row.qpos[7 + 2 * k])
      const low = Math.min(...values)
      const high = Math.max(...values)
      if (!Number.isFinite(high - low)) throw Error('Missing joint sample')
      // Local scales expose small changes. Never amplify sub-degree noise.
      const scale = 28 / Math.max(Math.PI / 180, high - low)
      line.setAttribute('points', values.map((v, j) =>
        ((200 * j) / (end - start)).toFixed(2) + ',' + (17 - (v - (high + low) / 2) * scale).toFixed(2)
      ).join(' '))
    })
    bankRecord = record
    bankStart = start
    bankEnd = end
  }
  function updateOverview(i) {
    if (!overview.open) return
    gaps ??= jointOverview(original, alternative)
    if (zoom && eventPeak == null)
      eventPeak = Math.max(...gaps.values.slice(from, to + 1).map((row) => Math.max(...row)))
    const peak = zoom ? eventPeak : gaps.peak
    motors.forEach((button, j) => {
      const gap = gaps.values[i]?.[j]
      button.querySelector('b').textContent = gap == null ? '—' : gap.toFixed(1) + '°'
      button.querySelector('i').style.width = (gap ? (100 * gap) / peak : 0) + '%'
      button.setAttribute('aria-pressed', String(joint.value === button.dataset.joint))
    })
  }
  overview.ontoggle = () => updateOverview(time)
  function show(i, following = false, playing = false) {
    const { source: sample, observed, requested, applied, actual } = plot.samples[i]
    const terminal = i === last
    const lag = terminal ? null : ((i - sample) * 1000) / HZ
    const age = lag ? lag + ' ms old' : 'current'
    const values = [observed, requested, applied, actual].map(angle)
    const notes = [
      terminal ? 'No input' : seconds(sample) + ' · ' + age,
      terminal ? 'No decision' : i + 1 === last ? 'No next interval' : 'Due ' + seconds(i + 1),
      terminal ? 'No interval' : i ? 'From ' + seconds(i - 1) : 'Home pose',
      'At ' + seconds(i)
    ]
    cells.forEach((cell, j) => {
      cell.textContent = values[j]
      cell.nextElementSibling.textContent = notes[j]
    })
    if (alternative) {
      const isOriginal = walkChoice.value === 'original'
      const other = feedbackSample(isOriginal ? alternative : original, i, joint.value)
      const name = isOriginal ? traceLabels(original)[1] : traceLabels(original)[0]
      const paired = [other.observed, other.requested, other.applied, other.actual]
      otherCells.forEach((cell, j) => {
        cell.textContent = name + ' ' + angle(paired[j])
      })
    }
    slider.value = i
    slider.setAttribute(
      'aria-valuetext',
      terminal
        ? `${seconds(i)} · Final angle ${values[3]}`
        : `${seconds(i)} · Seen ${values[0]} from ${seconds(sample)}, requested ${values[1]}, target ${values[2]}, actual ${values[3]}`
    )
    get('#feedbackTime').textContent = seconds(i)
    if (!bank.hidden) {
      get('#motorTarget').textContent = values[2]
      get('#motorAngle').textContent = values[3]
      const position = 'translate(' + (200 * (i - bankStart)) / (bankEnd - bankStart) + ' 0)'
      tiles.forEach(({reading, marker}, k) => {
        reading.textContent = angle(bankRecord.rows[i].qpos[7 + 2 * k])
        marker.setAttribute('transform', position)
      })
    }
    get('#feedbackGap').textContent = terminal
      ? 'Final pose'
      : 'Target gap ' + angle(Math.abs(applied - actual))
    strips.forEach((strip, j) =>
      strip
        .querySelector('path')
        .setAttribute('transform', 'translate(' + traces[j].x(i - plot.start) + ' 0)')
    )
    inspectMotor(
      walkChoice?.value === 'alternative' ? alternative : original,
      i,
      joint.value,
      plot.samples[i]
    )
    drive.show(i)
    updateOverview(i)
    cursor.setAttribute('transform', 'translate(' + plot.x(i) + ' 0)')
    measured.setAttribute('cy', plot.y(degrees(actual)))
    target.setAttribute('visibility', terminal ? 'hidden' : 'visible')
    if (!terminal) target.setAttribute('cy', plot.y(degrees(applied)))
    const priorFocus = dialog.ownerDocument.activeElement
    prev.disabled = i === 0
    next.disabled = terminal
    follow.disabled = i + 1 >= last
    follow.hidden = terminal
    inspectLast.hidden = !terminal
    // A keyboard step should never strand focus on a now-disabled control.
    if (terminal && priorFocus === next) inspectLast.focus()
    if (!terminal && priorFocus === inspectLast) prev.focus()
    if (i === 0 && priorFocus === prev) next.focus()
    if (follow.disabled && priorFocus === follow) (terminal ? inspectLast : next).focus()
    cells[2].parentElement.toggleAttribute('data-received', following)
    for (const link of jumps) {
      if (Number(link.dataset.change) === i) link.setAttribute('aria-current', 'time')
      else link.removeAttribute('aria-current')
    }
    note.textContent = terminal
      ? 'Final pose only. Sensor input, inference and the motor queue ended with the last command at ' + seconds(last - 1) + '.'
      : i && plot.samples[i - 1].requested !== applied
        ? `${seconds(i - 1)} · ${angle(plot.samples[i - 1].requested)} requested → ${seconds(i)} · ${values[2]} applied at the ±10 rad limit.`
        : following
          ? `${seconds(i - 1)} · ${values[2]} requested → ${seconds(i)} · ${values[2]} applied. The joint is still at ${values[3]} before this command acts.`
          : follow.disabled
            ? 'The walk ends before the next target takes effect.'
            : `The network requests ${values[1]} now. At ${seconds(i + 1)}, look for it under Applied target.`
    if (time !== i) seek(i, playing)
    time = i
    followed = following
  }
  const { from, to } = focus ?? {}
  function draw(i = time, playing = false) {
    const width = chart.clientWidth || 720
    const record = walkChoice?.value === 'alternative' ? alternative : original
    get('#feedbackPlotTitle').textContent = 'Target vs actual · ' + jointName(joint.value) + ' (°)'
    const height = chart.clientHeight || 173
    const bottom = height - 24
    plot = feedbackChart(record, joint.value, width, zoom ? from : 0, zoom ? to : last, bottom)
    bindBank(record, plot.start, plot.end)
    drive.bind(record, joints.indexOf(joint.value), plot.start, plot.end)
    full.hidden = !focus
    full.textContent = zoom ? 'Full timeline' : 'Focus event'
    get('#feedbackWindow').textContent = zoom
      ? seconds(from) +
        ' – ' +
        seconds(to) +
        (focus.throughFall ? ' · Original fall onset' : ' · Event response')
      : ''
    slider.min = String(plot.start)
    slider.max = String(plot.end)
    traces = loopStrips(plot.samples.slice(plot.start, plot.end + 1))
    strips.forEach((strip, j) =>
      strip.querySelector('polyline').setAttribute('points', traces[j].points)
    )
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
    svg.innerHTML = `<path d="${plot.path}" class="appliedLine"/>` + plot.markup
    // Long event-to-fall windows can have many more time labels than
    // the original short replay. Thin the labels, keeping every sample.
    let previous = -Infinity
    for (const label of svg.querySelectorAll('text')) {
      if (Number(label.getAttribute('y')) <= bottom) continue
      const x = Number(label.getAttribute('x'))
      if (label.getAttribute('text-anchor') === 'end') continue
      if (x - previous < 54 || x > width - 78) label.remove()
      else previous = x
    }
    cursor = svg.querySelector('.cursor')
    measured = cursor.querySelector('circle')
    target = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    target.setAttribute('r', '4.5')
    target.setAttribute('class', 'appliedDot')
    cursor.prepend(target)
    show(i, followed && time === i, playing)
  }
  // A visitor starts every replay explicitly. Manual seeks and closing the
  // panel cancel playback, including when the system requests reduced motion.
  function pause() {
    if (frame !== null) win.cancelAnimationFrame(frame)
    frame = null
    active = null
    play.textContent = 'Play walk'
    tracePlay.textContent = 'Play graph · ¼×'
    if (watch) watch.textContent = 'Watch event · ¼×'
  }
  function start(button, first, end, rate) {
    const stopping = active === button
    pause()
    if (stopping) return
    active = button
    if (button !== tracePlay) zoom = button === watch
    draw(first, true)
    button.textContent = rate === 0.25 ? 'Pause · ¼×' : 'Pause'
    let began
    function advance(now) {
      if (!dialog.open || !root.isConnected) return pause()
      began ??= now
      const i = Math.min(end, first + Math.floor(((now - began) * HZ * rate) / 1000))
      if (i !== time) show(i, false, true)
      if (i === end) pause()
      else frame = win.requestAnimationFrame(advance)
    }
    frame = win.requestAnimationFrame(advance)
  }
  tracePlay.onclick = () => start(tracePlay, time === plot.end ? plot.start : time, plot.end, 0.25)
  play.onclick = () => start(play, time === last ? 0 : time, last, 1)
  if (watch) watch.onclick = () => start(watch, zoom && time < to ? time : from, to, 0.25)
  full.onclick = () => {
    pause()
    zoom = !zoom
    draw(zoom && (time < from || time > to) ? focus.at : time)
  }
  function jump(i, following = false) {
    pause()
    if (i < plot.start || i > plot.end) {
      zoom = false
      draw()
    }
    show(i, following)
  }
  slider.oninput = () => jump(Number(slider.value))
  function selectChannel() {
    followed = false
    draw()
  }
  joint.onchange = selectChannel
  for (const button of motors)
    button.onclick = () => {
      joint.value = button.dataset.joint
      selectChannel()
    }
  if (walkChoice) walkChoice.onchange = selectChannel
  prev.onclick = () => jump(time - 1)
  next.onclick = () => jump(time + 1)
  follow.onclick = () => {
    if (time + 1 < last) jump(time + 1, true)
  }
  inspectLast.onclick = () => jump(last - 1)
  for (const link of jumps) link.onclick = () => jump(Number(link.dataset.change))
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  draw(openingTick)
  // On a short screen the chart can be below the controls. Keep keyboard
  // focus visible at entry without scrolling the toolbar away.
  const plotEnd = slider.getBoundingClientRect().bottom
  const entry = plotEnd > dialog.getBoundingClientRect().bottom ? joint : slider
  entry.focus({ preventScroll: true })
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => draw())
  observer?.observe(chart)
  function cleanup() {
    pause()
    observer?.disconnect()
    dialog.removeEventListener('close', cleanup)
    root.remove()
  }
  dialog.addEventListener('close', cleanup, { once: true })
  if (selection)
    get('#feedbackReturn').onclick = () => {
      cleanup()
      selection.back()
    }
}
