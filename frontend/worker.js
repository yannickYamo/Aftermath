import './portable-math.js'
import { warehouseTrial } from './warehouse-physics.js'
import { compoundTrial, compoundBranch } from './compound.js'
import { runModel } from './run-physics.js'
import { runSession } from './run-session.js'
import { simulator } from '../.artifacts/long/frontend/worker-runtime.js'
import { disturbance } from './contract.js'
import { disturbance as longDisturbance } from '../.artifacts/long/frontend/contract.js'
import { validate as validateLong } from '../.artifacts/long/frontend/replay.js'
import { LONG, horizon } from './horizon.js'
import { sha256, validate } from './replay.js'
import { network } from './velstand.js'
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import { compilerFiles } from './worker-model.js'

const tensorsDigest = '6eba9587bb7ee2d63db9026b1785ade0abfa4daa87e3e131736b8831e9586756'
async function checked(name, digest, bytes) {
  if (!bytes) {
    const response = await fetch('./' + name)
    if (!response.ok) throw Error('Unable to load ' + name)
    bytes = new Uint8Array(await response.arrayBuffer())
  }
  if ((await sha256(bytes)) !== digest) throw Error('Digest mismatch for ' + name)
  return bytes
}

// These samples drive the camera and tilt preview. The full tape is separate
// and must pass all physical checks before findings, comparisons or export.
function pose({ tick, xpos, xquat, tilt, force, lag, slick, platform, adhesion }) {
  return { tick, xpos, xquat, tilt, force, lag, slick, platform, adhesion }
}

let run, streaming
self.onmessage = async ({ data }) => {
  const reply = (result) => postMessage({ requestId: data.requestId, ...result })
  const publish = data.preview ? (rows) => reply({ poses: rows.map(pose) }) : null
  const progress = (stage) => {
    if (data.progress) reply({ stage })
  }
  try {
    if (data.files) {
      progress('assets')
      const [{ default: load }, wasmBinary, json, files] = await Promise.all([
        import('./mujoco.js'),
        checked('mujoco.wasm', runtime['mujoco.wasm'][1], data.shared?.wasmBinary),
        checked('tensors.json', tensorsDigest, data.shared?.json),
        compilerFiles(data.files)
      ])
      progress('wasm')
      const tensors = JSON.parse(new TextDecoder().decode(json))
      for (const name in tensors) tensors[name] = Float32Array.from(tensors[name])
      const mj = await load({ wasmBinary })
      progress('compile')
      if (!data.surfaceOnly)
        run = simulator(mj, files, 61, network(tensors), runtime['velstand.onnx'][1], 'velstand-js-1')
      // The translating deck has two extra actuators and a separate model.
      // In single-worker mode /run and /duck share one WASM filesystem.
      let deck = data.surfaceOnly ? await runModel(mj, files, network(tensors)) : null
      let session
      streaming = async (request, preview) => {
        deck ??= await runModel(mj, files, network(tensors))
        if (request.op === 'warehouse') return warehouseTrial(deck, request)
        if (request.op === 'compound')
          return compoundTrial(deck, request.input, preview, request.weights)
        if (request.weights != null && request.op !== 'surface')
          throw Error('Speed rules require a single walk')
        if (request.op === 'compound-branch') return compoundBranch(deck, request.input, preview)
        session ??= runSession(deck)
        if (request.op === 'warm') return { ready: true }
        return session(request, preview)
      }
      reply({ ready: true, ...(data.share && { shared: { wasmBinary, json } }) })
    } else if (data.scenario === 'run') {
      reply({ record: await streaming(data.options, publish) })
    } else {
      const end = horizon({ identity: data.options })
      const extended = end === LONG
      const record = await run(data.scenario, data.options, {
        END: end, duration: extended, publish,
        disturbance: extended ? longDisturbance : disturbance,
        validate: extended ? validateLong : validate
      })
      reply({ record })
    }
  } catch (error) {
    reply({ error: error.message })
  }
}
