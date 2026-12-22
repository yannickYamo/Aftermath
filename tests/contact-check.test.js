import { test } from 'node:test'
import assert from 'node:assert/strict'
import { floorMonitor, agreement } from '../experiments/contact-check.js'
import contacts from '../reports/contacts.json' with { type: 'json' }
import responses from '../reports/responses.json' with { type: 'json' }
import playground from '../reports/playground.json' with { type: 'json' }

test('contact counts exclude both soles and self collisions and restart on interruptions', () => {
  const monitor = floorMonitor(0, 1, 2)
  assert.throws(() => monitor.result())
  for (let i = 0; i < 1200; i++) {
    const pairs = [
      [0, 2],
      [1, 0],
      [2, 3]
    ]
    if ((i >= 50 && i < 69) || (i >= 70 && i < 90)) pairs.push([0, 3], [4, 0])
    monitor.observe(pairs)
  }
  assert.deepEqual(monitor.result(), { firstContactStep: 50, longestSteps: 20, sustainedStep: 70 })
})
test('the contact proxy covers every original once including clean and both balance cases', () => {
  const ids = {
    clean: playground.clean.traceHash,
    ...Object.fromEntries(Object.entries(responses).map(([name, c]) => [name, c.originalHash]))
  }
  assert.deepEqual(Object.fromEntries(contacts.events.map((c) => [c.key, c.traceHash])), ids)
  assert.deepEqual(agreement(contacts.events), contacts.summary)
  for (const row of contacts.events) {
    assert.equal(row.sustainedStep !== null, row.longestSteps >= 20)
    assert.equal(row.firstContactStep !== null, row.longestSteps > 0)
  }
})
test('contact disagreement counts both error directions and preserves undefined rates', () => {
  const walks = Array.from({ length: 15 }, (_, key) => ({
    key: String(key),
    traceHash: key.toString(16).padStart(64, '0'),
    fallTick: null,
    sustainedStep: null
  }))
  assert.equal(agreement(walks).recall, null)
  assert.equal(agreement(walks).precision, null)
  walks[0].fallTick = 0
  walks[1].sustainedStep = 0
  walks[2].fallTick = 3
  walks[2].sustainedStep = 10
  assert.deepEqual(agreement(walks), {
    tp: 1,
    fp: 1,
    fn: 1,
    tn: 12,
    precision: 0.5,
    recall: 0.5,
    falsePositiveRate: 1 / 13
  })
})

test('contact checks reject missing, out-of-range and duplicated evidence', () => {
  for (const edit of [
    { fallTick: undefined },
    { sustainedStep: undefined },
    { fallTick: 297 },
    { sustainedStep: 1181 },
    { traceHash: contacts.events[1].traceHash }
  ]) {
    const events = structuredClone(contacts.events)
    Object.assign(events[0], edit)
    assert.throws(() => agreement(events))
  }
})
