import { serializeIncident, replayIncident } from '../frontend/incident-core.js'
import { examples as mixes } from '../frontend/mixes.js'
import { branchMix, readMix } from '../frontend/compound-trials.js'
import { referenceKey } from '../frontend/push-schedule.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { blockRows, decodeBlock } from '../frontend/codec.js'
import { verify } from '../frontend/lab-replay.js'
import { LONG, horizon } from '../frontend/horizon.js'
import { runSweep, sweepCSV, sweepPlan } from '../frontend/sweep.js'
import { motorMap, motorFrame, motorFigure } from '../frontend/motor-map.js'
import extended from '../reports/playground-long.json' with { type: 'json' }
import { AT, END } from '../frontend/contract.js'
import { balance, checkBalance, recovery, checkRecovery } from '../frontend/balance.js'
import { motionPrint, printData } from '../frontend/motion-print.js'
import { motionMetrics } from '../frontend/motion-metrics.js'
import { plotData } from '../frontend/telemetry.js'
import { graphFile, scopeFile } from '../frontend/graph-file.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { readRobot, recording, recordedBranch } from '../frontend/archive.js'
import { surfaceTrial, surfaceBranch, surfacePresets } from '../frontend/surface-trials.js'
import runReference from '../reports/run-pairs.json' with { type: 'json' }
import { responseEvidence } from '../frontend/response.js'
import responses from '../reports/responses.json' with { type: 'json' }
import { responseTimes } from '../frontend/investigation.js'
import playground from '../reports/playground.json' with { type: 'json' }
import { levels } from '../frontend/levels.js'
import { describe, findings } from '../frontend/evidence.js'
import { assertStudyTrace, examples, trial, lossGroups } from '../frontend/studies.js'
import { matchedPair, policyChanges, finalZero } from '../frontend/paired.js'
import followup from '../reports/followup.json' with { type: 'json' }
import moderate from '../reports/recovery.json' with { type: 'json' }
import study from '../reports/robustness.json' with { type: 'json' }

// Exercise the actual standalone payload with the same decoders as the browser.
function unpack(name) {
  const html = readFileSync('dist/' + name, 'utf8')
  for (const line of readFileSync('frontend/fonts/SHA256SUMS', 'utf8').trim().split('\n')) {
    const [digest, file] = line.split('  ')
    const font = readFileSync('frontend/fonts/' + file)
    assert.equal(createHash('sha256').update(font).digest('hex'), digest)
    assert.ok(html.includes('data:font/woff2;base64,' + font.toString('base64')))
    const license = file.replace('-latin.woff2', '')
    assert.ok(html.includes(readFileSync('frontend/fonts/OFL-' + license + '.txt', 'utf8')))
  }
  const marker = '<script>window.robotFiles='
  const start = html.indexOf(marker)
  assert.ok(start >= 0)
  const [files, trials] = html
    .slice(start + marker.length, html.indexOf(';\n', start))
    .split(';window.trials=')
  return { files: JSON.parse(files), trials: JSON.parse(trials) }
}
const { files, trials } = unpack('index.html')
// Row IDs were computed on the original JSON before packing. Prove the
// complete archive survived the conversion, independently of the UI.
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const used = new Set()
assert.deepEqual(
  new Set(Object.values(trials.runs).map((run) => run.id)),
  new Set(Object.keys(trials.samples))
)
for (const [id, manifest] of Object.entries(trials.samples)) {
  const end = horizon(Object.values(trials.runs).find((run) => run.id === id).metadata)
  const rows = manifest.flatMap((hash, i) => {
    used.add(hash)
    const bytes = gunzipSync(Buffer.from(trials.blocks[hash], 'base64'))
    assert.equal(digest(bytes), hash)
    const block = decodeBlock(bytes)
    assert.equal(block.length, Math.min(blockRows, end + 1 - i * blockRows))
    return block
  })
  assert.equal(rows.length, end + 1)
  assert.equal(digest(JSON.stringify(rows)), id)
}
assert.equal(used.size, Object.keys(trials.blocks).length)
console.log(
  'Verified',
  Object.keys(trials.samples).length,
  'unique recordings from',
  used.size,
  'lossless blocks'
)
assert.ok(Object.values(trials.runs).every(({ metadata }) => !('latency' in metadata)))
assert.equal((await readRobot(files)).size, 40)
const live = unpack('live.html')
assert.equal(live.trials, null)
assert.deepEqual(live.files, files)
const demo = unpack('demo.html')
assert.deepEqual(demo.files, files)
assert.deepEqual(demo.trials.samples, trials.samples)
assert.deepEqual(demo.trials.runs, trials.runs)
const originalFetch = globalThis.fetch
let calls = 0
try {
  globalThis.fetch = async (url) => {
    assert.match(url, /^\.\/episodes\/[0-9a-f]{64}\.json$/)
    calls++
    return new Response(readFileSync('dist/' + url))
  }
  const firstWalk = await recording(demo.trials, 'clean')
  const slick = await recording(demo.trials, 'slip')
  const paired = await recordedBranch(demo.trials, slick, 'slip', 'clean')
  assert.equal(paired.first, 101)
  assert.equal(paired.alternative.traceHash, firstWalk.traceHash)
  const long = await recording(demo.trials, 'long-slip')
  const proof = await recordedBranch(demo.trials, long, 'long-slip', 'long-clean')
  assert.equal(proof.first, 101)
  assert.equal(long.rows.length, 601)
  await assert.rejects(verify({ ...long, rows: long.rows.slice(0, 301) }), /Incomplete recording/)
  await assert.rejects(
    verify({ ...long, identity: { ...long.identity, horizon: 599 } }),
    /Unknown trial duration/
  )
  await assert.rejects(recordedBranch(demo.trials, long, 'long-slip', 'clean'))
  assert.equal(calls, 0, 'The entire first experiment must work offline')
  const pushed = await recording(demo.trials, 'push')
  assert.equal(pushed.traceHash, trials.runs.push.metadata.traceHash)
  assert.equal(calls, 1)
  const platform = surfacePresets.find((p) => p.key === 'platform')
  const moving = await surfaceTrial(demo.trials, null, platform.input)
  const replay = await surfaceBranch(demo.trials, null, moving)
  assert.equal(calls, 4, 'Only the requested surface and the two comparison records are fetched')
  assert.equal(replay.first, 101)
  assert.equal(replay.original.traceHash, trials.runs.platform.metadata.traceHash)
  const allBlocks = { ...demo.trials.blocks }
  for (const [id, hashes] of Object.entries(trials.samples)) {
    if (hashes.every((h) => Object.hasOwn(allBlocks, h))) continue
    const episode = JSON.parse(readFileSync('dist/episodes/' + id + '.json', 'utf8'))
    assert.deepEqual(Object.keys(episode), hashes)
    Object.assign(allBlocks, episode)
  }
  assert.deepEqual(allBlocks, trials.blocks)
  globalThis.fetch = async () => new Response('{}')
  await assert.rejects(recording(demo.trials, 'push'), /Missing recording block/)
  globalThis.fetch = async () => new Response('', { status: 503 })
  await assert.rejects(recording(demo.trials, 'push'), /Could not open/)
} finally {
  globalThis.fetch = originalFetch
}
for (const { key, input } of surfacePresets) {
  const original = await surfaceTrial(trials, null, input)
  const { control, alternative, first } = await surfaceBranch(trials, null, original)
  const expected = runReference.pairs.find((p) => p.traceHash === original.traceHash)
  assert.ok(expected, 'No reviewed surface pair for ' + key)
  assert.deepEqual(expected.event, { ...input, at: AT })
  assert.equal(control.traceHash, expected.controlHash)
  assert.equal(alternative.traceHash, expected.without.traceHash)
  assert.equal(first, expected.first)
  assert.equal(trials.runs[key].id, trials.runs[key + '-control'].id)
  assert.notEqual(original.rows, control.rows)
}
const changedSurface = { ...trials, runs: { ...trials.runs, sticky: trials.runs['sticky-strong'] } }
const sticky = { kind: 'sticky', adhesionN: 4 }
await assert.rejects(surfaceTrial(changedSurface, null, sticky), /requested setting/)
const distorted = await surfaceTrial(trials, null, sticky)
distorted.rows[120].tilt = 0
await assert.rejects(surfaceBranch(trials, null, distorted), /digest mismatch/)
console.log('Verified six surface comparisons against the Run mode reference')
for (const {input, key} of mixes) {
  const original = await readMix(trials, null, input)
  const proof = await branchMix(trials, null, original)
  const text = serializeIncident({original,...proof})
  const {context, tick} = await replayIncident(text, {archive: trials})
  assert.equal(tick, 101)
  assert.equal(context.alternative.traceHash, proof.alternative.traceHash)
  assert.deepEqual(context.compound, input)
  const packet = JSON.parse(text)
  packet.recipe.input.remove = input.events.find(e => e.kind !== input.remove).kind
  await assert.rejects(replayIncident(JSON.stringify(packet,null,2)+'\n',{archive:trials}))
  if (process.argv.includes('--write-mixes')) writeFileSync('.artifacts/'+key+'.aftermath', text)
}
console.log('Verified', mixes.length, 'combined experiments and black box replays')
const recovered = await recording(trials, recovery.key)
const recoveryProof = await recordedBranch(trials, recovered, recovery.key, recovery.cleanKey)
checkRecovery({ original: recovered, ...recoveryProof })
assert.throws(
  () => checkRecovery({ original: recovered, ...recoveryProof, first: 168 }),
  /frozen recovery/
)
assert.deepEqual(responseEvidence({ original: recovered, ...recoveryProof }), responses.recovery)
assert.equal(motionMetrics(recovered).fallRecoveryTick, 273)
assert.equal(describe(recovered.rows).completed, false)
assert.equal(describe(recoveryProof.alternative.rows).completed, true)
const pilot = await recording(trials, balance.key)
const pilotProof = await recordedBranch(trials, pilot, balance.key, balance.cleanKey)
checkBalance({ original: pilot, ...pilotProof })
assert.deepEqual(responseEvidence({ original: pilot, ...pilotProof }), responses.balance)
function checkFigure(file, context, signal, tick, view = 'signal') {
  // Documentation and Save graph must agree for the same verified pair.
  const svg = graphFile({ context, data: plotData(context, signal, false), tick }, view)
  if (process.argv.includes('--write-figure')) writeFileSync(file, svg)
  assert.ok(readFileSync(file, 'utf8') === svg, file + ' differs from the verified experiment')
}
checkFigure(
  'docs/balance.svg',
  { original: pilot, ...pilotProof, source: 'recorded' },
  'travel',
  pilot.rows.at(-1).tick
)
assert.equal(pilot.identity.at, 147)
assert.equal(pilotProof.first, 148)
assert.equal(motionMetrics(pilot).stableTick, 198)
assert.equal(describe(pilot.rows).completed, false)
assert.throws(() => checkBalance({ original: pilot, ...pilotProof, first: 149 }), /balance pilot/)
assert.equal(levels.length, 12)
assert.equal(new Set(levels.map((level) => level.key)).size, 12)
const verifiedWalks = new Map()
for (const { key, cleanKey, scenario, group } of levels) {
  const longer = await recording(trials, 'long-' + key)
  const match = await recordedBranch(trials, longer, 'long-' + key, 'long-' + referenceKey(key, cleanKey, true))
  verifiedWalks.set(key, { original: longer, ...match, levelKey: key, source: 'recorded' })
  const report = extended.trials.find((r) => r.key === key)
  if (scenario === 'push') {
    assert.deepEqual(longer.rows.filter(r => r.force).map(r => r.tick),
      [100,101,102,103,104,400,401,402,403,404])
    assert.equal(match.alternative.identity.secondAt, 400)
    assert.ok(match.alternative.rows.every(r => r.force === 0))
    const tampered = structuredClone(longer)
    tampered.rows[400].force = 0
    await assert.rejects(verify(tampered))
  }
  assert.equal(report.original, longer.traceHash)
  assert.equal(report.control, match.control.traceHash)
  assert.equal(report.alternative, match.alternative.traceHash)
  assert.equal(report.first, match.first)
  assert.equal(report.sixSecond.lateralM, longer.rows[END].qpos[1])
  assert.equal(report.sixSecond.completed, describe(longer.rows.slice(0, END + 1)).completed)
  assert.equal(report.lateralM, longer.rows.at(-1).qpos[1])
  const { gap: peak } = findings(longer, match.alternative, match.first)
  assert.deepEqual(peak, { tick: report.peakGapTick, tilt: report.peakGapRad })
  const disturbed = await recording(trials, key)
  const {
    control: unchanged,
    alternative: clean,
    first
  } = await recordedBranch(trials, disturbed, key, cleanKey)
  assert.equal(disturbed.identity.at, 100)
  assert.equal(disturbed.scenario, scenario)
  assert.equal(disturbed.identity[group.field], group.value)
  assert.equal(disturbed.identity.weights, null)
  assert.equal(first, scenario === 'delay' ? 102 : 101)
  const summary = playground.trials.find((r) => r.key === key)
  assert.deepEqual(summary.motion, motionMetrics(disturbed))
  assert.equal(summary.motion.fallTick, summary.fall)
  assert.deepEqual(playground.clean.motion, motionMetrics(clean))
  if (key === scenario) assert.equal(playground.clean.traceHash, clean.traceHash)
  assert.equal(summary.originalHash, disturbed.traceHash)
  assert.equal(summary.controlHash, unchanged.traceHash)
  assert.equal(summary.alternativeHash, clean.traceHash)
  assert.deepEqual(
    responseEvidence({ original: disturbed, control: unchanged, alternative: clean, first }),
    responses[key]
  )
  const response = responseTimes(disturbed, clean)
  assert.equal(response.action, scenario === 'delay' ? 100 : 101)
  assert.equal(response.target, response.action + 1)
  assert.equal(response.tiltGap, summary.tiltGap)
  assert.equal(summary.completed, describe(disturbed.rows).completed)
  const { title, facts, gap } = findings(disturbed, clean, first)
  if (key === 'delay') {
    checkFigure(
      'docs/response.svg',
      { original: disturbed, control: unchanged, alternative: clean, first, source: 'recorded' },
      'tilt',
      response.target,
      'response'
    )
  }
  if (key === 'slip') {
    const longContext = { original: longer, ...match, source: 'recorded' }
    const figure = scopeFile({
      data: plotData(longContext, 'tilt', false),
      tick: 215, context: longContext, windowTicks: [0, 600]
    })
    if (process.argv.includes('--write-figure')) writeFileSync('docs/expanded.svg', figure)
    assert.equal(figure, readFileSync('docs/expanded.svg', 'utf8'))
    assert.match(figure, /Original fall onset · 4.30 s/)
    assert.match(figure, /Largest gap over full walk · 153.89° at 10.70 s/)
    // The README uses the same export as Save graph at the largest tilt gap.
    const context = {
      original: disturbed,
      control: unchanged,
      alternative: clean,
      first,
      source: 'recorded'
    }
    const print = motionPrint(context)
    if (process.argv.includes('--write-figure')) writeFileSync('docs/motion-print.svg', print)
    assert.equal(print, readFileSync('docs/motion-print.svg', 'utf8'))
    assert.deepEqual(
      printData(context).frames.map((f) => f.tick),
      [100, 101, 158, 215, 224]
    )
    assert.match(print, /right ankle positions differed by 2.32 mm/)
    checkFigure('docs/slick-floor.svg', context, 'tilt', gap.tick)
    checkFigure('docs/signals.svg', context, 'tilt', gap.tick, 'motion')
  }
  if (key === scenario)
    assert.equal(title, scenario === 'push' ? 'Neither run fell' : scenario === 'slip' ? 'Fell on the slick floor' : 'Fell with sensor lag')
  assert.ok(facts.some(([tick, text]) => tick === first && text === 'First divergence'))
  assert.equal(trials.runs[key].id, trials.runs[key + '-control'].id)
  assert.equal(trials.runs[cleanKey].id, trials.runs.clean.id)
}
// Reproduce the public CSV from the same verified payload and aggregation as the UI.
const sweepRows = []
for (const scenario of ['push', 'slip', 'delay']) {
  const { rows, pairs } = await runSweep(
    sweepPlan(scenario, AT, LONG, true),
    ({ key }) => verifiedWalks.get(key),
    () => {},
    () => true
  )
  for (const row of rows)
    assert.deepEqual(
      [row.inputS, row.targetS, row.splitS],
      scenario === 'delay' ? [2, 2.02, 2.04] : [2.02, 2.04, 2.02]
    )
  const map = motorMap({ rows, pairs })
  assert.equal(map.initial, scenario === 'delay' ? 1 : 2)
  // Independent addressing of the driven hinges and the final 5 ms target.
  for (const { tick, cells } of map.frames) {
    assert.equal(cells.length, 56)
    for (const [i, cell] of cells.entries()) {
      const { original, alternative } = pairs.get(rows[i % 4].key)
      const k = Math.floor(i / 4)
      const delta = (field, offset) =>
        ((original.rows[tick][field][offset] - alternative.rows[tick][field][offset]) * 180) /
        Math.PI
      assert.equal(cell.changes.applied, delta('ctrl', 42 + k))
      assert.equal(cell.changes.actual, delta('qpos', 7 + 2 * k))
    }
  }
  if (scenario === 'delay') {
    assert.equal(motorFrame(map, 1, 'applied').largest.text, '−41.6')
    assert.equal(motorFrame(map, 1, 'actual').largest.value, 0)
    const actual = motorFrame(map, 2, 'actual')
    const knee = actual.cells.find((c) => c.joint === 'left_knee' && c.setting === '160 ms')
    assert.equal(knee.text, '−2.3')
    const figure = motorFigure(map, 1, 'applied')
    const file = 'docs/motor-response.svg'
    if (process.argv.includes('--write-figure')) writeFileSync(file, figure)
    assert.ok(readFileSync(file, 'utf8') === figure, 'Motor chart differs from verified comparison')
  }
  sweepRows.push(...rows)
}
verifiedWalks.clear()
assert.equal(sweepRows.length, 12)
const sweepFile = 'reports/experiment-sweeps.csv'
const sweepData = sweepCSV(sweepRows).replaceAll('\r\n', '\n')
if (process.argv.includes('--write-figure')) writeFileSync(sweepFile, sweepData)
assert.equal(readFileSync(sweepFile, 'utf8'), sweepData)

// Changing the pointer to a different valid payload must still fail verification.
const { runs } = trials
const swapped = { ...trials, runs: { ...runs, clean: { ...runs.clean, id: runs.push.id } } }
await assert.rejects(recording(swapped, 'clean'), /Alternative disturbed|digest mismatch/)
const slip = await recording(trials, 'slip')
await assert.rejects(
  recordedBranch(swapped, slip, 'slip', 'clean'),
  /Alternative disturbed|digest mismatch/
)
const badControl = {
  ...trials,
  runs: { ...runs, 'slip-control': { ...runs['slip-control'], id: runs.clean.id } }
}
await assert.rejects(
  recordedBranch(badControl, slip, 'slip', 'clean'),
  /Changed input tape|digest mismatch/
)
// Returning to a previously verified original must never bypass revalidation.
slip.rows[220].warm[0] += 1
await assert.rejects(recordedBranch(trials, slip, 'slip', 'clean'), /digest mismatch/)
await assert.rejects(recording({ ...trials, samples: {} }, 'clean'), /Missing samples/)
const regressions = Object.values(lossGroups).flat()
assert.equal(examples.length, 35 + 2 * regressions.length)
for (const [index, cell] of examples.entries()) {
  const record = await recording(trials, 'cell' + index)
  assertStudyTrace(index, record)
  assert.equal(record.scenario, cell.scenario)
  assert.equal(record.identity.at, cell.at)
  for (const [key, value] of Object.entries(trial(index).options))
    assert.deepEqual(record.identity[key], value)
  const expected =
    cell.study === 'followup'
      ? followup.rows.find(
          (t) => t.scenario === cell.scenario && t.role === cell.policy && t.at === cell.at
        )
      : (cell.study === 'severe' ? study : moderate).trials.find(
          (t) => t.scenario === cell.scenario && t.policy === cell.policy && t.at === cell.at
        )
  if (cell.study === 'followup') assert.equal(record.traceHash, expected.original)
  if (cell.study === 'moderate') assert.equal(record.traceHash, expected.traceHash)
  if (cell.partner != null) {
    const other = examples[cell.partner]
    assert.equal(other.partner, index)
    assert.equal(other.scenario, cell.scenario)
    assert.equal(other.at, cell.at)
    assert.equal(expected.success, cell.policy === 'base')
  }
  const result = describe(record.rows)
  assert.equal(result.fall, cell.study === 'followup' ? expected.fall : expected.fallAt)
  assert.equal(result.completed, expected.success)
  assert.equal(result.x, expected.x)
  if (cell.partner != null && cell.policy === 'candidate') {
    const base = await recording(trials, 'cell' + cell.partner)
    const pair = matchedPair(index, base, record)
    assert.deepEqual(policyChanges(pair), { speed: 4, target: 5, pose: 6 })
    assert.equal(pair.start, result.fall ?? END)
    assert.equal(pair.count, lossGroups[cell.study].length)
    assert.equal(examples[pair.next.index].study, cell.study)
    const context = { original: record, selected: cell, pair, source: 'recorded' }
    const data = plotData(context, 'speed', false)
    const svg = graphFile({ context, data, tick: 4 })
    assert.match(svg, /Requested speed/)
    assert.ok(svg.includes(base.traceHash) && svg.includes(record.traceHash))
    assert.ok(!/undefined|NaN|Infinity/.test(svg))
    const zero = finalZero(record.rows)
    if (result.fall !== null) {
      assert.equal(cell.scenario, 'delay')
      assert.equal(zero, { 158: 249, 168: 254, 174: 285, 176: 254, 180: 274 }[cell.at])
      assert.ok(zero < result.fall)
      assert.ok(base.rows.every((r) => r.tilt < 1.2))
    } else assert.equal(zero, null)
    if (cell.study === 'followup' && cell.scenario === 'delay' && cell.at === 158) {
      assert.match(svg, /Follow-up study · Matched controllers from reset/)
      const figure = graphFile({ context, data, tick: zero })
      if (process.argv.includes('--write-figure')) writeFileSync('docs/request.svg', figure)
      assert.equal(readFileSync('docs/request.svg', 'utf8'), figure)
    }
  }
}
console.log(
  'Verified 40 robot files, 24 playground comparisons across both durations, two balance examples, 35 study examples and',
  regressions.length,
  'paired regressions'
)

// A path-only report cannot be used as a 3D recording. Bind the complete
// archived pair to each of the three saved development rules.
{
  const { verifyCinemaPair } = await import('../frontend/rule-cinema.js')
  const { replaySlick } = await import('../frontend/slick-example.js')
  const original = await recording(trials,'long-slip')
  const example = await replaySlick({original},trials)
  assert.equal(example.base.fall,215)
  assert.equal(example.candidate.completed,true)
  const wrong = {...trials,runs:{...trials.runs,'slick-rule-control': trials.runs['long-slip']}}
  await assert.rejects(replaySlick({original},wrong), /settings or controller changed/)
  const presets = JSON.parse(readFileSync('reports/rule-fleet.json'))
  const low = JSON.parse(readFileSync('reports/slick-fleet.json'))
  for (const rule of [...presets,low]) {
    const row = rule.results.find(r => r.change === 'gain' && trials.runs['rule-'+r.candidate.hash])
    assert.ok(row,rule.model.sha256)
    await verifyCinemaPair(row,rule.model,{
      base: await recording(trials,'rule-'+row.base.hash),
      candidate: await recording(trials,'rule-'+row.candidate.hash)
    })
  }
  console.log('Verified full-pose recordings for the slick walk and three development gains')
}
