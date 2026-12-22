// Private, repeatable screen comparison. The same script drives a saved
// pre-change build. Report measurements even when a layout check fails.
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'

const before = process.argv.includes('--before')
const live = process.env.LAB_URL
const base = '.artifacts/ux-review/' + (before ? 'before' : 'after')
// Keep independently reviewed frames available for side-by-side checks.
const dest = (process.env.UX_REVIEW_DIR || base) + (live ? '/live' : '/offline')
mkdirSync(dest, { recursive: true })
const url = live || pathToFileURL((before ? base + '/' : '') + 'dist/index.html').href
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
  args: ['--enable-unsafe-swiftshader']
})
const problems = []
try {
  // The last case approximates a 1366 x 768 display at 200% via CSS
  // viewport and pixel ratio. Actual desktop zoom still needs a manual pass.
  for (const [width, height, scale = 1] of [
    [1853, 1039],
    [1366, 768],
    [1440, 900],
    [390, 844],
    [844, 390],
    [683, 384, 2]
  ]) {
    const touch = width === 390 || width === 844
    const key = width + 'x' + height
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale,
      hasTouch: touch,
      reducedMotion: 'reduce',
      offline: !live
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const report = {
      url,
      browser: browser.version(),
      width,
      height,
      scale,
      touch,
      reducedMotion: true,
      errors,
      shots: {}
    }
    const at = (selector) => page.locator(selector).first()
    const press = async (selector) => {
      // A hidden element can receive a programmatic click in DOM emulation.
      // Require a visible keyboard target before sending any keystrokes.
      await at(selector).waitFor({ state: 'visible' })
      await at(selector).press('Enter')
    }
    const hit = (selector) => (touch ? at(selector).tap() : at(selector).click())
    page.setDefaultTimeout(30000)
    async function shot(name) {
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      })
      await page.screenshot({ path: dest + '/' + key + '-' + name + '.png' })
      const data = await page.evaluate(() => {
        const rect = (el) => el?.getBoundingClientRect().toJSON()
        const bounds = (selector) => rect(document.querySelector(selector))
        const surface = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body
        const scrolling = (el) => {
          const parents = []
          for (let p = el.parentElement; p; p = p.parentElement) {
            const style = getComputedStyle(p)
            if (p.scrollHeight > p.clientHeight + 1 && /scroll|auto|hidden/.test(style.overflowY))
              parents.push([p.id || p.tagName, style.overflowY, p.clientHeight, p.scrollHeight])
          }
          return parents
        }
        const controls = [
          ...surface.querySelectorAll('a,button,select,summary,input,[tabindex="0"]')
        ]
          .filter((el) => el.getClientRects().length)
          .map((el) => ({
            id: el.id,
            name: el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.innerText,
            disabled: el.disabled,
            selected: el.getAttribute('aria-pressed'),
            box: rect(el),
            scrollParents: scrolling(el),
            focusVisible: el.matches(':focus-visible')
          }))
        return {
          controls,
          selectedText: getSelection().toString(),
          camera: bounds('#routeStage canvas'),
          graph: bounds('#warehouseSteering'),
          focus: document.activeElement.id,
          scrollY,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          layout: Object.fromEntries(
            [
              '#warehouseScore',
              '#routeFleet',
              '#routeReference',
              '#routeOverview',
              '#routeDecisive',
              '#routeGraph',
              '#warehouseStatus',
              '#warehouseTrain',
              '#routeVisual',
              '#warehousePlayback',
              '.whTimeline',
              '.whPlot',
              '.whLegend',
              '#warehouseScrub',
              '#feedbackFollow',
              '#feedbackJoint',
              '#feedback .chart',
              '#motorBank',
              '#trainingBoard',
              '#warehouseStop',
              '#loopProbe',
              '#labDesk',
              '#gait svg',
              '#instruments',
              '#stage',
              '#console',
              '#rail',
              '#test'
            ].map((s) => [s, bounds(s)])
          ),
          columns:
            document.querySelector('.whGrid') &&
            getComputedStyle(document.querySelector('.whGrid')).gridTemplateColumns,
          time:
            document.querySelector('#warehouseTime')?.innerText ||
            document.querySelector('#clock').innerText
        }
      })
      report.shots[name] = data
      if (data.overflow > 1) errors.push(name + ' horizontal overflow ' + data.overflow)
      const boxes = data.layout
      if (!before && name === 'factory') {
        const actions = ['#routeReference', '#routeDecisive', '#routeOverview']
        if (live) actions.push('#routeFleet')
        if (actions.some((id) => boxes[id].height < 44))
          errors.push('Fleet or published walks target too short')
        if (width < 1100 || height <= 560) {
          const graph = boxes['#routeGraph']
          if (graph.height < 44 || graph.bottom > height || graph.top < 0)
            errors.push('Graph shortcut out of reach')
          if (Math.abs(graph.top - boxes['#routeDecisive'].top) > 1)
            errors.push('Graph separated from Inspect')
        }
      }
      if (name === 'graph' || name === 'factory') {
        if (boxes['.whTimeline'].width < width * 0.85) errors.push(name + ' narrow chart')
        if (
          height >= 768 &&
          width >= 1100 &&
          (boxes['#warehouseScore'].top < 0 || boxes['.whTimeline'].bottom > height + 1)
        )
          errors.push(name + ' score or graph clipped')
      }
      if (name === 'encoder' && width >= 1100 && boxes['#feedbackFollow'].bottom > height)
        errors.push('Follow below fold')
    }
    try {
      await page.goto(url)
      await page.waitForSelector('#play:enabled', { timeout: 90000 })
      await shot('walk')
      if (!before) {
        const shortcut = at('#factoryShortcut')
        const box = await shortcut.boundingBox()
        assert.ok(box && box.height >= 44 && box.y >= 0 && box.y + box.height <= height)
        await press('#factoryShortcut')
        if (live) {
          await page.waitForSelector('dialog[open] #warehouseTrain')
          await page.keyboard.press('Escape')
          await page.waitForSelector('#factoryShortcut:focus')
        } else {
          await page.waitForSelector('#warehouseResult:focus')
          assert.match(await at('#pathVerdict').innerText(), /Promising on 3 pairs/)
          await press('#walkContext')
        }
        assert.equal(await at('#clock').textContent(), '0.00 s')
        await press('#tools')
        await at('#gaitTick').press('Home')
        await at('#gaitTick').press('ArrowRight')
        assert.equal(await at('#clock').textContent(), '0.02 s')
        await at('#gaitTick').evaluate((el) => {
          el.value = '236'
          el.dispatchEvent(new Event('input', { bubbles: true }))
        })
        assert.equal(await at('#clock').textContent(), '4.72 s')
        await shot('steady-inspect')
        await press('#gaitPlay')
        await page.waitForFunction(() => document.querySelector('#gaitTick').value !== '236')
        await press('#gaitPlay')
        assert.equal(await at('#play').getAttribute('aria-label'), 'Play')
        await press('#labBackWalk')
      }
      await press('[data-case=slip]')
      await page.waitForSelector('#test:enabled')
      await press('#test')
      await page.waitForSelector('#divergence')
      await press('#divergence')
      assert.equal(await at('#clock').textContent(), '2.02 s')
      await shot('split')
      await press('#reset')
      await page.waitForSelector('#play:enabled')
      await press('[data-case=push]')
      await page.waitForSelector('#test:enabled')
      await press('#tools')
      await shot('adjust')
      if (!before) {
        await press('#labMotors')
        await shot('motors')
        assert.ok(await at('#feedbackTracePlay').isVisible())
        const motorPlot = report.shots.motors.layout['#feedback .chart']
        assert.ok(motorPlot.height >= (width >= 960 ? 310 : 225))
        const traces = page.locator('[data-motor-trace]')
        assert.equal(await traces.count(), 14)
        if (width >= 1100) {
          assert.ok(motorPlot.bottom <= height)
          assert.ok(report.shots.motors.layout['#motorBank'].bottom <= height)
        }
        await press('[data-motor-trace="right_knee"]')
        const motorTime = await at('#feedbackTick').inputValue()
        await press('#feedbackView')
        assert.equal(await at('#feedbackJoint').inputValue(), 'right_knee')
        assert.equal(await at('#feedbackTick').inputValue(), motorTime)
        await page.keyboard.press('Escape')
        await page.waitForSelector('#labMotors:focus')
        await press('[data-lab=inspect]')
        await shot('ankles')
        const boxes = report.shots.ankles.layout
        const ankle = boxes['#gait svg']
        assert.ok(ankle.width >= boxes['#instruments'].width - 2 && ankle.height >= 170)
        assert.ok(ankle.bottom <= boxes['#console'].top)
        assert.ok(boxes['#rail'].height >= 138)
        if (width > 850) {
          assert.ok(ankle.left >= boxes['#stage'].right)
          assert.ok(ankle.top >= boxes['#stage'].top && ankle.bottom <= boxes['#stage'].bottom)
          assert.ok(ankle.top >= 0 && ankle.bottom <= height)
        }
        await at('#gaitSignal').selectOption('right_ankle')
        await press('#gaitZoom')
        await at('#gaitTick').press('ArrowLeft')
        assert.equal(await at('#gaitTick').inputValue(), await at('#scrub').inputValue())
        await shot('joint-inline')
        await at('#gaitSignal').selectOption('')
        assert.equal(
          await at('#gait polyline').evaluate((el) => getComputedStyle(el).vectorEffect),
          'non-scaling-stroke'
        )
      }
      await press('.pulses [data-tick="400"]')
      await press('#controlLoop')
      await hit('.probeKey')
      await shot('encoder')
      if (!touch) {
        await at('.probeKey').dblclick()
        await shot('repeat')
      }
      if (!before) {
        for (const button of await page.locator('.probeKey').all()) {
          await button.press('Enter')
          assert.equal(await button.getAttribute('aria-pressed'), 'true')
          assert.ok(
            (await at('#probeTitle').innerText()).includes((await button.innerText()).trim())
          )
        }
        await press('#feedbackFollow')
        assert.equal(await at('#feedbackTime').textContent(), '8.02 s')
      }
      await page.keyboard.press('Escape')
      await press(before ? '#tools' : '#labBackWalk')
      await press('#experiment')
      await press('#warehouseMode')
      if (live) {
        await shot('setup')
        if (!before) {
          await press('#fleetRecipe summary')
          await at('#routeSpeed').press('ArrowRight')
          const draft = await at('#routeSpeed').inputValue()
          await press('#routeReference')
          await page.waitForSelector('#fleetPath:focus')
          await page.keyboard.press('Escape')
          await page.waitForSelector('#routeReference:focus')
          assert.equal(await at('#routeSpeed').inputValue(), draft)
          await press('#routeDefaults')
          await at('#fleetSize').selectOption('20')
          assert.match(await at('#routeSizeHelp').innerText(), /80 simulations/)
          await press('[data-hazard=push]')
          assert.ok(await at('#warehouseTrain').isDisabled())
          assert.match(await at('#warehouseStatus').innerText(), /Side push.*Use timing/)
          await at('#warehouseTrain').scrollIntoViewIfNeeded()
          await shot('trigger')
          await press('#pathTimed')
          assert.ok(await at('#warehouseTrain').isEnabled())
          await press('#pathClear')
        }
        await press('#warehouseExample')
      }
      await page.waitForSelector('#warehouseScore')
      await shot('factory')
      if (!before && !live) {
        assert.ok(await at('#routeFleet').isHidden())
        assert.equal(await page.locator('#routeAll').count(), 0)
        await press('#routeDecisive')
        await page.waitForSelector('#warehouseScrub:focus')
        assert.equal(await page.locator('#fleetLab').count(), 0)
        assert.equal(await page.locator('#warehousePairs button').count(), 6)
      }
      if (!before) assert.equal(await at('#warehouseScrub').inputValue(), '363')
      const opener = !before && (width < 1100 || height <= 560) ? '#routeGraph' : '#scopeExpand'
      await hit(opener)
      if (!before) {
        await page.waitForSelector('#scopeExpand:focus')
        assert.equal(await at('#warehouseScrub').inputValue(), '363')
      }
      await shot('graph')
      await at('#routeSignal').selectOption('tilt')
      await at('#warehouseScrub').scrollIntoViewIfNeeded()
      const r = await at('#warehouseScrub').boundingBox()
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2
      if (touch) await page.touchscreen.tap(x, y)
      else {
        await page.mouse.click(x, y)
        await page.mouse.down()
        await page.mouse.move(r.x - 6, y, { steps: 5 })
        await page.mouse.up()
        assert.equal(await at('#warehouseScrub').inputValue(), '0')
        await page.mouse.click(x, y)
      }
      assert.ok(Math.abs(Number(await at('#warehouseScrub').inputValue()) - 300) <= 2)
      await page.keyboard.press('Escape')
      if (!before) {
        await page.waitForSelector(opener + ':focus')
        const tick = await at('#warehouseScrub').inputValue()
        await hit('#routeOverview')
        await page.waitForSelector('#rfBack:focus')
        // Match the actual decision string as well as the rendered capitalization.
        assert.equal(await at('#rfTitle').textContent(), await at('#warehouseResult').textContent())
        assert.equal(await at('#rfTitle').innerText(), await at('#warehouseResult').innerText())
        assert.equal(await page.locator('.rf-plot').count(), 2)
        assert.equal(await page.locator('#fleetLab').count(), 0)
        await hit('.rf-strip button:last-child')
        assert.equal(await page.locator('.rf-plot [data-active]').count(), 2)
        await shot('route-fleet')
        assert.ok(await at('#routeFleetDialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
        await page.keyboard.press('Escape')
        await page.waitForSelector('#routeOverview:focus')
        assert.equal(await at('#warehouseScrub').inputValue(), tick)
        await hit('#routeReference')
        await page.waitForSelector('#fleetPath')
        await press('#fleetInvestigate')
        assert.equal(await at('#fleetMission').inputValue(), '22')
        await press('#fleetPath')
        await page.waitForSelector('#routeReference:focus')
        assert.equal(await at('#warehouseScrub').inputValue(), tick)
        assert.equal(await at('#routeSignal').inputValue(), 'tilt')
      }
      await shot('return')
      if (!before && (width === 1366 || width === 390)) {
        await press('#learningLink')
        await press('#trainingExplain')
        await page.waitForSelector('#trainingReport:popover-open')
        assert.equal(await page.locator('#routeLearning tbody tr').count(), 3)
        assert.ok(await at('#trainingReport').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
        await shot('training-guide')
        assert.ok(await at('#trainingReport .whReportColumns p').isVisible())
        await press('#trainingReport button')
        await page.locator('[data-winner]').first().press('Enter')
        assert.ok(await at('#pathSearch').isHidden())
        if (width === 390) {
          await page.waitForSelector('#warehousePlay:focus')
          for (const selector of ['#routeVisual', '#warehousePlay']) {
            const box = await at(selector).boundingBox()
            assert.ok(box.y + box.height > 0 && box.y < page.viewportSize().height)
          }
        }
        await press('[data-pane=tests]')
      }
      if (live && !before) {
        await press('[data-pane=setup]')
        if (!(await at('#routeEpochs').isVisible())) await press('#fleetRecipe summary')
        await at('#routeEpochs').selectOption('5')
        await at('#fleetSize').selectOption('3')
        // Observe layout on every completed simulation, including the first
        // transition to replay and the last transition to repeat checks.
        await page.evaluate(() => {
          const root = document.querySelector('#warehouse')
          window.trainingFrames = []
          const observer = new MutationObserver(() => {
            if (!root.hasAttribute('data-running')) return observer.disconnect()
            const bounds = (selector) => root.querySelector(selector).getBoundingClientRect()
            const map = bounds('#warehouseMap svg')
            window.trainingFrames.push({
              done: root.querySelector('#warehouseProgress').value,
              mapY: map.top,
              mapHeight: map.height,
              stopY: bounds('#warehouseStop').top,
              scroll: window.scrollY,
              overflow: document.documentElement.scrollHeight - innerHeight
            })
          })
          observer.observe(root.querySelector('#warehouseProgress'), { attributes: true })
        })
        await press('#warehouseTrain')
        await page.waitForSelector('#warehouse[data-running]')
        await shot('training')
        await page.waitForSelector('#warehouse:not([data-running]) #warehouseResult:focus', {
          timeout: 120000
        })
        const frames = (report.training = await page.evaluate(() => window.trainingFrames))
        assert.ok(frames.some((frame) => frame.done > 20))
        for (const frame of frames) {
          assert.equal(frame.scroll, 0)
          assert.ok(Math.abs(frame.stopY - frames[0].stopY) < 1)
          assert.ok(Math.abs(frame.mapY - frames[0].mapY) < 1)
          assert.ok(Math.abs(frame.mapHeight - frames[0].mapHeight) < 1)
          assert.ok(frame.overflow <= 1)
        }
      }
    } catch (e) {
      errors.push(e.message)
      await page.screenshot({ path: dest + '/' + key + '-failure.png' }).catch(() => {})
    } finally {
      writeFileSync(dest + '/' + key + '.json', JSON.stringify(report, null, 2) + '\n')
      problems.push(...errors.map((message) => key + ' ' + message))
      await page.close()
    }
  }
} finally {
  await browser.close()
}
console.log('Screens and control geometry saved in', dest)
if (!before) assert.deepEqual(problems, [])
else console.log(problems)
