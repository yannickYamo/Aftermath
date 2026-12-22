import { wordmark } from './frontend/identity.js'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { blockRows, encodeBlock } from './frontend/codec.js'
import { packSTL } from './frontend/mesh-codec.js'
import lock from './backend/assets.lock.json' with { type: 'json' }

const read = (f) => readFileSync(f, 'utf8')
const encode = (data) => gzipSync(data).toString('base64')
execFileSync('npm', ['run', 'evaluate'], { stdio: 'inherit' })
const files = {}
for (const path of Object.keys(lock.sha256)) {
  if (!path.startsWith('src/')) continue
  const bytes = readFileSync('.artifacts/rl/' + path)
  files[path.split('/microduck/')[1]] = encode(path.endsWith('.stl') ? packSTL(bytes) : bytes)
}
mkdirSync('dist', { recursive: true })
function bundle(input, output, format) {
  const args = [
    input,
    '--bundle',
    '--minify',
    '--legal-comments=inline',
    '--format=' + format,
    '--external:./mujoco.js',
    '--outfile=' + output
  ]
  execFileSync('node_modules/@esbuild/linux-x64/bin/esbuild', args, { stdio: 'inherit' })
}
bundle('frontend/worker.js', 'dist/worker.js', 'esm')
bundle('frontend/app.js', '.artifacts/app.js', 'iife')
function compressed(file) {
  writeFileSync('dist/' + file + '.gz', gzipSync(readFileSync('dist/' + file)))
}
for (const file of ['mujoco.js', 'mujoco.wasm', 'tensors.json']) {
  copyFileSync('.artifacts/' + file, 'dist/' + file)
  compressed(file)
}
const js = read('.artifacts/app.js') + '\n/*\n' + read('node_modules/three/LICENSE') + '*/'
// Keep the standalone page usable offline, including attribution.
function font(file, family, range, width = 'normal') {
  const data = readFileSync('frontend/fonts/' + file + '.woff2').toString('base64')
  return `@font-face{font-family:"${family}";font-weight:${range};font-stretch:${width};font-display:swap;src:url(data:font/woff2;base64,${data}) format("woff2")}`
}
const fonts = [
  font('archivo-latin', 'Archivo', '100 900', '62% 125%'),
  font('funnel-sans-latin', 'Funnel Sans', '300 800'),
  font('geist-mono-latin', 'Geist Mono', '100 900'),
  ...['archivo', 'funnel-sans', 'geist-mono'].map((name) => '/*' + read('frontend/fonts/OFL-' + name + '.txt') + '*/')
].join('\n')
const html = read('frontend/index.html').replace(
  '/*CSS*/',
  fonts + ['style', 'telemetry', 'study', 'controller-lab', 'instrument', 'scope', 'workbench', 'sweep-plot', 'feedback', 'motor-view', 'range', 'field-dialogs', 'field', 'run-panel', 'run-mode', 'surface-lab', 'decision', 'engineering', 'design-space', 'incident', 'policy-lab', 'rule-cinema', 'builder', 'explore', 'journey', 'warehouse-map', 'warehouse-view', 'warehouse-fleet', 'path-sensors']
    .map((name) => read('frontend/' + name + '.css'))
    .join('\n')
).replace('/*AFTERMATH*/', wordmark()).replace('/*ICON*/', 'data:image/svg+xml,' + encodeURIComponent(wordmark(true)))
function emit(filename, recordings) {
  const boot =
    'window.robotFiles=' +
    JSON.stringify(files) +
    ';window.trials=' +
    JSON.stringify(recordings) +
    ';\n'
  writeFileSync(
    'dist/' + filename,
    html.replace('/*JS*/', () => boot + js)
  )
  if (filename !== 'index.html') compressed(filename)
}
emit('live.html', null)
const cases = JSON.parse(read('.artifacts/trials.json'))
// Keep local wall-clock samples in .artifacts/trials.json. They change on
// every build and are independent of the recorded simulation clock.
const recordings = { runs: {}, samples: {}, blocks: {} }
function pack(key, { rows, latency, ...metadata }) {
  const json = JSON.stringify(rows)
  const id = createHash('sha256').update(json).digest('hex')
  if (!recordings.samples[id]) {
    const blocks = []
    for (let i = 0; i < rows.length; i += blockRows) {
      const bytes = encodeBlock(rows.slice(i, i + blockRows))
      const digest = createHash('sha256').update(bytes).digest('hex')
      recordings.blocks[digest] ??= encode(bytes)
      blocks.push(digest)
    }
    recordings.samples[id] = blocks
  }
  recordings.runs[key] = { id, metadata }
}
for (const [name, entry] of Object.entries(cases)) {
  if (name === 'map') {
    entry.forEach((r, i) => pack('cell' + i, r))
  } else {
    pack(name, entry.original)
    pack(name + '-control', entry.control)
    if (entry.alternative) pack(name + '-clean', entry.alternative)
  }
}
for (const [key, entry] of Object.entries(JSON.parse(read('.artifacts/long-trials.json')))) {
  pack('long-' + key, entry.original)
  if (entry.control) pack('long-' + key + '-control', entry.control)
  if (entry.alternative) pack('long-' + key + '-clean', entry.alternative)
}

// The live menu and the standalone file share the same surface solver and
// checks. Load after evaluate has prepared the pinned long-runtime imports.
const { localModel } = await import('./experiments/long-local.js')
const { runModel } = await import('./frontend/run-physics.js')
const { runSession, outcome } = await import('./frontend/run-session.js')
const { surfaceTrial, surfaceBranch, surfacePresets } = await import('./frontend/surface-trials.js')
const reference = JSON.parse(read('reports/run-pairs.json'))
const model = await localModel()
const deck = await runModel(model.mj, model.files, model.infer)
const send = runSession(deck)
for (const { key, input } of surfacePresets) {
  const original = await surfaceTrial(null, send, input)
  const { control, alternative, first } = await surfaceBranch(null, send, original)
  const { event } = original.identity
  const expected = reference.pairs.find((pair) => isDeepStrictEqual(pair.event, event))
  // The adjustment panel quotes finish measurements as well as hashes.
  // Reject a stale or edited summary even if the physical tapes match.
  const measured = {
    event, ...outcome(original.rows, event.at), traceHash: original.traceHash,
    first, controlHash: control.traceHash,
    without: { ...outcome(alternative.rows, event.at), traceHash: alternative.traceHash }
  }
  if (!isDeepStrictEqual(expected, measured))
    throw Error('Surface trial differs from the reviewed Run mode pair: ' + key)
  pack(key, original)
  pack(key + '-control', control)
  pack(key + '-clean', alternative)
}
const { examples } = await import('./frontend/mixes.js')
const { compoundTrial, compoundBranch, verifyCompoundPair } = await import('./frontend/compound.js')
for (const { key, input } of examples) {
  const original = await compoundTrial(deck, input)
  const { control, alternative } = await compoundBranch(deck, input)
  await verifyCompoundPair(original, control, alternative)
  pack(key, original)
  pack(key + '-control', control)
  pack(key + '-without', alternative)
}
// Reintegrate the selected playground example twice. The original and
// its repeat are already present under long-slip and long-slip-control.
{
  const { longSetup } = await import('./experiments/long-local.js')
  const { replaySlick, slickModel } = await import('./frontend/slick-example.js')
  const { recording } = await import('./frontend/archive.js')
  const long = await longSetup()
  for (const key of ['slick-rule', 'slick-rule-control'])
    pack(key, await long('slip', { at: 100, friction: 0.05, weights: slickModel.gains }))
  await replaySlick({original: await recording(recordings,'long-slip')}, recordings)
}
// Preserve a real paired gain for each preset offline. Full pose data
// comes from MuJoCo. The two Current records share the same trace hash.
{
  const { setup } = await import('./experiments/local.js')
  const { physicalPair } = await import('./frontend/rule-cinema.js')
  const { run } = await setup()
  const slick = JSON.parse(read('reports/slick-fleet.json'))
  for (const fleet of [...JSON.parse(read('reports/rule-fleet.json')),slick]) {
    const row = fleet === slick ? fleet.results.find(r => r.scenario === 'slip' && r.change === 'gain') ??
      fleet.results.find(r => r.change === 'gain') : fleet.results[42]
    if (!row || row.change !== 'gain') throw Error('Recheck featured fleet gain')
    const pair = await physicalPair(row, fleet.model, run)
    for (const trial of Object.values(pair)) pack('rule-' + trial.traceHash, trial)
  }
}
emit('index.html', recordings)

// The hosted recorded edition carries the whole first experiment inline.
// Other trials are requested as needed, never once per simulated step.
const folder = 'dist/episodes'
mkdirSync(folder, { recursive: true })
const opening = new Set(
  ['clean', 'slip', 'slip-control', 'long-clean', 'long-slip', 'long-slip-control'].map(
    (k) => recordings.runs[k].id
  )
)
const inline = {}
for (const [id, hashes] of Object.entries(recordings.samples)) {
  const payload = Object.fromEntries(hashes.map((hash) => [hash, recordings.blocks[hash]]))
  if (opening.has(id)) Object.assign(inline, payload)
  else writeFileSync(folder + '/' + id + '.json', JSON.stringify(payload))
}
emit('demo.html', { ...recordings, blocks: inline, onDemand: true })
