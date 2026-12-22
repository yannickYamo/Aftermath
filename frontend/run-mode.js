import { responseEvidence } from './response.js'
import { responseOrder } from './loop-strip.js'
import { HZ } from './contract.js'
import { outcome } from './run-session.js'
import { runPanel } from './run-panel.js'
import { investigationLog } from './run-log.js'
import { highlight } from './highlight.js'

// One outstanding batch at most. Wall time schedules integer simulation ticks,
// never a variable physics step. Drop time spent in a suspended tab.
export function runMode(main, { send, draw, exit, save, reduced, now = () => performance.now() }) {
  const state = { phase: 'starting', lap: 0, paused: reduced.matches, tick: 0 }
  const log = investigationLog(now)
  let original, proof, pending, input, closed = false, checking = false
  let previous = now(), debt = 0, replay, replayAt, lapSpan
  const panel = runPanel(main, {
    apply, align, pause, review, resume, seek: (tick) => log.scrub(() => seek(tick)), save: exportProof, exit
  })

  function paint() {
    panel.update(state)
    if (!original) return
    const i = state.tick
    draw(original.rows[i], proof?.alternative.rows[i], proof ?? { original }, log)
  }
  function error(e) {
    if (closed) return
    lapSpan?.('error')
    lapSpan = null
    state.paused = true
    state.phase = 'error'
    state.error = e.message
    panel.update(state)
  }
  function resetClock() {
    previous = now()
    debt = 0
  }
  function request(message, receive) {
    pending = send(log, message)
      .then((data) => { if (!closed) receive(data) })
      .catch(error)
      .finally(() => { pending = null })
  }
  function begin(op = 'next') {
    proof = replay = input = null
    state.result = state.traces = state.event = null
    request({ op }, ({ rows }) => {
      original = { scenario: 'clean', identity: {}, rows }
      state.phase = op === 'align' ? 'aligned' : 'walking'
      state.lap++
      state.tick = rows.at(-1).tick
      lapSpan = log.begin('run.lap')
      resetClock()
      paint()
    })
  }
  function align() {
    if (state.phase !== 'walking' || input || checking) return
    state.phase = 'aligning'
    state.paused = true
    panel.update(state)
    Promise.resolve(pending).then(() => {
      if (closed || state.phase === 'error') return
      lapSpan?.('ok')
      lapSpan = null
      nextLap = false
      begin('align')
    })
  }
  function apply(setting) {
    if (!['walking', 'aligned'].includes(state.phase) || input || checking) return
    input = setting
    state.paused = false
    resetClock()
    debt = 1000 / HZ
    panel.update(state)
  }
  function batch({ rows, event, done, summary }) {
    for (const row of rows) {
      if (row.tick > original.rows.length) throw Error('Missed a simulation step')
      original.rows[row.tick] = row
    }
    state.tick = rows.at(-1).tick
    if (event) {
      input = null
      original.scenario = event.kind
      original.identity = event
      state.event = event
      state.phase = 'event'
    }
    if (summary) state.last = summary
    paint()
    if (done) {
      lapSpan('ok')
      lapSpan = null
      nextLap = true
    }
  }
  let nextLap = false
  function review() {
    if (state.phase !== 'walking' || !state.last || input || checking) return
    checking = true
    state.phase = 'checking'
    panel.update(state)
    // Finish any in-flight clean step before resetting data for the proof.
    Promise.resolve(pending).then(() => {
      if (closed || state.phase === 'error') return
      lapSpan?.('ok')
      lapSpan = null
      nextLap = false
      request({ op: 'review' }, (checked) => {
        if (checked.original.traceHash !== state.last.traceHash)
          throw Error('Review belongs to a different lap.')
        const { first, alternative } = checked
        original = checked.original
        proof = checked
        const { at } = state.last.event
        const result = { ...outcome(alternative.rows, at), first }
        const evidence = responseEvidence(checked)
        if (evidence) panel.showResponse(responseOrder(checked, evidence, tick => log.scrub(() => seek(tick)), false))
        state.phase = 'review'
        state.result = result
        state.traces = [original.rows, alternative.rows]
        state.paused = reduced.matches || document.hidden
        replay = highlight(at, first, result.end, result.end)
        replayAt = now()
        state.tick = state.paused ? first : replay.start
        checking = false
        resetClock()
        paint()
      })
    })
  }
  function exportProof() {
    if (!proof || state.phase !== 'review') return
    save({ version: 1, kind: 'run-comparison', ...proof, disturbed: state.last,
      without: state.result, diagnostics: log.report() })
  }
  function resume() {
    if (state.phase !== 'review' || pending) return
    state.phase = 'starting'
    state.paused = reduced.matches
    original = null
    panel.update(state)
    begin()
  }
  function pause() {
    if (!['walking', 'aligned', 'event', 'review'].includes(state.phase)) return
    if (state.phase === 'aligned') state.phase = 'walking'
    state.paused = !state.paused
    if (state.phase === 'review') {
      replay = null
      if (!state.paused && state.tick === state.result.end) state.tick = 0
    }
    resetClock()
    panel.update(state)
  }
  function seek(tick) {
    if (state.phase !== 'review' || !Number.isInteger(tick) || tick < 0 || tick > state.result.end) return
    state.tick = tick
    state.paused = true
    replay = null
    paint()
  }
  function frame(time) {
    if (closed || checking || pending || state.paused || state.phase === 'error') return
    if (nextLap) {
      nextLap = false
      // If a user clicked at the seam, the next lap owns the first available step.
      const queued = input
      begin()
      input = queued
      return
    }
    const elapsed = Math.min(100, Math.max(0, time - previous))
    previous = time
    debt = Math.min(100, debt + elapsed)
    // Always present the application step, even after a long pause.
    const steps = input ? 1 : Math.floor(debt * HZ / 1000)
    if (!steps) return
    debt = input ? 0 : debt - steps * 1000 / HZ
    if (state.phase === 'review') {
      const next = replay ? replay.frame(time - replayAt).tick : state.tick + steps
      state.tick = Math.min(next, state.result.end)
      if (state.tick === state.result.end) state.paused = true
      paint()
    } else {
      request({ op: 'step', steps, input }, batch)
    }
  }
  panel.update(state)
  begin('start')
  return {
    frame, redraw: paint,
    suspend() { if (!state.paused) pause() },
    destroy() {
      closed = true
      lapSpan?.('ok')
      panel.destroy()
    }
  }
}
