import { onsetRange } from './levels.js'
import { seconds } from './evidence.js'

// The slider is a proposed input. Leave the verified run and its clock
// untouched until a new simulation passes validation.
export function stepPicker(group, at, simulate, repeat = false) {
  const panel = document.createElement('details')
  panel.id = 'timing'
  panel.innerHTML = `<summary>Change the timing · ${seconds(at)}</summary>
    <p>Try the same disturbance at another point in the stride. ${repeat ? 'Both pushes move together, six seconds apart.' : 'This starts a new experiment from reset.'}</p>
    <label for="onset">Start time <output for="onset"></output></label>
    <input id="onset" type="range" min="${onsetRange.min}" max="${onsetRange.max}" value="${at}" step="1">
    <button id="runStep">Simulate this step →</button>`
  const slider = panel.querySelector('input')
  const button = panel.querySelector('button')
  const value = panel.querySelector('output')
  slider.oninput = () => {
    const time = seconds(Number(slider.value))
    value.textContent = time
    slider.setAttribute('aria-valuetext', time)
    button.disabled = Number(slider.value) === at
  }
  slider.oninput()
  button.onclick = () => simulate(Number(slider.value))
  group.after(panel)
}
