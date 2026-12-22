import { responseEvidence } from './response.js'
import { HZ } from './contract.js'
import { motionMetrics, horizon } from './horizon.js'
import { distribution } from './run-log.js'
import { centimetres } from './paired.js'
import { seconds } from './evidence.js'

// Exports cover the selected controller, or the full control and intervention triplet.
// Never attribute stored timings to a browser that only decoded an archive.
export function diagnostics({ log, source, original, control, alternative, first }) {
  const runs = {}
  for (const [role, record] of Object.entries({ original, control, alternative })) {
    if (!record) continue
    runs[role] = {
      traceHash: record.traceHash,
      inferenceMs:
        source === 'worker' && record.latency?.length === horizon(record)
          ? distribution(record.latency)
          : null,
      motion: motionMetrics(record)
    }
  }
  const response = Number.isInteger(first)
    ? responseEvidence({ original, control, alternative, first })
    : null
  return { version: 2, source, hz: HZ, ...log.report(), runs, response }
}

export function exportTrial(context) {
  const { log, pair, ...trial } = context
  return { ...trial, diagnostics: diagnostics(context) }
}

function add(parent, tag, text) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  parent.append(node)
  return node
}

function motionTable(host, runs, duration) {
  const table = add(host, 'table')
  const columns = [runs.original.motion]
  const head = add(add(table, 'thead'), 'tr')
  add(head, 'th', duration + ' s')
  add(head, 'th', runs.alternative ? 'Original' : 'Walk')
  if (runs.alternative) {
    columns.push(runs.alternative.motion)
    add(head, 'th', 'Without')
  }
  const body = add(table, 'tbody')
  function row(title, value) {
    const tr = add(body, 'tr')
    add(tr, 'th', title).scope = 'row'
    for (const metric of columns) add(tr, 'td', value(metric))
  }
  row('Forward', (m) => centimetres(m.forwardM, 0.45) + ' cm')
  row('Of request', (m) =>
    m.progressRatio === null ? '—' : (m.progressRatio * 100).toFixed(1) + '%'
  )
  row('Speed error', (m) => m.velocityRmseMps.toFixed(3) + ' m/s')
  row('Falls', (m) => String(m.falls))
  if (columns.some((m) => m.lossTick !== null)) {
    row('First return', (m) =>
      m.lossTick === null
        ? 'No loss'
        : m.stabilizationS === null
          ? 'None by ' + duration + ' s'
          : m.stabilizationS.toFixed(2) + ' s'
    )
  }
  const target = columns[0].requestedM
  add(
    host,
    'p',
    `Requested ${(100 * target).toFixed(0)} cm. Speed error is the root mean square difference from requested speed along the lab’s forward axis.`
  )
}

export function runDetails(host, context, seek) {
  const section = add(host, 'details')
  section.className = 'run-details'
  add(section, 'summary', 'Motion & timing')
  const content = add(section, 'div')
  section.ontoggle = () => {
    if (!section.open) return
    const { source, spans, investigationId, runs } = diagnostics(context)
    const m = runs.original.motion
    content.replaceChildren()
    motionTable(content, runs, horizon(context.original) / HZ)
    if (runs.alternative)
      add(content, 'p', '“Without” shows the same walk without the selected disturbance.')
    if (m.lossTick !== null || runs.alternative?.motion.lossTick != null) {
      add(
        content,
        'p',
        'Exploratory balance check. Loss begins at 20° of tilt for five samples. Return requires half a second within 10° and at least 2 cm of forward movement. A return never erases a fall.'
      )
      for (const [tick, label] of [
        [m.lossTick, 'First sustained lean'],
        [m.stableTick, 'Stable progress confirmed'],
        [m.fallRecoveryTick, 'Stable after fall']
      ]) {
        if (tick === null || (tick === m.stableTick && label === 'Stable after fall')) continue
        const button = add(content, 'button', seconds(tick) + ' · ' + label)
        button.dataset.tick = tick
        button.onclick = () => seek(tick)
      }
    }
    const inference = runs.original.inferenceMs
    add(
      content,
      'p',
      source === 'recorded'
        ? 'Recorded replay. No inference was needed to open this walk.'
        : inference
          ? 'Policy inference p95 · ' +
            inference.p95.toFixed(2) +
            ' ms over ' +
            inference.n +
            ' steps.'
          : 'Inference timing unavailable.'
    )
    const work = spans.findLast(
      (s) => s.status === 'ok' && ['replay', 'session.replay', 'comparison', 'trial'].includes(s.name)
    )
    if (work)
      add(
        content,
        'p',
        work.name === 'comparison'
          ? 'Comparison checks · ' + work.durationMs.toFixed(1) + ' ms'
          : (work.name === 'session.replay' ? 'Recheck session walk' : work.name === 'replay' ? 'Read and verify' : 'Load and verify trial') +
              ' · ' +
              work.durationMs.toFixed(1) +
              ' ms'
      )
    add(content, 'small', 'Run ' + investigationId.slice(0, 8) + ' · Full log in Export trace')
  }
}
