// Local observer worksheet only. No browser tracking, identifiers or free text.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const rubric = ['sharedStart', 'oneChange', 'originalOutcome', 'alternativeOutcome']
export const obstacles = [
  'none',
  'loading',
  'controls',
  'disturbance',
  'comparison',
  'interpretation',
  'input',
  'error',
  'other'
]
const blank = {
  firstVisit: null,
  device: null,
  input: null,
  mode: null,
  walkMs: null,
  startMs: null,
  comparisonMs: null,
  elapsedMs: null,
  end: null,
  helped: null,
  firstObstacle: null,
  sharedStart: null,
  oneChange: null,
  originalOutcome: null,
  alternativeOutcome: null
}

// Fingerprint the versions actually shown to visitors, including the
// live runtime. Never use a Git commit alone to identify a local build.
export function visitorBuild(read = readFileSync) {
  const hash = createHash('sha256')
  for (const path of [
    'docs/visitors.md',
    'experiments/observe.js',
    'experiments/visitors.js',
    'backend/serve.py',
    'dist/index.html',
    'dist/live.html',
    'dist/worker.js',
    'dist/mujoco.js',
    'dist/mujoco.wasm',
    'dist/tensors.json'
  ])
    hash.update(path).update(createHash('sha256').update(read(path)).digest())
  return hash.digest('hex')
}
export function worksheet(build = null) {
  return {
    build,
    consecutive: null,
    visits: Array.from({ length: 10 }, (_, i) => ({ slot: i + 1, ...blank }))
  }
}

function check(condition, message) {
  if (!condition) throw Error(message)
}

function fields(value, keys) {
  return (
    value &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  )
}

const duration = (ms) => Number.isSafeInteger(ms) && ms > 0
function score(row, index) {
  const slot = index + 1
  const checkSlot = (ok, field) => check(ok, 'Check slot ' + slot + ' · ' + field)
  checkSlot(fields(row, ['slot', ...Object.keys(blank)]), 'missing or unexpected fields')
  checkSlot(row.slot === slot && row.firstVisit === true, 'order and first visit')
  checkSlot(
    ['phone', 'desktop'].includes(row.device) &&
      ['keyboard', 'pointer', 'touch'].includes(row.input) &&
      ['offline', 'live'].includes(row.mode),
    'device, input and mode'
  )
  checkSlot(obstacles.includes(row.firstObstacle), 'first obstacle')
  checkSlot(['explained', 'timeout', 'abandoned', 'error', 'loadFailure'].includes(row.end), 'end')
  checkSlot(
    ['helped', ...rubric].every((k) => typeof row[k] === 'boolean'),
    'help and rubric'
  )
  const { walkMs, startMs, comparisonMs, elapsedMs, end, helped } = row
  if (end === 'loadFailure') {
    checkSlot(
      [walkMs, startMs, comparisonMs, elapsedMs].every((t) => t === null),
      'load failure timestamps'
    )
  } else {
    checkSlot(
      duration(walkMs) && duration(elapsedMs) && elapsedMs <= 60000,
      'walking and elapsed times'
    )
    checkSlot(end !== 'timeout' || elapsedMs === 60000, 'timeout')
    checkSlot(startMs === null || (duration(startMs) && startMs <= elapsedMs), 'start time')
    checkSlot(
      comparisonMs === null ||
        (startMs !== null &&
          duration(comparisonMs) &&
          comparisonMs >= startMs &&
          comparisonMs <= elapsedMs),
      'comparison time'
    )
  }
  checkSlot(comparisonMs !== null || rubric.every((k) => row[k] === false), 'no comparison visible')
  const started = !helped && startMs !== null
  const explained =
    started && end === 'explained' && comparisonMs !== null && rubric.every((k) => row[k])
  checkSlot(explained || row.firstObstacle !== 'none', 'record the first obstacle for missed tasks')
  return { ...row, started, explained }
}

// Only a consecutive prefix of complete observations may precede the blank
// slots. An interrupted or externally edited attempt needs human review.
export function nextSlot(sheet, build) {
  check(fields(sheet, ['build', 'consecutive', 'visits']) && sheet.build === build,
    'Worksheet belongs to another build or protocol. Preserve it separately.')
  check(sheet.consecutive === null && Array.isArray(sheet.visits) && sheet.visits.length === 10,
    'Closed or invalid worksheet. Do not replace participants.')
  let next = 0
  for (const [i, row] of sheet.visits.entries()) {
    if (fields(row, ['slot', ...Object.keys(blank)]) && row.slot === i + 1 &&
        Object.keys(blank).every((key) => row[key] === null)) continue
    check(i === next, 'Missing earlier observation')
    score(row, i)
    next++
  }
  return next
}

function timing(values) {
  const sorted = values.filter((v) => v !== null).sort((a, b) => a - b)
  const n = sorted.length
  return {
    n,
    medianMs: n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null
  }
}

function counts(rows, key) {
  return Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r[key])).map(([k, list]) => [k, list.length])
  )
}

function summarize(rows) {
  return {
    visits: rows.length,
    started: rows.filter((r) => r.started).length,
    explained: rows.filter((r) => r.explained).length,
    assisted: rows.filter((r) => r.helped).length,
    ends: counts(rows, 'end'),
    firstObstacles: counts(rows, 'firstObstacle'),
    modes: counts(rows, 'mode'),
    inputs: counts(rows, 'input'),
    firstWalkingFrame: timing(rows.map((r) => r.walkMs)),
    unaidedStart: timing(rows.filter((r) => r.started).map((r) => r.startMs)),
    correctExplanation: timing(rows.filter((r) => r.explained).map((r) => r.elapsedMs))
  }
}

export function evaluateVisitors(sheet) {
  check(
    fields(sheet, ['build', 'consecutive', 'visits']) &&
      sheet.consecutive === true &&
      Array.isArray(sheet.visits) &&
      sheet.visits.length === 10,
    'Need ten consecutive first visits'
  )
  const rows = Array.from(sheet.visits, score)
  const overall = summarize(rows)
  check(
    rows.some((r) => r.device === 'phone') &&
      rows.some((r) => r.device === 'desktop') &&
      rows.some((r) => r.input === 'keyboard'),
    'Need phone, desktop and keyboard coverage'
  )
  const byDevice = Object.fromEntries(
    ['phone', 'desktop'].map((device) => [
      device,
      summarize(rows.filter((r) => r.device === device))
    ])
  )
  return {
    decision: overall.started >= 9 && overall.explained >= 9 ? 'PASS' : 'HOLD',
    overall,
    byDevice
  }
}

export function evaluateLocalVisitors(sheet, fingerprint = visitorBuild) {
  check(
    typeof sheet?.build === 'string' &&
      /^[0-9a-f]{64}$/.test(sheet.build) &&
      sheet.build === fingerprint(),
    'Missing or stale visitor build'
  )
  return evaluateVisitors(sheet)
}

export function visitorCLI(args, output = console, fingerprint = visitorBuild) {
  let data
  try {
    if (args.length === 2 && args[0] === '--template') {
      writeFileSync(args[1], JSON.stringify(worksheet(fingerprint()), null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600
      })
      return 0
    }
    if (args.length !== 1 || args[0].startsWith('-')) throw Error('usage')
    data = JSON.parse(readFileSync(args[0], 'utf8'))
  } catch {
    output.error(
      'Build the lab first. Use visitors.js [--template] FILE with readable JSON or a new template path.'
    )
    return 2
  }
  try {
    const result = evaluateLocalVisitors(data, fingerprint)
    output.log(JSON.stringify(result, null, 2))
    return result.decision === 'HOLD' ? 1 : 0
  } catch (error) {
    // Validation errors identify the worksheet slot, never its contents.
    output.error(error.message)
    return 2
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = visitorCLI(process.argv.slice(2))
