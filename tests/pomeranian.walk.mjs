// Run against the standalone build with Pomeranian. The comparison
// is recorded, with the very same control, prefix and effective-fork gates.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export default async function replay(api) {
  const { page, check, answer, seen, assert } = api
  const root = process.env.POMERANIAN_DIR || '../pomeranian/skills/pomeranian'
  const { default: firstView } = await import(
    pathToFileURL(resolve(root, 'scripts/fragments/first-view.mjs'))
  )
  await page.waitForSelector('#play:enabled')
  await firstView(api, {
    screen: 'Walking',
    jobs: {
      'Disturb or reset': ['css=nav button'],
      'Run an experiment': ['css=#experiment'],
      'Decide on the update': ['css=#releasePreview', 'css=#mobileFleet'],
      'Open lab tools': ['css=#tools'],
      'Read motion': ['css=.track button', 'css=#scrub', 'css=#signal', 'css=#changeView'],
      'Inspect and save evidence': [
        'css=#about',
        'css=#map', 'css=#engineeringOpen'
      ]
    }
  })
  await answer('[data-case="slip"]')
  await page.locator('[data-case="slip"]').press('Enter')
  await page.waitForSelector('#test:focus')
  await check('first fall', { presses: 1 })
  await seen('#test')
  await seen('#testWalkRule')
  assert(
    'The first fall offers the speed rule before the grip comparison',
    /Can it finish\?/.test(await page.locator('#testWalkRule').innerText())
  )
  assert(
    'The test names the intervention',
    /normal grip/i.test(await page.locator('#test').innerText())
  )
  await page.keyboard.press('Enter')
  await page.waitForSelector('#gap:focus')
  await check('two walks', { presses: 2, seconds: 60 })
  assert(
    'The shared start and one changed condition are visible without opening tools',
    await page.locator('#intro > p:visible, .result .mobileChange:visible').count() === 1 &&
      /Same start.*[Oo]nly (the )?grip/.test(
        await page.locator('#intro > p:visible, .result .mobileChange:visible').innerText()
      )
  )
  assert(
    'The first reaction is available before opening Lab tools',
    (await page.locator('.responseOrder:visible').count()) === 1 &&
      (await page.locator('.responseOrder button[data-tick]').count()) === 4 &&
      /Motion changed 20 ms before the motor target/.test(await page.locator('.responseOrder').innerText())
  )
  await answer('#gap')
  await seen('#divergence')
  assert(
    'Both jump targets fit inside the evidence panel',
    await page.locator('.moments').evaluate((group) => {
      const panel = group.closest('aside').getBoundingClientRect()
      const buttons = [...group.querySelectorAll('button')]
      return (
        buttons.length === 2 &&
        buttons.every((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.width >= 44 &&
            r.height >= 44 &&
            r.left >= panel.left &&
            r.right <= panel.right &&
            r.top >= panel.top &&
            r.bottom <= panel.bottom
          )
        })
      )
    })
  )
  assert('One original and one alternative', (await page.locator('#rail .series').count()) === 2)
  assert(
    'Evidence updates are announced',
    (await page.locator('#evidence').getAttribute('aria-live')) === 'polite'
  )
  assert(
    'The second walk has a name',
    (await page.locator('#alternativeName').innerText()) === 'Normal grip'
  )
  await page.keyboard.press('Tab')
  assert(
    'First divergence follows the gap',
    (await page.locator('#divergence:focus').count()) === 1
  )
  await page.keyboard.press('Enter')
  await check('first physical difference')
  assert('First divergence seeks to 2.02 s', (await page.locator('#scrub').inputValue()) === '101')
  await page.locator('#gap').press('Enter')
  await check('largest tilt gap')
  assert('The gap is at 10.70 s', (await page.locator('#scrub').inputValue()) === '535')
  assert('The first comparison needs no settings', await page.locator('#strength').isHidden())
  await page.locator('#testWalkRule').press('Enter')
  await page.locator('#trySlickRule').press('Enter')
  await page.waitForSelector('#policyVerdict')
  assert('The selected success keeps the original slick floor and acknowledges selection',
    /avoided the fall and finished/.test(await page.locator('#policyVerdict').innerText()) &&
    /selected this setting/.test(await page.locator('.policyReason').innerText()))
  if (await page.locator('#ruleCinemaTime').count()) {
    await page.locator('#ruleCinemaFall').press('Enter')
    assert('Original fall synchronizes with the new walk', await page.locator('#ruleCinemaTime').inputValue() === '215')
    await check('original fall and low tilt rule')
    await page.locator('#ruleCinemaEnd').press('Enter')
    assert('Both walks reach 12 seconds', await page.locator('#ruleCinemaTime').inputValue() === '600')
  }
  await page.locator('#ruleMissions').press('Enter')
  await page.locator('#testRuleFleet').press('Enter')
  await page.waitForSelector('#ruleSelect')
  assert('The very same rule loses nine development missions',
    /Low tilt gain finished 33.*9 lost/s.test(await page.locator('#ruleScore').innerText()))
  await check('personal finish but development hold')
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog', { state: 'hidden' })
  await page.locator('#trainRoute').press('Enter')
  if (await page.locator('#warehouseExample').isVisible()) {
    await page.locator('#warehouseExample').press('Enter')
  }
  await check('three route tests')
  assert('The recommendation names its limits',
    /Promising on 3 pairs/.test(await page.locator('#pathVerdict').innerText()))
  await page.locator('[data-pane="epochs"]').press('Enter')
  await page.locator('#attemptHistory summary').press('Enter')
  await page.locator('#warehouseEpochs button').first().press('Enter')
  await page.locator('[data-pane="sensors"]').press('Enter')
  await check('sensors in the selected training attempt')
  await page.locator('[data-pane="tests"]').press('Enter')
  await page.locator('#pathRelease').press('Enter')
    await page.waitForSelector('#routeEvidence')
    await page.locator('#routeReference').press('Enter')
  await page.waitForSelector('#fleetPath')
  assert('Route tests never replace the published missions',
    await page.locator('#fleetLab [data-track]').count() === 160)
  await page.locator('#fleetPath').press('Enter')
  assert('The route still has the six original attempts',
    await page.locator('#warehousePairs button').count() === 6)
  await page.locator('#walkContext').press('Enter')
  await page.waitForSelector('dialog', { state: 'hidden' })
  await page.locator('#reviewFleet').press('Enter')
  await page.waitForSelector('#fleetDecision')
  await check('fleet verdict')
  assert('The result names the lost walks behind the decision',
    /Keep the current controller/.test(await page.locator('#fleetLab h2').innerText()) &&
    /missed 7/.test(await page.locator('.fc-summary').innerText()))
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog', { state: 'hidden' })
  assert('The fleet visit preserves the original replay', (await page.locator('#scrub').inputValue()) === '535')
  await page.locator('#tools').press('Enter')
  await seen('#controlLoop')
  assert('Lab tools preserve the result', (await page.locator('#scrub').inputValue()) === '535')
  await page.locator('#signals').press('Enter')
  await page.waitForSelector('#inspectTick:focus')
  await check('three signals')
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog', { state: 'hidden' })
  await page.locator('#labBackWalk').press('Enter')
  await page.click('#reset')
  await page.waitForSelector('#play:enabled')
  await check('reset')
  await page.click('[data-case="slip"]')
  await page.waitForSelector('#test')
  // Count renders as well as series, since two successive results could
  // overwrite one another and still leave just two curves in the last one.
  await page.evaluate(() => {
    window.comparisons = 0
    new MutationObserver((records) => {
      for (const r of records)
        for (const node of r.addedNodes)
          if (node.id === 'gap' || node.querySelector?.('#gap')) window.comparisons++
    }).observe(document.querySelector('#evidence'), { subtree: true, childList: true })
  })
  await page.locator('#test').dblclick()
  await page.waitForSelector('#gap')
  await check('repeated press')
  assert(
    'Two quick presses produce one comparison',
    await page.evaluate(() => window.comparisons === 1)
  )

  await page.locator('#map').press('Enter')
  await check('compare policies')
  await page.locator('#otherTimings > summary').press('Enter')
  await page.locator('#followupFall').press('Enter')
  await page.waitForSelector('#partner')
  await check('follow-up fall')
  assert(
    'The tilt plot opens on the fall',
    (await page.locator('#clock').textContent()) === '5.14 s' &&
      (await page.locator('#signal').inputValue()) === 'tilt'
  )
  await page.locator('#zeroRequest').press('Enter')
  await check('speed request')
  assert('The marked request is zero', (await page.locator('#lean').textContent()) === '0.0 cm/s')
  await page.locator('#partner').press('Enter')
  await page.waitForSelector('#play:enabled')
  await check('same instant with Current')
  assert(
    'Current requests 20 cm/s at the same sample',
    (await page.locator('#lean').textContent()) === '20.0 cm/s' &&
      (await page.locator('#clock').textContent()) === '4.98 s'
  )
  await page.locator('#experiment').press('Enter')
  await check('choose a disturbance')
  await page.locator('[data-example="push-sticky"]').press('Enter')
  await page.waitForSelector('#test:focus')
  await page.locator('#test').press('Enter')
  await page.waitForSelector('#gap:focus')
  await check('two pushes with and without adhesion')
  await page.locator('#explore').press('Enter')
  await check('read the two curves')
  await page.locator('#exploreOutcome').press('Enter')
  assert('Inspect the missed goal at the finish', (await page.locator('#clock').textContent()) === '12.00 s' &&
    (await page.locator('#signal').inputValue()) === 'side')
  await page.locator('#experiment').press('Enter')
  await page.locator('#openSweep').press('Enter')
  await page.locator('[data-variable="delay"]').press('Enter')
  await page.locator('#sweepRun').press('Enter')
  await page.waitForSelector('#viewMotors')
  await page.locator('#viewMotors').press('Enter')
  await check('four delays at one motor step')
  assert(
    'The target changes before the measured angles',
    /left knee · −41.6°.*14 actual angles/.test(await page.locator('#motorFinding').textContent())
  )
  await page.locator('.motorSheet .strongest').press('Enter')
  await page.waitForSelector('#feedbackTick:focus')
  await check('paired motor readings')
  assert(
    'Both targets can be read together',
    (await page.locator('#feedbackApplied').textContent()) === '-3.6°' &&
      (await page.locator('#feedbackApplied ~ .otherWalk').textContent()) === 'Current input 37.9°'
  )
  await page.locator('#feedbackReturn').press('Enter')
  await page.waitForSelector('.motorSheet .strongest:focus')
  await page.keyboard.press('Escape')
  await page.locator('#engineeringOpen').press('Enter')
  await page.locator('[data-desk=fleet]').press('Enter')
  await check('shadow missions')
  assert('The rollout denominator and all missions appear before rehearsal',
    /41 of 80/.test(await page.locator('.fc-scores').innerText()) &&
      await page.locator('[data-mission]').count() === 80)
  await page.keyboard.press('Escape')
  await page.locator('#experiment').press('Enter')
  await page.locator('#fleetMode').press('Enter')
  await check('choose a fleet test')
  await page.locator('#tryFleet').press('Enter')
  await page.waitForSelector('#fleetWithdraw')
  await check('four assigned missions')
  assert('The first gain and the cumulative next step are explicit',
    /Slick floor.*Gain/.test(await page.locator('.fc-current').innerText()) &&
    /16 more missions/.test(await page.locator('#fleetAdvance').innerText()))
  await page.locator('#fleetAdvance').press('Enter')
  await check('automatic rollback')
  assert('One lost mission stops the rollout after 16 additional missions',
    await page.locator('.fc-cell[data-new]').count() === 16 &&
    /Keep the current controller/.test(await page.locator('#fleetLab h2').textContent()))
  await page.locator('#fleetInvestigate').press('Enter')
  await page.waitForSelector('#partner:focus')
  await page.locator('#openBlackBox').press('Enter')
  await check('black box')
  await seen('#incidentSave')
  await page.locator('#incidentPolicy').press('Enter')
  assert('The same disturbance family opens in a separate development test',
    (await page.locator('[data-policy-case=combined]').getAttribute('aria-pressed')) === 'true')
  await page.locator('#policyDesign').press('Enter')
  await check('design trade-offs')
  await page.locator('[data-desk=policy]').press('Enter')
  await check('policy development')
  await page.locator('#policyCautious').press('Enter')
  await page.locator('#testRuleFleet').press('Enter')
  await page.waitForSelector('#ruleSelect')
  await check('decision on Early slowdown')
  assert('The rule keeps its identity and five lost finishes explain the decision',
    /Keep Current.*Early slowdown finished 46.*5 lost/s.test(await page.locator('#ruleScore').innerText()) &&
    await page.locator('#ruleSelect option').count() === 80)
  await page.locator('#ruleNext').press('Enter')
  assert('The next regression selects the matching mission',
    await page.locator('#ruleSelect').inputValue() === '36')
  await page.locator('#ruleReference').press('Enter')
  await check('separate learned Update')
  assert('Opening the reference restores the published results',
    /41 of 80.*47 of 80/s.test(await page.locator('.fc-scores').innerText()))
}
