// Exploratory, disjoint populations. Each point is a procurement assumption
// about two kinds of walk. No joint failure rate can be inferred from them.
import sweep from '../reports/severity.json' with { type: 'json' }
import { levels } from './levels.js'
import { AT, END, HZ } from './contract.js'

export const defaults = Object.freeze({ gripShare: 50, missCost: 20, excludeFalls: true })
const settings = {
  slip: { field: 'friction', values: [0.05, 0.2, 0.4, 0.8], stepCost: 4 },
  delay: { field: 'lagTicks', values: [8, 6, 4, 2], stepCost: 1 }
}
const starts = [65, 84, 103, 122, 139]
const requireData = (v) => {
  if (!v) throw Error('Inconsistent design sweep')
}

function validateGroup(rows, scenario, value) {
  const found = rows.filter((g) => g.scenario === scenario && g.value === value)
  requireData(found.length === 1)
  const [group] = found
  const { field, n, trials, success, falls } = group
  requireData(field === settings[scenario].field && n === starts.length && trials.length === n)
  for (const [i, t] of trials.entries()) {
    const { at, measuredAt, contactAt, fallAt, x, y } = t
    requireData(at === starts[i] && measuredAt === at && Number.isFinite(x) && Number.isFinite(y))
    requireData(
      scenario === 'slip'
        ? Number.isInteger(contactAt) && contactAt >= at && contactAt < END
        : contactAt === null
    )
    requireData(fallAt === null || (Number.isInteger(fallAt) && fallAt >= 0 && fallAt <= END - 4))
    requireData(t.success === (x >= 0.45 && Math.abs(y) < 0.2 && fallAt === null))
  }
  requireData(
    success === trials.filter((t) => t.success).length &&
      falls === trials.filter((t) => t.fallAt !== null).length
  )
  const level = levels.find((l) => l.scenario === scenario && l.options[field] === value)
  requireData(level)
  return { key: level.key, scenario, field, value, success, falls, trials }
}

export function designEvidence(source = sweep) {
  requireData(
    source.policy === 'base' &&
      source.onsets.length === starts.length &&
      source.onsets.every((at, i) => at === starts[i])
  )
  const groups = source.groups.filter((g) => Object.hasOwn(settings, g.scenario))
  requireData(groups.length === 8)
  return Object.fromEntries(
    Object.entries(settings).map(([name, { values }]) => [
      name,
      values.map((value) => validateGroup(groups, name, value))
    ])
  )
}

export function designWalk(group, at, live) {
  if (at !== AT && (!live || !starts.includes(at))) throw Error('Unavailable design walk')
  return { key: group.key, at, length: END }
}

// Re-run the same decision after dropping each onset from every setting.
// This sensitivity check changes the sample size, never the stored outcomes.
function rank(evidence, { gripShare, missCost, excludeFalls }, omitted) {
  const n = starts.length - Number(omitted !== undefined)
  function totals(g) {
    const rows = g.trials.filter((t) => t.at !== omitted)
    return {
      value: g.value,
      success: rows.filter((t) => t.success).length,
      falls: rows.filter((t) => t.fallAt !== null).length
    }
  }
  const delays = evidence.delay.map(totals)
  const points = evidence.slip.map(totals).flatMap((grip, i) =>
    delays.map((delay, j) => {
      const spend = i * settings.slip.stepCost + j * settings.delay.stepCost
      const falls = grip.falls + delay.falls
      // Use integer numerators to keep tie breaks exact.
      const finishes = gripShare * grip.success + (100 - gripShare) * delay.success
      const denominator = 100 * n
      return {
        grip: grip.value,
        lagMs: (delay.value * 1000) / HZ,
        spend,
        falls,
        eligible: !excludeFalls || falls === 0,
        completionPct: finishes / n,
        totalPerWalk: (spend * denominator + missCost * (denominator - finishes)) / denominator
      }
    })
  )
  // First feasible design to attain each new maximum as the budget increases.
  let best = -1
  for (const p of points) {
    p.frontier = p.eligible && p.completionPct > best
    if (p.frontier) best = p.completionPct
  }
  const byCost = points.toSorted((a, b) => a.totalPerWalk - b.totalPerWalk || a.spend - b.spend)
  const guarded = byCost.find((p) => p.falls === 0)
  if (!guarded) throw Error('No design without observed falls')
  return {
    points,
    unrestricted: byCost[0].spend,
    guarded: guarded.spend,
    pick: excludeFalls ? guarded.spend : byCost[0].spend
  }
}

export function designStudy({ gripShare, missCost, excludeFalls } = defaults) {
  if (
    !Number.isInteger(gripShare) ||
    gripShare < 0 ||
    gripShare > 100 ||
    !Number.isInteger(missCost) ||
    missCost < 0 ||
    missCost > 60 ||
    typeof excludeFalls !== 'boolean'
  )
    throw Error('Invalid design assumptions')
  const evidence = designEvidence()
  const assumptions = {
    gripShare,
    missCost,
    excludeFalls,
    settings,
    units: 'illustrative credits per walk'
  }
  return {
    version: 1,
    source: 'reports/severity.json',
    policy: 'VelStand',
    hz: HZ,
    end: END,
    provenance: sweep.hashes,
    target: sweep.target,
    limits:
      'Separate grip-only and delay-only walks. Five fixed onsets per setting. Costs and mix are assumptions. No joint-condition estimate, hardware validation or release decision.',
    assumptions,
    evidence,
    ...rank(evidence, assumptions),
    sensitivity: starts.map((omitted) => {
      const { points, pick } = rank(evidence, assumptions, omitted)
      return { omitted, pick, completionPct: points[pick].completionPct }
    })
  }
}
