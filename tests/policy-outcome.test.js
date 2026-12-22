import test from 'node:test'
import assert from 'node:assert/strict'
import { combinedCondition, lossExplanation } from '../frontend/paired.js'
import { policyVerdict } from '../frontend/study.js'
import { studyData } from '../frontend/study-data.js'
import { regressions, followupLosses, trial } from '../frontend/studies.js'

test('policy summary keeps lost walks distinct from net changes and clear across studies', () => {
  const expected = {
    moderate: [41, 80, 47, 'Update missed 7 walks'],
    severe: [1, 80, 0, 'Prior missed one walk'],
    followup: [26, 60, 14, 'Update missed 19 walks']
  }
  for (const [study, [base, n, completed, risk]] of Object.entries(expected)) {
    const summary = policyVerdict(study, studyData(study))
    assert.equal(summary.decision, 'Keep the current controller')
    assert.ok(summary.comparison.includes('finished ' + base + ' of ' + n + ' walks'))
    assert.ok(summary.comparison.endsWith('finished ' + completed + '.'))
    assert.equal(summary.risk, risk + ' that Current finished.')
  }
})

test('each paired replay names the winner and every missed endpoint or fall', () => {
  for (const pair of [...regressions, ...followupLosses]) {
    const result = lossExplanation(pair)
    const { x, y, fallAt } = pair.candidate
    assert.ok(result.startsWith('Current finished. Update '))
    if (fallAt !== null) {
      assert.ok(result.includes('fell at ' + (fallAt / 50).toFixed(2) + ' s'))
    } else {
      assert.equal(result.includes('short'), x < 0.45)
      assert.equal(result.includes('side limit'), Math.abs(y) >= 0.2)
    }
  }
  assert.match(lossExplanation(regressions[3]), /0\.014 cm beyond/)
  assert.throws(() => lossExplanation({ ...regressions[0], candidate: regressions[0].base }), /lost baseline/)
})

test('the combined loss explains the hidden timing, exact inputs and limit overrun', () => {
  const loss = regressions.find(r => r.scenario === 'combined')
  const { options } = trial(loss.index)
  assert.equal(combinedCondition({ scenario: loss.scenario, identity: options }),
    'Both at 1.38 s · 2 N push · friction 0.5 · 20 ms lag')
  assert.equal(combinedCondition({ scenario: 'push', identity: options }), null)
  assert.match(lossExplanation(loss), /2\.4 cm beyond the side limit/)
})
