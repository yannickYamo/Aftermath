// Operator-only stopwatch. No events, scripts or identifying data from the
// visitor's browser. The observer marks only milestones they actually see.
import { readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { emitKeypressEvents } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { evaluateLocalVisitors, nextSlot, obstacles, visitorBuild, worksheet } from './visitors.js'

const prompt =
  'Can you make Microduck fall, then show what would have happened if one thing had stayed the same?'
const ms = (value) => Math.max(1, Math.round(value))

// One monotonic deadline for the entire task. A late key must never score
// even if the timer callback itself was delayed while the system was busy.
export async function timedTask(row, ask, now, loadAt = now()) {
  if ((await ask('W first walking frame   F load failed', 'wf')) === 'f') {
    row.end = 'loadFailure'
    return
  }
  row.walkMs = ms(now() - loadAt)
  await ask(
    'When controls are ready, read aloud\n“' + prompt + '”\nPress Enter as you finish.',
    '\r'
  )
  const start = now()
  const stops = { e: 'explained', a: 'abandoned', x: 'error' }
  while (!row.end) {
    const step = row.startMs === null ? 's' : row.comparisonMs === null ? 'c' : ''
    const label =
      step === 's'
        ? 'S disturbance selected'
        : step === 'c'
          ? 'C both outcomes visible'
          : 'Comparison marked'
    const key = await ask(
      label + '   E finished explaining   A abandoned   X blocking error',
      step + 'eax',
      start + 60000
    )
    const elapsed = now() - start
    if (!key || elapsed > 60000) {
      row.elapsedMs = 60000
      row.end = 'timeout'
    } else if (key === 's') row.startMs = ms(elapsed)
    else if (key === 'c') row.comparisonMs = ms(elapsed)
    else {
      row.elapsedMs = ms(elapsed)
      row.end = stops[key]
    }
  }
}

// Never silently discard a failed attempt. Save the open slot before loading
// and refuse to advance if a previous operator left an unfinished row.
export async function observe(sheet, { ask, save, build, now = () => performance.now() }) {
  const index = nextSlot(sheet, build)
  const yes = async (question) => (await ask(question + '   Y / N', 'yn')) === 'y'
  if (index < 10) {
    const row = sheet.visits[index]
    if (!(await yes('Visit ' + row.slot + ' of 10 · Consent and first visit confirmed?'))) return
    row.firstVisit = true
    row.device = (await ask('D desktop   P phone', 'dp')) === 'd' ? 'desktop' : 'phone'
    row.input = { k: 'keyboard', t: 'touch', p: 'pointer' }[
      await ask('K keyboard only   T touch   P pointer', 'ktp')
    ]
    row.mode = (await ask('L live   O offline', 'lo')) === 'l' ? 'live' : 'offline'
    await ask(
      'Open the lab and press Enter together. Next mark W for walking or F for load failure.',
      '\r'
    )
    const loadAt = now()
    save(sheet)
    await timedTask(row, ask, now, loadAt)
    save(sheet) // Keep the measured timings even if grading is interrupted.
    row.helped =
      row.end !== 'loadFailure' &&
      (await yes(row.end + ' · ' + row.elapsedMs + ' ms. Did anyone help after the prompt?'))
    const questions = {
      sharedStart: 'Identified the shared starting state?',
      oneChange: 'Named the single change?',
      originalOutcome: 'Described the disturbed outcome correctly?',
      alternativeOutcome: 'Described the alternative correctly?'
    }
    for (const [key, question] of Object.entries(questions))
      row[key] = row.comparisonMs !== null && (await yes(question))
    if (row.end === 'loadFailure') row.firstObstacle = 'loading'
    else {
      const complete =
        row.end === 'explained' && !row.helped && Object.keys(questions).every((key) => row[key])
      const options = complete ? obstacles : obstacles.slice(1)
      const keys = '123456789'.slice(0, options.length)
      row.firstObstacle =
        options[
          keys.indexOf(
            await ask(
              'First obstacle · ' + options.map((v, i) => keys[i] + ' ' + v).join('   '),
              keys
            )
          )
        ]
    }
    nextSlot(sheet, build)
    save(sheet)
    if (index < 9) return
  }
  if (await yes('All ten consecutive first visits retained in order, including failures?')) {
    sheet.consecutive = true
    const result = evaluateLocalVisitors(sheet, () => build)
    save(sheet)
    return result
  }
}

// Write beside the original so rename is atomic. A second observer or editor
// changing the worksheet between prompts must not be overwritten.
export function openStudy(file, build) {
  const read = () => {
    try {
      return readFileSync(file, 'utf8')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return null
    }
  }
  let original = read()
  let sheet
  try {
    sheet = original === null ? worksheet(build) : JSON.parse(original)
  } catch {
    throw Error('Unreadable worksheet. Keep the original and review it locally.')
  }
  function save(value) {
    const data = JSON.stringify(value, null, 2) + '\n'
    const pending = file + '.pending'
    writeFileSync(pending, data, { flag: 'wx', mode: 0o600 })
    try {
      if (read() !== original)
        throw Error('Worksheet changed. Stop and review the saved observations.')
      renameSync(pending, file)
      original = data
    } catch (error) {
      unlinkSync(pending)
      throw error
    }
  }
  return { sheet, save }
}

function ask(label, keys, deadline) {
  console.log('\n' + label)
  return new Promise((resolve, reject) => {
    let timer, countdown
    function finish(key) {
      clearTimeout(timer)
      clearInterval(countdown)
      process.stdin.off('keypress', press)
      if (key === 'quit') reject(Error('Stopped. Review any unfinished slot before continuing.'))
      else resolve(key)
    }
    function press(text, key) {
      if (key?.ctrl && key.name === 'c') return finish('quit')
      if (text?.length === 1 && keys.includes(text.toLowerCase())) finish(text.toLowerCase())
    }
    process.stdin.on('keypress', press)
    if (deadline !== undefined) {
      const tick = () =>
        process.stdout.write(
          '\r' + Math.max(0, Math.ceil((deadline - performance.now()) / 1000)) + ' s left   '
        )
      tick()
      countdown = setInterval(tick, 250)
    }
    if (deadline !== undefined)
      timer = setTimeout(() => finish(null), Math.max(0, Math.ceil(deadline - performance.now())))
  })
}

// Rehearsing the stopwatch must never load or change the study. Reject
// misspelled flags instead of quietly falling back to a counted visit.
export function sessionFor(args, build, file = '.artifacts/visitors.json') {
  if (args.length === 0) return { ...openStudy(file, build), practice: false }
  if (args.length === 1 && args[0] === '--practice')
    return { sheet: worksheet(build), save: () => {}, practice: true }
  throw Error('Use npm run observe or npm run observe -- --practice')
}

async function main() {
  if (!process.stdin.isTTY) throw Error('Run in a private interactive terminal.')
  const build = visitorBuild()
  const { sheet, save, practice } = sessionFor(process.argv.slice(2), build)
  console.log('AFTERMATH  /  FIRST VISIT     ' + build.slice(0, 12))
  if (practice) console.log('PRACTICE · Nothing will be saved or counted.')
  console.log('Keep this display out of view. Use single keys. Ctrl+C stops. No names or notes.')
  emitKeypressEvents(process.stdin)
  process.stdin.setRawMode(true)
  try {
    const result = await observe(sheet, { ask, save, build })
    if (practice) console.log('Practice ended. No observation saved.')
    else if (result)
      console.log(
        result.decision,
        result.overall.started + '/10 unaided starts',
        result.overall.explained + '/10 explanations'
      )
    else
      console.log(
        'Completed visits saved · ' +
          nextSlot(openStudy('.artifacts/visitors.json', build).sheet, build) +
          '/10'
      )
  } finally {
    process.stdin.setRawMode(false)
    process.stdin.pause()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 2
  })
