import { seconds } from './evidence.js'
import { gain, limit, stops, servoDrive, supportedServo } from './servo.js'

// Reconstruct the first force sample from the queued control and
// the angle BEFORE mj_step. Later 5 ms substeps have different angles.
export function servoPoint(record, tick, motor) {
  const { rows, identity } = record
  if (!supportedServo(identity)) return null
  const row = rows[tick]
  const next = rows[tick + 1]
  if (!next) return null
  const index = 7 + 2 * motor
  const actual = row.qpos[index]
  const movement = next.qpos[index] - actual
  if (!Number.isFinite(movement)) throw Error('Missing motor state')
  return { ...servoDrive(row.ctrl[motor], actual), movement }
}

const degrees = (radians) => (radians * 180) / Math.PI

// One point per recorded 20 ms command, at the first 5 ms step only.
// A plateau can have many equal torques. Seek the largest *uncapped*
// demand, breaking ties in time order, never a pose outside this view.
export function servoWindow(record, motor, first, end) {
  const points = []
  let peak = first
  let capped = 0
  for (let tick = first; tick <= end && tick < record.rows.length - 1; tick++) {
    const point = servoPoint(record, tick, motor)
    if (!point) return null
    points.push(point)
    if (point.limited) capped++
    if (Math.abs(point.demand) > Math.abs(points[peak - first].demand)) peak = tick
  }
  if (!points.length) return null
  const extent = Math.max(180, Math.ceil(Math.abs(degrees(points[peak - first].error)) / 45) * 45)
  return { points, peak, capped, extent }
}

export const servoMarkup = `
  <section class="servoLab" aria-label="Position servo model" hidden>
    <details id="servoDetails">
      <summary>Servo curve <span id="servoCount"></span></summary>
      <div class="servoMath">
        <svg aria-hidden="true" viewBox="0 0 296 150">
          <text x="8" y="13">Torque (N·m)</text>
          <text x="5" y="34">+0.96</text>
          <text x="5" y="108">−0.96</text>
          <path class="servoGrid" d="M52 30H282M52 104H282M52 67H282M167 22V112"/>
          <path class="servoSlope"/>
          <path class="servoCaps"/>
          <circle class="servoDot" r="5"/>
          <text x="52" y="128" text-anchor="middle" id="servoLow"></text>
          <text x="282" y="128" text-anchor="end" id="servoHigh"></text>
          <text x="167" y="128" text-anchor="middle">0°</text>
          <text x="167" y="144" text-anchor="middle">Target − angle</text>
        </svg>
        <div>
          <strong id="servoMoment"></strong>
          <p id="servoLaw"></p>
          <p id="servoStops"></p>
          <p>The target holds for 20 ms. Every 5 ms the servo checks the angle again. The dot shows the first check.</p>
        </div>
      </div>
    </details>
    <button id="servoPeak" aria-controls="servoDetails"></button>
  </section>`

export function servoScope(root, jump) {
  const get = (selector) => root.querySelector(selector)
  const lab = get('.servoLab')
  const peak = get('#servoPeak')
  const moment = get('#servoMoment')
  const law = get('#servoLaw')
  const travel = get('#servoStops')
  const dot = get('.servoDot')
  const details = get('#servoDetails')
  let data, start, motor
  const x = (radians) => 167 + (115 * degrees(radians)) / data.extent
  peak.onclick = () => {
    // A jump from the encoder or queue should reveal the corresponding
    // servo calculation, preserving the chosen walk, time scale and joint.
    root.querySelectorAll('.probeKey')[3].click()
    details.open = true
    jump(data.peak)
  }
  function bind(record, index, first, end) {
    data = servoWindow(record, index, first, end)
    lab.hidden = !data
    if (!data) return
    start = first
    motor = index
    peak.textContent = 'Peak demand · ' + seconds(data.peak)
    get('#servoCount').textContent =
      ' · ' + data.capped + ' of ' + data.points.length + ' samples capped'
    get('#servoLow').textContent = '−' + data.extent + '°'
    get('#servoHigh').textContent = '+' + data.extent + '°'
    const low = x(-limit / gain)
    const high = x(limit / gain)
    get('.servoSlope').setAttribute('d', 'M' + low + ' 104L' + high + ' 30')
    get('.servoCaps').setAttribute('d', 'M52 104H' + low + 'M' + high + ' 30H282')
  }
  function show(tick) {
    if (!data) return
    const point = data.points[tick - start]
    dot.setAttribute('visibility', point ? 'visible' : 'hidden')
    if (!point) {
      moment.textContent = 'Final pose · no command'
      law.textContent = 'Step back to see the last correction.'
      travel.textContent = ''
      return
    }
    const { error, torque, demand, limited, target } = point
    const [low, high] = stops[motor]
    dot.setAttribute('cx', x(error))
    dot.setAttribute('cy', 67 - (37 * torque) / limit)
    moment.textContent = seconds(tick) + (limited ? ' · Torque capped' : ' · Proportional control')
    law.textContent =
      'Each radian of error asks for ' +
      gain +
      ' N·m. ' +
      (limited
        ? 'The servo asks for ' +
          demand.toFixed(3) +
          ' N·m but can apply only ' +
          torque.toFixed(2) +
          ' N·m.'
        : 'Beyond about ' +
          Math.round(degrees(limit / gain)) +
          '° of error, more error gives no extra torque.')
    const outside = degrees(target) < low || degrees(target) > high
    travel.textContent =
      'Hinge stops · ' +
      low +
      '° to ' +
      high +
      '°. ' +
      (outside
        ? 'The target is beyond a stop. The hinge resists further travel.'
        : 'These soft stops constrain motion. The target has its own ±10 rad limit.')
  }
  return { bind, show }
}
