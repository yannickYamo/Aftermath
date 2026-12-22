import { AT, END, HZ } from './contract.js'
import { LONG } from './horizon.js'
import { names, seconds } from './evidence.js'
import { onsetRange } from './levels.js'
import { runSweep, sweepPlan, sweepCSV, commonOrder } from './sweep.js'
import { sweepPlot } from './sweep-plot.js'
import { motorView } from './motor-view.js'

const questions = {
  delay: [
    'Can Microduck walk on stale sensor data?',
    'Delay gyro, gravity and joint readings together. The motor queue stays at 20 ms.',
    'Current readings'
  ],
  push: [
    'Does a harder push always cause a fall?',
    'Apply a sideways force to the trunk for 100 ms. Watch for drift even if the robot stays upright.',
    'No push'
  ],
  slip: [
    'How much grip does this step need?',
    'Reduce friction on the floor and feet together. Lower numbers mean less grip.',
    'Normal grip'
  ]
}

// Keep one completed set in memory so the visitor can return to another
// exact pair after inspecting a walk. Never substitute a fresh example.
export function workbench(dialog, { recorded, verifiedPair, inspect, download, editController }) {
  let last
  return (initial, duration, at = AT, resume = false) => {
    const article = dialog.querySelector('article')
    article.innerHTML = `<section id="workbench">
      <small>Experiment · ${recorded ? 'Recorded trials' : 'Live MuJoCo'}</small>
      <h2>Change one variable</h2>
      <div id="sweepSetup">
        <div class="variables" role="group" aria-label="Variable">
          ${Object.keys(questions)
            .map((s) => `<button data-variable="${s}">${names[s]}</button>`)
            .join('')}
        </div>
        <h3 id="sweepQuestion"></h3><p id="sweepMethod"></p>
        <div class="sweep-inputs">
          <label>Disturbance begins <output id="sweepOnset"></output>
          <input id="sweepTick" aria-label="Disturbance start" type="range"
            min="${onsetRange.min}" max="${onsetRange.max}" step="1" value="${recorded ? AT : at}" ${recorded ? 'disabled' : ''}></label>
          <label>Walk length<select id="sweepLength">
            <option value="${END}">6 seconds</option><option value="${LONG}">12 seconds</option>
          </select></label>
        </div>
        ${recorded ? '<p class="fine">Saved walks use a fixed 2.00 s onset. Live simulation lets you change the timing.</p>' : ''}
        <div id="sweepPlan"></div>
        <p>Each setting starts from reset with the same VelStand controller. We check an unchanged repeat, then remove only the disturbance and check the first difference.</p>
        <div class="sweepActions"><button id="sweepRun"></button>
          <button id="sweepPrevious" ${last ? '' : 'hidden'}>Previous results ↗</button></div>
        <button id="editRule">Or change the controller’s speed rule ↗</button>
      </div>
      <div role="status" id="sweepStatus"></div>
      <section id="sweepResults" hidden></section>
    </section>`
    const root = article.querySelector('#workbench')
    const get = (s) => root.querySelector(s)
    const setup = get('#sweepSetup'),
      results = get('#sweepResults')
    const slider = get('#sweepTick'),
      length = get('#sweepLength')
    const run = get('#sweepRun'),
      status = get('#sweepStatus')
    const active = () => dialog.open && article.contains(root)
    let variable = Object.hasOwn(questions, initial) ? initial : 'delay'
    length.value = String(duration)
    function plan() {
      return sweepPlan(variable, Number(slider.value), Number(length.value), recorded)
    }
    function update() {
      const [title, method, reference] = questions[variable]
      for (const btn of root.querySelectorAll('[data-variable]'))
        btn.setAttribute('aria-pressed', btn.dataset.variable === variable)
      get('#sweepQuestion').textContent = title
      get('#sweepMethod').textContent = variable === 'push' && Number(length.value) === LONG
        ? 'Two 100 ms pushes at ' + seconds(Number(slider.value)) + ' and ' + seconds(Number(slider.value) + END) + '. The replay removes both.'
        : method
      get('#sweepOnset').textContent = seconds(Number(slider.value))
      slider.setAttribute('aria-valuetext', get('#sweepOnset').textContent)
      get('#sweepPlan').innerHTML =
        '<span>' +
        reference +
        '</span>' +
        plan()
          .map((l) => '<span>' + l.text + '</span>')
          .join('')
      run.textContent = recorded ? 'Compare 4 recordings →' : 'Run 4 comparisons →'
      status.textContent = ''
    }
    function showResults() {
      get('h2').textContent = 'Experiment results'
      setup.hidden = true
      results.hidden = false
      status.textContent = ''
      const { rows, pairs } = last
      const { scenario, onsetS, durationS, secondPushS } = rows[0]
      const second = secondPushS == null ? '' : ' and ' + secondPushS.toFixed(2) + ' s'
      const count = rows.filter((r) => r.completed).length
      const order = commonOrder(rows)
      const falls = rows.filter((r) => r.fallS !== null).length
      const missed = rows.length - count - falls
      results.innerHTML = `<h3 tabindex="-1">${names[scenario]} at ${onsetS.toFixed(2)} s${second} · ${durationS} s walks</h3>
        <p><b>${count} of 4 finished on course.</b> ${falls} fell. ${missed} stayed upright but missed the goal.</p>
        <div id="sweepViews" role="group" aria-label="Compare settings">
          <button id="viewFinish">Finish position</button>
          <button id="viewMotors">Motor response</button>
        </div>
        <div id="sweepPlot"></div>
        <div id="motorPlot" hidden></div>
        ${order ? '<p class="orderFinding"><strong>What changed first?</strong> ' + order + '</p>' : ''}
        <p class="fine">Four unchanged repeats matched. This tests one start time. It cannot establish a safe limit.</p>
        <div class="sweepActions"><button id="sweepEdit">Change settings</button>
          <button id="sweepCSV">Save results CSV ↓</button></div>`
      sweepPlot(get('#sweepPlot'), rows, (key) => {
        dialog.close()
        inspect(pairs.get(key))
      })
      const finish = get('#viewFinish'),
        motors = get('#viewMotors')
      let motorPanel
      function switchView(showMotors) {
        if (showMotors && !motorPanel) {
          motorPanel = motorView(
            get('#motorPlot'),
            last,
            (key, sample) => {
              const scroll = dialog.scrollTop
              inspect(pairs.get(key), {
                ...sample,
                back() {
                  article.replaceChildren(root)
                  dialog.scrollTop = scroll
                  motorPanel.focusCell()
                }
              })
            },
            download
          )
        }
        if (!showMotors) motorPanel?.pause()
        last.showMotors = showMotors
        finish.setAttribute('aria-pressed', !showMotors)
        motors.setAttribute('aria-pressed', showMotors)
        get('#sweepPlot').hidden = showMotors
        get('#motorPlot').hidden = !showMotors
      }
      finish.onclick = () => switchView(false)
      motors.onclick = () => switchView(true)
      switchView(!!last.showMotors)
      get('#sweepCSV').onclick = () =>
        download(sweepCSV(rows), 'text/csv', 'csv', '-sweep', scenario)
      get('#sweepEdit').onclick = () => {
        variable = scenario
        slider.value = String(Math.round(onsetS * HZ))
        length.value = String(durationS * HZ)
        get('h2').textContent = 'Change one variable'
        motorPanel?.pause()
        results.replaceChildren()
        results.hidden = true
        setup.hidden = false
        get('#sweepPrevious').hidden = false
        update()
        get('[aria-pressed="true"]').focus()
      }
      dialog.scrollTop = 0
      if (last.showMotors) motorPanel.focusCell()
      else results.querySelector('h3').focus({ preventScroll: true })
    }
    for (const btn of root.querySelectorAll('[data-variable]'))
      btn.onclick = () => {
        variable = btn.dataset.variable
        update()
      }
    slider.oninput = update
    length.onchange = update
    get('#sweepPrevious').onclick = showResults
    get('#editRule').onclick = () =>
      editController(() => {
        article.replaceChildren(root)
        get('#editRule').focus()
      })
    run.onclick = async () => {
      const settings = plan()
      if (setup.hidden) return
      setup.hidden = true
      dialog.scrollTop = 0
      try {
        const next = await runSweep(
          settings,
          verifiedPair,
          (i, name) => {
            status.textContent =
              (recorded ? 'Verifying ' : 'Simulating ') +
              names[variable] +
              ' · ' +
              name +
              ' · ' +
              (i + 1) +
              ' of 4'
          },
          active
        )
        if (!active()) return
        // A new completed sweep supersedes the last one. Never label an
        // older replay as a member of the new set after closing this dialog.
        document.querySelector('#backSweep')?.remove()
        last = next
        showResults()
      } catch (error) {
        if (!active()) return
        setup.hidden = false
        results.hidden = true
        status.textContent = 'Comparison withheld. ' + error.message
        run.focus()
      }
    }
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    if (resume && last) showResults()
    else {
      update()
      get('[aria-pressed="true"]').focus({ preventScroll: true })
    }
  }
}
