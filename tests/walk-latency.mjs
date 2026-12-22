import { extendedOptions } from '../frontend/push-schedule.js'
// Production bundle and message boundary, without a browser, GPU or UI clock.
// Time to the requested lead-in is distinct from full evidence availability.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { livePreview } from '../frontend/live-preview.js'
import { sessionWalks } from '../frontend/session-walks.js'
import { verify } from '../frontend/lab-replay.js'
import { verifyRunOriginal } from '../frontend/run-session.js'
import { surfacePresets } from '../frontend/surface-trials.js'
import { levelFor } from '../frontend/levels.js'
import { investigationLog, distribution } from '../frontend/run-log.js'
import { labWorkers } from '../frontend/lab-workers.js'
import { readRobot } from '../frontend/archive.js'
import { createHash } from 'node:crypto'

if (!isMainThread) {
  Object.assign(globalThis, {
    self: globalThis,
    postMessage: (data) => parentPort.postMessage(data),
    fetch: async (path) => new Response(readFileSync('dist/' + path))
  })
  await import('../dist/worker.js')
  parentPort.on('message', (data) => self.onmessage({ data }))
} else {
  const html = readFileSync('dist/live.html', 'utf8')
  const files = await readRobot(JSON.parse(html.split('window.robotFiles=')[1].split(';window.trials=')[0]))
  const threads = []
  const parallel = !process.argv.includes('--single')
  const send = labWorkers(() => {
    const thread = new Worker(new URL(import.meta.url))
    threads.push(thread)
    const bridge = {
      postMessage: data => thread.postMessage(data),
      terminate: () => thread.terminate()
    }
    thread.on('message', data => bridge.onmessage({ data }))
    thread.on('error', error => bridge.onerror(error))
    return bridge
  }, undefined, parallel)
  const samples = []
  const ms = start => Math.round(performance.now() - start)
  try {
    const start = performance.now()
    await verify(await send(investigationLog(), files, 'clean', { horizon: 600 }))
    const startupMs = ms(start)
    const keys = ['push', 'slip', 'delay', 'sticky', 'platform']
    for (let round = 0; round < 3; round++) {
      const remember = sessionWalks()
      for (const key of keys) {
        const input = surfacePresets.find(p => p.key === key)?.input
        const options = input ? { op: 'surface', input } : extendedOptions(key, levelFor(key).options)
        const identity = input ? { ...input, at: 100 } : options
        const check = input ? verifyRunOriginal : verify
        const stream = livePreview(key, identity, input ? 300 : 600, 55)
        const log = investigationLog()
        let poseMs
        const click = performance.now()
        const record = await remember(log, key, options, async () => {
          const trial = await send(log, files, input ? 'run' : key, options, rows => {
            stream.append(rows)
            if (poseMs === undefined && stream.sample(performance.now())) poseMs = ms(click)
          })
          await check(trial)
          return trial
        }, check)
        const resultMs = ms(click)
        assert.ok(Number.isFinite(poseMs))
        assert.deepEqual(stream.context.original.rows[55].xpos, record.rows[55].xpos)
        const repeat = performance.now()
        assert.equal(await remember(log, key, options, assert.fail, check), record)
        samples.push({ round, key, poseMs, resultMs, repeatMs: ms(repeat) })
      }
    }
    // Report the first use of each model separately from the steady state.
    const warm = samples.filter(s => s.round > 0)
    const metrics = ['poseMs', 'resultMs', 'repeatMs']
    const summary = Object.fromEntries(metrics.map(k => [k, distribution(warm.map(s => s[k]))]))
    console.log(JSON.stringify({
      scope: 'Node worker. Pose available at tick 55, verified result, rechecked session replay. No browser drawing.',
      worker: createHash('sha256').update(readFileSync('dist/worker.js')).digest('hex'),
      node: process.version, parallel, startupMs, samples, warm: summary
    }, null, 2))
  } finally {
    await Promise.all(threads.map(t => t.terminate()))
  }
}
