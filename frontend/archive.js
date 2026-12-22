import { verifyCompoundOriginal, verifyCompoundPair } from './compound.js'
import assets from '../backend/assets.lock.json' with { type: 'json' }
import { horizon } from './horizon.js'
import { blockRows, decodeBlock } from './codec.js'
import { unpackSTL } from './mesh-codec.js'
import { sha256 } from './replay.js'
import { compare, verify } from './lab-replay.js'
import { verifyRunOriginal, verifyRunPair } from './run-session.js'

function bytes(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded)
  const value = atob(encoded)
  const data = new Uint8Array(value.length)
  for (let i = 0; i < data.length; i++) data[i] = value.charCodeAt(i)
  return data
}

async function inflate(encoded) {
  const stream = new Blob([bytes(encoded)]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream)
}

export async function readRobot(archive) {
  const paths = Object.entries(assets.sha256).filter(([path]) => path.startsWith('src/'))
  async function read([path, expected]) {
    const name = path.split('/microduck/')[1]
    const response = await inflate(archive[name])
    const packed = new Uint8Array(await response.arrayBuffer())
    const data = name.endsWith('.stl') ? unpackSTL(packed) : packed
    if ((await sha256(data)) !== expected) throw Error('Robot asset mismatch: ' + name)
    return [name, data]
  }
  // Overlap inflation and hashing without retaining all 40 intermediate buffers.
  const files = new Map()
  for (let i = 0; i < paths.length; i += 4)
    for (const [name, data] of await Promise.all(paths.slice(i, i + 4).map(read)))
      files.set(name, data)
  return files
}

// Keep unchecked rows private. Each public path verifies every record once.
async function decode(archive, key) {
  if (!Object.hasOwn(archive.runs, key)) throw Error('Missing recording: ' + key)
  const { id, metadata } = archive.runs[key]
  if (!Object.hasOwn(archive.samples, id)) throw Error('Missing samples: ' + key)
  const blocks = archive.samples[id]
  if (!Array.isArray(blocks) || blocks.length !== Math.ceil((horizon(metadata) + 1) / blockRows))
    throw Error('Invalid recording manifest: ' + key)
  // Only the hosted demo opts into episode requests. Never derive a URL
  // from a recording name or allow an incomplete standalone file to fetch.
  let payload = archive.blocks
  if (archive.onDemand === true && blocks.some((hash) => !Object.hasOwn(payload, hash))) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid recording ID')
    const response = await fetch('./episodes/' + id + '.json', {
      signal: AbortSignal.timeout(30000)
    })
    if (!response.ok) throw Error('Could not open this recording. Check the local server.')
    payload = await response.json()
  }
  const chunks = await Promise.all(
    blocks.map(async (digest) => {
      if (!payload || !Object.hasOwn(payload, digest))
        throw Error('Missing recording block: ' + key)
      const response = await inflate(payload[digest])
      return decodeBlock(new Uint8Array(await response.arrayBuffer()))
    })
  )
  // Shared storage never aliases mutable rows. The full trace digest and
  // physical consistency checks still run on each reassembled episode.
  return { ...metadata, rows: chunks.flat() }
}

export async function recording(archive, key) {
  const trial = await decode(archive, key)
  if (trial.identity?.version === 'compound-1') return verifyCompoundOriginal(trial)
  if (trial.identity?.version !== 'run-1') return verify(trial)
  await verifyRunOriginal(trial)
  return trial
}

export async function recordedBranch(archive, original, levelKey, cleanKey) {
  const [control, alternative] = await Promise.all([
    decode(archive, levelKey + '-control'),
    decode(archive, cleanKey)
  ])
  const check = original.identity?.version === 'compound-1' ? verifyCompoundPair :
    original.identity?.version === 'run-1' ? verifyRunPair : compare
  const first = await check(original, control, alternative)
  return { control, alternative, first }
}
