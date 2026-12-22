// Exercise the editor independently of physics. The matrix test runs the
// resulting input contract through MuJoCo in both removal directions.
import assert from 'node:assert/strict'
import { openBuilder } from '../frontend/builder.js'
import { compoundInput } from '../frontend/compound.js'

const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const page = new Window()
page.document.body.innerHTML = '<dialog><article></article></dialog>'
const $ = (selector) => page.document.querySelector(selector)
const choices = ['push', 'sticky', 'delay', 'slip', 'platform']
const current = { original: { scenario: 'clean', identity: {} } }
function enter(selector, value, type = 'change') {
  const input = $(selector)
  input.value = String(value)
  input.dispatchEvent(new page.Event(type))
}
let count = 0
try {
  for (const recorded of [true, false]) {
    let plan,
      route = 0
    openBuilder($('dialog'), current, 600, recorded, {
      fleet: (input) => {
        plan = input
      },
      warehouse: () => {
        route++
      }
    })
    assert.deepEqual(
      [...page.document.querySelectorAll('.experimentMode b')].map((b) => b.textContent),
      ['Walk', 'Factory route ↗', 'Fleet test']
    )
    assert.match($('#fleetMode').textContent, /80 published walks.*60 follow-up/)
    $('#fleetMode').click()
    assert.equal($('#fleetSetup').hidden, false)
    $('#tryFleet').click()
    assert.deepEqual(plan, { study: 'moderate', order: 'early', live: false })
    assert.equal(route, 0)
    $('#fleetFactory').click()
    assert.equal(route, 1)
    $('#oneMode').click()
    assert.equal($('#oneSetup').hidden, false)
    $('#warehouseMode').click()
    assert.equal(route, 2)
  }
  for (const first of choices) {
    for (const second of choices.filter((kind) => kind !== first)) {
      for (const remove of [first, second]) {
        let input
        openBuilder($('dialog'), current, 600, false, {
          mix: (plan) => {
            input = plan
          }
        })
        $('[data-kind="' + first + '"]').click()
        $('[data-kind="' + second + '"]').click()
        enter('#removeOne', remove)
        if ([first, second].includes('platform')) {
          enter('[data-field="zMm"]', 0, 'input')
          enter('[data-field="yMm"]', 0, 'input')
          assert.ok($('#tryWalk').disabled)
          enter('[data-field="yMm"]', -60, 'input')
          enter('[data-field="zMm"]', 15, 'input')
        }
        if ([first, second].includes('sticky')) enter('[data-field="adhesionN"]', 7.5, 'input')
        assert.equal($('#tryWalk').disabled, false)
        $('#tryWalk').click()
        const plan = compoundInput(input)
        assert.deepEqual(
          plan.events.map((event) => event.kind),
          [first, second]
        )
        assert.equal(plan.remove, remove)
        count++
      }
    }
  }
  assert.equal(count, 40)
  let mixed
  const open = (context) =>
    openBuilder($('dialog'), context, 300, false, {
      mix: (input) => {
        mixed = compoundInput(input)
      }
    })
  const toggle = (kind) => $('[data-kind="' + kind + '"]').click()
  // The original confusion was whether a second selection replaced the
  // first. Follow that exact journey and check both the draft and launch.
  open(current)
  assert.ok($('#walkSummary').hidden)
  toggle('slip')
  assert.equal($('#selectedCount').textContent, 'Your walk · 1 condition')
  assert.ok($('.mixSetting').open)
  enter('[data-strength=slip]', 'slip-0.4')
  toggle('push')
  assert.equal($('#selectedCount').textContent, 'Your walk · 2 conditions')
  assert.equal($('#tryWalk').textContent, 'Run both conditions →')
  assert.equal($('[data-setting=slip]').textContent, 'Friction 0.4')
  assert.equal($('[data-setting=push]').textContent, '2 × 8 N from 90°')
  assert.equal($('.mixSetting').open, false)
  $('.mixSetting summary').click()
  assert.ok($('.mixSetting').open)
  enter('[data-strength=slip]', 'slip-0.2')
  $('[data-remove-kind=slip]').click()
  assert.equal(page.document.activeElement, $('[data-kind=slip]'))
  assert.equal($('[data-kind=slip]').getAttribute('aria-pressed'), 'false')
  assert.equal($('[data-setting=slip]'), null)
  assert.equal($('[data-setting=push]').textContent, '8 N from 90°')
  assert.equal($('#removeOne'), null)
  toggle('slip')
  assert.equal($('[data-setting=slip]').textContent, 'Friction 0.2')
  $('#tryWalk').click()
  assert.deepEqual(mixed.events, [
    { kind: 'push', forceN: 8 },
    { kind: 'slip', friction: 0.2 }
  ])
  console.log('Slick floor + push passed · edit, remove, focus, re-add and launch')
  open(current)
  assert.ok($('#tryWalk').disabled)
  toggle('push')
  enter('[data-angle]', 300, 'input')
  enter('[data-magnitude=push]', 2.5, 'input')
  toggle('sticky')
  enter('[data-field=adhesionN]', 1.5, 'input')
  toggle('slip')
  enter('[data-strength=slip]', 'slip-0.2')
  toggle('delay')
  enter('[data-sensor]', 'gyro')
  enter('[data-magnitude=delay]', 3, 'input')
  enter('#removeOne', 'delay')
  assert.ok($('#openSweep').hidden && $('#programWalk').hidden)
  assert.equal($('#contactNote').hidden, false)
  assert.match($('#plan').textContent, /both pushes, foot adhesion, and low friction/)
  $('#tryWalk').click()
  assert.deepEqual(mixed, {
    events: [
      { kind: 'push', forceN: 2.5, fromDeg: 300 },
      { kind: 'sticky', adhesionN: 1.5 },
      { kind: 'slip', friction: 0.2 },
      { kind: 'delay', lagTicks: 3, sensor: 'gyro' }
    ],
    remove: 'delay'
  })
  const earlier = structuredClone(mixed)
  open({ original: { scenario: 'compound', identity: {} }, compound: mixed })
  assert.equal($('#removeOne').value, 'delay')
  assert.equal($('[data-sensor]').value, 'gyro')
  assert.equal($('[data-angle]').value, '300')
  $('#allKinds').click()
  assert.equal($('#removeOne').options.length, 5)
  assert.equal($('#removeOne').value, 'delay')
  enter('[data-field=yMm]', 0, 'input')
  enter('[data-field=zMm]', 0, 'input')
  assert.ok($('#tryWalk').disabled)
  toggle('platform')
  assert.equal($('#tryWalk').disabled, false)
  $('#tryWalk').click()
  assert.deepEqual(mixed, earlier)
  open(current)
  $('#allKinds').click()
  $('#clearKinds').click()
  assert.ok($('#tryWalk').disabled)
  assert.equal($('#removeOne'), null)
  console.log('Four conditions, manual values, edit, select all, deselect and clear passed')
  console.log('All 40 selection orders and removals passed, including platform validation')
} finally {
  await page.happyDOM.close()
}
