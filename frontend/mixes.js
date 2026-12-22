import { faultLabel, sensors } from './faults.js'
// The offline examples bind the *direction* of the experiment as well as
// its settings. Every other pairing is computed on demand by the live lab.
export const examples = [
  {
    key: 'push-sticky',
    input: {
      events: [
        { kind: 'push', forceN: 2 },
        { kind: 'sticky', adhesionN: 4 }
      ],
      remove: 'sticky'
    }
  },
  {
    key: 'slick-deck',
    input: {
      events: [
        { kind: 'slip', friction: 0.05 },
        { kind: 'platform', yMm: 40, zMm: 15 }
      ],
      remove: 'platform'
    }
  },
  {
    key: 'four-conditions',
    input: {
      events: [
        { kind: 'push', forceN: 8 },
        { kind: 'sticky', adhesionN: 4 },
        { kind: 'slip', friction: 0.05 },
        { kind: 'delay', lagTicks: 8 }
      ],
      remove: 'push'
    }
  }
]

export function exampleKey(input) {
  const match = examples.find((example) => JSON.stringify(example.input) === JSON.stringify(input))
  if (!match) throw Error('Use the live simulator for other pairings.')
  return match.key
}

const short = { push: 'Push', slip: 'Slick', sticky: 'Sticky', delay: 'Lag', platform: 'Deck' }

export function mixLabels({ events, remove }) {
  const kept = events.find((item) => item.kind !== remove)
  if (!kept) {
    const event = events[0]
    if (remove === 'delay')
      return [event.seed != null ? '3 delays' : sensors[event.sensor] + ' lag', 'No lag']
    return [event.seed != null ? '2 pushes' : 'Push from ' + event.fromDeg + '°', 'No push']
  }
  if (events.length > 2) return [events.length + ' conditions', without[remove]]
  return [events.map(({ kind }) => short[kind]).join(' + '), short[kept.kind] + ' only']
}

export function settingsLabel({ events, horizon }) {
  if (events.length === 1) {
    const e = events[0]
    return (e.kind === 'push' && horizon === 600 && e.seed == null ? '2 × ' : '') + faultLabel(e)
  }
  return events.map(settingText).join(' · ')
}

const conditions = {
  push: 'Push',
  slip: 'Slick floor',
  sticky: 'Sticky floor',
  delay: 'Sensor lag',
  platform: 'Moving platform'
}
const without = {
  push: 'No pushes',
  slip: 'Normal grip',
  sticky: 'No adhesion',
  delay: 'No lag',
  platform: 'Still platform'
}
export const conditionName = (kind) => conditions[kind]

export function retainedText({ events, remove }) {
  const kept = events
    .filter((e) => e.kind !== remove)
    .map(
      ({ kind }) =>
        ({
          push: 'both pushes',
          slip: 'low friction',
          sticky: 'foot adhesion',
          delay: 'sensor lag',
          platform: 'platform motion'
        })[kind]
    )
  return new Intl.ListFormat('en').format(kept)
}

// One setting per line in the editor and the evidence panel. Legacy
// recipes have an implicit right-side push and all-channel delay.
export function settingText(event) {
  switch (event.kind) {
    case 'push':
      return event.seed != null
        ? faultLabel(event)
        : '2 × ' + event.forceN + ' N from ' + (event.fromDeg ?? 90) + '°'
    case 'slip':
      return 'Friction ' + event.friction
    case 'delay':
      return faultLabel(event)
    case 'sticky':
      return event.adhesionN + ' N per foot'
    case 'platform':
      return 'Y ' + event.yMm + ' / Z ' + event.zMm + ' mm'
  }
}
