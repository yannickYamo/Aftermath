// One investigation follows a trial through a control and a possible alternative.
// Timing is local, relative to the start of that investigation and outside physical hashes.
const ms = (value) => Number(value.toFixed(4))

export function distribution(samples) {
  if (!samples?.length || !samples.every((n) => Number.isFinite(n) && n >= 0)) return null
  const sorted = samples.toSorted((a, b) => a - b)
  const p = (q) => ms(sorted[Math.ceil(q * sorted.length) - 1])
  return { n: sorted.length, p50: p(0.5), p95: p(0.95), p99: p(0.99) }
}

export function investigationLog(now = () => performance.now()) {
  const start = now()
  const investigationId = crypto.randomUUID()
  const spans = []
  const scrubs = []
  const renders = { webgl: [], overhead: [] }
  const totalRenders = { webgl: 0, overhead: 0 }
  let sequence = 0,
    totalScrubs = 0
  function begin(name) {
    const began = now()
    const entry = { spanId: ++sequence, name, startMs: ms(began - start) }
    if (spans.length === 64) spans.shift()
    spans.push(entry)
    return function close(status) {
      entry.durationMs = ms(now() - began)
      entry.status = status
    }
  }
  function measure(name, fn) {
    const close = begin(name)
    function complete(result) {
      close('ok')
      return result
    }
    function fail(error) {
      close('error')
      throw error
    }
    try {
      const result = fn()
      return typeof result?.then === 'function' ? result.then(complete, fail) : complete(result)
    } catch (error) {
      return fail(error)
    }
  }
  return {
    investigationId,
    begin,
    measure,
    // Synchronous drawing work only. GPU completion and display latency
    // require the separate browser measurements.
    render(view, fn) {
      const began = now()
      try {
        fn()
      } catch (error) {
        return measure('draw.' + view, () => {
          throw error
        })
      }
      renders[view][totalRenders[view]++ % 256] = now() - began
    },
    failure(source) {
      // Keep only locally named stages and timings. Never include the raw
      // exception, stack, URLs, robot arrays or a stale successful trace.
      return { version: 1, kind: 'failed-attempt', source, ...this.report() }
    },
    scrub(fn) {
      const began = now()
      fn()
      scrubs[totalScrubs++ % 256] = now() - began
    },
    report() {
      return {
        investigationId,
        spans: spans.map((entry) => ({ ...entry })),
        omittedSpans: sequence - spans.length,
        totalRenders: { ...totalRenders },
        drawHandlerMs: {
          webgl: distribution(renders.webgl),
          overhead: distribution(renders.overhead)
        },
        totalScrubs,
        scrubHandlerMs: distribution(scrubs)
      }
    }
  }
}
