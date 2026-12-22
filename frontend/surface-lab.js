import { surfacePresets } from './surface-trials.js'
import { surfaceLabel } from './surface-view.js'
import { AT, HZ } from './contract.js'
import reference from '../reports/run-pairs.json' with { type: 'json' }
import { names } from './evidence.js'

// The reference rows are explanatory samples, never controller release data.
// Their hashes are checked against new integrations at build time.
function examples(kind) {
  return surfacePresets.filter((p) => p.input.kind === kind).map((p) => {
    const result = reference.pairs.find(({ event }) =>
      Object.entries(p.input).every(([key, value]) => event[key] === value))
    if (!result) throw Error('Missing surface reference')
    return { ...p, result }
  })
}

function slider(id, name, value, max, min, step) {
  return `<div class="runSlider">
    <label for="${id}">${name}</label><output for="${id}" aria-live="off"></output>
    <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`
}

export function openSurface(dialog, event, recorded, launch) {
  const sticky = event.kind === 'sticky'
  const presets = examples(event.kind)
  const max = Math.max(25, ...presets.map(({ result }) => result.lateralCm)) * 1.1
  const form = document.createElement('section')
  form.id = 'surfaceLab'
  const fields = sticky ? slider('stickiness', 'Pull per contacting foot', event.adhesionN, 8, .5, .5) :
    slider('offsetY', 'Y · Sideways', event.yMm, 60, -60, 5) +
    slider('offsetZ', 'Z · Vertical', event.zMm, 30, -30, 5)
  form.innerHTML = `<small>VelStand / 6 s walk · Change at ${(event.at / HZ).toFixed(2)} s</small>
    <h2>${names[event.kind]}</h2>
    <p>${sticky ? 'Adhesion pulls a foot toward the floor during contact. Can the duck stay up and still miss its path?' :
      'The floor moves out and back in 0.60 s. Positive Z lifts it. Both axes describe one motion.'}</p>
    ${recorded ? '' : `<div id="surfaceControls">${fields}<button id="applySurface" class="primary">Simulate walk →</button></div>`}
    <h3>Where did it finish?</h3>
    <p>Distance off center at 6 s. The mark is the 20 cm limit. ${event.at !== AT ? 'These reference settings reset the start to 2.00 s.' : 'Choose a setting to ' + (recorded ? 'replay the recorded walk.' : 'run it again.')}</p>
    <div id="surfaceExamples" style="--limit:${2000 / max}%">${presets.map(({ key, label, result, input }) => {
      const outcome = result.fell ? 'Fell' : result.lateralCm >= 20 ? 'Off course' : result.forwardCm < 45 ? 'Short' : 'Finished'
      const active = event.at === AT && Object.entries(input).every(([k, v]) => event[k] === v)
      return `<button data-surface="${key}" aria-current="${active}">
        <span>${label}</span><span class="offMeasure"><i style="width:${100 * result.lateralCm / max}%"></i></span>
        <b>${result.lateralCm.toFixed(1)} cm</b><span class="grade">${outcome} ↗</span>
      </button>`
    }).join('')}</div>
    <p class="note">One simulated walk per setting. These samples stay outside the release score.${recorded ? ' Open the live lab for custom settings.' : ''}</p>`
  const go = (input, at = event.at) => {
    dialog.close()
    launch(input, at)
  }
  for (const [i, button] of [...form.querySelectorAll('[data-surface]')].entries())
    button.onclick = () => go(presets[i].input, AT)
  if (!recorded) {
    const inputs = [...form.querySelectorAll('input')]
    const apply = form.querySelector('#applySurface')
    function update() {
      for (const input of inputs) {
        const v = Number(input.value)
        const text = sticky ? v.toFixed(1) + ' N' : (v > 0 ? '+' : '') + v + ' mm'
        input.previousElementSibling.textContent = text
        input.setAttribute('aria-valuetext', text)
      }
      apply.disabled = !sticky && inputs.every((i) => +i.value === 0)
      apply.textContent = apply.disabled ? 'Set Y or Z' : 'Simulate walk →'
    }
    for (const input of inputs) input.oninput = update
    update()
    apply.onclick = () => go(sticky ? { kind: 'sticky', adhesionN: +inputs[0].value }
      : { kind: 'platform', yMm: +inputs[0].value, zMm: +inputs[1].value })
  }
  dialog.querySelector('article').replaceChildren(form)
  dialog.showModal()
  dialog.scrollTop = 0
  form.querySelector('input, [aria-current=true]')?.focus({ preventScroll: true })
}

export function surfaceActions(box, context, adjust, finish) {
  const event = context.original.identity.event
  const button = document.createElement('button')
  button.id = 'surfaceSettings'
  button.setAttribute('aria-haspopup', 'dialog')
  button.textContent = surfaceLabel(event) + (context.source === 'recorded' ? ' · Presets ↗' : ' · Adjust ↗')
  button.onclick = adjust
  const primary = box.querySelector('.moments, #test')
  box.querySelector('.outcome').append(button)
  if (context.alternative) {
    const end = document.createElement('button')
    end.id = 'surfaceFinish'
    end.textContent = 'Inspect finish · 6.00 s'
    end.dataset.tick = String(context.original.end)
    end.onclick = () => finish(context.original.end)
    primary.after(end)
  }
}
