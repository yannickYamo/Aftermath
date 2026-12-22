import { names } from './evidence.js'
import { SCENARIOS } from './contract.js'
import { fleetDesk } from './fleet-view.js'
import { renderDesign } from './design-space.js'
import { renderIncident } from './incident.js'
import { personalWalk } from './policy-lab-walk.js'
import { renderRuleFleet } from './policy-lab-fleet-view.js'
import { renderPolicy } from './policy-lab.js'

const designState = {}
const panels = {
  incident: ['Black box', 'Check the current walk', renderIncident],
  policy: ['Policy lab', 'Test a speed rule', renderPolicy],
  fleet: ['Mission control', 'Switch controllers?', fleetDesk()],
  design: ['Design space', 'Compare upgrade costs', renderDesign]
}

// Preserve fleet state across a trip to the 3D replay. Dismissing an
// experiment invalidates its UI so late work cannot replace the next walk.
export function engineering(dialog, api, first = 'fleet') {
  const personal = personalWalk(api.current)
  const shell = document.createElement('section')
  shell.id = 'engineering'
  shell.innerHTML = `<div class="eng-nav" role="group" aria-label="Engineering tools">
    ${Object.entries(panels)
      .map(
        ([key, [title, question]]) =>
          `<button data-desk="${key}"><b>${title}</b><span>${personal && key === 'policy' ? (api.live ? 'Test your walk' : 'Review your walk') : question}</span></button>`
      )
      .join('')}
    </div><div class="eng-view"></div>
    <div class="eng-footer">
      <button id="engNotes">Robot model and limitations ↗</button>
      <details>
        <summary>Session diagnostics</summary>
        <p>Only the 64 most recent operation timings and their status are kept here. The file excludes your model, incident contents, filenames and error text.</p>
        <button id="engDiagnostics">Save diagnostics · JSON ↓</button>
      </details>
    </div>`
  dialog.querySelector('article').replaceChildren(shell)
  if (!dialog.open) dialog.showModal()
  // Keep provenance and timings separate. Reproduction never depends on the
  // UI clock or the investigation ID. Detail names are internal constants.
  const { measure } = api.log
  shell.querySelector('#engDiagnostics').onclick = () => {
    const { investigationId, spans, omittedSpans } = api.log.report()
    const diagnostics = {
      schema: 'aftermath.engineering.v1',
      source: api.live ? 'worker' : 'recorded',
      investigationId,
      omittedSpans,
      spans
    }
    api.download(
      JSON.stringify(diagnostics, null, 2) + '\n',
      'application/json',
      'json',
      '-session'
    )
  }
  let cleanup
  let launch = api.plan
  // A reference opened from a route is a separate data set. Never offer
  // the paused playground's black box or rule editor inside that overlay.
  if (api.referenceOnly) {
    const notice = document.createElement('div')
    notice.className = 'eng-reference'
    notice.innerHTML = `<button id="fleetPath">← Back to your route</button>
      <span>This study uses its own walks. Your factory route stays open.</span>`
    notice.querySelector('button').onclick = api.pathTraining
    shell.querySelector('.eng-nav').replaceWith(notice)
    shell.querySelector('.eng-footer').hidden = true
  }
  const buttons = shell.querySelectorAll('[data-desk]')
  // Fleet missions may link to a development example by disturbance type only.
  // Neither a locked onset nor a candidate's parameters can cross this link.
  const { original } = api.current
  const comparable = SCENARIOS.includes(original.scenario) && original.scenario !== 'clean'
  function nextStep(host, key) {
    if (key === 'fleet') return
    const nav = document.createElement('div')
    nav.setAttribute('role', 'group')
    nav.className = 'eng-next'
    nav.setAttribute('aria-label', 'Continue the investigation')
    const hint = document.createElement('p')
    nav.append(hint)
    function link(id, label, target, scenario) {
      const button = document.createElement('button')
      button.id = id
      button.textContent = label
      button.onclick = () => navigate(target, scenario)
      nav.append(button)
    }
    if (key === 'incident' && personal) {
      hint.textContent = api.live
        ? 'Keep every original condition and test a different speed rule.'
        : 'Inspect the original settings or browse separate speed-rule examples.'
      link('incidentPolicy', 'Your walk in Policy lab →', 'policy')
    } else if (key === 'incident') {
      hint.textContent = comparable
        ? 'Explore the same type of disturbance on a separate development walk. The original evidence stays intact.'
        : 'Compare hardware targets or speed rules in separate studies. The current case stays intact.'
      link(
        'incidentPolicy',
        comparable
          ? 'Try ' + names[original.scenario].toLowerCase() + ' in Policy lab →'
          : 'Try a speed rule →',
        'policy',
        comparable ? original.scenario : undefined
      )
      link('incidentDesign', 'Compare upgrade costs →', 'design')
    } else if (key === 'design') {
      hint.textContent = personal
        ? 'Return to your original walk and see what a speed rule could change.'
        : 'Could software help before you spend on hardware? The speed rules use their own test set.'
      link(
        'designPolicy',
        personal ? 'Your walk in Policy lab →' : 'Compare speed rules →',
        'policy'
      )
    } else {
      hint.textContent =
        'After five example checks you can test your rule on a development fleet. The published study evaluates a separate learned Update.'
      link('policyDesign', 'Compare hardware targets →', 'design')
    }
    link('engReturn', 'Published fleet results →', 'fleet')
    host.append(nav)
  }
  function navigate(key, developmentScenario, destination = false) {
    if (key === 'fleet' && destination === true)
      launch = { study: 'moderate', order: 'early', full: true }
    cleanup?.()
    const host = document.createElement('div')
    const active = () => dialog.open && host.isConnected
    shell.querySelector('.eng-view').replaceChildren(host)
    // Rule evaluation belongs to Policy lab. Mission control always opens
    // the separate published study, even from the development verdict.
    const proposal = key === 'fleet' && destination?.rule
    for (const btn of buttons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.desk === (proposal ? 'policy' : key)))
      if (btn.dataset.desk === 'policy')
        btn.querySelector('span').textContent = proposal
          ? 'Development fleet'
          : personal
            ? api.live
              ? 'Test your walk'
              : 'Review your walk'
            : 'Test a speed rule'
    }
    cleanup = null
    try {
      // A route overlay must not replace an in-progress rehearsal in Walk.
      const render = api.referenceOnly ? fleetDesk() : proposal ? renderRuleFleet : panels[key][2]
      cleanup = measure('workspace.' + (proposal ? 'development' : key), () =>
        render(
          host,
          {
            ...api,
            pathTraining:
              api.pathTraining &&
              (() => {
                dispose()
                api.pathTraining()
              }),
            plan: launch,
            navigate,
            designState,
            developmentScenario,
            returningRule: destination?.returningRule,
            adjust: destination?.adjust,
            measure,
            restore: (text) => measure('incident.open', () => api.restore(text, active))
          },
          proposal
        )
      )
      nextStep(host, key)
    } catch {
      // A bad study must not take the other tools or the playground down.
      const error = document.createElement('p')
      error.setAttribute('role', 'alert')
      error.textContent =
        'This tool could not verify its data. Try a different tool or save the session diagnostics.'
      host.replaceChildren(error)
    }
    launch = null
    if (destination?.adjust && shell.querySelector('#ruleEditor')) {
      shell.querySelector('#ruleEditor').scrollIntoView?.({ block: 'center' })
      return
    }
    dialog.scrollTop = 0
    shell
      .querySelector(api.referenceOnly ? '#fleetPath' : '[aria-pressed=true]')
      ?.focus({ preventScroll: true })
  }
  for (const btn of buttons)
    btn.onclick = () => {
      if (btn.dataset.desk === 'policy' && shell.querySelector('#ruleReturn'))
        shell.querySelector('#ruleReturn').click()
      else if (btn.getAttribute('aria-pressed') !== 'true') navigate(btn.dataset.desk)
    }
  shell.querySelector('#engNotes').onclick = api.notes
  function dispose() {
    dialog.removeEventListener('close', dispose)
    cleanup?.()
    shell.remove()
  }
  dialog.addEventListener('close', dispose, { once: true })
  navigate(first)
}
