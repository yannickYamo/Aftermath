import { writeFileSync, rmSync, readFileSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs'
import { browserBuild, browserStats, liveRuntime } from '../experiments/browser-evidence.js'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

// An externally started localhost server can be serving a different build,
// even if live.html still matches. Check its decoded responses outside the
// timed sections without introducing requests in the simulation loop.
// Read the served page with a separate request. A browser can evict a large
// navigation body from its inspector cache before the test asks for it.
async function servedBytes(page, url) {
  const response = await page.request.get(url)
  try {
    return await response.body()
  } finally {
    await response.dispose()
  }
}
async function checkServedRuntime(page) {
  for (const file of liveRuntime) {
    const response = await page.request.get(new URL(file, page.url()).href)
    try {
      assert.ok(response.ok(), 'Missing live resource ' + file)
      assert.ok((await response.body()).equals(readFileSync('dist/' + file)), 'Stale ' + file)
    } finally {
      await response.dispose()
    }
  }
}

// Use the actual plot and pointer capture, including a release outside the
// label. Restore the verified original before testing the worked example.
async function editOnChart(page, mode, width) {
  const marker = page.locator('#rail .editEvent').first()
  if (mode === 'recorded') {
    assert.equal(await marker.count(), 0)
    assert.ok(await page.locator('#editTiming').isHidden())
    return
  }
  assert.ok((await page.locator('#editTiming').boundingBox()).height >= 44)
  await marker.scrollIntoViewIfNeeded()
  await marker.click()
  await page.waitForSelector('#eventStart')
  assert.equal(await page.locator('#eventStart').inputValue(), '100')
  await page.locator('#eventStart').press('ArrowRight')
  assert.equal(await page.locator('#eventTime').textContent(), '2.02 s')
  await page.keyboard.press('Escape')
  await marker.press('Enter')
  await page.locator('#cancelEvent').press('Enter')
  await marker.scrollIntoViewIfNeeded()
  const rect = await marker.boundingBox()
  const scrub = await page.locator('#scrub').boundingBox()
  assert.ok(rect.height >= 44 && rect.y + rect.height <= scrub.y + 1, 'Editable marker must clear the scrubber')
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + scrub.width / 12, y + 35, { steps: 6 })
  await page.mouse.up()
  await page.waitForSelector('#undoEvent', { timeout: 180000 })
  const tick = Number(await page.locator('#onset').inputValue())
  assert.ok(Math.abs(tick - 150) <= 3, 'Drag missed the intended onset at ' + width)
  await page.locator('#undoEvent').press('Enter')
  await page.waitForSelector('#test:enabled')
  assert.equal(await page.locator('#onset').inputValue(), '100')
  assert.equal(await page.locator('#clock').textContent(), '4.30 s')
}

// The next two animation callbacks provide a rendering opportunity. This is
// an end-to-end browser proxy, not an observation of the display hardware.
async function measureScrub(page) {
  return page.evaluate(async () => {
    const range = document.querySelector('#scrub')
    const original = range.value
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const samples = []
    function scrub(value) {
      range.value = value
      range.dispatchEvent(new Event('input', { bubbles: true }))
    }
    try {
      for (let i = 0; i < 22; i++) {
        const tick = (83 * i + 103) % 601
        const start = performance.now()
        scrub(tick)
        const handlerMs = performance.now() - start
        await nextFrame()
        await nextFrame()
        const elapsedMs = performance.now() - start
        if (document.querySelector('#clock').textContent !== (tick / 50).toFixed(2) + ' s')
          throw Error('Scrub did not update the visible time')
        if (i >= 2) samples.push({ tick, handlerMs, elapsedMs })
      }
      const p95 = (key) =>
        samples.map((s) => s[key]).sort((a, b) => a - b)[Math.ceil(0.95 * samples.length) - 1]
      return { handlerP95Ms: p95('handlerMs'), twoFrameP95Ms: p95('elapsedMs'), samples }
    } finally {
      scrub(original)
    }
  })
}
// Compare equivalent clean states after GC. CDP sees the renderer isolate
// only. Store raw samples for review without inferring a leak or a pass.
async function resetSamples(page) {
  const session = await page.context().newCDPSession(page)
  const samples = []
  try {
    for (let i = 0; i <= 10; i++) {
      await page.click('#reset')
      await page.waitForSelector('#play:enabled')
      assert.equal(await page.locator('#evidence h2').textContent(), 'Steady walk')
      if (i % 2 === 0) {
        await session.send('HeapProfiler.collectGarbage')
        const { usedSize, totalSize } = await session.send('Runtime.getHeapUsage')
        const { nodes, jsEventListeners } = await session.send('Memory.getDOMCounters')
        samples.push({ resetsAfterWarmup: i, usedSize, totalSize, nodes, jsEventListeners })
      }
    }
  } finally {
    await session.detach()
  }
  return samples
}

// Check placement after fonts load and at the instant both the event cue
// and the replay key are visible. Check the actual canvas, not its wrapper.
async function checkPlacement(page) {
  const mapName = 'Compare policies'
  assert.equal(await page.getByRole('button', { name: mapName, exact: true }).count(), 1)
  const issues = await page.evaluate(() => {
    const errors = []
    const bounds = (selector) => document.querySelector(selector).getBoundingClientRect()
    const canvas = bounds('#view canvas')
    const stage = bounds('#stage')
    const strip = bounds(document.querySelector('#cue').hidden ? '#viewRail' : '#cue')
    if (strip.bottom > canvas.top + 1 || strip.top < stage.top - 1)
      errors.push('Camera strip covers the render')
    if (!document.querySelector('#split').hidden && bounds('#split').top < canvas.bottom - 1)
      errors.push('Replay key covers the render')
    if (canvas.height < 150 || canvas.width < 260) errors.push('Camera is too small')
    for (const selector of ['header', '#stage', '#labActions', '#controlLoop', '#exports', '.ruler', 'footer']) {
      const element = document.querySelector(selector)
      if (element.scrollWidth > element.clientWidth + 1) errors.push(selector + ' overflows')
    }
    // A button can have the expected accessible name with a clipped,
    // hidden or two-line visible label. Check the actual rendered text.
    const policies = document.querySelector('#map')
    const title = document.createRange()
    title.selectNodeContents(policies.querySelector('span'))
    const titleBox = title.getBoundingClientRect()
    const action = policies.getBoundingClientRect()
    if (policies.innerText.trim() !== 'Compare policies' ||
      titleBox.height < 1 || titleBox.height > 1.6 * parseFloat(getComputedStyle(policies).fontSize) ||
      titleBox.left < action.left - 1 || titleBox.right > action.right + 1)
      errors.push('Compare policies must fit on a single line')
    // Reject mid-word wraps even if the panel itself doesn't overflow.
    for (const el of document.querySelectorAll(
      '#intro h1, #evidence h2, #labActions button, #nextDecision button, #releasePreview, #mobileFleet, #evidence .moments button, #test, #split span, .responseOrder button, .responseNames span'
    )) {
      if (!el.getClientRects().length) continue
      if (el.scrollWidth > el.clientWidth + 1) errors.push(el.textContent + ' overflows')
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of node.data.matchAll(/[A-Za-z]{2,}/g)) {
          const range = document.createRange()
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const rows = new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
          if (rows.size > 1) errors.push('Broken word: ' + match[0])
        }
      }
    }
    return errors
  })
  assert.deepEqual(issues, [])
}

// Keep the precise scrubber as entry when visible. On short screens the
// joint picker is the first control instead of scrolling past the stages.
async function checkLoopEntry(page) {
  await page.waitForSelector('#feedbackTick:focus, #feedbackJoint:focus')
  const focused = await page.locator('#feedbackTick').evaluate(slider => {
    const clipped = slider.getBoundingClientRect().bottom > slider.closest('dialog').getBoundingClientRect().bottom
    return {id: document.activeElement.id, clipped}
  })
  assert.equal(focused.id, focused.clipped ? 'feedbackJoint' : 'feedbackTick')
}

const entry = process.env.LAB_URL || pathToFileURL('dist/index.html').href
const mode = process.env.LAB_URL ? 'live' : 'recorded'
const receipt = '.artifacts/browser-' + mode + '.json'
rmSync(receipt, { force: true })
const build = browserBuild(mode)
const views = []
const folder = (process.env.AFTERMATH_CAPTURES || mkdtempSync('.artifacts/review-')) + '/' + mode
mkdirSync(folder, { recursive: true })
console.log('Saving private ' + mode + ' screenshots in ' + folder)
// Prefer the pinned Playwright shell. A regular installed Chrome can run
// the same review when an offline checkout has no matching browser cache.
const installed = '/usr/bin/google-chrome'
const shell = chromium.executablePath()
const executablePath = process.env.CHROMIUM_PATH ||
  (!existsSync(shell) && existsSync(installed) ? installed : undefined)
const browser = await chromium.launch({
  executablePath,
  args: ['--enable-unsafe-swiftshader']
})
try {
  if (mode === 'recorded') {
    const file = await browser.newPage({ viewport: { width: 320, height: 568 } })
    await file.goto(pathToFileURL('dist/live.html').href)
    const link = file.locator('#evidence a')
    await link.waitFor()
    assert.equal(await link.getAttribute('href'), './index.html')
    assert.equal(await file.locator('#evidence button').count(), 0)
    assert.equal(file.workers().length, 0)
    await file.screenshot({ path: folder + '/local-setup-320.png' })
    await link.press('Enter')
    await file.waitForSelector('#play:enabled', { timeout: 180000 })
    assert.equal(await file.locator('#mode').textContent(), 'Recorded trials')
    await file.close()
  }
  for (const [width, height] of [
    [1440, 900],
    [900, 900],
    [390, 844]
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors = []
    // Hosted runners vary by a factor of two. Leave room for the slow ones.
    page.setDefaultTimeout(180000)
    page.on('pageerror', (e) => errors.push(e.message))
    const start = performance.now()
    await page.goto(entry)
    await page.waitForSelector('#view canvas')
    await page.waitForSelector('#play:enabled')
    const readyMs = performance.now() - start
    assert.ok(await page.locator('#workState').isHidden())
    assert.ok(await page.locator(width <= 850 ? '#mobileFleet' : '#releasePreview').isVisible())
    if (mode === 'live')
      assert.ok(
        (await servedBytes(page, entry)).equals(readFileSync('dist/live.html')),
        'Live HTML differs from local build'
      )
    assert.equal(
      await page.locator('#mode').textContent(),
      process.env.LAB_URL ? 'Live simulation' : 'Recorded trials'
    )
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const stage = await page.locator('#stage').boundingBox()
    const panel = await page.locator('aside').boundingBox()
    if (panel)
      assert.ok(panel.x >= stage.x + stage.width - 1 || panel.y + panel.height <= stage.y + 1)
    assert.equal(await page.locator('#scrub').getAttribute('max'), '600')
    assert.equal(await page.locator('#loop').getAttribute('aria-pressed'), 'true')
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.evaluate(() =>
      [...document.fonts].some((font) => font.family.includes('Archivo') && font.status === 'loaded')
    ))
    const fitsDialog = () => page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)
    // Keep the current state and real viewport. A CSS-scaled screenshot
    // would miss the 320px breakpoints where controls can cover each other.
    async function capture(state, dialog = false) {
      const snap = async (w) => {
        // Preserve the failing frame even if a placement assertion stops the walk.
        await page.evaluate(() => new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        await page.screenshot({ path: folder + '/' + state + '-' + w + '.png' })
        if (state === 'warehouse') {
          assert.ok(await page.locator('main[data-factory] #warehouse').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Factory overflow at ' + w)
          assert.ok(await page.locator('#stage').isHidden())
          const placement = await page.locator('#routeVisual').evaluate((visual) => {
            const rect = visual.getBoundingClientRect()
            const buttons = document.querySelectorAll('#pathViews button:not([hidden])')
            return {
              centerError: Math.abs(rect.left + rect.width / 2 - document.documentElement.clientWidth / 2),
              regionWidth: visual.closest('main').clientWidth,
              width: rect.width,
              plot: document.querySelector('.whTimeline').getBoundingClientRect().toJSON(),
              shortest: Math.min(...Array.from(buttons, (b) => b.getBoundingClientRect().height))
            }
          })
          // Tablets place the evidence alongside the camera. Wide screens
          // use balanced rails and phones stack the camera above the evidence.
          if (w >= 1100) {
            // The walk reserves 22% on the left and 25% on the right.
            assert.ok(Math.abs(placement.width - 0.53 * placement.regionWidth) < 2, 'Factory stage width at ' + w)
            assert.ok(Math.abs(placement.centerError - 0.015 * placement.regionWidth) <= 2, 'Stage alignment at ' + w)
          } else if (w <= 850) assert.ok(placement.centerError <= 2, 'Stage alignment at ' + w)
          assert.equal(placement.plot.height, 107)
          assert.ok(placement.plot.width >= placement.regionWidth * 0.85, 'Narrow factory timeline at ' + w)
          assert.ok(placement.shortest >= 44, 'Small factory action at ' + w)
        } else if (dialog) assert.ok(await fitsDialog(), state + ' overflows at ' + w)
        else await checkPlacement(page)
        if (state === 'fall') {
          assert.ok((await page.locator('#explore').boundingBox()).height >= 44)
          if (w <= 850) {
            assert.ok(await page.locator('aside').evaluate((el) =>
              el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1),
            'Slick floor needs an inner scroll at ' + w)
          }
        }
        if (state === 'split' || state === 'sticky' || state === 'platform') {
          // Inspect what is actually visible before any click scrolls the panel.
          const lead = page.locator('#intro > p:visible, .result .mobileChange:visible')
          const text = await lead.innerText()
          assert.match(text, /Same (start|step).*Only/)
          assert.ok(text.includes({ split: 'grip', sticky: 'adhesion', platform: 'platform motion' }[state]))
          assert.ok(await page.locator('.moments').evaluate((group) => {
            const area = group.closest('aside').getBoundingClientRect()
            const top = group.parentElement.querySelector('.result').getBoundingClientRect().top
            return top >= area.top && group.getBoundingClientRect().bottom <= area.bottom + 1
          }), 'The control and both time jumps must be visible at ' + w)
        }
      }
      await snap(width)
      // Revisit the short laptop height where the action left the visible rail.
      if (width === 1440 && ['landing', 'split'].includes(state)) {
        await page.setViewportSize({ width: 1280, height: 800 })
        await snap(1280)
        const targets = state === 'landing' ? ['#releasePreview', '#factoryShortcut'] :
          ['#reviewFleet', '#trainRoute', '#print', '#openBlackBox', '.fallJump', '#offsets p']
        for (const selector of targets) {
          assert.ok(await page.locator(selector).evaluate((el) => {
            const rail = el.closest('aside, #intro').getBoundingClientRect()
            const box = el.getBoundingClientRect()
            return box.height > 0 && box.top >= rail.top - 1 && box.bottom <= rail.bottom + 1 &&
              box.left >= rail.left - 1 && box.right <= rail.right + 1
          }), selector + ' is clipped at 1280 × 800')
        }
        if (state === 'split') {
          for (const selector of ['aside', '#intro']) {
            assert.ok(await page.locator(selector).evaluate((el) =>
              el.scrollTop === 0 && el.scrollHeight <= el.clientHeight + 1),
            selector + ' needs an inner scroll to read the slick-floor comparison')
          }
        }
        await page.setViewportSize({ width, height })
      }
      if (width === 390) {
        await page.setViewportSize({ width: 320, height: 800 })
        await snap(320)
        await page.setViewportSize({ width, height })
      }
    }
    await capture('landing')
    if (width === 390) {
      await page.setViewportSize({ width: 320, height: 800 })
      await checkPlacement(page)
      await page.locator('#tools').press('Enter')
      await checkPlacement(page)
      await page.locator('#labBackWalk').press('Enter')
      await page.setViewportSize({ width, height })
    }
    assert.ok(await page.evaluate(() =>
      document.fonts.check('700 24px "Funnel Sans"') && document.fonts.check('500 14px "Geist Mono"')
    ))
    assert.equal(await page.locator('#tools').getAttribute('aria-expanded'), 'false')
    for (const id of ['controlLoop', 'save', 'gait'])
      assert.ok(await page.locator('#' + id).isHidden(), id + ' competes with the first walk')
    await page.locator('#tools').press('Enter')
    assert.ok(await page.locator('#controlLoop').isVisible())
    await checkPlacement(page)
    await page.locator('#controlLoop').press('Enter')
    await checkLoopEntry(page)
    assert.equal(await page.locator('#feedbackJoint').inputValue(), 'left_knee')
    await page.locator('#feedbackFollow').press('Enter')
    assert.equal(await page.locator('#clock').textContent(), '0.02 s')
    assert.ok(await fitsDialog(), 'Control step overflows the dialog')
    await page.screenshot({ path: folder + '/control-step-' + width + '.png' })
    await page.keyboard.press('Escape')
    await page.waitForSelector('#controlLoop:focus')
    await page.locator('#labBackWalk').press('Enter')
    await page.waitForSelector('#tools:focus')
    await page.locator('#experiment').press('Enter')
    assert.equal(await page.locator('#builder [data-kind]').count(), 5)
    assert.ok(await fitsDialog(), 'Experiment builder overflows the dialog')
    if (mode === 'live') {
      if (await page.locator('#clearKinds').isEnabled()) await page.locator('#clearKinds').press('Enter')
      await page.locator('[data-kind=push]').press('Enter')
      await page.locator('[data-angle]').press('Home')
      const dial = page.locator('.pushDial')
      await dial.scrollIntoViewIfNeeded()
      const bounds = await dial.boundingBox()
      await dial.click({position:{ x:bounds.width * 0.5, y:bounds.height * 0.85 }})
      assert.equal(await page.locator('[data-angle]').inputValue(), '180')
      await page.locator('[data-magnitude=push]').press('Home')
      assert.equal(await page.locator('[data-magnitude=push]').getAttribute('aria-valuetext'), '0.5 N')
      assert.ok(await fitsDialog(), 'Push controls overflow the dialog')
      await page.screenshot({ path: folder + '/push-source-' + width + '.png' })
      await page.locator('[data-kind=delay]').press('Enter')
      await page.locator('[data-sensor]').selectOption('position')
      assert.ok(await fitsDialog(), 'Sensor controls overflow the dialog')
      await page.locator('#allKinds').press('Enter')
      assert.equal(await page.locator('#removeOne option').count(), 5)
      assert.ok(await fitsDialog(), 'Five simultaneous inputs overflow the dialog')
      await page.screenshot({ path: folder + '/all-disturbances-' + width + '.png' })
    }
    await page.locator('[data-example="push-sticky"]').press('Enter')
    if (mode === 'live') {
      assert.equal(await page.locator('#removeOne').inputValue(), 'sticky')
      assert.ok(await fitsDialog(), 'Combined experiment settings overflow the dialog')
      await page.locator('#tryWalk').press('Enter')
    }
    await page.waitForSelector('#test:focus')
    await page.locator('#test').press('Enter')
    await page.waitForSelector('#gap:focus')
    assert.equal(await page.locator('#evidence h2').textContent(), 'Back on course')
    assert.equal(await page.locator('#mainValue span').textContent(), 'Push + Sticky')
    assert.equal(await page.locator('#otherValue span').textContent(), 'Push only')
    await checkPlacement(page)
    await page.locator('#explore').press('Enter')
    await page.locator('#exploreGuide details:last-of-type summary').press('Enter')
    assert.ok(await fitsDialog(), 'Controller explanation overflows the dialog')
    await page.locator('#exploreOutcome').press('Enter')
    assert.equal(await page.locator('#clock').textContent(), '12.00 s')
    assert.equal(await page.locator('#signal').inputValue(), 'side')
    await page.locator('#experiment').press('Enter')
    await page.locator('[data-example=four-conditions]').press('Enter')
    if (mode === 'live') await page.locator('#tryWalk').press('Enter')
    await page.waitForSelector('#test:focus')
    await page.locator('#test').press('Enter')
    await page.waitForSelector('#gap:focus')
    assert.ok(await page.locator('#reviewFleet').isVisible())
    await page.locator('#trainRoute').press('Enter')
    await page.waitForSelector('#routeVisual')
    await page.keyboard.press('Escape')
    if (await page.locator('#walkContext').isVisible()) await page.locator('#walkContext').press('Enter')
    assert.match(await page.locator('.mixScores').textContent(), /2.58 s.*2.90 s/)
    assert.ok(await page.evaluate(() => document.querySelector('aside').scrollWidth <= document.querySelector('aside').clientWidth + 1))
    await page.screenshot({ path: folder + '/multi-result-' + width + '.png' })
    await page.locator('#engineeringOpen').press('Enter')
    await page.locator('[data-desk=policy]').press('Enter')
    assert.match(await page.locator('#policySetup').textContent(), /Push.*Sticky floor.*Slick floor.*Sensor lag/s)
    assert.equal(await page.locator('[data-policy-case]').count(),0)
    if (mode==='live') {
      await page.locator('#policyRun').press('Enter')
      await page.waitForSelector('#policyVerdict', {timeout: 180000})
      assert.match(await page.locator('.walkScores').textContent(), /2.58 s/)
    }
    assert.ok(await fitsDialog(), 'Current walk policy test overflows')
    await page.screenshot({path:folder+'/policy-walk-'+width+'.png'})
    if (mode === 'live') {
      await page.locator('#ruleMissions').press('Enter')
    } else {
      await page.locator('#policyExamples').press('Enter')
    }
    await page.locator('#testRuleFleet').press('Enter')
    await page.waitForSelector('#ruleSelect')
    assert.equal(await page.locator('#ruleSelect option').count(), 80)
    assert.equal(await page.locator('.ruleMarks i').count(), 80)
    assert.equal(await page.locator('#ruleSelect').inputValue(), '20')
    await page.locator('#ruleNext').press('Enter')
    assert.equal(await page.locator('#ruleSelect').inputValue(), '36')
    assert.ok(await fitsDialog(), 'Rule fleet overflows')
    await page.screenshot({path:folder+'/rule-fleet-'+width+'.png'})
    // The modal borrows the one real canvas. Switching missions must
    // synchronously return it so the main simulation remains usable.
    await page.locator('#ruleGain').press('Enter')
    await page.waitForSelector('.cinemaView canvas', { timeout: 180000 })
    await page.locator('#ruleCinemaEnd').press('Enter')
    assert.equal(await page.locator('#ruleCinemaTime').inputValue(), '300')
    assert.match(await page.locator('.cinemaReadings').innerText(), /Finished/)
    assert.ok(await fitsDialog(), 'Gain replay overflows')
    assert.equal(await page.locator('#view canvas').count(), 0)
    await page.screenshot({path:folder+'/rule-gain-'+width+'.png'})
    await page.locator('#ruleLoss').press('Enter')
    assert.equal(await page.locator('#view canvas').count(), 1)
    assert.equal(await page.locator('#ruleSelect').inputValue(), '20')
    await page.locator('#ruleReturn').press('Enter')
    await page.waitForSelector('#testRuleFleet')
    await page.keyboard.press('Escape')
    await page.locator('#reset').press('Enter')
    await page.waitForSelector('#play:enabled')
    await page.locator('#experiment').press('Enter')
    await page.locator('#openSweep').press('Enter')
    await page.locator('[data-variable="delay"]').press('Enter')
    assert.equal(await page.locator('#sweepTick').isEnabled(), mode === 'live')
    assert.ok(await fitsDialog(), 'Experiment settings overflow the dialog')
    if (mode === 'recorded') {
      await page.locator('#sweepRun').press('Enter')
      await page.waitForSelector('#sweepCSV')
      assert.equal(await page.locator('[data-inspect]').count(), 4)
      assert.match(await page.locator('.orderFinding').textContent(), /20 ms before motion/)
      assert.ok(await fitsDialog(), 'Experiment results overflow the dialog')
      await page.screenshot({ path: folder + '/experiment-' + width + '.png' })
      await page.locator('#viewMotors').press('Enter')
      await page.waitForSelector('.motorSheet .strongest')
      assert.ok(await fitsDialog(), 'Motor comparison overflows the dialog')
      await page.screenshot({ path: folder + '/motors-' + width + '.png' })
      await page.locator('.motorSheet .strongest').press('ArrowLeft')
      await page.waitForSelector('.motorSheet [aria-label^="120 ms, left knee"]:focus')
      await page.keyboard.press('Enter')
      await checkLoopEntry(page)
      assert.equal(await page.locator('#feedbackTime').textContent(), '2.02 s')
      await page.locator('#feedbackReturn').press('Enter')
      await page.waitForSelector('.motorSheet [aria-label^="120 ms, left knee"]:focus')
    }
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#tools').getAttribute('aria-expanded'), 'false')
    for (const scenario of ['push', 'delay', 'slip']) {
      // The lab ignores a press while the previous action is still settling.
      await page.waitForSelector('[data-case="' + scenario + '"]:enabled')
      await page.locator('[data-case="' + scenario + '"]').press('Enter')
      await page.waitForSelector('#test:focus')
      if (scenario === 'slip') {
        assert.equal(await page.locator('#clock').textContent(), '4.30 s')
        assert.match(await page.locator('.hypothesis').textContent(), /normal grip/)
        assert.ok(await page.locator('.fallJump').isVisible())
        assert.equal(await page.locator('.fallJump').getAttribute('data-tick'), '215')
        await capture('fall')
        await editOnChart(page, mode, width)
        await page.locator('#traceLoop').press('Enter')
        assert.equal(await page.locator('#feedbackTick').getAttribute('min'), '90')
        assert.equal(await page.locator('#feedbackTick').getAttribute('max'), '215')
        await page.locator('#feedbackWatch').press('Enter')
        await page.waitForFunction(() => document.querySelector('#feedbackTick')?.value === '215', null, {timeout: 180000})
        await page.locator('#feedbackAll summary').press('Enter')
        assert.equal(await page.locator('.loopJoints button').count(), 14)
        assert.ok(await fitsDialog(), 'Joint overview overflows')
        await page.locator('.loopJoints [data-joint="right_knee"]').press('Enter')
        assert.equal(await page.locator('#feedbackJoint').inputValue(), 'right_knee')
        await page.keyboard.press('Escape')
        await page.locator('.fallJump').press('Enter')
        // Exercise the direct route advertised in the README in both builds.
        // Entering through Engineering would bypass the offer on the fall.
        assert.match(await page.locator('#testWalkRule').innerText(), /Can it finish\?/)
        await page.locator('#testWalkRule').press('Enter')
        await page.locator('#trySlickRule').press('Enter')
        await page.waitForSelector('#policyVerdict', { timeout: 180000 })
        assert.match(await page.locator('#policyVerdict').innerText(), /avoided the fall and finished/)
        await page.locator('#ruleMissions').press('Enter')
        await page.locator('#testRuleFleet').press('Enter')
        await page.waitForSelector('#ruleSelect')
        assert.equal(await page.locator('#ruleSelect option').count(), 80)
        assert.match(await page.locator('#ruleScore').innerText(), /Low tilt gain finished 33.*9 lost/s)
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog', { state: 'hidden' })
      }
      assert.ok(await page.locator('#strength').isHidden())
      assert.ok(await page.locator('#test').isVisible())
      await checkPlacement(page)
      // Inspect all three annotations at onset, including the brief push.
      await page.locator('#scrub').evaluate((slider) => {
        slider.value = '100'
        slider.dispatchEvent(new Event('input'))
      })
      assert.equal(await page.locator('#clock').textContent(), '2.00 s')
      await page.screenshot({ path: folder + '/onset-' + scenario + '-' + width + '.png' })
      await page.locator('#test').press('Enter')
      await page.waitForSelector('#gap:focus')
      assert.equal(await page.locator('#gap').getAttribute('aria-current'), 'time')
      assert.equal(await page.locator('#play').getAttribute('aria-label'), 'Play')
      assert.equal(await page.locator('.responseOrder:visible').count(), 1)
      assert.equal(await page.locator('.responseOrder button[data-tick]').count(), 4)
      assert.equal(await page.locator('.investigation .unknown').evaluate(el => getComputedStyle(el).borderLeftWidth), '0px')
      if (scenario === 'slip') {
        assert.match(await page.locator('#testWalkRule').innerText(), /Can it finish\?/)
        await capture('split')
      }
      await page.keyboard.press('Tab')
      assert.equal(await page.locator('#divergence:focus').count(), 1)
      assert.match(await page.locator('#divergence').textContent(), /First divergence/)
      assert.ok(
        await page.locator('.moments').evaluate((group) => {
          const panel = group.closest('aside').getBoundingClientRect()
          const controls = [...group.querySelectorAll('button')].map((b) =>
            b.getBoundingClientRect()
          )
          return (
            controls.length === 2 &&
            controls.every(
              (r) =>
                r.height >= 44 &&
                r.left >= panel.left &&
                r.right <= panel.right &&
                r.top >= panel.top &&
                r.bottom <= panel.bottom
            )
          )
        })
      )
      await page.keyboard.press('Enter')
      assert.equal(await page.locator('#divergence').getAttribute('aria-current'), 'time')
      await page
        .getByRole('heading', { name: scenario === 'push' ? 'Back on course' : scenario === 'slip' ? 'Fell on the slick floor' : 'Fell with sensor lag' })
        .waitFor()
      assert.ok(await page.locator('#legend').isVisible())
      assert.equal(
        await page.locator('#clock').textContent(),
        scenario === 'delay' ? '2.04 s' : '2.02 s'
      )
      await page.locator('#scrub').press('ArrowRight')
      assert.equal(
        await page.locator('#clock').textContent(),
        scenario === 'delay' ? '2.06 s' : '2.04 s'
      )
      await page.locator('.investigation summary').press('Enter')
      await page.getByText(/First different policy output/).press('Enter')
      assert.equal(
        await page.locator('#clock').textContent(),
        scenario === 'delay' ? '2.00 s' : '2.02 s'
      )
      if (scenario === 'slip') {
        await page.locator('.responseReadings > summary').press('Enter')
        await page.locator('#traceJoint').press('Enter')
        await page.waitForSelector('#inspectTick:focus')
        await page.locator('#targetTick').press('Enter')
        assert.equal(await page.locator('#instant').textContent(), '2.04 s')
        assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.screenshot({ path: folder + '/response-' + width + '.png' })
        await page.keyboard.press('Escape')
        await page.waitForSelector('#inspector', { state: 'detached' })
        assert.equal(await page.locator('#clock').textContent(), '2.04 s')
        await page.locator('#watch').press('Enter')
        await page.waitForFunction(() => document.querySelector('#play').ariaLabel === 'Play')
        assert.equal(await page.locator('#clock').textContent(), '10.70 s')
        assert.equal(await page.locator('#alternativeName').textContent(), 'Normal grip')
        assert.ok(await page.locator('#split').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.screenshot({ path: folder + '/watch-' + width + '.png' })
        await page.locator('#print').press('Enter')
        await page.waitForSelector('#printFrames button:focus')
        assert.equal(await page.locator('#printFrames button').count(), 5)
        assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.screenshot({ path: folder + '/print-' + width + '.png' })
        await page.locator('[data-frame="101"]').press('Enter')
        await page.waitForSelector('#motionSheet', { state: 'detached' })
        assert.equal(await page.locator('#clock').textContent(), '2.02 s')
        assert.match(await page.locator('#cue').textContent(), /2.32 mm/)
        await capture('divergence')
        await page.locator('#gap').press('Enter')
        assert.ok(await page.locator('#signals').isHidden())
        await page.locator('#tools').press('Enter')
        assert.equal(await page.locator('#clock').textContent(), '10.70 s')
        await page.locator('[data-lab=adjust]').press('Enter')
        assert.ok(await page.locator('#strength').isVisible())
        await page.locator('[data-lab=inspect]').press('Enter')
        await page.locator('#signals').press('Enter')
        await page.waitForSelector('#inspectTick:focus')
        await page.keyboard.press('ArrowLeft')
        assert.equal(await page.locator('#instant').textContent(), '10.68 s')
        assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.screenshot({ path: folder + '/signals-' + width + '.png' })
        await page.keyboard.press('Escape')
        await page.waitForSelector('#inspector', { state: 'detached' })
        assert.equal(await page.locator('#clock').textContent(), '10.68 s')
        await page.locator('#zoom').press('Enter')
        assert.equal(await page.locator('#scrub').inputValue(), '100')
        assert.equal(await page.locator('#scrub').getAttribute('max'), '140')
        await page.locator('#signal').selectOption('side')
        assert.equal(await page.locator('#clock').textContent(), '2.00 s')
        await page.locator('#scrub').press('ArrowRight')
        assert.equal(await page.locator('#clock').textContent(), '2.02 s')
        assert.equal(await page.locator('#rail circle').count(), 2)
        await page.locator('#zoom').press('Enter')
        await page.locator('#signal').selectOption('tilt')
        const webgl = await page.locator('#view canvas').evaluate((canvas) => {
          const gl = canvas.getContext('webgl2')
          return (
            !!gl && !gl.isContextLost() && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0
          )
        })
        assert.ok(webgl && (await page.locator('#view canvas').isVisible()))
        await page.locator('#expand').press('Enter')
        await page.waitForSelector('#scopeTick:focus')
        await page.locator('#scopeIn').press('Enter')
        await page.locator('#scopeFirst').press('Enter')
        assert.equal(await page.locator('#scopeTime').textContent(), '2.02 s')
        await page.locator('#scopeTick').press('ArrowRight')
        assert.equal(await page.locator('#clock').textContent(), '2.04 s')
        assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.screenshot({ path: folder + '/scope-' + width + '.png' })
        await page.keyboard.press('Escape')
        await page.waitForSelector('#scope', { state: 'detached' })
        const view3d = await measureScrub(page)
        const tick = await page.locator('#scrub').inputValue()
        await page.locator('#changeView').press('Enter')
        await page.waitForSelector('#overhead svg')
        assert.equal(await page.locator('#overhead circle').count(), 2)
        const overhead = await measureScrub(page)
        const report = {
          width,
          height,
          mode,
          browser: browser.version(),
          readyMs,
          webgl,
          view3d,
          overhead,
          method:
            'Headless reduced motion. Ready includes navigation. Synthetic slip comparison seeks after two warmups. Two-frame latency is a rendering opportunity, not physical presentation.'
        }
        views.push(report)
        writeFileSync(
          'dist/scrub-' + mode + '-' + width + '.json',
          JSON.stringify(report, null, 2) + '\n'
        )
        console.log(mode, width, {
          readyMs,
          view3dMs: view3d.twoFrameP95Ms,
          overheadMs: overhead.twoFrameP95Ms
        })
        assert.equal(await page.locator('#scrub').inputValue(), tick)
        await page.locator('#scrub').press('Home')
        assert.equal(await page.locator('#overhead circle').first().getAttribute('cx'), '0')
        await page.locator('#gap').press('Enter')
        await page.screenshot({ path: folder + '/overhead-' + width + '.png' })
        await page.locator('#changeView').press('Enter')
        await page.waitForSelector('#view canvas')
        await page.locator('#scrub').press('End')
        await page.locator('#labBackWalk').press('Enter')
        await capture('comparison')
      }
      await page.click('#reset')
    }
    for (const surface of ['sticky', 'platform']) {
      await page.waitForSelector('#play:enabled')
      // The lab ignores a press while the previous action is still settling.
      await page.waitForSelector('[data-case="' + surface + '"]:enabled')
      await page.locator('[data-case="' + surface + '"]').press('Enter')
      await page.waitForSelector('#test:focus')
      await checkPlacement(page)
      await page.locator('#surfaceSettings').press('Enter')
      assert.ok(await fitsDialog())
      assert.equal(await page.locator('[data-surface]').count(), 3)
      if (mode === 'live' && surface === 'platform') {
        await page.locator('#offsetY').press('ArrowLeft')
        await page.locator('#offsetZ').press('ArrowRight')
        await page.locator('#applySurface').press('Enter')
        await page.waitForSelector('#test:focus')
        assert.match(await page.locator('#surfaceSettings').textContent(), /Y \+35 · Z \+20/)
      } else await page.keyboard.press('Escape')
      await page.locator('#test').press('Enter')
      await page.waitForSelector('#gap:focus')
      await capture(surface)
      await page.locator('#surfaceFinish').press('Enter')
      assert.equal(await page.locator('#clock').textContent(), '6.00 s')
      assert.equal(await page.locator('#signal').inputValue(), 'side')
      await checkPlacement(page)
      await page.locator('#scrub').evaluate((el) => {
        el.value = '115'
        el.dispatchEvent(new Event('input'))
      })
      await page.screenshot({ path: folder + '/menu-' + surface + '-' + width + '.png' })
      await page.locator('#reset').press('Enter')
    }
    await page.click('#map')
    await page.locator('#openDecision').press('Enter')
    assert.ok(await fitsDialog())
    assert.equal(await page.locator('#finishMarks .missed').count(), 2)
    await page.screenshot({ path: folder + '/release-' + width + '.png' })
    await page.locator('#inspectLoss').press('Enter')
    await page.waitForSelector('#partner:focus')
    assert.match(await page.locator('#label').textContent(), /Combined/)
    await page.click('#map')
    await page.locator('[data-study="followup"]').press('Enter')
    await page.locator('#studyData summary').press('Enter')
    await page.locator('#outcome').selectOption('loss')
    assert.equal(await page.locator('[data-match]').count(), 19)
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.screenshot({ path: folder + '/study-data-' + width + '.png' })
    await page.locator('#exploreController').press('Enter')
    if (mode === 'live') {
      await page.locator('#labRun').press('Enter')
      await page.waitForSelector('#labResults table')
      await page.locator('#labResults input').press('End')
      assert.equal(await page.locator('#labResults [data-time]').textContent(), '6.00 s')
    } else assert.equal(await page.locator('#labRun').count(), 0)
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.screenshot({ path: folder + '/controller-lab-' + width + '.png' })
    await page.locator('#labBack').press('Enter')
    await page.waitForSelector('#exploreController:focus')
    assert.equal(await page.locator('#outcome').inputValue(), 'loss')
    await page.keyboard.press('Escape')
    for (let i = 0; i < 35; i++) {
      await page.click('#map')
      if (i < 15) await page.click('[data-study="severe"]')
      await page.locator('#studyGrid > summary').press('Enter')
      await page.click('[data-cell="' + i + '"]')
      assert.ok(await page.locator('#readCell').isVisible())
      await page.click('#replayCell')
      await page.waitForSelector('#play:enabled')
      assert.match(await page.locator('#evidence').textContent(), /Peak tilt/)
    }
    await page.click('#map')
    await page.locator('#driftLink').press('Enter')
    await page.locator('#mixPlot').click({ position: { x: 10, y: 100 } })
    assert.equal(await page.locator('#mixShare').inputValue(), '0')
    await page.locator('#mixShare').press('End')
    assert.match(await page.locator('#projection strong').textContent(), /25%/)
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.screenshot({ path: folder + '/drift-' + width + '.png' })
    await page.locator('#driftBack').press('Enter')
    await page.waitForSelector('#driftLink:focus')
    await page.locator('#exampleLoss').press('Enter')
    await page.waitForSelector('#partner')
    assert.equal(await page.locator('#scrub').inputValue(), '300')
    await page.locator('#exit').press('Enter')
    const departure = await page.locator('#scrub').inputValue()
    assert.equal(departure, await page.locator('#exit').getAttribute('data-tick'))
    await page.locator('#partner').press('Enter')
    await page.waitForSelector('#play:enabled')
    assert.equal(await page.locator('#evidence h2').textContent(), 'Walk completed')
    assert.equal(await page.locator('#scrub').inputValue(), departure)
    assert.equal(await page.locator('#lean').getAttribute('aria-label'), 'Distance off center')
    await page.screenshot({ path: folder + '/paired-' + width + '.png' })
    await page.click('#map')
    await page.locator('#otherTimings > summary').press('Enter')
  await page.locator('#followupFall').press('Enter')
    await page.waitForSelector('#partner')
    assert.equal(await page.locator('#clock').textContent(), '5.14 s')
    await page.locator('#zeroRequest').press('Enter')
    assert.equal(await page.locator('#signal').inputValue(), 'speed')
    assert.equal(await page.locator('#lean').textContent(), '0.0 cm/s')
    assert.ok(await page.locator('aside').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.screenshot({ path: folder + '/policy-request-' + width + '.png' })
    await page.locator('#testRequest').press('Enter')
    await page.waitForSelector('#inspectTick:focus')
    assert.match(await page.locator('#inspector small').textContent(), /Recorded simulations/)
    assert.equal(await page.locator('#instant').textContent(), '5.14 s')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await page.locator('#instant').textContent(), '5.12 s')
    await page.locator('#requestTick').press('Enter')
    assert.equal(await page.locator('#instant').textContent(), '4.98 s')
    await page.locator('#splitTick').press('Enter')
    assert.equal(await page.locator('#instant').textContent(), '5.02 s')
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.screenshot({ path: folder + '/request-override-' + width + '.png' })
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog', { state: 'hidden' })
    assert.equal(await page.locator('#clock').textContent(), '4.98 s')
    await page.locator('#partner').press('Enter')
    await page.waitForSelector('#play:enabled')
    assert.equal(await page.locator('#clock').textContent(), '4.98 s')
    assert.equal(await page.locator('#lean').textContent(), '20.0 cm/s')
    await page.locator('#pairFall').press('Enter')
    assert.equal(await page.locator('#clock').textContent(), '5.14 s')
    await page.click('#map')
    await page.locator('.pilotLink').press('Enter')
    await page.waitForSelector('.pilot')
    assert.equal(await page.locator('#clock').textContent(), '3.96 s')
    await page.locator('#test').press('Enter')
    await page.waitForSelector('#divergence')
    await page.locator('.pilot button', { hasText: 'Forward at finish' }).press('Enter')
    assert.equal(await page.locator('#signal').inputValue(), 'travel')
    assert.match(
      await page.locator('#scrub').getAttribute('aria-valuetext'),
      /6\.00 s.*18\.6 cm.*65\.1 cm/
    )
    if (await page.locator('#labDesk').isHidden()) await page.locator('#tools').press('Enter')
    await page.locator('[data-lab=inspect]').press('Enter')
    await page.locator('.run-details summary').press('Enter')
    await page.waitForSelector('.run-details table')
    assert.ok(await page.locator('aside').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.locator('.pilot button', { hasText: 'Sustained lean' }).press('Enter')
    assert.equal(await page.locator('#signal').inputValue(), 'tilt')
    assert.equal(await page.locator('#clock').textContent(), '3.14 s')
    await page.locator('#labBackWalk').press('Enter')
    await page.click('#map')
    await page.getByText('How much disturbance can it handle?', { exact: true }).click()
    assert.equal(await page.locator('.sweep td').count(), 12)
    await page.locator('[data-level="push-4"]').press('Enter')
    await page.waitForSelector('#test:focus')
    assert.equal(await page.locator('#strength [aria-pressed=true]').textContent(), '4 N')
    assert.equal(await page.locator('#evidence h2').textContent(), 'Walk completed')
    assert.match(await page.locator('#timings').textContent(), /0 of 5/)
    await page.locator('[data-setting="push-6"]').press('Enter')
    await page.waitForSelector('#test:focus')
    assert.equal(await page.locator('#evidence h2').textContent(), 'Microduck fell')
    await page.keyboard.press('Enter')
    await page.waitForSelector('#gap:focus')
    assert.equal(await page.locator('#evidence h2').textContent(), 'Fell after the push')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (mode === 'live' && width === 1440) {
      await checkServedRuntime(page)
      await page.locator('[data-lab=adjust]').press('Enter')
      await page.locator('#timing summary').press('Enter')
      await page.locator('#onset').press('ArrowRight')
      await page.locator('#runStep').press('Enter')
      await page.waitForSelector('#test:focus')
      assert.equal(await page.locator('#onset').inputValue(), '101')
      await page.keyboard.press('Enter')
      await page.waitForSelector('#gap:focus')
      await page.locator('#divergence').press('Enter')
      assert.equal(await page.locator('#clock').textContent(), '2.04 s')
    }
    await page.locator('#labBackWalk').press('Enter')
    await page.locator('#engineeringOpen').press('Enter')
    await page.waitForSelector('#incidentTicket')
    await page.locator('[data-desk="fleet"]').press('Enter')
    assert.ok(await fitsDialog(), 'Fleet overflows the dialog')
    assert.equal(await page.locator('#fleetLab [data-track]').count(), 160)
    await page.keyboard.press('Escape')
    await page.locator('#experiment').press('Enter')
    await page.locator('#warehouseMode').press('Enter')
    if (mode === 'live') {
      for (const selector of ['#warehouseExample','.whEdit button']) {
        const targets=await page.locator(selector).evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().height))
        assert.ok(targets.length && targets.every(h=>h>=44), selector+' needs a 44px target')
      }
      if (width === 1440) {
        await page.locator('#fleetRecipe summary').press('Enter')
        await page.locator('#routeEpochs').selectOption('1')
        await page.locator('#warehouseTrain').press('Enter')
        await page.waitForSelector('main[data-factory] #warehouse')
        await page.waitForSelector('#warehouseScore', {timeout: 180000})
        assert.equal(await page.locator('#warehouseEpochs button').count(), 4)
      } else await page.locator('#warehouseExample').press('Enter')
    }
    await page.waitForSelector('#warehouseScore')
    assert.equal(await page.locator('#warehouseScrub').inputValue(), width === 1440 && mode === 'live' ? '368' : '363')
    assert.ok(await page.locator('dialog').isHidden())
    assert.ok(await page.locator('main[data-factory] #warehouse').isVisible())
    await page.locator('#warehousePairs button').first().press('Enter')
    await page.waitForSelector('#routeStage canvas')
    await capture('warehouse')
    const routeTime=page.locator('#warehouseScrub')
    await routeTime.press('Home')
    await routeTime.press('ArrowRight')
    assert.equal(await routeTime.inputValue(), '1')
    await page.locator('#scopeExpand').press('Enter')
    const wide = await page.locator('.whTimeline').boundingBox()
    assert.ok(wide.height>=188 && wide.width >= width * 0.85)
    assert.ok(await page.locator('#warehouseScore').isVisible())
    assert.ok(await page.locator('#routeVisual').isHidden())
    assert.ok(await page.locator('#scopePair').isVisible())
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#scopeExpand').getAttribute('aria-pressed'),'false')
    await page.waitForSelector('#scopeExpand:focus')
    await page.locator('#routeSignal').selectOption('joint')
    await page.locator('#scopeMotor').selectOption('10')
    assert.equal(await page.locator('.psSelect select').inputValue(),'10')
    assert.equal(await routeTime.inputValue(),'1')
    await page.locator('[data-pane=epochs]').press('Enter')
    await page.locator('#attemptHistory summary').press('Enter')
    await page.locator('#pathSearch').press('Enter')
    await page.waitForSelector('#searchZoom:popover-open')
    assert.equal(await page.locator('#zoomTrials button').count(),4)
    await page.keyboard.press('Escape')
    assert.equal(await routeTime.inputValue(),'1')
    await page.locator('#routeSignal').selectOption('yaw')
    for (const key of ['epochs', 'design', 'tests', 'mission']) {
      await page.locator('[data-pane='+key+']').press('Enter')
      assert.equal(await page.locator('#warehouse').getAttribute('data-view'), key)
      assert.ok(await page.locator('#warehouse').evaluate(el=>el.scrollWidth <= el.clientWidth + 1),'Overflow in '+key)
      assert.ok(await page.locator('#routeStage canvas').isVisible())
      assert.equal(await page.locator('#fleetLab').count(), 0)
    }
    await page.locator('[data-camera=follow]').press('Enter')
    await page.locator('[data-pane=sensors]').press('Enter')
    assert.ok(await page.locator('#warehouse').evaluate(el=>el.scrollWidth <= el.clientWidth + 1),'Route sensor evidence overflows')
    await page.locator('[data-pane=tests]').press('Enter')
    await page.locator('#engineeringOpen').press('Enter')
    await page.waitForSelector('#routeEvidence')
    await page.locator('#routeReference').press('Enter')
    assert.equal(await page.locator('#engineering [data-desk]').count(), 0)
    assert.ok(await page.locator('#engineering .eng-footer').isHidden())
    assert.equal(await page.locator('#fleetLab [data-track]').count(),160)
    await page.locator('#fleetPath').press('Enter')
    await page.waitForSelector('#pathVerdict')
    if (mode === 'live') {
      await page.locator('[data-pane="setup"]').press('Enter')
      await page.locator('[data-hazard="push"]').press('Enter')
      const pathMap=page.locator('#warehouseMap svg')
      await pathMap.press('Enter')
      // The marker appears once the placement has been applied.
      await page.waitForSelector('.whTrigger[visibility="visible"]', { state: 'attached' })
      await page.locator('#pathClear').press('Enter')
      await pathMap.press('Enter')
      assert.ok(await page.locator('#warehouseScore').isHidden())
      assert.equal(await page.locator('.whPlan circle').count(), 3)
    }
    await page.locator('#walkContext').press('Enter')
    await page.locator('#experiment').press('Enter')
    await page.locator('#fleetMode').press('Enter')
    assert.ok(await fitsDialog(), 'Fleet setup overflows the dialog')
    await capture('fleet-setup', true)
    // Exercise the full worker route once. Other viewport checks use
    // the recorded pairs and must reach exactly the same decision.
    const freshFleet = mode === 'live' && width === 1440
    await page.locator(freshFleet ? '#verifyFleet' : '#tryFleet').press('Enter')
    await page.waitForSelector('#fleetWithdraw, #fleetRetry', { timeout: 180000 })
    assert.equal(await page.locator('#fleetRetry').count(), 0)
    assert.match(await page.locator('.fc-heading small').innerText(),
      freshFleet ? /MuJoCo rerun verified/i : /Saved simulations/i)
    await capture('fleet-first', true)
    assert.match(await page.locator('.fc-current').textContent(),/Mission 03.*Slick floor/)
    assert.equal(await page.locator('.fc-cell').count(),4)
    await page.locator('[data-mission="3"]').press('ArrowUp')
    assert.equal(await page.locator('#fleetMission').inputValue(),'2')
    assert.match(await page.locator('#fleetAdvance').textContent(),/16 more missions/)
    await page.locator('#fleetAdvance').press('Enter')
    await page.waitForSelector('#fleetInvestigate, #fleetRetry', { timeout: 180000 })
    assert.equal(await page.locator('#fleetRetry').count(), 0)
    assert.match(await page.locator('#fleetLab h2').textContent(), /Keep the current controller/)
    assert.match(await page.locator('.fc-summary').textContent(), /22.4 cm/)
    assert.equal(await page.locator('[data-mission][data-new]').count(),16)
    await page.locator('[data-finish="loss"]').press('Enter')
    assert.match(await page.locator('#fleetSubset').innerText(), /Mission 08/)
    assert.ok(await fitsDialog(), 'Mission evidence overflows the dialog')
    await capture('fleet', true)
    for (const desk of ['design','policy','incident']) {
      await page.locator('[data-desk="' + desk + '"]').press('Enter')
      assert.ok(await fitsDialog(), desk + ' overflows the dialog')
      await capture(desk, true)
      if (desk === 'policy' && width === 1440) {
        if (await page.locator('#policyExamples').count())
          await page.locator('#policyExamples').press('Enter')
        // Exercise the real file picker and download boundary in both editions.
        // A rejected file must leave the working controller and its evidence intact.
        await page.locator('#policyBench details:has(#policyFile) summary').press('Enter')
        const identity = await page.locator('#policyIdentity').textContent()
        await page.locator('#policyFile').setInputFiles({
          name: 'private-company.onnx', mimeType: 'application/octet-stream', buffer: Buffer.alloc(1)
        })
        await page.getByText(/File rejected\. Current rule unchanged/).waitFor()
        assert.equal(await page.locator('#policyIdentity').textContent(), identity)
        assert.ok(await page.locator('#policyReport').isVisible())
        const disclosure = page.locator('.eng-footer summary')
        await disclosure.press('Enter')
        const [receipt] = await Promise.all([
          page.waitForEvent('download'),
          page.locator('#engDiagnostics').press('Enter')
        ])
        const log = readFileSync(await receipt.path(), 'utf8')
        assert.doesNotMatch(log, /private-company|File rejected|\.onnx|traceHash/)
        assert.ok(JSON.parse(log).spans.some((s) => s.name === 'policy.import' && s.status === 'error'))
        await disclosure.press('Enter')
      }
    }
    await page.locator('[data-desk="fleet"]').press('Enter')
    await page.locator('#fleetReplay').press('Enter')
    await page.waitForSelector('#partner:focus')
    await capture('mission')
    await page.locator('#openBlackBox').press('Enter')
    assert.ok(await page.locator('#incidentSave').isVisible())
    await page.keyboard.press('Escape')
    if (width === 1440) views.find((v) => v.width === width).rendererHeap = await resetSamples(page)
    await page.locator('#runToggle').press('Enter')
    if (mode === 'live') {
      await page.waitForSelector('#runPause:enabled')
      assert.equal(await page.locator('#runPause').textContent(), 'Play')
      await page.locator('header #changeView').press('Enter')
      assert.ok(await page.locator('#overhead svg').isVisible())
      await page.locator('header #changeView').press('Enter')
      await page.locator('#runAlign').press('Enter')
      await page.waitForFunction(() => document.querySelector('#runClock').textContent === '2.00 s')
      await page.locator('[data-run-kind=push]').press('Enter')
      await page.locator('#runFault [data-angle]').press('End')
      assert.equal(await page.locator('#runFault [data-angle]').inputValue(), '359')
      assert.ok(await page.locator('#runRandom').isVisible())
      await page.screenshot({ path: folder + '/run-dial-' + width + '.png' })
      await page.locator('[data-run-kind=delay]').press('Enter')
      await page.locator('#runFault [data-sensor]').selectOption('gravity')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.locator('[data-run-kind=platform]').press('Enter')
      await page.locator('#runY').press('ArrowLeft')
      await page.locator('#runZ').press('ArrowRight')
      assert.equal(await page.locator('#runY').inputValue(), '35')
      assert.equal(await page.locator('#runZ').inputValue(), '20')
      await page.screenshot({ path: folder + '/run-platform-' + width + '.png' })
      await page.locator('#runApply').press('Enter')
      await page.locator('#runReview:visible').click()
      await page.waitForSelector('#runSeek:visible')
      await page.locator('#runAt').press('Enter')
      assert.equal(await page.locator('#stage[data-fork]').count(), 0)
      await page.locator('#runFirst').press('Enter')
      assert.equal(await page.locator('#stage[data-fork]').count(), 1)
      await page.locator('#runSeek').press('ArrowRight')
      assert.equal(await page.locator('#runSeek').inputValue(), '102')
      assert.ok(await page.locator('#view canvas').isVisible())
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('#runLead, #runOutcome, #runDeck, #runDeck button, #runPair')]
          .every(el => el.scrollWidth <= el.clientWidth + 1)))
      await page.screenshot({ path: folder + '/run-pair-' + width + '.png' })
      await page.locator('#runToggle').press('Enter')
      assert.equal(await page.locator('#runDeck').count(), 0)
    } else {
      await page.waitForSelector('#liveNote')
      assert.equal(await page.locator('#runToggle').textContent(), 'Live setup')
      await page.keyboard.press('Escape')
    }
    if (width === 390) {
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type.startsWith('webgl') ? null : getContext.call(this, type, ...args)
        }
      })
      await page.reload()
      await page.waitForSelector('#overhead svg')
      assert.ok(await page.locator('#no3d').isVisible())
      // The lab ignores a press while the previous action is still settling.
      await page.waitForSelector('[data-case="slip"]:enabled')
      await page.locator('[data-case="slip"]').press('Enter')
      await page.locator('#test').press('Enter')
      await page.waitForSelector('#gap')
      assert.equal(await page.locator('#overhead circle').count(), 2)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  // Separate from reduced-motion checks. Exercise real touch dispatch and default playback.
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference'
  })
  phone.setDefaultTimeout(180000)
  const touchErrors = []
  phone.on('pageerror', (error) => touchErrors.push(error.message))
  await phone.goto(entry)
  if (mode === 'live')
    assert.ok((await servedBytes(phone, entry)).equals(readFileSync('dist/live.html')))
  await phone.waitForSelector('#play:enabled')
  await phone.waitForFunction(() => Number(document.querySelector('#scrub').value) > 0)
  // Reproduce scrolling down to reach the menu on a short device.
  await phone.setViewportSize({ width: 320, height: 568 })
  await phone.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  // Measure within the page, excluding Playwright dispatch and server setup.
  // A second frame is a presentation opportunity, not a GPU timestamp.
  if (mode === 'live') await phone.evaluate(() => {
    document.querySelector('[data-case="slip"]').addEventListener('click', () => {
      const start = performance.now()
      const timing = window.walkLatency = {}
      function observe() {
        const done = !!document.querySelector('#test:enabled')
        const pose = !!document.querySelector('.liveTrace polyline[points]')
        if (done || pose) {
          if (timing.submittedMs == null) {
            timing.submittedMs = performance.now() - start
            timing.streamed = !done
            requestAnimationFrame(() => { timing.nextFrameMs = performance.now() - start })
          }
          if (done) timing.verifiedMs = performance.now() - start
        }
        if (!done && performance.now() - start < 60000) requestAnimationFrame(observe)
      }
      requestAnimationFrame(observe)
    }, { capture: true, once: true })
  })
  await phone.tap('[data-case="slip"]')
  await phone.waitForSelector('#test')
  if (mode === 'live') {
    await phone.waitForFunction(() => window.walkLatency?.nextFrameMs && window.walkLatency.verifiedMs)
    const timing = await phone.evaluate(() => window.walkLatency)
    console.log('Touch to simulated motion (ms)', timing)
    writeFileSync(folder + '/walk-latency.json', JSON.stringify(timing, null, 2) + '\n')
  }
  assert.ok(await phone.locator('#evidence h2').evaluate((el) => el.getBoundingClientRect().top >= 0))
  assert.ok(
    await phone.locator('#test').evaluate((b) => {
      const rect = b.getBoundingClientRect()
      return (
        rect.height >= 44 &&
        rect.top >= 0 &&
        rect.bottom <= b.closest('aside').getBoundingClientRect().bottom
      )
    }),
    'The experiment action is clipped or too small on the phone'
  )
  await phone.tap('#test')
  await phone.waitForSelector('#gap')
  assert.ok(await phone.locator('.mobileChange').isVisible())
  await phone.screenshot({ path: folder + '/touch-320.png' })
  await phone.setViewportSize({ width: 390, height: 844 })
  assert.ok(await phone.locator('#watch').isVisible())
  assert.ok(await phone.locator('#watch').evaluate((el) => el.getBoundingClientRect().height >= 44))
  await phone.tap('#gap')
  assert.equal(await phone.locator('#clock').textContent(), '10.70 s')
  assert.equal(await phone.locator('#otherValue span').textContent(), 'Normal grip')
  await phone.tap('#print')
  await phone.tap('[data-frame="215"]')
  assert.equal(await phone.locator('#clock').textContent(), '4.30 s')
  await phone.tap('#map')
  await phone.tap('#driftLink')
  await phone.tap('#lagLoss')
  await phone.waitForSelector('#partner')
  assert.match(await phone.locator('#finish').textContent(), /20.014/)
  await phone.tap('#map')
  await phone.locator('#studyGrid > summary').tap()
  await phone.locator('.policy-grid [data-cell]').last().tap()
  assert.match(await phone.locator('#interval').textContent(), /95% completion interval/)
  assert.ok(await phone.locator('dialog').isVisible())
  await phone.tap('#replayCell')
  await phone.waitForSelector('#play:enabled')
  assert.ok(await phone.locator('dialog').isHidden())
  assert.deepEqual(touchErrors, [])
  await phone.close()
} finally {
  await browser.close()
}

const proof = { build, views, touch: true }
const stats = browserStats(proof, mode, browserBuild(mode))
console.log(mode, stats)
writeFileSync(receipt, JSON.stringify(proof, null, 2) + '\n')
// A completed suite with high latency is a measured HOLD, not missing data.
if (process.env.CHECK_SCRUB_BUDGET === '1')
  assert.ok(stats.worstP95Ms < 100, 'Scrub p95 exceeded the 100 ms target')
