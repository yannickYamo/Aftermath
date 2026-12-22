import { longRunner } from '../frontend/horizon.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inspect, digest } from '../backend/inspect.js'
import { simulator } from '../.artifacts/long/frontend/runtime.js'
import { network } from '../frontend/velstand.js'
import assets from '../backend/assets.lock.json' with { type: 'json' }
import runtime from '../backend/runtime.lock.json' with { type: 'json' }

export async function localModel() {
  function read(file, hash) {
    const bytes = readFileSync('.artifacts/' + file)
    if (createHash('sha256').update(bytes).digest('hex') !== hash)
      throw Error('Digest mismatch: ' + file)
    return new Uint8Array(bytes)
  }
  const files = new Map()
  for (const [name, hash] of Object.entries(assets.sha256)) {
    if (name.startsWith('src/')) files.set(name.split('/microduck/')[1], read('rl/' + name, hash))
  }
  read('mujoco.js', runtime['mujoco.js'][1])
  const { default: load } = await import('../.artifacts/mujoco.js')
  const mj = await load({ wasmBinary: read('mujoco.wasm', runtime['mujoco.wasm'][1]) })
  return { mj, files, infer: network(inspect().tensors) }
}

export async function longSetup() {
  const { mj, files, infer } = await localModel()
  return longRunner(simulator(mj, files, 61, infer, digest, 'velstand-js-1'))
}
