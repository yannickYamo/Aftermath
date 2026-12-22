import { supportedServo, servoDrive, servoTarget, gain, limit, stops } from './servo.js'
import { HOME, HZ } from './contract.js'
import joints from './joints.json' with { type: 'json' }
import { sensors, selected } from './faults.js'

const seconds = (tick) => (tick / HZ).toFixed(2) + ' s'
const degrees = (rad) => +((rad * 180) / Math.PI).toFixed(1)
const angle = (rad) => degrees(rad) + '°'
const rate = (v) => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2)) + ' rad/s'
const jointName = (key) => key.replaceAll('_', ' ').replace(/^./, (s) => s.toUpperCase())

// The tracker and the gait controller run at different rates. Display the
// observation that actually went into the decision, even on a delayed run.
export function sensorPanel(container, runtime = () => null) {
  container.innerHTML = `<section class="pathSensors" aria-label="Sensor readings for the selected duck">
    <div class="psClock" data-ps="clock"></div>
    <dl class="psSignals">
      <div><dt data-ps="target"></dt><dd data-ps="bearing"></dd></div>
      <div><dt>Turn request</dt><dd data-ps="turn"></dd></div>
      <div><dt>Gyro · body Z</dt><dd data-ps="gyro"></dd></div>
    </dl>
    <details>
      <summary>Follow one command <span data-ps="age"></span></summary>
      <div class="psNav">
        <svg viewBox="-54 -54 108 108" role="img" aria-label="Body heading points up. The gold arrow points toward the next target.">
          <circle r="49" fill="var(--instrument)" stroke="var(--line)"/>
          <path d="M-48 0H48M0-48V48" stroke="var(--muted)" stroke-dasharray="3 4"/>
          <path d="M0-32L10 10 0 4 -10 10Z" fill="var(--teal)"/>
          <g data-heading stroke="var(--gold)" stroke-width="3" fill="none"><path d="M0 0V-43M-6-35L0-43 6-35"/></g>
        </svg>
        <div><b>Two simulated tags · 25 Hz</b>
        <p data-ps="position"></p>
        <p data-ps="rule"></p></div>
      </div>
      <div class="psArrow">↓ <span data-ps="speed"></span></div>
      <div class="psInputs">
        <div><b>IMU · 6</b><span data-ps="imu"></span></div>
        <div><b>Encoders · 28</b><span data-ps="encoder"></span></div>
        <div><b>Memory · 14</b><span data-ps="memory">Last actions</span></div>
      </div>
      <div class="psNetwork">↓ &nbsp; 48 readings &amp; actions + 3 commands + 10 fixed zeros → gait network · 50 Hz</div>
      <label class="psSelect">Motor <select>${joints.map((j, i) => '<option value="' + i + '">' + jointName(j) + '</option>').join('')}</select></label>
      <div class="psPlotLabel"><span>Applied target</span><span>Actual angle</span><span data-ps="extent"></span></div>
      <svg class="psPlot" viewBox="0 0 340 60" preserveAspectRatio="none" role="img" aria-label="Applied motor target and physical joint angle on the same scale, sampled from this delivery"></svg>
      <button id="plotJoint">Inspect this motor on the timeline ↗</button>
      <dl class="psJoints">
        <div><dt>Encoder</dt><dd data-ps="knee"></dd></div>
        <div><dt>New target</dt><dd data-ps="request"></dd></div>
        <div><dt>Applied</dt><dd data-ps="applied"></dd></div>
        <div><dt>Joint angle</dt><dd data-ps="actual"></dd></div>
      </dl>
      <div class="psDrive" hidden>
        <div><b>Position servo</b><span data-ps="torque"></span></div>
        <div class="psScale" aria-hidden="true"><i></i></div>
        <p data-ps="drive"></p>
        <p data-ps="limits"></p>
      </div>
      <p data-ps="sample"></p>
      <p>New targets wait 20 ms. At the final pose the last command stays visible.</p>
    </details>
  </section>`
  const fields = Object.fromEntries(
    Array.from(container.querySelectorAll('[data-ps]'), (n) => [n.dataset.ps, n])
  )
  const set = (key, text) => {
    if (fields[key].textContent !== text) fields[key].textContent = text
  }
  const motor = container.querySelector('select')
  const drive = container.querySelector('.psDrive')
  const needle = drive.querySelector('i')
  motor.value = String(joints.indexOf('left_knee'))
  const plot = container.querySelector('.psPlot')
  let last, currentPolicy, plotted, joint, currentTrial, cursor
  // Draw the two sampled signals once per joint selection. Do not invent
  // a target at termination. The final pose can outlast the last command.
  function graph(trial, i, tick) {
    if (trial !== plotted || i !== joint) {
      plotted = trial
      joint = i
      const x = (t) => (340 * t) / trial.tick
      const actual = trial.frames.map((f) => [f.tick, f.qpos[7 + 2 * i]])
      const applied = trial.frames.map((f) => [f.sensors.tick, servoTarget(f.sensors.ctrl[i])])
      const extent = Math.max(0.05, ...[...actual, ...applied].map((pair) => Math.abs(pair[1])))
      set('extent', '±' + angle(extent))
      const line = (values) =>
        values
          .map(([t, v]) => x(t).toFixed(2) + ',' + (30 - (26 * v) / extent).toFixed(2))
          .join(' ')
      plot.innerHTML = `<path d="M0 30H340" stroke="var(--line)"/><polyline points="${line(applied)}" stroke="var(--teal)" stroke-dasharray="4 3"/><polyline points="${line(actual)}" stroke="var(--gold)"/><path d="M0 0V60" stroke="var(--ink)"/>`
      cursor = plot.lastElementChild
    }
    cursor.setAttribute('transform', 'translate(' + (340 * tick) / trial.tick + ' 0)')
  }
  const render = (frame, trial, force = false, tick = frame.tick) => {
    const policy = trial.policy
    currentTrial = trial
    const s = frame.sensors
    container.hidden = !s
    if (!s) return
    if (!force)
      set(
        'clock',
        (frame.tick === tick ? 'Pose ' : 'Held pose ') +
          seconds(frame.tick) +
          ' · Command ' +
          seconds(s.tick)
      )
    if (!force && frame === last && currentPolicy === policy) return
    last = frame
    currentPolicy = policy
    const straight = s.error == null,
      bearing = straight ? 0 : degrees(s.error)
    container.querySelector('[data-heading]').setAttribute('transform', 'rotate(' + -bearing + ')')
    set('target', straight ? 'Start' : s.target == null ? 'To dock' : 'To point ' + s.target)
    set(
      'bearing',
      straight
        ? 'Straight'
        : bearing === 0
          ? 'Ahead'
          : Math.abs(bearing) + '° ' + (bearing > 0 ? 'left' : 'right')
    )
    set('turn', rate(frame.yaw))
    set('gyro', rate(s.gyro))
    set('age', (s.lag ? s.lag * 20 + ' ms lag · ' : '') + seconds(s.tick))
    set(
      'position',
      Math.round(100 * s.x) +
        ', ' +
        Math.round(100 * s.y) +
        ' cm · ' +
        angle(s.heading) +
        ' at ' +
        seconds(s.trackerTick)
    )
    set(
      'rule',
      straight
        ? 'First second · straight'
        : frame.speed === 0
          ? 'Dock within 8 cm · stop'
          : s.error.toFixed(2) + ' rad × ' + policy.gain.toFixed(2) + ' gain · limit ±1.2 rad/s'
    )
    set(
      'speed',
      (straight || !frame.speed
        ? ''
        : +(100 * policy.speed).toFixed(1) +
          ' cm/s cruise × ' +
          (frame.speed / policy.speed).toFixed(2) +
          ' → ') +
        +(100 * frame.speed).toFixed(1) +
        ' cm/s forward'
    )
    const i = +motor.value
    const delayed = (idx) => s.lag && selected(s.sensor ?? 'all', idx)
    const stamp = (idx) => seconds(s.tick - (delayed(idx) ? s.lag : 0))
    const obs = s.obs
    const actual = frame.qpos?.[7 + 2 * i]
    const enabled = !!(obs && s.action && s.ctrl && actual != null)
    container.querySelector('#plotJoint').hidden = !enabled
    motor.disabled = !enabled
    plot.hidden = !enabled
    if (enabled) graph(trial, i, frame.tick)
    // A terminal pose carries the prior command for context. Mixing their
    // timestamps would fabricate a drive sample at the stop.
    drive.hidden = !enabled || !supportedServo(runtime())
    if (!drive.hidden) {
      const [low, high] = stops[i]
      set(
        'limits',
        'Motor cap ±' +
          limit +
          ' N·m · soft stops ' +
          low +
          '° to ' +
          high +
          '°. Actuator only. Contact and loads also affect motion.'
      )
      const terminal = frame.tick !== s.tick
      needle.hidden = terminal
      if (terminal) {
        set('torque', 'End of run')
        set('drive', 'Scrub back to inspect the last active drive sample.')
      } else {
        const { error, torque, limited } = servoDrive(s.ctrl[i], actual)
        set('torque', torque.toFixed(3) + ' N·m' + (limited ? ' · capped' : ''))
        set(
          'drive',
          'Applied target − angle = ' +
            error.toFixed(3) +
            ' rad. Multiply by ' +
            gain +
            ' N·m/rad for requested torque at the first 5 ms step.'
        )
        needle.style.width = Math.abs(torque / limit) * 50 + '%'
        needle.style.left = 50 + Math.min(0, torque / limit) * 50 + '%'
      }
    }
    const values = enabled
      ? [HOME[i] + obs[6 + i], Math.fround(HOME[i] + s.action[i]), servoTarget(s.ctrl[i]), actual]
      : [s.knee, s.request, s.applied, s.actual]
    for (const [j, key] of ['knee', 'request', 'applied', 'actual'].entries())
      set(key, angle(values[j]))
    if (obs) {
      set('memory', 'Last offset ' + angle(obs[34 + i]))
      set('imu', 'Gravity Z ' + obs[5].toFixed(2) + ' · ' + stamp(5))
      set('encoder', rate(obs[20 + i]) + ' · ' + stamp(20 + i))
    }
    set(
      'sample',
      (s.lag
        ? (s.sensor === 'all' ? 'All gait readings' : (sensors[s.sensor] ?? 'Gait readings')) +
          ' delayed · '
        : '') +
        'Encoder ' +
        stamp(6 + i) +
        ' → decision ' +
        seconds(s.tick) +
        ' · pose ' +
        seconds(frame.tick)
    )
  }
  motor.onchange = () => {
    if (last) render(last, currentTrial, true)
  }
  return render
}
