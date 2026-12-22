import assert from 'node:assert/strict'
import { verifyCompoundPair } from '../frontend/compound.js'
import { serializeIncident } from '../frontend/incident-core.js'
import { schedule, sensors } from '../frontend/faults.js'

// Exercise the complete live editor, including its alternative launch action.
export async function faultPath(window, ready, takeTrace, saveGraph) {
  const { document } = window
  const $ = (selector) => document.querySelector(selector)
  const enter = (selector, value, type = 'change') => {
    const el = $(selector)
    el.value = String(value)
    el.dispatchEvent(new window.Event(type))
  }
  for (const kind of ['push', 'delay']) {
    for (const random of [false, true]) {
      $('#experiment').click()
      $('#clearKinds').click()
      $('[data-kind="' + kind + '"]').click()
      enter('#walkLength', 300)
      if (kind === 'push') {
        const dial = $('.pushDial')
        dial.getBoundingClientRect = () => ({ left: 0, top: 0, width: 180, height: 180 })
        dial.onpointerdown({ button: 0, clientX: 30, clientY: 30, pointerId: 1 })
        assert.equal($('[data-angle]').value, '315')
        enter('[data-magnitude=push]', 3.5, 'input')
      } else {
        enter('[data-sensor]', 'position')
        enter('[data-magnitude=delay]', 3, 'input')
      }
      $(random ? '#programWalk' : '#tryWalk').click()
      await ready()
      assert.ok($('#aimFault'))
      $('#test').click()
      await ready()
      const proof = await takeTrace()
      const [fault] = proof.compound.events
      assert.equal(fault.kind, kind)
      assert.equal(
        await verifyCompoundPair(proof.original, proof.control, proof.alternative),
        proof.first
      )
      assert.equal(document.querySelectorAll('.responseOrder button[data-tick]').length, 4)
      assert.doesNotMatch($('#evidence').textContent + (await saveGraph()), /undefined|NaN/)
      const incident = JSON.parse(serializeIncident(proof))
      assert.deepEqual(incident.recipe.input, proof.compound)
      assert.equal(proof.original.end, random ? 600 : 300)
      if (kind === 'push') assert.equal(fault.forceN, 3.5)
      else assert.equal(fault.lagTicks, 3)
      if (random) {
        assert.ok(Number.isInteger(fault.seed))
        const pulses = schedule({ ...fault, at: 100 })
        for (const { at, sensor, fromDeg } of pulses) {
          const jump = $('.pulses button[data-tick="' + at + '"]')
          assert.ok(jump.textContent.includes(sensor ? sensors[sensor] : fromDeg + '°'))
          jump.click()
          assert.equal(+$('#scrub').value, at)
        }
        if (kind === 'delay') {
          const sources = [...document.querySelectorAll('[data-source=source]')]
          assert.equal(sources.length, 3)
          pulses.forEach(({ sensor }, i) =>
            assert.ok(sources[i].textContent.includes(sensors[sensor]))
          )
        }
      } else if (kind === 'push') {
        assert.equal(fault.fromDeg, 315)
      } else {
        assert.equal(fault.sensor, 'position')
        assert.match($('.responseOrder').textContent, /offset/)
      }
      console.log(
        'Verified custom builder and matched comparison',
        kind,
        random ? 'program' : 'manual'
      )
    }
  }
}

// Start on the reset walk so this exercises the actual builder defaults.
// Changing the comparison preserves every physical setting.
export async function combinationPath(window, ready, takeTrace, saveGraph) {
  const { document } = window
  const $ = (s) => document.querySelector(s)
  const count = (s) => document.querySelectorAll(s).length
  $('#experiment').click()
  const kinds = ['push', 'sticky', 'slip', 'delay']
  for (const kind of kinds) $('[data-kind="' + kind + '"]').click()
  assert.equal(count('#builder .choices [aria-pressed=true]'), 4)
  assert.ok(!$('#contactNote').hidden)
  assert.ok($('#programWalk').hidden)
  let previous
  for (const remove of ['push', 'platform']) {
    if (remove === 'platform') {
      $('.mixInputs').open = true
      $('#editMix').click()
      assert.equal($('#removeOne').value, 'push')
      assert.equal(count('#builder .mixSetting'), 4)
      $('[data-kind=platform]').click()
      kinds.push('platform')
    }
    $('#removeOne').value = remove
    $('#removeOne').dispatchEvent(new window.Event('change'))
    $('#tryWalk').click()
    await ready()
    assert.equal($('#label').textContent, kinds.length + ' conditions')
    assert.equal(count('.mixScores tr'), 4)
    assert.match($('.keptInputs').textContent, /foot adhesion, low friction, and sensor lag/)
    assert.ok($('.mixScores').textContent.includes('Fell'))
    assert.equal(count('.mixInputs div'), kinds.length)
    $('#test').click()
    await ready()
    const proof = await takeTrace()
    assert.deepEqual(
      proof.compound.events.map((e) => e.kind),
      kinds
    )
    assert.equal(proof.compound.remove, remove)
    assert.equal(
      await verifyCompoundPair(proof.original, proof.control, proof.alternative),
      proof.first
    )
    assert.deepEqual(JSON.parse(serializeIncident(proof)).recipe.input, proof.compound)
    const graph = await saveGraph()
    assert.match(graph, /Friction 0.05/)
    assert.match(graph, /4 N per foot/)
    assert.match(graph, /160 ms lag/)
    assert.doesNotMatch(graph + $('#evidence').textContent, /undefined|NaN|Two disturbances/)
    assert.equal(count('.mixScores td'), 6)
    assert.equal(count('.responseOrder button[data-tick]'), 4)
    if (previous) {
      assert.deepEqual(proof.alternative.rows, previous.original.rows)
      assert.equal($('#otherValue span').textContent, 'Still platform')
    } else {
      assert.equal($('#otherValue span').textContent, 'No pushes')
      assert.equal($('#evidence h2').textContent, 'Both runs fell')
      assert.match($('.mixScores').textContent, /2.58 s.*2.90 s/)
      assert.match($('.result').textContent, /0.32 s later/)
    }
    $('#explore').click()
    assert.match(
      $('#exploreGuide').textContent,
      /foot adhesion, the loss of grip, and the added sensor lag/
    )
    $('dialog').close()
    previous = proof
    console.log('Verified', kinds.length, 'simultaneous conditions with replay removing', remove)
  }
  $('#reset').click()
  await ready()
}
