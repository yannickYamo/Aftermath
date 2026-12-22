import { serializeIncident } from '../frontend/incident-core.js'
import { examples, mixLabels } from '../frontend/mixes.js'
import { verifyCompoundPair } from '../frontend/compound.js'
import { engineeringPath } from './engineering-path.mjs'
// Shared walkthrough for the production worker and the standalone edition.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolveObjectURL } from 'node:buffer'
import { claimReviewer, recordedClaims } from '../frontend/claims.js'
import { surfaceView } from '../frontend/surface-view.js'
import { verifyRunOriginal, verifyRunPair } from '../frontend/run-session.js'
import { surfacePresets } from '../frontend/surface-trials.js'

export async function menuPath(window, ready, recorded) {
  await engineeringPath(window,ready,recorded)
  const { document } = window
  const $ = (query) => document.querySelector(query)
  const anchor = window.HTMLAnchorElement.prototype
  const click = anchor.click
  let saved
  anchor.click = function () { saved = resolveObjectURL(this.href) }
  async function save(selector) {
    saved = null
    $(selector).click()
    return saved.text()
  }
  const value = (selector, n) => {
    $(selector).value = String(n)
    $(selector).dispatchEvent(new window.Event('input'))
  }
  try {
    for (const { key, input } of examples) {
      if (key === 'four-conditions') {
        $('#experiment').click()
        $('[data-example="four-conditions"]').click()
        if (!recorded) {
          assert.equal($('#removeOne').value, 'push')
          $('#tryWalk').click()
        }
        await ready()
        assert.equal($('#label').textContent, '4 conditions')
        assert.match($('.keptInputs').textContent, /foot adhesion, low friction, and sensor lag/)
        $('#test').click()
        await ready()
        const proof = JSON.parse(await save('#save'))
        assert.deepEqual(proof.compound, input)
        assert.equal(await verifyCompoundPair(proof.original, proof.control, proof.alternative), proof.first)
        assert.match($('.mixScores').textContent, /2.58 s.*2.90 s/)
        assert.match($('.result').textContent, /0.32 s later/)
        assert.equal(!!$('#editMix'), !recorded)
        writeFileSync('.artifacts/' + key + (recorded ? '-archive' : '-worker') + '.aftermath', serializeIncident(proof))
        $('#engineeringOpen').click()
        $('#incidentPolicy').click()
        assert.match($('#policySetup').textContent, /Push.*Sticky floor.*Slick floor.*Sensor lag/s)
        assert.equal($('#policyReport'),null)
        assert.equal(!!$('#policyRun'),!recorded)
        if(recorded) assert.match($('.policyScope').textContent,/requires the live simulator/)
        $('#policyExamples').click()
        assert.equal(document.querySelectorAll('[data-policy-case]').length,5)
        $('#policyRule').click()
        $('#testRuleFleet').click()
        const limit = performance.now()+5000
        while(!$('#ruleSelect') && performance.now()<limit) await new Promise(resolve=>setTimeout(resolve,10))
        assert.match($('#ruleScore').textContent,/Gentler slowdown finished 36/)
        assert.equal($('#ruleSelect').options.length,80)
        const decision=JSON.parse(await save('#ruleSave'))
        assert.equal(decision.source,'recorded')
        assert.equal(decision.original,null)
        assert.deepEqual(decision.decision.losses,[4,46])
        $('dialog').close()
        $('#reviewFleet').click()
        assert.match($('.fc-heading').textContent, /Full study.*80 of 80 missions/)
        assert.equal(await save('#fleetDecision'), readFileSync('docs/release-decision.svg', 'utf8'))
        $('dialog').close()
        console.log('Verified four-condition example, replay and full fleet decision')
        continue
      }
      $('#experiment').click()
      assert.equal(document.querySelectorAll('#builder [data-kind]').length, 5)
      if (recorded) $('[data-example="' + key + '"]').click()
      else {
        $('#clearKinds').click()
        const kind = input.events[0].kind
        for (const e of input.events) $('[data-kind="' + e.kind + '"]').click()
        if (kind === 'push') {
          const select = (option) => {
            $('#removeOne').value = option
            $('#removeOne').dispatchEvent(new window.Event('change'))
          }
          select('push')
          $('[data-kind="slip"]').click()
          assert.equal($('#removeOne').value, 'push')
          select('slip')
          $('[data-kind="slip"]').click()
          assert.equal($('#removeOne').value, 'sticky')
        }
        if (kind === 'push') value('[data-magnitude=push]',2)
        else {
          const strength = $('[data-strength=slip]')
          strength.value = 'slip'
          strength.dispatchEvent(new window.Event('change'))
        }
        assert.equal($('#removeOne').value, input.remove)
        assert.equal($('#tryWalk').disabled, false)
        $('#tryWalk').click()
      }
      await ready()
      assert.equal($('#scrub').max, '600')
      assert.equal($('#test .comparePair').textContent, key === 'push-sticky' ?
        'Foot adhesion on vs off' : 'Moving vs still platform')
      assert.match($('.hypothesis').textContent, key === 'push-sticky' ? /Both pushes stay/ : /floor stays slick/)
      if (key === 'push-sticky') {
        $('.pulses button:last-child').click()
        assert.equal($('#clock').textContent, '8.00 s')
      }
      $('#test').click()
      await ready()
      const proof = JSON.parse(await save('#save'))
      assert.deepEqual(proof.compound, input)
      assert.equal($('#evidence h2').textContent, key === 'push-sticky' ? 'Back on course' : 'Both runs fell')
      assert.equal(await verifyCompoundPair(proof.original, proof.control, proof.alternative), proof.first)
      assert.deepEqual([$('#mainValue span').textContent, $('#otherValue span').textContent], mixLabels(input))
      assert.ok((await claimReviewer(proof))(recordedClaims(proof)[0]))
      assert.doesNotMatch($('#evidence').textContent + await save('#saveGraph'), /undefined|NaN/)
      assert.equal(document.querySelectorAll('.traceScores div').length, 2)
      assert.deepEqual([...document.querySelectorAll('.responseNames span')].map(el => el.textContent), mixLabels(input))
      assert.equal(document.querySelectorAll('.responseOrder button[data-tick]').length, 4)
      $('#explore').click()
      const guide = $('#exploreGuide')
      assert.match(guide.textContent, /Blue-green.*Yellow/s)
      assert.match(guide.textContent, /61 inputs/)
      assert.match(guide.textContent, /14 joint/)
      assert.doesNotMatch(guide.textContent, /undefined|NaN/)
      $('#exploreOutcome').click()
      assert.equal($('#signal').value, key === 'push-sticky' ? 'side' : 'tilt')
      assert.equal($('#clock').textContent, key === 'push-sticky' ? '12.00 s' : '4.06 s')
      $('#print').click()
      assert.doesNotMatch($('#printActions').textContent, /undefined/)
      $('dialog').close()
      writeFileSync('.artifacts/' + key + (recorded ? '-archive' : '-worker') + '.aftermath', serializeIncident(proof))
      console.log('Verified builder, cues, telemetry, controller guide, and replay', key)
    }
    for (const kind of ['sticky', 'platform']) {
      const button = $('[data-case="' + kind + '"]')
      button.click()
      await ready()
      assert.equal(button.getAttribute('aria-pressed'), 'true')
      assert.equal($('#scrub').max, '300')
      assert.ok($('#duration').hidden)
      assert.ok($('#test').textContent.startsWith(recorded ? 'Compare recordings' : 'Compare walks'))
      const single = JSON.parse(await save('#save'))
      await verifyRunOriginal(single.original)
      assert.equal(single.kind, 'run-trial')
      if (kind === 'platform') {
        value('#scrub', 115)
        const row = single.original.rows[115]
        assert.equal(row.platform[1], 0.015)
        assert.deepEqual([...document.querySelectorAll('#gait output')].map((o) => o.textContent),
          [20, 47].map((i) => (1000 * (row.xpos[i] - 0.015)).toFixed(1)))
      }
      if (!recorded) writeFileSync('.artifacts/menu-' + kind + '.json', JSON.stringify(single))
      $('#test').click()
      await ready()
      const proof = JSON.parse(await save('#save'))
      assert.equal(proof.kind, 'run-comparison')
      assert.equal(proof.original.traceHash, single.original.traceHash)
      assert.equal(await verifyRunPair(proof.original, proof.control, proof.alternative), proof.first)
      const claims = recordedClaims(surfaceView(proof))
      const check = await claimReviewer(proof)
      assert.ok(check(claims[0]))
      assert.equal(check({ ...claims[0], value: 3000 }), null)
      assert.equal(proof.first, 101)
      assert.doesNotMatch($('#evidence').textContent, /undefined|NaN/)
      $('#surfaceFinish').click()
      assert.equal($('#clock').textContent, '6.00 s')
      assert.equal($('#signal').value, 'side')
      if (kind === 'sticky') assert.match($('.result').textContent, /21.4 cm vs 1.6 cm/)
      $('#divergence').click()
      assert.equal($('#clock').textContent, '2.02 s')
      $('#controlLoop').click()
      assert.equal($('#feedbackTime').textContent, '2.02 s')
      $('dialog').close()
      $('#print').click()
      assert.ok($('#printFrames button'))
      $('dialog').close()
      const graph = await save('#saveGraph')
      assert.doesNotMatch(graph, /undefined|NaN/)
      assert.match(graph, kind === 'sticky' ? /4 N per foot/ : /Y \+40 · Z \+15 mm/)
      $('#experiment').click()
      assert.equal(document.querySelectorAll('#builder [data-kind]').length, 5)
      assert.equal($('#oneSetup [aria-pressed="true"]').dataset.kind, kind)
      $('dialog').close()
      $('#surfaceSettings').click()
      assert.equal(document.querySelectorAll('#surfaceExamples button').length, 3)
      if (recorded) {
        assert.equal($('#applySurface'), null)
        const next = surfacePresets.find((p) => p.key === (kind === 'sticky' ? 'sticky-strong' : 'platform-drop'))
        $('[data-surface="' + next.key + '"]').click()
        await ready()
        assert.deepEqual(JSON.parse(await save('#save')).original.identity.event, { ...next.input, at: 100 })
      } else {
        if (kind === 'sticky') value('#stickiness', 5.5)
        else {
          value('#offsetY', 0)
          value('#offsetZ', 0)
          assert.ok($('#applySurface').disabled)
          value('#offsetY', -25)
          value('#offsetZ', 10)
        }
        $('#applySurface').click()
        await ready()
        $('#test').click()
        await ready()
        const custom = JSON.parse(await save('#save'))
        assert.deepEqual(custom.original.identity.event, kind === 'sticky'
          ? { kind, adhesionN: 5.5, at: 100 } : { kind, yMm: -25, zMm: 10, at: 100 })
        writeFileSync('.artifacts/menu-' + kind + '-pair.json', JSON.stringify(custom))
      }
    }
    $('#reset').click()
    await ready()
    assert.equal($('#scrub').max, '600')
    assert.equal($('#duration').hidden, false)
    $('#map').click()
    $('#openDecision').click()
    assert.equal(document.querySelectorAll('#finishMarks i.missed').length, 2)
    assert.match($('#pairedFinishes output').textContent, /1.38 s.*19.4 cm vs 22.4 cm/)
    assert.match($('#pairedFinishes p').textContent, /both controllers finished 19 of 20/)
    assert.match($('#finishTime').getAttribute('aria-valuetext'), /1.38 s.*19.4 cm and 22.4 cm/)
    value('#finishTime', 0)
    assert.equal(document.querySelectorAll('#finishMarks i[data-selected]').length, 2)
    assert.equal(await save('#exportDecision'), readFileSync('reports/release-decision.json', 'utf8'))
    $('#backStudies').click()
    $('#openDecision').click()
    $('#inspectLoss').click()
    await ready()
    assert.match($('#label').textContent, /Combined/)
    assert.match($('#finish [aria-pressed=true]').textContent, /Update.*22.4/)
    $('#partner').click()
    await ready()
    assert.match($('#finish [aria-pressed=true]').textContent, /Current.*19.4/)
    $('#reset').click()
    await ready()
    console.log('Main menu passed · both surfaces, feedback, print, settings, proof, release report, combined loss replay')
  } finally {
    anchor.click = click
  }
}
