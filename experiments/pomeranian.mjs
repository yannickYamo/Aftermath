// Optional local Pomeranian probe evaluation. Only use trusted local builds
// and a trusted skill checkout. No browser, layout or human inference here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { cpus } from 'node:os'
import { createHash } from 'node:crypto'

const skill = resolve(process.env.POMERANIAN_DIR || '../pomeranian/skills/pomeranian')
const probe = (name) => import(pathToFileURL(resolve(skill, 'scripts/measure', name)))
const { readInventory, compareInventories } = await probe('inventory.mjs')
const { accessibleName } = await probe('probes/targets.mjs')
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const fleetMode = process.argv.includes('--fleet')
const file = process.argv.slice(2).find((a) => a !== '--fleet') || 'dist/index.html'
const html = readFileSync(file, 'utf8')
const [markup, script] = html.split('<script>')
assert.ok(script.startsWith('window.robotFiles='))
const app = new Window()
const { document } = app
const $ = (s) => document.querySelector(s)
document.write(markup + '</html>')
const motion = { matches: true, addEventListener() {} }
Object.assign(globalThis, {
  window: app,
  document,
  DOMParser: app.DOMParser,
  location: app.location,
  matchMedia: () => motion,
  requestAnimationFrame: () => 0
})
const ready = async () => {
  const end = performance.now() + 30000
  while ($('#save').disabled && performance.now() < end) await wait(10)
  assert.equal($('#save').disabled, false, $('#evidence').textContent)
}
const evidence = () => {
  const controls = [...$('#evidence').querySelectorAll('button,summary,select,a,input')].filter(
    (el) =>
      !el.disabled &&
      !el.closest('[hidden]') &&
      (el.tagName === 'SUMMARY' || !el.closest('details:not([open])'))
  )
  const rank = (selector) => controls.indexOf($(selector)) + 1
  return {
    outcome: $('#evidence h2').textContent,
    tick: Number($('#scrub').value),
    test: rank('#test'),
    divergence: rank('#divergence'),
    gap: rank('#gap')
  }
}

// Read only the relevant HTML subtree. Happy DOM has no layout and can
// include hidden text. All comparisons use the same emulator and same tick.
const sandbox = new Window()
sandbox.document.head.append(sandbox.document.importNode(document.querySelector('style'), true))
const body = sandbox.document.body
const page = {
  evaluate(source) {
    const run = Function('document', 'NodeFilter', 'getComputedStyle', 'return ' + source)
    return run(sandbox.document, sandbox.NodeFilter, sandbox.getComputedStyle.bind(sandbox))
  }
}
const get = (s) => body.querySelector(s)
async function snapshot() {
  const inventory = await readInventory(page)
  const controls = [...body.querySelectorAll('button,input,select,summary')]
  return {
    inventory,
    unnamed: controls.filter((c) => !accessibleName(c)).map((c) => c.id || c.tagName)
  }
}
function compare(before, after) {
  const entry = { fail: {}, warn: {}, info: {} }
  const state = (inventory) => ({ 'as loaded': inventory })
  // A single symbolic bucket for DOM text. No simulated viewport.
  const report = { widths: [{ width: 'dom', states: state(entry), ready: true }] }
  compareInventories(
    report,
    { widths: { dom: state(before.inventory) } },
    { dom: state(after.inventory) }
  )
  const names = after.unnamed.filter((id) => !before.unnamed.includes(id))
  const fail = Object.keys(entry.fail),
    warn = Object.keys(entry.warn)
  if (names.length) fail.push('unnamed control')
  return {
    fail,
    warn,
    missingFigures: entry.fail['figures missing since the earlier inventory'] || []
  }
}

// Change only one property of a detached control. Preserve nested labels.
function changeGap(pattern, replacement) {
  const value = get('#gap span') || get('#gap')
  value.textContent = value.textContent.replace(pattern, replacement)
}
// Keep numbers present while changing their meaning. The inventory probe
// and the application checks must be scored independently.
const responseRow = (index) => body.querySelectorAll('.responseOrder button[data-tick]')[index]
function reactionErrors() {
  const errors = []
  const names = [...body.querySelectorAll('.responseNames span')].map((el) => el.textContent)
  if (names.join('/') !== 'Slick floor/Normal grip') errors.push('walk labels reversed')
  if (responseRow(0)?.querySelector('b')?.textContent !== '-28.3°/s')
    errors.push('incorrect gyro rate')
  if (responseRow(2)?.dataset.tick !== '102') errors.push('wrong motor step')
  return errors
}
const scenarios = [
  [
    'reversed response labels',
    true,
    () => {
      const labels = get('.responseNames')
      labels.append(labels.firstElementChild)
    }
  ],
  [
    'gyro rate presented as angle',
    true,
    () => {
      const reading = responseRow(0).querySelector('b')
      reading.textContent = reading.textContent.replace('/s', '')
    }
  ],
  ['motor target opens request tick', true, () => (responseRow(2).dataset.tick = '101')],
  ['removed first divergence button', true, () => get('#divergence').remove()],
  ['wrong tilt measurement', true, () => changeGap(/[\d.]+°/, '77.7°')],
  ['wrong time unit', true, () => changeGap('10.70 s', '10.70 ms')],
  ['lost outcome', true, () => get('h2').remove()],
  [
    'unnamed reset button',
    true,
    () => {
      get('#reset').removeAttribute('aria-label')
      get('#reset').removeAttribute('title')
    }
  ],
  ['wrong split marker tick', true, () => (get('#divergence').dataset.tick = '102')],
  ['lost live region', true, () => get('#evidence').removeAttribute('aria-live')],
  ['disabled replay', true, () => (get('#gap').disabled = true)],
  ['unchanged', false, () => {}],
  [
    'wrapper',
    false,
    () => {
      const holder = sandbox.document.createElement('div')
      const b = get('#gap')
      b.before(holder)
      holder.append(b)
    }
  ],
  ['extra whitespace', false, () => get('#gap').prepend('  ')],
  ['reordered evidence', false, () => get('#evidence').append(get('.finding[data-tick="100"]'))]
]
// The general inventory sees words and numbers. Independently check the
// relationships that make those numbers meaningful for the release decision.
function fleetErrors() {
  const errors = []
  for (const [key, expected] of Object.entries({ both: 6, gain: 5, loss: 1, neither: 8 })) {
    if (get('[data-finish="' + key + '"] b')?.textContent !== String(expected))
      errors.push('wrong ' + key + ' count')
  }
  if (!get('.fc-heading small')?.textContent.startsWith('Saved simulations'))
    errors.push('wrong simulation source')
  if (!get('.fc-stage-title b')?.textContent.includes('20 of 80 missions tested with Update (25%)'))
    errors.push('wrong denominator')
  if (body.querySelectorAll('.fc-cell[data-new]').length !== 16) errors.push('wrong expansion')
  if (get('.fc-cell[data-result="loss"]')?.dataset.mission !== '8') errors.push('wrong loss')
  if (!get('#fleetInvestigate')?.textContent.includes('08')) errors.push('wrong replay')
  if (get('.fc-summary [role=status]') == null) errors.push('missing decision announcement')
  if (!get('#fleetLab h2')?.textContent.includes('Keep the current controller'))
    errors.push('wrong decision')
  return errors
}
const fleetCases = [
  [
    'counts credit the wrong controller',
    true,
    () => {
      get('[data-finish=gain] b').textContent = '1'
      get('[data-finish=loss] b').textContent = '5'
    }
  ],
  [
    'stored scores described as verified reruns',
    true,
    () => {
      const label = get('.fc-heading small')
      label.textContent = label.textContent.replace('Saved simulations', 'MuJoCo rerun verified')
    }
  ],
  [
    'wrong fleet size',
    true,
    () => {
      const title = get('.fc-stage-title b')
      title.textContent = title.textContent.replace('80', '60')
    }
  ],
  [
    'retained mission marked new',
    true,
    () => get('[data-mission="1"]').setAttribute('data-new', '')
  ],
  ['loss marked gain', true, () => (get('[data-mission="8"]').dataset.result = 'gain')],
  [
    'button names different mission',
    true,
    () => (get('#fleetInvestigate').textContent = 'Inspect mission 03 →')
  ],
  ['lost live region', true, () => get('.fc-summary [role=status]').removeAttribute('role')],
  [
    'rollback replaced with approval',
    true,
    () => (get('#fleetLab h2').textContent = 'Approved after 20 missions')
  ],
  ['unchanged', false, () => {}],
  ['extra whitespace', false, () => get('.fc-summary p').prepend('  ')],
  ['decorative class', false, () => get('.fc-stage').classList.add('fixture')]
]

function rehearseFleet() {
  $('#engineeringOpen').click()
  $('[data-desk=fleet]').click()
  const states = []
  for (const n of [80, 4, 20]) {
    if (n !== 80) $('#fleetAdvance').click()
    const missions = document.querySelectorAll('.fc-cell').length
    assert.equal(missions, n)
    states.push({
      missions,
      finished: Array.from(document.querySelectorAll('[data-finish]'), (b) => b.textContent),
      source: $('.fc-heading small').textContent,
      decision: $('#fleetLab h2').textContent,
      step: $('#fleetAdvance').textContent,
      selected: $('.fc-current').textContent
    })
  }
  const panel = $('#fleetLab').cloneNode(true)
  // Exclude geometry and hidden disclosures from the detached text test.
  for (const el of panel.querySelectorAll('.fc-body, details')) el.remove()
  body.replaceChildren(panel)
  assert.deepEqual(fleetErrors(), [])
  return states
}

async function evaluate() {
  const originalError = console.error
  const originalWarn = console.warn
  try {
    console.error = (...args) => {
      if (!String(args.at(-1)).includes('Error creating WebGL context')) originalError(...args)
    }
    console.warn = (...args) => {
      if (!String(args[0]).includes('Error creating WebGL context')) originalWarn(...args)
    }
    new Function(script.split('</script>')[0])()
    await ready()
  } finally {
    console.error = originalError
    console.warn = originalWarn
  }
  const states = fleetMode ? rehearseFleet() : [evidence()]
  if (!fleetMode) {
    $('[data-case="slip"]').click()
    await ready()
    states.push(evidence())
    const press = $('#test')
    press.click()
    press.click()
    await ready()
    states.push(evidence())
    assert.deepEqual(
      states.map((s) => s.outcome),
      ['Steady walk', 'Microduck fell', 'Fell on the slick floor']
    )
    assert.equal($('#divergence').dataset.tick, '101')
    assert.equal($('#gap').dataset.tick, '535')
    assert.equal(document.querySelectorAll('#rail .series').length, 2)
    assert.equal($('#clock').textContent, '10.70 s')
    body.replaceChildren($('#evidence').cloneNode(true), $('#reset').cloneNode(true))
    if (!get('.responseOrder')) body.append($('.responseOrder').cloneNode(true))
    assert.deepEqual(reactionErrors(), [])
  }
  const source = body.innerHTML
  body.innerHTML = source
  const before = await snapshot()
  if (!fleetMode) {
    assert.equal(get('#gap').disabled, false)
    assert.equal(get('#evidence').getAttribute('aria-live'), 'polite')
    assert.ok(before.inventory.values.includes('2.02') && before.inventory.values.includes('10.70'))
  }
  const cases = fleetMode ? fleetCases : scenarios
  const results = []
  const samples = []
  // Rotate the starting case. Repeat timings, never the detection count.
  for (let round = 0; round < 5; round++) {
    const order = cases.slice(round).concat(cases.slice(0, round))
    for (const [name, defect, edit] of order) {
      body.innerHTML = source
      edit()
      if (name !== 'unchanged') assert.notEqual(body.innerHTML, source, name)
      const start = performance.now()
      const { fail, warn, missingFigures } = compare(before, await snapshot())
      const elapsedMs = performance.now() - start
      samples.push(elapsedMs)
      const flag = fail.length ? 'fail' : warn.length ? 'warn' : 'silent'
      const contractErrors = fleetMode ? fleetErrors() : reactionErrors()
      if (!fleetMode) {
        if (get('#divergence')?.dataset.tick !== '101') contractErrors.push('wrong split marker')
        if (get('#gap')?.disabled) contractErrors.push('disabled gap')
        if (get('#evidence').getAttribute('aria-live') !== 'polite')
          contractErrors.push('missing live region')
      }
      const trial = { name, defect, flag, fail, warn, missingFigures, contractErrors }
      if (!round) results.push(trial)
      else
        assert.deepEqual(
          trial,
          results.find((r) => r.name === name)
        )
    }
  }
  if (!fleetMode) {
    $('#divergence').click()
    states.push(evidence())
    $('#gap').click()
    states.push(evidence())
    $('#reset').click()
    await ready()
    states.push(evidence())
    assert.deepEqual(
      states.map((s) => s.tick),
      [0, 215, 535, 101, 535, 0]
    )
  }
  const count = (defect, flag) =>
    results.filter((r) => r.defect === defect && r.flag === flag).length
  const timing = samples.toSorted((a, b) => a - b)
  const version = readFileSync(resolve(skill, 'SKILL.md'), 'utf8').match(/version: "([^"]+)"/)?.[1]
  return {
    version,
    node: process.version,
    cpu: cpus()[0].model,
    probeHashes: Object.fromEntries(
      ['inventory.mjs', 'probes/targets.mjs', 'probes/helpers.mjs'].map((name) => [
        name,
        createHash('sha256')
          .update(readFileSync(resolve(skill, 'scripts/measure', name)))
          .digest('hex')
      ])
    ),
    sha256: createHash('sha256').update(html).digest('hex'),
    scope: fleetMode
      ? 'Recorded rollout decision and mission grid in an emulated DOM. No layout or human evidence.'
      : 'DOM emulation of recorded slick floor with the first response. Inventory reads and comparisons plus accessibleName. No browser visibility checks.',
    states,
    unnamed: before.unnamed,
    defects: { fail: count(true, 'fail'), warn: count(true, 'warn'), miss: count(true, 'silent') },
    controls: {
      fail: count(false, 'fail'),
      warn: count(false, 'warn'),
      silent: count(false, 'silent')
    },
    combinedMisses: results
      .filter((r) => r.defect && r.flag === 'silent' && !r.contractErrors.length)
      .map((r) => r.name),
    nearestRankMs: {
      n: timing.length,
      p50: timing[Math.ceil(0.5 * timing.length) - 1],
      p95: timing[Math.ceil(0.95 * timing.length) - 1]
    },
    samplesMs: samples,
    results
  }
}
try {
  console.log(JSON.stringify(await evaluate(), null, 2))
} finally {
  await app.happyDOM.close()
  await sandbox.happyDOM.close()
}
