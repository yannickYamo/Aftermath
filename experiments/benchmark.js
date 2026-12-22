// Run from the project root with node --expose-gc experiments/benchmark.js
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { pathToFileURL } from 'node:url'
import assets from '../backend/assets.lock.json' with { type: 'json' }
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import { digest, inspect } from '../backend/inspect.js'
import { AT, END, HZ, SCENARIOS } from '../frontend/contract.js'
import { simulator } from '../frontend/runtime.js'
import { network } from '../frontend/velstand.js'
import { score } from './evaluate.js'

const rounds = 5
const ms = (n) => Number(n.toFixed(4))
const sha = (data) => createHash('sha256').update(data).digest('hex')

export function distribution(samples, budget) {
  assert.ok(samples.length && samples.every((n) => Number.isFinite(n) && n >= 0), 'Invalid samples')
  const sorted = samples.toSorted((a, b) => a - b)
  const at = (q) => ms(sorted[Math.ceil(q * sorted.length) - 1])
  return {
    n: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
    max: at(1),
    ...(budget == null ? {} : { budget, atOrAboveBudget: sorted.filter((n) => n >= budget).length })
  }
}

// Attach clocks only to this private MuJoCo instance. Each simulation starts
// with one forward call and then closes each control interval with another.
export function instrument(mj, now = () => performance.now()) {
  const { mj_forward, mj_step } = mj
  let last, steps, physics
  const timing = { control: [], physics: [] }
  mj.mj_step = (m, d) => {
    const start = now()
    mj_step(m, d)
    physics += now() - start
    steps++
  }
  mj.mj_forward = (m, d) => {
    const start = now()
    mj_forward(m, d)
    const end = now()
    if (last !== undefined) {
      assert.equal(steps, 4, 'Unexpected substep count')
      timing.control.push(end - last)
      timing.physics.push(physics + end - start)
    }
    timing.wasmBytes = d.qpos.buffer.byteLength
    last = end
    physics = steps = 0
  }
  return () => {
    assert.equal(timing.control.length, END, 'Incomplete timing trace')
    const sample = { ...timing }
    timing.control = []
    timing.physics = []
    last = undefined
    return sample
  }
}

async function setup() {
  function read(path, expected) {
    const bytes = readFileSync('.artifacts/' + path)
    assert.equal(sha(bytes), expected, path + ' digest mismatch')
    return new Uint8Array(bytes)
  }
  const files = new Map()
  for (const [path, hash] of Object.entries(assets.sha256)) {
    const data = read('rl/' + path, hash)
    if (path.startsWith('src/')) files.set(path.split('/microduck/')[1], data)
  }
  read('mujoco.js', runtime['mujoco.js'][1])
  const { default: load } = await import('../.artifacts/mujoco.js')
  const mj = await load({ wasmBinary: read('mujoco.wasm', runtime['mujoco.wasm'][1]) })
  const take = instrument(mj)
  const run = simulator(mj, files, 61, network(inspect().tensors), digest, 'velstand-js-1')
  return { run, take }
}

async function benchmark() {
  assert.ok(global.gc, 'Use node --expose-gc experiments/benchmark.js')
  const start = performance.now()
  const { run, take } = await setup()
  const initMs = ms(performance.now() - start)
  const hashes = {},
    memory = []
  const scenarios = Object.fromEntries(
    SCENARIOS.map((s) => [s, { control: [], physics: [], inference: [], episode: [] }])
  )
  let wasmBytes,
    engine,
    completed = 0

  async function episode(s, warmup) {
    const begin = performance.now()
    const record = await run(s)
    const elapsed = performance.now() - begin
    const sample = take()
    engine = record.identity.engine
    wasmBytes = sample.wasmBytes
    assert.equal(record.latency.length, END)
    if (warmup) {
      hashes[s] = record.traceHash
      return
    }
    assert.equal(record.traceHash, hashes[s], 'Changed trace after reset in ' + s)
    const data = scenarios[s]
    data.control.push(...sample.control)
    data.physics.push(...sample.physics)
    data.inference.push(...record.latency)
    data.episode.push(elapsed)
    if (score(record.rows).success) completed++
  }

  for (let i = 0; i <= rounds; i++) {
    for (const s of SCENARIOS) await episode(s, i === 0)
    await new Promise((resolve) => setImmediate(resolve))
    global.gc()
    const { heapUsed, rss, external, arrayBuffers } = process.memoryUsage()
    memory.push({
      measuredEpisodes: i * SCENARIOS.length,
      heapUsed,
      rss,
      external,
      arrayBuffers,
      wasmBytes
    })
  }

  const all = Object.values(scenarios)
  const pool = (key) => all.flatMap((s) => s[key])
  const total = pool('episode').reduce((a, b) => a + b, 0)
  return {
    command: 'node --expose-gc experiments/benchmark.js',
    platform: {
      node: process.version,
      os: process.platform,
      arch: process.arch,
      cpu: cpus()[0].model
    },
    model: {
      engine,
      mujocoSHA256: runtime['mujoco.wasm'][1],
      policySHA256: digest,
      robotRevision: assets.revision
    },
    protocol: {
      order: SCENARIOS,
      warmupRounds: 1,
      measuredRounds: rounds,
      onsetTick: AT,
      hz: HZ,
      controlTicksPerEpisode: END,
      scope:
        'Node wall time with a single warmed simulator, baseline policy and default disturbances. No rendering, browser, IPC or training.',
      intervals:
        'Control spans consecutive mj_forward returns, including sensing, recording, inference, physics, timer probes and scheduled yields. Physics sums four mj_step calls and one mj_forward per control.',
      episode:
        'Includes reset, validation and SHA-256. Forced GC runs outside timing after each round. Quantiles use nearest rank.',
      memory:
        'Bytes after GC. The process retains timing samples. Counters overlap. WASM reports linear memory capacity from the qpos view. Short run, no leak guarantee.',
      outcomes:
        'Each measured trace must match the corresponding warmup digest. Repetitions measure runtime variability only. Cost uses wall time for all five scenarios per completed walk.'
    },
    initMs,
    timingsMs: {
      inference: distribution(pool('inference'), 10),
      physics: distribution(pool('physics')),
      control: distribution(pool('control'), 1000 / HZ),
      episode: distribution(pool('episode')),
      controlByScenario: Object.fromEntries(
        SCENARIOS.map((s) => [s, distribution(scenarios[s].control, 1000 / HZ)])
      )
    },
    realtimeFactor: ms((((1000 * END) / HZ) * rounds * SCENARIOS.length) / total),
    measuredEpisodes: rounds * SCENARIOS.length,
    completed,
    wallMsPerCompletion: completed ? ms(total / completed) : null,
    matchedTraceHashes: hashes,
    memory
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await benchmark()
  writeFileSync('reports/performance.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report.timingsMs)
  console.table(report.memory)
}
