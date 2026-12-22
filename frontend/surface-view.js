import { END } from './contract.js'
import { checkSurfaceIdentity, outcome } from './run-session.js'

export const isSurface = (scenario) => scenario === 'sticky' || scenario === 'platform'
const signed = (n) => (n > 0 ? '+' : '') + n

export function surfaceLabel(event) {
  if (event.kind === 'sticky') return event.adhesionN + ' N per foot'
  return 'Y ' + signed(event.yMm) + ' · Z ' + signed(event.zMm) + ' mm'
}

// A read-only presentation of the run-1 tape for the lab instruments.
// The worker holds each motor command for four substeps and reads fresh
// observations. Use measured world positions for the overhead path and
// task limits. Keep every byte of the deck-frame source for audit/export.
function project(record) {
  const { identity, rows } = record
  checkSurfaceIdentity(identity)
  if (rows.length !== END + 1 || identity.decimation !== 4)
    throw Error('Expected a six-second surface experiment')
  return {
    ...record,
    identity: { ...identity, at: identity.event.at },
    rows: rows.map((row) => ({
      ...row,
      lag: 0,
      qpos: [...row.xpos.slice(3, 6), ...row.qpos.slice(3)],
      ...(row.ctrl && { ctrl: Array.from({ length: identity.decimation }, () => row.ctrl).flat() })
    }))
  }
}

export function surfaceView(tape, log, source) {
  const { original, alternative, control, first } = tape
  if (!isSurface(original.scenario) || original.identity.event.kind !== original.scenario)
    throw Error('Unknown surface')
  return {
    surface: tape, log, source, original: project(original),
    ...(alternative && { alternative: project(alternative), control: project(control), first })
  }
}

export function surfaceExport({ surface, log }) {
  const { original, alternative, first } = surface
  const event = original.identity.event
  return {
    version: 1, kind: alternative ? 'run-comparison' : 'run-trial', ...surface,
    disturbed: { event, ...outcome(original.rows, event.at), traceHash: original.traceHash },
    ...(alternative && { without: { ...outcome(alternative.rows, event.at), first } }),
    diagnostics: log.report()
  }
}
