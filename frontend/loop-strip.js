import { servoTarget, supportedServo } from './servo.js'
import { HOME, HZ } from './contract.js'
import joints from './joints.json' with { type: 'json' }
import { seconds, traceLabels } from './evidence.js'
import { responseSummary, inputSignal } from './response.js'

const degrees = (radians) => ((180 * radians) / Math.PI).toFixed(1) + '°'

// Show the target already on the actuator at this tick. The new policy
// output enters the queue and cannot be read as the measured joint angle.
export function loopStrip(button, context, response) {
  const target = supportedServo(context.original.identity) ? servoTarget : (v) => v
  const joint = response?.joint ?? 'left_knee'
  const k = joints.indexOf(joint)
  button.querySelector('.channelName').textContent =
    (context.alternative ? 'Original · ' : '') + joint.replaceAll('_', ' ')
  const [age, applied, measured] = button.querySelectorAll('output')
  return (row) => {
    age.textContent = row.ctrl ? (1000 * row.lag) / HZ + ' ms' : '—'
    applied.textContent = row.ctrl ? degrees(target(row.ctrl[k])) : '—'
    measured.textContent = degrees(row.qpos[7 + 2 * k])
  }
}

// Each row follows the same joint, from readings available to the policy
// to the observed hinge after the first interval under the new target.
export function responseSteps({ original, alternative }, evidence) {
  const { input, action, target, joint, axis, gyro, offset, applied } = evidence
  const signal = inputSignal(evidence)
  const k = joints.indexOf(joint)
  const requested = offset.map((v) => Math.fround(HOME[k] + v))
  const measured = [original, alternative].map((record) => record.rows[target + 1].qpos[7 + 2 * k])
  if (k < 0 || !measured.every(Number.isFinite)) throw Error('Missing response angle')
  return [
    evidence.readings
      ? [
          input,
          signal.name,
          evidence.readings.map(
            (v) => (v * signal.scale).toFixed(signal.scale === 1 ? 4 : 2) + signal.unit
          )
        ]
      : [input, 'Gyro ' + 'XYZ'[axis] + ' · turn rate', gyro.map((v) => degrees(v) + '/s')],
    [action, 'Controller request', requested.map(degrees)],
    [target, 'Motor target', applied.map(degrees)],
    [target + 1, 'Joint angle', measured.map(degrees)]
  ]
}

export function responseOrder(context, evidence, inspect, dialog = true) {
  const block = document.createElement('section')
  block.className = 'responseOrder'
  const joint = evidence.joint.replaceAll('_', ' ')
  const { order, samples } = responseSummary(evidence)
  const names = traceLabels(context.original)
  const heading = document.createElement('strong')
  heading.textContent = 'First response · ' + joint
  const story = document.createElement('p')
  // Direction is a statement about this sampled axis, never a diagnosis
  // that one gyro channel alone explains the policy's decision.
  const [a, b] = evidence.gyro ?? [0, 0]
  const opposite = a * b < 0 && ![a, b].some((v) => degrees(Math.abs(v)) === '0.0°')
  story.textContent =
    order +
    (evidence.sourceTicks[0] < evidence.input ? ' ' + samples : '') +
    (opposite ? ' The gyro readings show opposite turns on this axis.' : '')
  const legend = document.createElement('div')
  legend.className = 'responseNames'
  for (const name of names) {
    const label = document.createElement('span')
    label.textContent = name
    legend.append(label)
  }
  block.append(heading, story, legend)
  for (const [tick, label, pair] of responseSteps(context, evidence)) {
    const button = document.createElement('button')
    button.dataset.tick = tick
    if (dialog) button.setAttribute('aria-haspopup', 'dialog')
    const time = seconds(tick)
    button.setAttribute(
      'aria-label',
      [
        label,
        time,
        ...pair.map((v, i) => names[i] + ' ' + v),
        dialog ? 'Inspect both walks' : 'Jump to this step'
      ].join(', ')
    )
    button.innerHTML = '<span></span><time></time><b></b><b></b>'
    button.children[0].textContent = label
    button.children[1].textContent = time
    button.children[2].textContent = pair[0]
    button.children[3].textContent = pair[1]
    button.onclick = () => inspect(tick)
    block.append(button)
  }
  const note = document.createElement('p')
  note.textContent =
    'The controller changed this joint’s request most. The motor received it 20 ms later. The last row shows the actual angle.'
  block.append(note)
  return block
}
