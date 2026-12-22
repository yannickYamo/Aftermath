import { warehousePath } from './warehouse-path.mjs'
import { menuPath } from './menu-path.mjs'
// Run only against the trusted local build. A DOM emulator has no WebGL or layout.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolveObjectURL } from 'node:buffer'
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { followupLosses } from '../frontend/studies.js'
import { levels } from '../frontend/levels.js'
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const window = new Window()
const { document } = window
const html = readFileSync('dist/index.html', 'utf8')
const [markup, script] = html.split('<script>')
document.write(markup + '</html>')
const $ = (selector) => document.querySelector(selector)
let frame
const motion = {
  matches: false,
  addEventListener(_, onChange) {
    this.onChange = onChange
  }
}
Object.assign(globalThis, {
  window,
  document,
  DOMParser: window.DOMParser,
  location: window.location,
  matchMedia: () => motion,
  requestAnimationFrame: (fn) => {
    frame = fn
  }
})
const errors = []
const output = console.error
console.error = (...args) => {
  if (!String(args[0]).includes('Error creating WebGL context')) errors.push(String(args[0]))
}
// This version of Happy DOM caches descendant selectors across changes to
// ancestor attributes. Compute each snapshot in a fresh document. Only check
// CSS disclosure here. Geometry and word wrapping require the browser walk.
function exposedActions() {
  const snapshot = new Window()
  const doc = snapshot.document
  doc.head.append(doc.importNode($('style'), true))
  doc.body.append(doc.importNode($('main'), true))
  const exposed = (el) => {
    for (let p = el; p; p = p.parentElement) {
      if (p.hidden || snapshot.getComputedStyle(p).display === 'none') return false
      if (p.tagName === 'DETAILS' && !p.open && el.tagName !== 'SUMMARY') return false
    }
    return !el.disabled
  }
  return [...doc.querySelectorAll('main button, main select, main summary')].filter(exposed)
}
async function ready() {
  const until = performance.now() + 30000
  while ($('#save').disabled && performance.now() < until) await pause(10)
  assert.deepEqual(errors, [])
  assert.ok(!$('#save').disabled, $('#evidence').textContent)
  assert.equal($('#no3d').hidden, false)
  assert.equal($('#overhead').hidden, false)
  assert.equal($('#changeView').hidden, true)
}
try {
  let now = 0
  const advance = (ms) => {
    now += ms
    frame(now)
  }
  new Function('performance', script.split('</script>')[0])({ now: () => now })
  await ready()
  assert.equal($('#intro h1').textContent, 'Test your robot.')
  assert.match($('#intro p').textContent, /Slick floor.*virtual lab/)
  assert.equal($('#mode').textContent, 'Recorded trials')
  assert.equal($('#runToggle').textContent, 'Live setup')
  assert.equal($('#runToggle').getAttribute('aria-haspopup'), 'dialog')
  assert.equal($('#evidence h2').textContent, 'Steady walk')
  assert.equal($('#tools').getAttribute('aria-expanded'), 'false')
  assert.ok($('#instruments').hidden)
  assert.equal($('.finishLine figcaption').textContent, 'Forward goal · 45 cm')
  const opening = exposedActions()
  assert.ok(opening.some((el) => el.dataset.case === 'slip'))
  assert.ok(opening.some((el) => el.id === 'factoryShortcut'))
  assert.match($('#factoryShortcut').textContent, /Replay Factory route/)
  assert.ok(!opening.some((el) => el.matches('#controlLoop,#save,#duration')))
  assert.equal($('#cameraName').textContent, 'Top / Trunk')
  assert.equal($('#position').textContent, 'X 0.0   Y 0.0 cm')
  assert.equal(document.querySelectorAll('#gait polyline').length, 2)
  assert.match($('#releasePreview').textContent, /41\/80.*47\/80.*13 finishes but lost 7/s)
  assert.match($('#mobileFleet').textContent, /Fleet test · 80 published walks.*gained 13 walks, lost 7/)
  assert.equal($('#zoom').hidden, true)
  assert.equal($('#split').hidden, true)
  // Drive deterministic animation timestamps. No display or performance claim.
  assert.equal($('#play').ariaLabel, 'Pause')
  advance(2000)
  assert.equal($('#position').textContent, 'X +19.7   Y +0.5 cm')
  assert.equal($('#scrub').value, '100')
  assert.equal($('#scrub').max, '600')
  $('#tools').click()
  assert.equal($('#play').ariaLabel, 'Play')
  assert.equal($('main').dataset.tools, 'inspect')
  assert.match($('#releasePreview').textContent, /Fleet test · 80 published walks/)
  assert.ok($('#instruments #gait'))
  assert.equal($('#intro #gait'), null)
  assert.equal($('#gaitSignal').options.length, 15)
  assert.equal($('#gaitTick').value, '100')
  $('#gaitZoom').click()
  assert.deepEqual([$('#gaitTick').min, $('#gaitTick').max], ['75', '125'])
  $('#gaitSignal').value = 'right_ankle'
  $('#gaitSignal').onchange()
  assert.match($('#controlLoop .channelName').textContent, /right ankle/)
  assert.equal($('#gait time').textContent, $('#clock').textContent)
  assert.equal($('#gait .series').getAttribute('points').split(' ').length, 51)
  assert.ok($('#gait .appliedLine').getAttribute('d').includes('H'))
  for (const opener of ['#labMotors', '#labLoop']) {
    $(opener).click()
    assert.equal($('#motorBank').hidden, opener !== '#labMotors')
    assert.equal($('#feedbackTick').value, '100')
    assert.equal($('#feedbackJoint').value, 'right_ankle')
    const readings = [...document.querySelectorAll('#gait output')].map((o) => o.textContent)
    assert.deepEqual(readings, [$('#feedbackApplied').textContent, $('#feedbackAngle').textContent])
    $('dialog').close()
  }
  advance(500)
  assert.equal($('#clock').textContent, '2.00 s')
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))
  assert.equal(document.activeElement, $('#tools'))
  assert.equal($('#play').ariaLabel, 'Pause')
  advance(9000)
  assert.equal($('#clock').textContent, '11.00 s')
  advance(1200)
  assert.equal($('#clock').textContent, '0.20 s')
  assert.equal($('#play').ariaLabel, 'Pause')
  $('#loop').click()
  advance(12000)
  assert.equal($('#scrub').value, '600')
  assert.equal($('#gaitTick').max, '600')
  assert.equal($('#gait output').textContent, '—')
  assert.equal($('#play').ariaLabel, 'Play')
  $('#loop').click()
  $('#gaitPlay').click()
  assert.equal($('#play').ariaLabel, 'Pause')
  assert.equal($('#gaitPlay').textContent, 'Pause')
  motion.matches = true
  motion.onChange(motion)
  assert.equal($('#play').ariaLabel, 'Play')
  const stopped = $('#scrub').value
  $('#runToggle').click()
  assert.match($('#liveNote').textContent, /needs live physics/)
  assert.equal($('#runDeck'), null)
  $('dialog').close()
  advance(4000)
  assert.equal($('#scrub').value, stopped)
  $('#factoryShortcut').click()
  assert.ok($('main[data-factory] #warehouse'))
  assert.match($('#pathVerdict').textContent, /Promising on 3 pairs.*live lab/)
  assert.equal($('#pathNext').hidden, true)
  $('#walkContext').click()
  assert.equal($('#scrub').value, stopped)
  assert.equal($('#play').ariaLabel, 'Play')
  await warehousePath(window)
  await menuPath(window, ready, true)
  // Only exercise the decision to scroll. A browser measures real geometry.
  const aside = $('aside')
  const jumps = []
  window.scrollTo(0, 150)
  aside.getBoundingClientRect = () => ({ top: -90 })
  aside.scrollIntoView = (options) => jumps.push(options)
  $('[data-case="slip"]').click()
  await ready()
  assert.match($('#testWalkRule').textContent, /Can it finish\?/)
  assert.deepEqual(jumps, [{ block: 'start', behavior: 'instant' }])
  aside.getBoundingClientRect = () => ({ top: 5 })
  $('#test').click()
  await ready()
  assert.equal(jumps.length, 1, 'A visible result must not move the page')
  delete aside.getBoundingClientRect
  delete aside.scrollIntoView
  window.scrollTo(0, 0)
  assert.equal($('#clock').textContent, '10.70 s')
  assert.equal($('#cameraName').textContent, 'Top / Split')
  assert.match($('#position').textContent, /^Trunk gap /)
  $('#scrub').value = '100'
  $('#scrub').dispatchEvent(new window.Event('input'))
  assert.equal($('#cameraName').textContent, 'Top / Paired')
  assert.equal($('#position').textContent, 'Trunk gap 0 mm')
  assert.ok(!$('#stage').hasAttribute('data-fork'))
  $('#gap').click()
  assert.ok($('#stage').hasAttribute('data-fork'))
  assert.equal($('#gait').hidden, true)
  $('#expand').click()
  assert.equal($('#scopeTick').getAttribute('aria-valuenow'), '535')
  $('#scopeIn').click()
  $('#scopeFirst').click()
  assert.equal($('#clock').textContent, '2.02 s')
  $('#scopeTick').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }))
  assert.equal($('#clock').textContent, '2.04 s')
  $('#scopePeak').click()
  assert.equal($('#clock').textContent, '10.70 s')
  $('#scopeReset').click()
  assert.equal($('#scopeOut').disabled, true)
  $('dialog').close()
  $('#divergence').click()
  assert.equal($('#clock').textContent, '2.02 s')
  assert.ok($('#instruments').hidden)
  assert.equal($('.finishLine'), null)
  assert.equal($('.fallJump').dataset.tick, '215')
  assert.match($('.result').textContent, /only with normal grip/)
  assert.equal($('.result .mobileChange').textContent.trim(), 'Same start. Only grip changed.')
  $('#testWalkRule').click()
  assert.equal($('#policyRun'), null)
  await $('#trySlickRule').onclick()
  assert.match($('#policyVerdict')?.textContent || $('#policyStatus').textContent, /avoided the fall and finished/)
  assert.match($('.policyReason').textContent, /selected this setting on this walk/)
  await $('#ruleMissions').onclick()
  assert.match($('#ruleMissionVerdict').textContent, /3 of 5/)
  $('#testRuleFleet').click()
  const fleetDeadline = performance.now() + 10000
  while (!$('#ruleSelect') && performance.now() < fleetDeadline) await pause(10)
  assert.equal($('#ruleSelect')?.options.length, 80, $('#ruleProgress').textContent)
  assert.match($('#ruleScore').textContent,/Low tilt gain/)
  $('dialog').close()
  const counts = []
  for (const open of [true, false, true]) {
    $(open ? '#tools' : '#labBackWalk').click()
    assert.equal($('#instruments').hidden, !open)
    assert.equal($('main').hasAttribute('data-tools'), open)
    assert.equal($('#tools').getAttribute('aria-expanded'), String(open))
    const actions = exposedActions()
    if (open) {
      assert.equal($('main').dataset.tools, 'inspect')
      assert.ok(actions.some((el) => el.matches('#controlLoop')))
      assert.ok(!actions.some((el) => el.matches('#save,#duration,#strength button')))
      $('[data-lab=adjust]').click()
      assert.match($('#labGuide').textContent, /preset/)
      const settings = exposedActions()
      assert.ok(settings.some((el) => el.matches('#duration')))
      assert.ok(settings.some((el) => el.matches('#strength button')))
      assert.ok(!settings.some((el) => el.matches('#save,#controlLoop')))
      $('[data-lab=export]').click()
      const exports = exposedActions()
      assert.ok(exports.some((el) => el.matches('#saveGraph')))
      assert.ok(exports.some((el) => el.matches('#save')))
      assert.ok(!exports.some((el) => el.matches('#controlLoop,#duration')))
      for (const section of [actions, settings, exports])
        for (const id of ['labMotors', 'labLoop']) assert.ok(section.some((el) => el.id === id))
      actions.push(...settings,...exports)
      $('[data-lab=inspect]').click()
    }
    counts.push(new Set(actions.map(el => el.outerHTML)).size)
    for (const selector of ['#watch', '#gap', '#divergence', '#print', '.fallJump'])
      assert.ok(actions.some((el) => el.matches(selector)), selector)
    for (const selector of ['#controlLoop', '#strength button', '#save', '#signals', '#duration'])
      assert.equal(actions.some((el) => el.matches(selector)), open, selector)
    assert.equal($('#clock').textContent, '2.02 s')
    assert.equal($('#play').ariaLabel, 'Play')
    assert.equal($('#divergence').getAttribute('aria-current'), 'time')
  }
  assert.ok(counts[1] < counts[0] && counts[0] === counts[2])
  console.log('Distinct recorded actions · walk', counts[1], 'all tools', counts[0])
  assert.ok($('#intro .responseOrder'))
  assert.equal($('#intro h1').textContent, 'Motion changed first.')
  assert.match($('.responseOrder').textContent, /opposite turns/)
  window.happyDOM.setInnerWidth(390)
  assert.ok($('#evidence #nextDecision + .responseOrder'))
  window.happyDOM.setInnerWidth(1200)
  assert.equal(document.querySelectorAll('.responseOrder').length, 1)
  assert.ok($('#intro .responseOrder'))
  $('.responseOrder button').click()
  assert.equal($('#feedbackJoint').value, 'right_hip_roll')
  assert.equal($('#feedbackTime').textContent, '2.02 s')
  assert.equal($('#feedbackDecision').textContent, '-29.8°')
  $('#feedbackFollow').click()
  assert.equal($('#feedbackApplied').textContent, '-29.8°')
  assert.equal($('#feedbackAngle').textContent, '5.3°')
  assert.equal($('#clock').textContent, '2.04 s')
  if (!$('#feedbackFull').hidden) $('#feedbackFull').click()
  $('#feedbackTick').value = '600'
  $('#feedbackTick').dispatchEvent(new window.Event('input'))
  assert.equal($('#feedbackApplied').textContent, '—')
  assert.ok($('#feedbackFollow').disabled)
  $('dialog').close()
  $('#experiment').click()
  $('#openSweep').click()
  assert.ok($('#sweepTick').disabled)
  $('[data-variable="delay"]').click()
  $('#editRule').click()
  assert.equal($('#labRun'), null)
  $('#labBack').click()
  assert.equal($('[data-variable="delay"]').getAttribute('aria-pressed'), 'true')
  $('#sweepRun').click()
  const deadline = performance.now() + 90000
  while (!$('#sweepCSV') && $('#sweepSetup').hidden && performance.now() < deadline) await pause(20)
  assert.ok($('#sweepCSV'), $('#sweepStatus').textContent)
  assert.equal(document.querySelectorAll('[data-inspect]').length, 4)
  assert.match($('.orderFinding').textContent, /motor target differed.*20 ms before motion/)
  $('#viewMotors').click()
  assert.equal(document.querySelectorAll('.motorSheet td button').length, 56)
  assert.equal(document.querySelectorAll('.motorSheet button[tabindex="0"]').length, 1)
  assert.equal($('#motorTime').textContent, '2.02 s · +20 ms')
  assert.match($('#motorFinding').textContent, /160 ms · left knee · −41.6°.*14 actual angles/)
  const knee = $('.motorSheet .strongest')
  knee.focus()
  knee.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft' }))
  assert.match(document.activeElement.getAttribute('aria-label'), /^120 ms, left knee/)
  knee.click()
  await ready()
  assert.equal($('#feedbackJoint').value, 'left_knee')
  assert.match(
    $('#feedbackOrigin').textContent,
    /2.02 s · 160 ms · Left knee · Applied target −41.6° vs clean/
  )
  const pinned = $('#feedbackOrigin').textContent
  $('#feedbackNext').click()
  assert.equal($('#feedbackOrigin').textContent, pinned)
  $('#feedbackPrev').click()
  assert.equal($('#feedbackTime').textContent, '2.02 s')
  assert.equal($('#feedbackApplied').textContent, '-3.6°')
  assert.equal(
    $('#feedbackApplied').parentElement.querySelector('.otherWalk').textContent,
    'Current input 37.9°'
  )
  $('#feedbackReturn').click()
  assert.ok(document.activeElement === knee)
  $('#motorChannel').value = 'actual'
  $('#motorChannel').dispatchEvent(new window.Event('change'))
  assert.match($('#motorFinding').textContent, /All 56 actual angle differences are zero/)
  $('#motorPlay').click()
  assert.equal($('#motorPlay').textContent, 'Pause')
  $('#motorNext').click()
  assert.equal($('#motorPlay').textContent, 'Play · 1/20×')
  assert.equal($('#motorTime').textContent, '2.04 s · +40 ms')
  assert.match($('#motorFinding').textContent, /Largest gap/)
  $('#viewFinish').click()
  $('[data-inspect="delay"]').click()
  await ready()
  assert.equal($('#clock').textContent, '2.04 s')
  assert.equal($('#controlLoop output').textContent, '160 ms')
  $('#controlLoop').click()
  $('#feedbackInput').click()
  assert.equal($('#feedbackTime').textContent, '2.00 s')
  assert.match($('#feedbackSensor').nextElementSibling.textContent, /1.84 s.*160 ms/)
  $('#feedbackFollow').click()
  assert.equal($('#feedbackApplied').textContent, '-3.6°')
  $('#feedbackWalk').value = 'alternative'
  $('#feedbackWalk').dispatchEvent(new window.Event('change'))
  assert.equal($('#feedbackApplied').textContent, '37.9°')
  $('dialog').close()
  $('[data-lab=adjust]').click()
  $('#duration').value = '300'
  $('#duration').dispatchEvent(new window.Event('change'))
  await ready()
  assert.equal($('#scrub').max, '300')
  $('#map').click()
  $('[data-study="followup"]').click()
  $('#matrixCursor').value = '19'
  $('#matrixCursor').dispatchEvent(new window.Event('input'))
  assert.ok($('#matrixReading').textContent)
  $('.lossFocus').click()
  assert.equal(document.querySelectorAll('[data-match]').length, 11)
  assert.equal($('#condition').value, 'slip')
  $('#condition').value = 'all'
  $('#studyData').open = true
  $('#outcome').value = 'loss'
  $('#outcome').dispatchEvent(new window.Event('change', { bubbles: true }))
  assert.equal(document.querySelectorAll('[data-match]').length, 19)
  $('#exploreController').click()
  assert.equal($('#labRun'), null)
  $('#labBack').click()
  assert.equal($('#outcome').value, 'loss')
  assert.ok($('#studyData').open)
  assert.equal(document.querySelectorAll('[data-match]').length, 19)
  $('dialog').close()
  for (let i = 0; i < 35; i++) {
    $('#map').click()
    if (i < 15) $('[data-study="severe"]').click()
    $('[data-cell="' + i + '"]').click()
    assert.equal($('dialog').open, true)
    assert.match(
      $('#interval').textContent,
      /\d+\/\d+ completed · (Single run|95% completion interval)/
    )
    assert.equal($('#readCell').hidden, false)
    $('#replayCell').click()
    await ready()
    assert.equal(document.querySelectorAll('#overhead circle').length, 1)
    assert.match($('#evidence').textContent, /Peak tilt/)
  }
  $('#map').click()
  for (const [selector, count] of [
    ['.outcomes .strip', 4],
    ['.strip .gain', 13],
    ['.strip .loss', 7],
    ['.strip .same', 60]
  ])
    assert.equal(document.querySelectorAll(selector).length, count)
  $('#driftLink').click()
  assert.match($('#projection').textContent, /41.5%.*−9.75.*38.5%.*−3 points/s)
  assert.match($('#work').textContent, /300.*723.*779/)
  $('#duplicate').click()
  assert.match($('#work').textContent, /600.*1446.*1558/)
  for (const [share, rate] of [
    [0, '70%'],
    [25, '58.75%'],
    [100, '25%']
  ]) {
    $('#mixShare').value = String(share)
    $('#mixShare').dispatchEvent(new window.Event('input'))
    assert.equal($('#shareValue').textContent, share + '%')
    assert.ok($('#projection strong').textContent.includes(rate))
  }
  $('#driftBack').click()
  assert.equal(document.activeElement, $('#driftLink'))
  $('#driftLink').click()
  $('#lagLoss').click()
  await ready()
  assert.match($('#finish').textContent, /20.014/)
  $('#map').click()
  $('.returnLink').click()
  await ready()
  assert.equal($('#clock').textContent, '5.46 s')
  assert.match($('.pilot').textContent, /1.52 s later.*36.7 cm/)
  $('.pilot [data-tick="197"]').click()
  assert.equal($('#clock').textContent, '3.94 s')
  $('#test').click()
  await ready()
  assert.equal($('#evidence h2').textContent, 'Fell after the push')
  $('#divergence').click()
  assert.equal($('#clock').textContent, '3.34 s')
  assert.equal($('.moments').nextElementSibling, $('.pilot'))
  for (let i = 0; i < 7; i++) {
    $('#map').click()
    const losses = document.querySelectorAll('[data-review="moderate"]')
    assert.equal(losses.length, 7)
    if (i === 0) $('#exampleLoss').click()
    else losses[i].click()
    await ready()
    assert.equal($('#scrub').value, '300')
    assert.notEqual($('#evidence h2').textContent, 'Walk completed')
    assert.equal($('#test'), null)
    assert.equal(document.querySelectorAll('#rail polyline').length, 2)
    assert.equal($('#mainValue span').textContent, 'Update')
    assert.equal($('#otherValue span').textContent, 'Current')
    assert.equal($('#lean').getAttribute('aria-label'), 'Distance off center')
    assert.equal($('#finish [aria-pressed="true"] b').textContent, 'Update')
    if (i === 3) assert.match($('#finish').textContent, /20.014/)
    $('#signal').value = 'travel'
    $('#signal').dispatchEvent(new window.Event('change'))
    $('#exit').click()
    assert.equal($('#signal').value, 'side')
    assert.ok($('#rail .boundary'))
    const departure = $('#scrub').value
    assert.equal(departure, $('#exit').dataset.tick)
    assert.ok(parseFloat($('#lean').textContent) >= 20)
    const baseReading = $('#second').textContent
    const bounds = $('#overhead svg').getAttribute('viewBox')
    const threshold = $('#rail svg path').getAttribute('d')
    $('#partner').click()
    await ready()
    assert.equal($('#evidence h2').textContent, 'Walk completed')
    assert.equal($('#scrub').value, departure)
    assert.equal($('#lean').textContent, baseReading)
    assert.equal($('#overhead svg').getAttribute('viewBox'), bounds)
    assert.equal($('#rail svg path').getAttribute('d'), threshold)
    assert.equal($('#finish [aria-pressed="true"] b').textContent, 'Current')
    $('#finishTick').click()
    assert.equal($('#scrub').value, '300')
    assert.ok(parseFloat($('#lean').textContent) < 20)
    $('#partner').click()
    await ready()
    assert.equal($('#scrub').value, '300')
    if (i === 6) {
      $('#nextLoss').click()
      await ready()
      assert.match($('#label').textContent, /Loss 1 of 7/)
    }
  }
  $('#map').click()
  $('#followupFall').click()
  await ready()
  assert.equal($('#clock').textContent, '5.14 s')
  assert.match($('#pairLead').textContent, /31.3°.*160 ms/)
  $('#zeroRequest').click()
  assert.equal($('#clock').textContent, '4.98 s')
  assert.equal($('#signal').value, 'speed')
  assert.equal($('#lean').textContent, '0.0 cm/s')
  assert.equal($('#second').textContent, '20.0 cm/s')
  assert.equal($('#zeroRequest').getAttribute('aria-current'), 'time')
  $('#partner').click()
  await ready()
  assert.equal($('#clock').textContent, '4.98 s')
  assert.equal($('#lean').textContent, '20.0 cm/s')
  $('#pairFall').click()
  assert.equal($('#clock').textContent, '5.14 s')
  assert.equal($('#signal').value, 'tilt')
  assert.equal($('#evidence h2').textContent, 'Walk completed')
  for (const [i, { candidate }] of followupLosses.entries()) {
    $('#map').click()
    const losses = document.querySelectorAll('[data-review="followup"]')
    assert.equal(losses.length, 19)
    losses[i].click()
    await ready()
    assert.match($('#label').textContent, new RegExp('Follow-up ' + (i + 1) + ' of 19'))
    assert.equal($('#test'), null)
    assert.equal($('#scrub').value, String(candidate.fallAt ?? 300))
    assert.equal($('#signal').value, candidate.fallAt === null ? 'travel' : 'tilt')
    assert.equal(!!$('#zeroRequest'), candidate.fallAt !== null)
    assert.equal(!!$('#testRequest'), candidate.fallAt !== null)
    if (candidate.fallAt !== null) {
      $('#testRequest').click()
      assert.match($('#inspector small').textContent, /Recorded simulations/)
      assert.equal($('#inspectTick').value, String(candidate.fallAt))
      assert.equal(document.querySelectorAll('#panels .series').length, 4)
      assert.equal($('#saveSignals'), null)
      $('#requestTick').click()
      assert.equal($('#inspectTick').value, $('#zeroRequest').dataset.tick)
      assert.match(
        $('#inspectTick').getAttribute('aria-valuetext'),
        /Original 0.0 cm.s, Override 20.0 cm.s/
      )
      $('#splitTick').click()
      assert.equal(Number($('#inspectTick').value), Number($('#zeroRequest').dataset.tick) + 2)
      $('#fallTick').click()
      assert.equal($('#inspectTick').value, String(candidate.fallAt))
      $('#inspectTick').value = $('#inspectTick').min
      $('#inspectTick').dispatchEvent(new window.Event('input'))
      assert.equal(
        new Set(
          [...document.querySelectorAll('#panels .cursor')].map((c) => c.getAttribute('transform'))
        ).size,
        1
      )
      $('dialog').close()
      assert.equal($('#scrub').value, String(candidate.fallAt))
      assert.equal($('#signal').value, 'tilt')
    }
    $('#zoom').click()
    $('#firstSpeed').click()
    assert.equal($('#clock').textContent, '0.08 s')
    assert.equal($('#signal').value, 'speed')
    assert.match($('#scrub').getAttribute('aria-valuetext'), /Current 20.0 cm.s, Update 19.9 cm.s/)
    assert.match($('#evidence').textContent, /0.10 s.*0.12 s.*already different/)
    $('#partner').click()
    await ready()
    assert.equal($('#scrub').value, '4')
    assert.equal($('#signal').value, 'speed')
    assert.equal($('#evidence h2').textContent, 'Walk completed')
    $('#finishTick').click()
    assert.equal($('#clock').textContent, '6.00 s')
    assert.equal($('#signal').value, 'travel')
  }
  $('#nextLoss').click()
  await ready()
  assert.match($('#label').textContent, /Follow-up 1 of 19/)
  $('#reset').click()
  await ready()
  assert.ok($('option[value="speed"]').hidden)
  for (const { key, text, scenario } of levels) {
    $('#map').click()
    $('[data-level="' + key + '"]').click()
    await ready()
    assert.equal($('main').dataset.tools, 'adjust')
    assert.equal($('#lean').getAttribute('aria-label'), 'Trunk tilt')
    assert.equal($('#strength [aria-pressed="true"]').textContent, text)
    assert.ok(
      $('#evidence').textContent.indexOf($('.hypothesis').textContent) <
        $('#evidence').textContent.indexOf($('#test').textContent)
    )
    if (key === 'push-6') {
      assert.match($('.contactReview').textContent, /Review this fall label.*2.530 s.*85 ms/)
      $('[data-contact]').click()
      assert.equal($('#clock').textContent, '2.54 s')
      assert.equal($('#evidence h2').textContent, 'Microduck fell')
    }
    if (key === 'slip') {
      assert.equal($('#test').textContent, 'Compare recordings → Slick floor vs normal grip')
      assert.equal($('#split').hidden, true)
      $('#signal').value = 'travel'
      $('#signal').dispatchEvent(new window.Event('change'))
      $('.finding[data-tick="215"]').click()
      assert.equal($('#signal').value, 'tilt')
      assert.equal($('#clock').textContent, '4.30 s')
      assert.equal($('#scrub').value, '215')
      assert.equal($('#evidence h2').textContent, 'Microduck fell')
    }
    $('#test').click()
    await ready()
    const lines = document.querySelectorAll('#overhead polyline')
    assert.equal(lines.length, 2)
    assert.notEqual(lines[0].getAttribute('points'), lines[1].getAttribute('points'))
    assert.equal($('#scrub').value, $('#gap').dataset.tick)
    assert.equal($('#evidence').getAttribute('aria-live'), 'polite')
    assert.equal($('.moments').nextElementSibling, $('#nextDecision'))
    assert.equal($('#nextDecision').nextElementSibling, $('#strength'))
    assert.equal($('.moments button'), $('#gap'))
    assert.equal($('#gap').nextElementSibling, $('#divergence'))
    assert.equal($('#gap').disabled, false)
    assert.equal($('#divergence').disabled, false)
    assert.equal($('#gap').getAttribute('aria-current'), 'time')
    if (key === 'slip') {
      assert.equal($('#testWalkRule'), null, 'The 12-second example cannot answer a six-second walk')
      const tick = Number($('#scrub').value)
      assert.equal(tick, 224)
      assert.equal($('#clock').textContent, '4.48 s')
      const first = $('#lean').textContent
      const next = $('#second').textContent
      assert.notEqual(first, next)
      assert.equal(document.querySelectorAll('#rail .cursor circle').length, 2)
      assert.equal($('#rail .annotation').textContent, 'Slick floor · 2.00 s')
      assert.equal($('#rail .forkLabel').textContent, 'Split · 2.02 s')
      assert.equal($('#alternativeName').textContent, 'Normal grip')
      assert.equal($('#split').hidden, false)
      assert.equal($('#watch').textContent, 'Watch split')
      assert.match($('.matched').textContent, /Unchanged replay matched/)
      assert.equal($('#timing'), null)
      assert.match($('#divergence span').textContent, /2.02 s · 2.32 mm/)
      assert.match($('#divergence').getAttribute('aria-description'), /Right ankle/)
      $('#print').click()
      assert.equal(document.querySelectorAll('#printFrames button').length, 5)
      assert.match($('#printLead').textContent, /right ankle positions differed by 2.32 mm/)
      $('[data-frame="215"]').click()
      assert.equal($('#clock').textContent, '4.30 s')
      assert.equal($('dialog').open, false)
      $('#watch').click()
      assert.equal($('#clock').textContent, '1.50 s')
      advance(800)
      assert.equal($('#clock').textContent, '2.00 s')
      assert.match($('#watch').textContent, /¼ speed/)
      advance(80)
      assert.equal($('#clock').textContent, '2.02 s')
      assert.match($('#watch').textContent, /First split/)
      assert.equal($('#cue').hidden, false)
      assert.equal($('#cue').textContent, 'Right ankle gap · 2.32 mm')
      assert.equal($('.offset:last-child output').textContent, '2.32 mm')
      assert.equal($('#divergence').getAttribute('aria-current'), 'time')
      advance(590)
      assert.equal($('#clock').textContent, '2.02 s')
      advance(5000)
      assert.equal($('#clock').textContent, '4.48 s')
      assert.equal($('#watch').textContent, 'Watch split')
      assert.equal($('#play').ariaLabel, 'Play')
      $('#play').click()
      advance(100)
      assert.equal($('#clock').textContent, '4.58 s')
      $('#watch').click()
      advance(1000)
      $('#watch').click()
      advance(4000)
      assert.equal($('#clock').textContent, '2.02 s')
      $('#zoom').click()
      assert.equal($('#clock').textContent, '2.00 s')
      assert.equal($('#scrub').min, '90')
      assert.equal($('#scrub').max, '140')
      assert.equal($('#slow').hidden, false)
      $('#play').click()
      advance(1000)
      assert.equal($('#scrub').value, '112')
      advance(3000)
      assert.equal($('#scrub').value, '140')
      assert.equal($('#play').ariaLabel, 'Play')
      $('#play').click()
      assert.equal($('#scrub').value, '90')
      $('#play').click()
      $('#scrub').value = '100'
      $('#scrub').dispatchEvent(new window.Event('input'))
      assert.equal($('#lean').textContent, $('#second').textContent)
      for (const key of ['side', 'travel', 'tilt']) {
        $('#signal').value = key
        $('#signal').dispatchEvent(new window.Event('change'))
        assert.equal($('#scrub').value, '100')
        assert.ok($('#lean').textContent.endsWith(key === 'tilt' ? '°' : ' cm'))
      }
      $('#signal').value = 'travel'
      $('#signal').dispatchEvent(new window.Event('change'))
      $('#gap').click()
      assert.equal($('#signal').value, 'tilt')
      assert.equal($('#scrub').max, '300')
      assert.equal($('#lean').textContent, first)
      assert.equal($('#second').textContent, next)
      writeFileSync('dist/slip-overhead.svg', $('#overhead svg').outerHTML)
      $('#signals').click()
      assert.equal($('dialog').open, true)
      const range = $('#inspectTick')
      assert.equal(range.value, '224')
      assert.match(
        range.getAttribute('aria-valuetext'),
        /151.4°.*0.9°.*2.0 cm.*47.6 cm.*45.3 cm.*3.5 cm/
      )
      const cursors = [...document.querySelectorAll('#panels .cursor')]
      assert.equal(cursors.length, 3)
      $('#splitTick').click()
      assert.equal(range.value, '101')
      assert.equal($('#clock').textContent, '2.02 s')
      assert.equal(new Set(cursors.map((el) => el.getAttribute('transform'))).size, 1)
      range.value = '215'
      range.dispatchEvent(new window.Event('input'))
      assert.equal($('#clock').textContent, '4.30 s')
      assert.equal($('#instant').textContent, '4.30 s')
      assert.equal($('#scrub').value, '215')
      $('dialog').close()
    }
    if (key === 'slip') {
      const details = $('.run-details')
      details.open = true
      details.ontoggle()
      assert.match(details.textContent, /Recorded replay/)
      assert.match(details.textContent, /54.2%/)
      assert.equal(details.querySelector('button').dataset.tick, '137')
      details.querySelector('button').click()
      assert.equal($('#clock').textContent, '2.74 s')
      details.open = false
    }
    const delayed = scenario === 'delay'
    assert.match(
      $('.sequence').textContent,
      delayed
        ? /motor target changed 20 ms before motion/
        : /Motion changed 20 ms before the motor target/
    )
    if (key === 'delay') {
      assert.deepEqual([...document.querySelectorAll('.responseOrder time')].map(el => el.textContent),
        ['2.00 s', '2.00 s', '2.02 s', '2.04 s'])
      assert.deepEqual([...document.querySelectorAll('.responseOrder button b')].slice(2, 6).map(el => el.textContent),
        ['-3.6°', '37.9°', '-3.6°', '37.9°'])
      assert.match($('.responseOrder').textContent, /160 ms older/)
      assert.equal($('#intro h1').textContent, 'The motor target changed first.')
      assert.deepEqual([...document.querySelectorAll('.responseOrder button b')].slice(0, 2).map(el => el.textContent),
        ['-11.6°/s', '15.1°/s'])
    }
    $('#traceJoint').click()
    await pause(0)
    assert.equal($('dialog').open, true)
    const inputTick = delayed ? 100 : 101
    assert.equal($('#scrub').value, String(inputTick))
    assert.equal($('#inspectTick').min, '90')
    assert.equal($('#inspectTick').max, '140')
    assert.equal(document.querySelectorAll('#panels .cursor').length, 4)
    if (key === 'delay') {
      assert.equal($('#sensorTimes').textContent, 'Sensor times · 1.84 s / 2.00 s')
      assert.match($('#inspector h2').textContent, /left knee/)
    }
    $('#targetTick').click()
    assert.equal($('#scrub').value, String(inputTick + 1))
    if (key === 'delay') {
      assert.equal($('#sensorTimes').textContent, 'Sensor times · 1.86 s / 2.02 s')
      assert.match(
        $('#inspectTick').getAttribute('aria-valuetext'),
        /Motor target, Sensor lag -3.6°.*37.9°.*Joint angle, Sensor lag 4.6°.*4.6°/
      )
    }
    $('#splitTick').click()
    assert.equal($('#scrub').value, delayed ? '102' : '101')
    $('#inputTick').click()
    assert.equal($('#scrub').value, String(inputTick))
    $('dialog').close()
    const events = document.querySelectorAll('.investigation button')
    const limit = $('.investigation .unknown').textContent
    assert.doesNotMatch(limit, /Still unknown ·/)
    if (scenario === 'slip') assert.match(limit, /how far each foot slid/i)
    const witness = $('.investigation [data-source]')
    witness.click()
    assert.equal($('#scrub').value, witness.dataset.tick)
    events[0].click()
    assert.equal($('#scrub').value, scenario === 'delay' ? '100' : '101')
    events[1].click()
    assert.equal($('#scrub').value, scenario === 'delay' ? '101' : '102')
    $('#divergence').click()
    assert.equal($('#divergence').getAttribute('aria-current'), 'time')
    assert.equal($('#divergence').dataset.tick, $('#scrub').value)
    assert.equal($('#scrub').value, scenario === 'delay' ? '102' : '101')
    $('#scrub').value = '99'
    $('#scrub').dispatchEvent(new window.Event('input'))
    assert.equal(lines[0].getAttribute('points'), lines[1].getAttribute('points'))
    $('[data-setting="' + scenario + '"]').click()
    await ready()
    assert.equal(document.querySelectorAll('#overhead circle').length, 1)
    assert.equal($('#gap'), null)
  }
  $('#map').click()
  $('.pilotLink').click()
  await ready()
  assert.equal($('#clock').textContent, '3.96 s')
  assert.equal($('#strength'), null)
  assert.match($('.pilot').textContent, /0.82 s after the lean/)
  assert.equal($('#evidence h2').textContent, 'Short of the goal')
  assert.match($('.pilot').textContent, /33.9 cm.*18.6 cm/)
  $('.pilot button:last-of-type').click()
  assert.equal($('#clock').textContent, '6.00 s')
  assert.equal($('#signal').value, 'travel')
  assert.match($('#scrub').getAttribute('aria-valuetext'), /18.6 cm/)
  $('.pilot button').click()
  assert.equal($('#signal').value, 'tilt')
  assert.equal($('#clock').textContent, '3.14 s')
  $('#test').click()
  await ready()
  $('#divergence').click()
  assert.equal($('#clock').textContent, '2.96 s')
  assert.equal($('#evidence h2').textContent, 'Neither run fell')
  $('#labBackWalk').click()
  assert.ok($('#labDesk').hidden)
  motion.matches = false
  $('[data-case="delay"]').click()
  await ready()
  $('#test').click()
  await ready()
  assert.equal($('#clock').textContent, '1.50 s')
  advance(960)
  assert.equal($('#clock').textContent, '2.04 s')
  assert.equal($('#rail .forkLabel').textContent, 'Split · 2.04 s')
  motion.matches = true
  motion.onChange(motion)
  advance(5000)
  assert.equal($('#clock').textContent, '2.04 s')
  assert.equal($('#watch').textContent, 'Watch split')
  const paused = $('#scrub').value
  const known = window.trials.runs.slip
  delete window.trials.runs.slip
  $('[data-case="slip"]').click()
  for (let n = 0; n < 100 && !$('#restoreTrial'); n++) await pause(10)
  assert.equal($('#evidence h2').textContent, 'Experiment withheld')
  assert.equal($('#save').disabled, true)
  assert.equal($('#saveGraph').disabled, true)
  assert.equal($('#play').disabled, true)
  assert.match(errors.pop(), /Missing recording/)
  let download
  window.HTMLAnchorElement.prototype.click = function () {
    download = resolveObjectURL(this.href)
  }
  $('#saveFailure').click()
  const failure = JSON.parse(await download.text())
  assert.equal(failure.kind, 'failed-attempt')
  assert.ok(failure.spans.some(s => s.name === 'replay' && s.status === 'error'))
  assert.ok(!('original' in failure))
  assert.doesNotMatch(JSON.stringify(failure), /Missing recording/)
  window.trials.runs.slip = known
  $('#restoreTrial').click()
  await ready()
  assert.equal($('#scrub').value, paused)
  assert.equal($('#saveGraph').disabled, false)
  console.log(
    'Fallback passed for all 35 map cells, 26 paired regressions and 12 comparisons, plus both balance examples, contact review, drift and failed-load recovery.'
  )
} finally {
  console.error = output
  await window.happyDOM.close()
}
