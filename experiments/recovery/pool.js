import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import { writeFileSync, renameSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { score } from '../evaluate.js'
import baseline from '../../reports/robustness.json' with { type: 'json' }

export function save(path, value) {
  writeFileSync(path + '.tmp', JSON.stringify(value, null, 2) + '\n')
  renameSync(path + '.tmp', path)
}

export function inputs() {
  const files = [
    ...Object.keys(baseline.hashes),
    ...['protocol.json', 'README.md', 'method.js', 'worker.js', 'pool.js', 'train.js'].map(
      (f) => 'experiments/recovery/' + f
    )
  ]
  const hashes = Object.fromEntries(
    files.map((f) => [f, createHash('sha256').update(readFileSync(f)).digest('hex')])
  )
  for (const [name, expected] of Object.entries(baseline.hashes)) {
    if (hashes[name] !== expected) throw Error('Original study dependency changed: ' + name)
  }
  return hashes
}

export async function withPool(experiment) {
  const workers = Array.from(
    { length: 4 },
    () => new Worker(new URL('./worker.js', import.meta.url))
  )
  let done = 0
  async function batch(jobs) {
    const results = Array(jobs.length)
    let cursor = 0
    await Promise.all(
      workers.map(async (worker) => {
        while (cursor < jobs.length) {
          const i = cursor++
          const answer = once(worker, 'message')
          worker.postMessage(jobs[i])
          const [{ samples, ...meta }] = await answer
          results[i] = { ...meta, ...score(samples) }
          if (++done % 25 === 0) console.log('Completed', done, 'episodes')
        }
      })
    )
    return results
  }
  try {
    await experiment(batch)
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
}
