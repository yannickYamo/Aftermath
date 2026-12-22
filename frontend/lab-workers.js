import { investigationLog } from './run-log.js'
import { workerClient } from './worker-client.js'

// Each model owns a serial request queue. A dismissed tool must finish its
// current integration before another request touches the same MuJoCo state.
function serial(send) {
  let available = Promise.resolve()
  return (...args) => {
    const result = available.then(() => send(...args))
    available = result.then(() => {}, () => {})
    return result
  }
}

export function labWorkers(create, onStage, parallel) {
  if (!parallel) return serial(workerClient(create, 30000, onStage))

  // Compile the contact model while the first clean walk integrates. Send
  // already fetched bytes to the sibling worker, which checks both digests
  // again. A cold or failed prewarm cannot hold up the base model queue.
  let shared
  const surface = serial(workerClient(create, 30000, undefined, {
    init: () => ({ surfaceOnly: true, shared })
  }))
  const base = serial(workerClient(create, 30000, onStage, {
    init: () => ({ share: !shared }),
    ready: (bytes, log, files) => {
      if (!bytes || shared) return
      shared = bytes
      // Retired workers are recreated on the next real surface request.
      // Keep the opening walk's own initialization timings separate.
      log.measure('surface.warm', () =>
        surface(investigationLog(), files, 'run', { op: 'warm' })
      ).catch(() => {})
    }
  }))
  return (log, files, scenario, options, poses) =>
    (scenario === 'run' ? surface : base)(log, files, scenario, options, poses)
}
