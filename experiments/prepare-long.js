// The six-second study sources are hash-locked. Build a second, isolated
// module graph for duration and the repeated push, shared by the lab,
// CLI verifier and the release tests. Never edit the frozen files in place.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { END, HZ } from '../frontend/contract.js'
const out = '.artifacts/long'
mkdirSync(out + '/frontend', { recursive: true })
mkdirSync(out + '/backend', { recursive: true })
function generate(path, text) {
  const target = out + '/' + path
  try {
    if (readFileSync(target).equals(Buffer.from(text))) return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const temporary = target + '.' + process.pid + '.tmp'
  writeFileSync(temporary, text)
  renameSync(temporary, target)
}
for (const file of ['assets', 'runtime']) {
  const path = 'backend/' + file + '.lock.json'
  generate(path, readFileSync(path))
}
// Bind the second pulse to the trace identity before integration. The
// simulator and replay validator both import the same generated contract.
function withSchedule(source) {
  const line = 'const config={...identity,at,weights,forceN,friction,lagTicks}'
  assert.equal(source.split(line).length, 2)
  assert.equal(source.split('lagTicks=8}').length, 2)
  source = source.replace('lagTicks=8}', 'lagTicks=8,secondAt}')
  return `import { checkSchedule } from '../../../frontend/push-schedule.js'\n` +
    source.replace(line, line + `
    if (secondAt !== undefined) config.secondAt = secondAt
    checkSchedule(scenario, config, END)`)
}

for (const file of ['contract', 'runtime', 'comparison', 'replay', 'motion-metrics']) {
  const path = 'frontend/' + file + '.js'
  let text = readFileSync(path, 'utf8')
  if (file === 'contract') {
    const declaration = 'export const END = ' + END + '\n'
    assert.equal(text.split(declaration).length, 2, 'Check the pinned horizon before building')
    text = text.replace(declaration, 'export const END = ' + 12 * HZ + '\n')
    const single = 'export function disturbance('
    assert.equal(text.split(single).length, 2)
    text = `import { repeatedTape } from '../../../frontend/push-schedule.js'\n` +
      text.replace(single, 'function singlePulse(') +
      '\nexport const disturbance = repeatedTape(singlePulse)\n'
  }
  if (file === 'runtime') text = withSchedule(text)
  generate(path, text)
}

// The dedicated worker owns one model for both durations. Keep the frozen
// integration loop, selecting its termination, tape and validator as a unit.
// Only scheduling changes: post small pose batches instead of sleeping on a
// timer. Refuse a partial instrumentation if the pinned source changes.
let worker = readFileSync('frontend/runtime.js', 'utf8')
function replaceOnce(before, after) {
  assert.equal(worker.split(before).length, 2, 'Review worker hook: ' + before)
  worker = worker.replace(before, after)
}
replaceOnce('lagTicks=8}={}){', 'lagTicks=8}={}, {END, disturbance, validate, publish, duration}){')
replaceOnce('if(tick%25===0)await new Promise(resolve=>setTimeout(resolve,0))',
  'if(publish && rows.length%10===0)publish(rows.slice(-10))')
// Add the duration before hashing, avoiding a second serialization for 12 s.
replaceOnce('validate(record)', 'if(duration)config.horizon=END\n      validate(record)')
generate('frontend/worker-runtime.js', withSchedule(worker))
