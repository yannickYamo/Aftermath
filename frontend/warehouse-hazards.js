import { canonicalFault } from './faults.js'

// Timed hazards share the seeded schedule. A position replaces that schedule
// with a trigger on first entry into the marked zone in the floor frame.
export function defaults(kind) {
  switch (kind) {
    case 'push':
      return { kind, forceN: 3, fromDeg: 90, position: null }
    case 'delay':
      return { kind, lagTicks: 2, sensor: 'all', position: null }
    case 'slip':
      return { kind, friction: 0.35, position: null }
    case 'sticky':
      return { kind, adhesionN: 2, position: null }
    default:
      throw Error('Unknown path hazard')
  }
}

function canonical(input) {
  const { kind, position = null, ...params } = input ?? {}
  const allowed = Object.keys(defaults(kind))
  if (
    !Object.keys(input).every((k) => allowed.includes(k)) ||
    !allowed.every((k) => k === 'position' || Object.hasOwn(input, k)) ||
    (position !== null &&
      (!Array.isArray(position) ||
        position.length !== 2 ||
        !Array.from(position).every(Number.isFinite)))
  )
    throw Error('Invalid path hazard')
  const location = position ? position.slice() : null
  if (kind === 'delay' || kind === 'push')
    return { ...canonicalFault({ kind, ...params }), position: location }
  if (kind === 'slip') {
    const { friction } = params
    if (
      !Number.isFinite(friction) ||
      friction < 0.05 ||
      friction > 0.95 ||
      Math.abs(friction * 20 - Math.round(friction * 20)) > 1e-8
    )
      throw Error('Invalid path grip')
    return { kind, friction: Math.round(friction * 20) / 20, position: location }
  }
  const { adhesionN } = params
  if (
    !Number.isFinite(adhesionN) ||
    adhesionN < 0.5 ||
    adhesionN > 8 ||
    !Number.isInteger(adhesionN * 2)
  )
    throw Error('Invalid path adhesion')
  return { kind, adhesionN, position: location }
}

export function canonicalHazards(input) {
  if (!Array.isArray(input) || input.length > 4) throw Error('Up to four path hazards')
  const result = Array.from(input, canonical)
  if (new Set(result.map((h) => h.kind)).size !== result.length)
    throw Error('Use one of each path hazard')
  return result
}

// Keep the UI insertion order while comparing by kind. The order in which
// controls were clicked cannot turn an unchanged simulation into a challenge.
export function hazardChanges(a, b) {
  const left = canonicalHazards(a),
    right = canonicalHazards(b)
  const changes = []
  for (const h of left) {
    const next = right.find((t) => t.kind === h.kind)
    if (!next) changes.push({ before: h, after: null, field: 'removed' })
    else
      for (const field of Object.keys(h)) {
        if (JSON.stringify(h[field]) !== JSON.stringify(next[field]))
          changes.push({ before: h, after: next, field })
      }
  }
  for (const h of right)
    if (!left.some((t) => t.kind === h.kind))
      changes.push({ before: null, after: h, field: 'added' })
  return changes
}
export function sameHazards(a, b) {
  return hazardChanges(a, b).length === 0
}
