// Optional local Pomeranian probe. DOM names and input semantics only.
// Browser layout, screen reader behavior and comprehension need separate checks.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openBuilder } from '../frontend/builder.js'
import { runPanel } from '../frontend/run-panel.js'

const skill = resolve(process.env.POMERANIAN_DIR || '../pomeranian/skills/pomeranian')
const { accessibleName } = await import(
  pathToFileURL(resolve(skill, 'scripts/measure/probes/targets.mjs'))
)
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const page = new Window()
const document = (globalThis.document = page.document)
document.body.innerHTML = '<dialog><article></article></dialog><main></main>'
const $ = (s) => document.querySelector(s)
try {
  openBuilder($('dialog'), { original: { scenario: 'clean', identity: {} } }, 600, false, {})
  const panel = runPanel($('main'), {})
  panel.update({ phase: 'walking', paused: true })
  for (const run of [false, true]) {
    for (const kind of ['push', 'delay']) {
      if (!run) $('#clearKinds').click()
      $(`[data-${run ? 'run-' : ''}kind="${kind}"]`).click()
      const container = $(run ? '#runFault' : '#firstSettings')
      const actions = run ? [$('#runApply'), $('#runRandom')] : [$('#tryWalk'), $('#programWalk')]
      const controls = [
        ...container.querySelectorAll('.faultFields input,.faultFields select'),
        ...actions
      ]
      assert.equal(controls.length, 4)
      for (const el of controls) {
        assert.ok(!el.disabled && !el.closest('[hidden]'))
        assert.ok(accessibleName(el))
      }
      // A named angle control can still point the arrow the wrong way.
      // Independently check the mapping from user input to the cue and units.
      const magnitude = controls[1]
      magnitude.value = '3'
      magnitude.dispatchEvent(new page.Event('input'))
      assert.equal(magnitude.getAttribute('aria-valuetext'), kind === 'push' ? '3 N' : '60 ms')
      const [source] = controls
      if (kind === 'push') {
        const dial = container.querySelector('.pushDial')
        dial.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 })
        for (const [x, y, angle] of [
          [100, 30, 0],
          [170, 100, 90],
          [100, 170, 180],
          [30, 100, 270],
          [50, 50, 315]
        ]) {
          dial.onpointerdown({ button: 0, clientX: x, clientY: y, pointerId: 1 })
          assert.equal(+source.value, angle)
          assert.equal(
            dial.querySelector('[data-bearing]').getAttribute('transform'),
            `rotate(${angle})`
          )
        }
      } else
        assert.deepEqual(
          [...source.options].map((o) => o.value),
          ['all', 'gyro', 'gravity', 'position', 'velocity']
        )
      console.log(run ? 'Run' : 'Builder', kind, '· 4/4 named controls · units and choices checked')
    }
  }
  $('#clearKinds').click()
  assert.ok(accessibleName($('#allKinds')))
  $('#allKinds').click()
  const controls = [
    ...document.querySelectorAll(
      '#builder .choices button, #builder .mixSetting summary, #builder [data-remove-kind]'
    ),
    $('#clearKinds'),
    $('#removeOne'),
    $('#tryWalk')
  ]
  assert.equal(controls.length, 18)
  for (const el of controls) {
    assert.ok(!el.disabled && !el.closest('[hidden]'))
    assert.ok(accessibleName(el))
  }
  const active = [...document.querySelectorAll('#builder [data-kind][aria-pressed=true]')]
  for (const el of active) {
    const remove = $('#builder [data-remove-kind="' + el.dataset.kind + '"]')
    assert.equal(accessibleName(remove), 'Remove ' + el.textContent)
    assert.equal(accessibleName(el), el.textContent)
  }
  assert.deepEqual(
    [...$('#removeOne').options].map((o) => o.textContent),
    active.map((el) => el.textContent)
  )
  console.log(
    'Combined walk · 19/19 named controls · each removal and replay choice matches its condition'
  )
} finally {
  await page.happyDOM.close()
}
