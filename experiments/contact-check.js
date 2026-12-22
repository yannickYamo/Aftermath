// Separate from the tilt-based task definition. Evaluate each walk once.
// An uninterrupted 100 ms of non-sole floor contact is the physical proxy.
import assert from 'node:assert/strict'

export function floorMonitor(floor, left, right) {
  let consecutive = 0,
    longest = 0,
    first = null,
    sustained = null,
    steps = 0
  const feet = [left, right]
  return {
    observe(pairs) {
      const touching = pairs.some(
        ([a, b]) => (a === floor && !feet.includes(b)) || (b === floor && !feet.includes(a))
      )
      if (touching) {
        first ??= steps
        consecutive++
        longest = Math.max(longest, consecutive)
        if (consecutive === 20) sustained ??= steps - 19
      } else consecutive = 0
      steps++
    },
    result() {
      assert.equal(steps, 1200)
      return { firstContactStep: first, longestSteps: longest, sustainedStep: sustained }
    }
  }
}

export function agreement(events) {
  assert.equal(events.length, 15)
  assert.equal(new Set(events.map((e) => e.key)).size, 15)
  assert.equal(new Set(events.map((e) => e.traceHash)).size, 15)
  for (const { key, traceHash, fallTick, sustainedStep } of events) {
    assert.ok(typeof key === 'string' && key.length)
    assert.match(traceHash, /^[a-f0-9]{64}$/)
    assert.ok(fallTick === null || (Number.isInteger(fallTick) && fallTick >= 0 && fallTick <= 296))
    assert.ok(
      sustainedStep === null ||
        (Number.isInteger(sustainedStep) && sustainedStep >= 0 && sustainedStep <= 1180)
    )
  }
  const count = (tilt, contact) =>
    events.filter((e) => (e.fallTick !== null) === tilt && (e.sustainedStep !== null) === contact)
      .length
  const tp = count(true, true),
    fp = count(true, false),
    fn = count(false, true),
    tn = count(false, false)
  return {
    tp,
    fp,
    fn,
    tn,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    falsePositiveRate: fp + tn ? fp / (fp + tn) : null
  }
}
