// One in-flight request per simulator. Replies must belong to this worker
// and this request. A failed worker is never reused on retry.
const stages = {
  start: 'Starting the simulator',
  assets: 'Checking simulation files',
  wasm: 'Starting MuJoCo',
  compile: 'Building Microduck',
  walk: 'Simulating the walk'
}

export function workerClient(create, timeoutMs = 30000, onStage = () => {}, setup = {}) {
  let active
  let sequence = 0
  let pending = false

  function request(worker, message, log, preview) {
    return new Promise((resolve, reject) => {
      const requestId = ++sequence
      let done = false
      let stage
      let closeStage
      function advance(next) {
        closeStage?.('ok')
        stage = next
        if (message.files) closeStage = log.begin('worker.' + stage)
        onStage(stages[stage])
      }
      function finish(error, record) {
        if (done) return
        done = true
        clearTimeout(timer)
        closeStage?.(error ? 'error' : 'ok')
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        if (error) {
          active = undefined
          worker.terminate()
          reject(error)
        } else resolve(record)
      }
      const timer = setTimeout(
        () => finish(Error(stages[stage] + ' timed out. Retry or open recorded trials.')),
        timeoutMs
      )
      worker.onerror = (event) => finish(Error(event.message || 'Worker failed'))
      worker.onmessageerror = () => finish(Error('Could not read the simulator response.'))
      worker.onmessage = ({ data }) => {
        if (data?.requestId !== requestId) return finish(Error('Unmatched simulator response.'))
        if (data.error) return finish(Error(data.error))
        // A pose batch never settles a request or extends its timeout.
        if ('poses' in data) {
          if (!preview || 'record' in data || 'stage' in data || !Array.isArray(data.poses))
            return finish(Error('Unexpected simulator preview.'))
          try {
            preview(data.poses)
          } catch (error) {
            finish(error)
          }
          return
        }
        if ('stage' in data) {
          const next = { start: 'assets', assets: 'wasm', wasm: 'compile' }[stage]
          if (!message.files || !next || data.stage !== next || 'ready' in data || 'record' in data)
            return finish(Error('Unexpected simulator progress.'))
          return advance(next)
        }
        if (message.files ? data.ready !== true : !data.record)
          return finish(Error('Incomplete simulator response.'))
        finish(null, message.files ? data.shared : data.record)
      }
      try {
        advance(message.files ? 'start' : 'walk')
        worker.postMessage({ ...message, requestId })
      } catch (error) {
        finish(error)
      }
    })
  }

  return async (log, files, scenario, options, preview) => {
    if (pending) throw Error('Simulator is busy.')
    pending = true
    try {
      if (!active) {
        const bytes = await log.measure('worker.init', () => {
          active = create()
          return request(active, { files, progress: true, horizon: options?.horizon, ...setup.init?.() }, log)
        })
        setup.ready?.(bytes, log, files)
      }
      // Streaming batches share a lap span. Avoid a span per frame.
      if (scenario === 'run' && options.op === 'step')
        return await request(active, { scenario, options }, log)
      return await log.measure('simulation.' + scenario, () =>
        request(active, { scenario, options, preview: !!preview }, log, preview)
      )
    } finally {
      pending = false
    }
  }
}
