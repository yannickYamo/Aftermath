import { HZ } from './contract.js'
import { describe, names, seconds } from './evidence.js'
import { feedbackSample } from './feedback.js'
import { centimetres } from './paired.js'
import { readings } from './telemetry.js'

const guide = {
  'Trunk tilt':
    'Zero means upright. A high spike can be a wobble. A fall requires five samples in a row at or above the threshold (about 68.8°).',
  'Distance off center':
    'Distance from the center line, to either side. The robot must finish less than 20 cm from it.',
  'Forward travel':
    'Net progress from the start. Backward steps reduce it. The robot needs at least 45 cm at the finish.',
  'Requested speed':
    'The forward speed sent to the walking network. The robot can still move after a stop request. Check Forward to see how far it went.'
}

function verdict({ fall, completed, x, lateral }) {
  if (fall !== null) return 'Fell at ' + seconds(fall)
  if (completed) return 'Completed'
  return x < 0.45 && Math.abs(lateral) >= 0.2
    ? 'Short and off course'
    : x < 0.45
      ? 'Short of goal'
      : 'Off course'
}

function finish(outcome) {
  if (outcome.fall !== null) return verdict(outcome)
  const { x, lateral } = outcome
  const direction = x < 0 ? ' cm backward' : ' cm forward'
  return (
    verdict(outcome) +
    ' · ' +
    centimetres(Math.abs(x), 0.45) +
    direction +
    ' · ' +
    centimetres(Math.abs(lateral)) +
    ' cm off center'
  )
}

// Always pair the same simulation ticks. Two separate peak values can
// describe entirely different steps. Keep the earliest tie on a plateau.
function landmark({ lines, signal }) {
  const [a, b] = lines
  const difference = (i) => (b ? Math.abs(a[i] - b[i]) : a[i])
  let tick = 0
  for (let i = 1; i < a.length; ++i) {
    if (difference(i) > difference(tick)) tick = i
  }
  if (b && !difference(tick)) return null
  const value = difference(tick)
  const magnitude = value > 0 && value < 0.05 ? 'under 0.05' : value.toFixed(1)
  return {
    tick,
    text: (b ? 'largest gap' : 'peak') + ' · ' + magnitude + signal.unit + ' at ' + seconds(tick)
  }
}

function question(context) {
  const { pair, alternative, original, selected } = context
  if (pair)
    return 'Both faced the same disturbance. Current asks for a steady pace. Update can slow down from the first step. Switch robots to see the same instant.'
  const { scenario, identity } = original
  const changes = {
    push: identity.secondAt ? 'both pushes' : 'the push',
    platform: 'the platform motion',
    sticky: 'the foot adhesion',
    slip: 'the loss of grip',
    delay: 'the added sensor lag'
  }
  if (scenario === 'compound') {
    const { events, remove } = identity.input
    const other = new Intl.ListFormat('en').format(
      events.filter((e) => e.kind !== remove).map((e) => changes[e.kind])
    )
    if (!other)
      return `Same starting state and walking policy. The replay removes ${changes[remove]}.`
    return alternative
      ? `Both walks keep ${other}. The replay removes only ${changes[remove]}.`
      : `Test whether removing ${changes[remove]} changes the finish while keeping ${other}.`
  }
  if (alternative)
    return `Same starting state and walking policy. The replay removes ${changes[scenario]}. Look for where the lines separate.`
  if (selected)
    return 'This is one trial from the policy study. Compare completion across many trials before choosing a controller.'
  if (scenario === 'clean')
    return 'Watch the natural sway of a step. Then try Slick floor to see how much lean the robot can recover from.'
  return 'One walk shows what happened. Test the explanation to see whether the outcome changes without the disturbance.'
}

function headline(outcomes, pair) {
  const [a, b] = outcomes
  if (!b) return a.completed ? 'Walk completed' : verdict(a)
  if (a.completed === b.completed)
    return a.completed ? 'Both walks completed' : 'Both missed the goal'
  if (pair) return a.completed ? 'Only Current completed' : 'Only Update completed'
  return a.completed ? 'Only the original completed' : 'Only the replay completed'
}

// The active duck can swap while the two lines retain their identities.
// Use plotData as the authority for values, series order and selection.
export function explainWalk(context, { data, tick }) {
  const { pair, original, alternative, selected } = context
  const records = pair ? [pair.base, pair.candidate] : [original, alternative].filter(Boolean)
  const values = readings(data, tick)
  const outcomes = records.map(({ rows }) => describe(rows))
  const both = records.length === 2
  const events = original.identity.input?.events
  const condition =
    original.scenario !== 'compound'
      ? names[original.scenario]
      : events.length === 1
        ? data.labels[0]
        : events
            .map((e) => (e.kind === 'push' && e.fromDeg != null ? 'Push' : names[e.kind]))
            .join(' + ')
  const labels = both ? data.labels.slice() : [condition]
  if (both && original.scenario === 'compound' && !labels[1]) {
    const { events, remove } = original.identity.input
    labels[1] =
      events.length === 1
        ? 'Undisturbed'
        : events
            .filter((e) => e.kind !== remove)
            .map((e) => names[e.kind])
            .join(' + ')
  }
  const lines = records.map((record, i) => ({
    label: labels[i],
    color: both && i === 0 ? 'Blue-green · dashed' : 'Yellow · solid',
    value: values[i],
    result: finish(outcomes[i]),
    visible: !!pair && data.active === i,
    record
  }))
  return {
    lines,
    title: headline(outcomes, pair),
    selected,
    question: question(context),
    meaning: guide[data.signal.name],
    jump: landmark(data),
    end: seconds(original.rows.at(-1).tick)
  }
}

const angle = (radians) => ((radians * 180) / Math.PI).toFixed(1) + '°'

function motorExample({ record, label }, tick) {
  // The terminal pose has no action. Show the final issued command instead.
  const step = Math.min(tick, record.rows.length - 2)
  const sample = feedbackSample(record, step, 'left_knee')
  const row = record.rows[step]
  const age = ((step - sample.source) * 1000) / HZ
  const speed = (row.obs[48] * 100).toFixed(2)
  return `${label} at ${seconds(step)} · ${speed} cm/s requested · ${age} ms delay on the knee position. Left knee measured ${angle(sample.actual)}. Current target ${angle(sample.applied)}, next target ${angle(sample.requested)}.`
}

function supervisor(lines, selected, tick) {
  const controlled = lines.find(({ record }) => record.identity.weights)
  if (!controlled)
    return 'The speed request stays fixed at 20 cm/s here. The walking network still adjusts joint targets every step.'
  const [bias, tilt, rate] = controlled.record.identity.weights.map((weight) => weight.toFixed(4))
  const source = selected?.policy === 'rule' ? 'Hand-set' : 'Learned'
  // Use the network input, which can lag behind the current physical pose.
  const rows = controlled.record.rows
  const step = Math.min(tick, rows.length - 2)
  const { obs } = rows[step]
  const lean = Math.acos(Math.min(1, Math.max(-1, -obs[5])))
  const gyro = Math.hypot(obs[0], obs[1], obs[2])
  return `${source} coefficients for ${controlled.label} (rounded) · bias ${bias}, lean gain ${tilt}, rate gain ${rate}. At ${seconds(step)}, the controller read ${lean.toFixed(3)} rad of tilt and ${gyro.toFixed(3)} rad/s of angular speed. It requested ${(obs[48] * 100).toFixed(2)} cm/s.`
}

// A large tilt gap can be unrelated to the lost task. Point to the scoring
// measurement as well as the largest gap in the currently selected signal.
export function decisiveMoment(lines) {
  const rows = lines.map(({ record }) => record.rows)
  const end = rows[0].length - 1
  const scores = rows.map(describe)
  const fall = scores.map((s) => s.fall).filter((t) => t != null)
  if (fall.length) return { key: 'tilt', tick: Math.min(...fall), label: 'Inspect fall onset' }
  if (scores.some((s) => s.x < 0.45))
    return { key: 'travel', tick: end, label: 'Check the 45 cm goal' }
  return { key: 'side', tick: end, label: 'Check the 20 cm side limit' }
}

export function openExplore(dialog, context, snapshot, seek, seekSignal) {
  const { lines, title, selected, question, meaning, jump, end } = explainWalk(context, snapshot)
  const { data, tick } = snapshot
  const section = document.createElement('section')
  section.id = 'exploreGuide'
  section.setAttribute('aria-labelledby', 'exploreTitle')
  section.innerHTML = `
    <small></small><h2 id="exploreTitle"></h2><p></p>
    <div class="exploreReadout">
      <h3></h3><p></p><ul></ul>
    </div>
    <div class="exploreJump"></div>
    <details><summary>How is a walk scored?</summary>
      <p>Finish at least 45 cm forward and less than 20 cm off center, with no fall. A fall starts at the first of five consecutive trunk angles ≥ 1.2 radians (about 68.8°). Standing still misses the distance goal.</p>
      <p>MuJoCo simulates contacts and joint motion. Servo electronics, battery and heat can change real outcomes. One walk cannot establish hardware reliability.</p>
    </details>
    <details><summary>What moves the robot?</summary>
      <p>Every 20 ms, Microduck’s VelStand network reads its sensors and a speed request. It proposes 14 joint angles as offsets from the home pose. Motors follow the previous proposal for four 5 ms physics steps. Contacts and inertia determine what actually moves.</p>
      <div class="exploreMotor"></div>
      <p><strong>61 inputs</strong> · 3 gyro speeds, 3 gravity components, 14 joint offsets, 14 joint speeds, 14 previous actions and 13 commands. Only the forward command is used here. Lag affects only the chosen readings within the first 34 inputs.</p>
      <p>VelStand normalizes the inputs and applies three hidden layers with ELU activations, followed by a linear output layer.</p>
    </details>
    <details><summary>What was trained? Show the math</summary>
      <p><strong>Walking</strong> · The pretrained VelStand walking policy comes from Microduck RL. Its network stays fixed throughout these trials. Aftermath tests a supervisor that can change one input, the forward speed request.</p>
      <p><strong>Speed control</strong> · Current requests 20 cm/s. Rule uses three hand-set coefficients. The learned version fits those three numbers using simulated walks.</p>
      <code>speed = 20 × clamp(bias − lean gain × tilt − rate gain × |gyro|, 0, 1) cm/s</code>
      <p>Tilt is the angle from upright, in radians, measured from the gravity direction. |gyro| is angular speed in rad/s across all three axes. Clamping keeps the request between stop and full speed.</p>
      <p class="exploreWeights"></p>
      <p><strong>How Update was chosen</strong> · In the moderate study, cross-entropy search scored eight sets of coefficients, sampled six more around the best three and tested three finalists on separate validation timings. The score rewarded progress and penalized lateral drift, lean and slowing down.</p>
      <p>We froze the winner before checking completion on held-out timings and combined disturbances. A gain on one walk can hide losses on others. See Compare policies for the decision.</p>
    </details>`
  section.querySelector('small').textContent = 'OUTCOME AT ' + end
  section.querySelector('h2').textContent = title
  section.querySelector('p').textContent = question
  section.querySelector('h3').textContent = data.signal.name + ' at ' + seconds(tick)
  section.querySelector('.exploreReadout p').textContent = meaning
  for (const line of lines) {
    const item = document.createElement('li')
    item.innerHTML = '<div><b></b><span></span></div><strong></strong><p></p>'
    item.querySelector('b').textContent = line.label + (line.visible ? ' · On screen' : '')
    item.querySelector('span').textContent = line.color
    item.querySelector('strong').textContent = line.value
    item.querySelector('p').textContent = line.result
    section.querySelector('ul').append(item)
    const example = document.createElement('p')
    example.textContent = motorExample(line, tick)
    section.querySelector('.exploreMotor').append(example)
  }
  if (lines.length > 1) {
    const hint = document.createElement('p')
    hint.textContent = jump
      ? 'Shading shows the gap at each instant. Overlapping lines can look like one.'
      : 'Both traces match on this signal. Try another signal.'
    section.querySelector('.exploreReadout').append(hint)
  }
  section.querySelector('.exploreWeights').textContent = supervisor(lines, selected, tick)
  if (jump) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = 'Jump to ' + jump.text
    button.onclick = () => {
      dialog.close()
      seek(jump.tick)
    }
    section.querySelector('.exploreJump').append(button)
  }
  if (seekSignal) {
    const point = decisiveMoment(lines)
    const check = document.createElement('button')
    check.id = 'exploreOutcome'
    check.textContent = point.label + ' · ' + seconds(point.tick)
    check.onclick = () => {
      dialog.close()
      seekSignal(point.key, point.tick)
    }
    section.querySelector('.exploreJump').prepend(check)
  }
  dialog.querySelector('article').replaceChildren(section)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
