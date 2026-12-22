import { measurePair, sampleEvery } from './policy-lab-benchmark.js'
import { identify } from './policy-lab-model.js'
import { HZ, END } from './contract.js'
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import robot from '../backend/assets.lock.json' with { type: 'json' }

// Fixed before evaluating either preset. Interleave conditions by onset so
// every complete block covers all four challenges. Never use the release tape.
export const starts = [
  65, 68, 70, 75, 76, 81, 84, 86, 97, 101, 103, 105, 108, 111, 115, 117, 121, 125, 134, 139
]
export const scenarios = ['push', 'delay', 'slip', 'combined']
export const schedule = starts.flatMap((at) => scenarios.map((scenario) => ({ at, scenario })))
export const contract = {
  suite: 'microduck-rule-fleet-v1',
  hz: HZ,
  end: END,
  sampleEvery,
  robotRevision: robot.revision,
  velstand: runtime['velstand.onnx'][1],
  mujoco: runtime['mujoco.wasm'][1]
}

export async function measureFleet(
  bytes,
  simulate,
  { offset = 0, end = schedule.length, active = () => true, progress = () => {} } = {}
) {
  const model = await identify(bytes)
  if (
    !Number.isInteger(offset) ||
    !Number.isInteger(end) ||
    offset < 0 ||
    end > schedule.length ||
    offset >= end
  )
    throw Error('Invalid fleet range')
  const results = []
  for (let i = offset; i < end; i++) {
    const { at, scenario } = schedule[i]
    if ([protocol.train, protocol.validation, protocol.locked].some((split) => split.includes(at)))
      throw Error('Development fleet overlaps the research protocol')
    const step = (info) => progress({ ...info, index: i, at })
    const pair = await measurePair(model, simulate, scenario, at, { active, progress: step })
    if (!active()) throw Error('Check cancelled')
    results.push({ at, ...pair })
  }
  return { ...contract, model, results }
}
