import { HZ } from './contract.js'

// A preview has no actions, conclusions or export path. Drive it from the
// simulation clock, never extrapolating past the last completed integration.
export function livePreview(scenario, identity, end, from) {
  const rows = []
  const context = { original: { scenario, identity, rows } }
  let shown = null
  let origin
  return {
    context,
    get tick() { return shown },
    append(batch) {
      if (!batch.length || rows.length + batch.length > end)
        throw Error('Unexpected preview length')
      for (const row of batch) {
        if (row?.tick !== rows.length ||
            row.xpos?.length !== 48 || !row.xpos.every(Number.isFinite) ||
            row.xquat?.length !== 64 || !row.xquat.every(Number.isFinite) ||
            !Number.isFinite(row.tilt))
          throw Error('Invalid preview pose')
        rows.push(row)
      }
    },
    sample(now) {
      if (rows.length <= from) return
      origin ??= now
      const target = from + Math.floor(Math.max(0, now - origin) * HZ / 1000)
      const i = Math.min(rows.length - 1, target)
      if (i === shown) return
      // After a slow batch resume at playback speed, without skipping ahead.
      if (i < target) origin = now - (i - from) * 1000 / HZ
      shown = i
      return rows[i]
    }
  }
}
