import { bearingLabel, sensors } from './faults.js'

// The puck marks the origin of a push. The duck faces up, independent of
// the orbit camera. The native slider exposes the same choice by keyboard.
const compass = `<svg class="pushDial" viewBox="-100 -100 200 200" aria-hidden="true">
  <circle r="76" fill="var(--instrument)" stroke="var(--line)"/>
  <path d="M-76 0H76M0-76V76" stroke="var(--line)" stroke-dasharray="2 3"/>
  ${Array.from({ length: 36 }, (_, i) => `<path d="M0 -76v${i % 9 === 0 ? 10 : 4}" transform="rotate(${i * 10})" stroke="var(--muted)"/>`).join('')}
  <g fill="var(--ink)" text-anchor="middle" font-size="12" font-weight="600">
    <text y="-86">FRONT</text><text y="95">REAR</text><text x="-90" y="4">L</text><text x="90" y="4">R</text>
  </g>
  <g fill="var(--gold)">
    <rect x="-17" y="-11" rx="5" width="34" height="32"/>
    <rect x="-20" y="-23" rx="9" width="40" height="22"/>
    <path fill="#db8927" d="M-9-23L-6-31H6L9-23Z"/>
    <path d="M-22 1V18M22 1V18" stroke="var(--gold)" stroke-width="5"/>
    <g fill="var(--field)"><circle cx="-12" cy="-15" r="3"/><circle cx="12" cy="-15" r="3"/></g>
  </g>
  <g data-bearing fill="var(--teal)">
    <circle cy="-69" r="8"/><path d="M-2-65H2V-45H8L0-34L-8-45H-2Z"/>
  </g>
</svg>`

const hints = {
  all: 'Delay all 34 readings together.',
  gyro: 'How fast the body turns around each axis.',
  gravity: 'The direction of gravity in the body frame.',
  position: 'The 14 driven joint angles relative to home.',
  velocity: 'How fast each of the 14 driven joints turns.'
}

export function mountFault(host, kind, initial = {}, changed = () => {}) {
  const push = kind === 'push'
  host.innerHTML = `<div class="faultControls">
    ${push ? compass : ''}
    <div class="faultFields">
      ${
        push
          ? `<label>Push from <output></output><input type="range" data-angle min="0" max="359" step="1" aria-label="Push source in degrees clockwise from front"></label>`
          : `<label>Delay which readings?<select data-sensor>${Object.entries(sensors)
              .map(([id, label]) => `<option value="${id}">${label}</option>`)
              .join('')}</select></label>`
      }
      <label>${push ? 'Force' : 'Delay'} <output></output><input type="range" data-magnitude="${kind}" min="${push ? 0.5 : 1}" max="8" step="${push ? 0.5 : 1}" aria-label="${push ? 'Force in newtons' : 'Sensor delay'}"></label>
      <span class="faultHint"></span>
    </div>
  </div>`
  const get = (s) => host.querySelector(s)
  const source = get(push ? '[data-angle]' : '[data-sensor]')
  source.value = push ? String(initial.fromDeg ?? 90) : (initial.sensor ?? 'all')
  const strength = get('[data-magnitude]')
  strength.value = String((push ? initial.forceN : initial.lagTicks) ?? 8)
  const read = () =>
    push
      ? { kind, forceN: +strength.value, fromDeg: +source.value }
      : { kind, lagTicks: +strength.value, sensor: source.value }
  function label(input, text) {
    input.previousElementSibling.textContent = text
    input.setAttribute('aria-valuetext', text)
  }
  function paint() {
    label(strength, push ? strength.value + ' N' : +strength.value * 20 + ' ms')
    get('.faultHint').textContent = push
      ? 'Tap or drag around the duck. Front follows the starting direction. Each push lasts 100 ms.'
      : hints[source.value]
    if (push) {
      label(source, bearingLabel(+source.value))
      get('[data-bearing]').setAttribute('transform', 'rotate(' + source.value + ')')
    }
  }
  function update() {
    paint()
    changed(read())
  }
  if (push) {
    const dial = get('.pushDial')
    const point = (e) => {
      const rect = dial.getBoundingClientRect()
      const x = e.clientX - rect.left - rect.width / 2
      const y = e.clientY - rect.top - rect.height / 2
      if (Math.hypot(x, y) < rect.width * 0.12) return
      source.value = String((Math.round((Math.atan2(x, -y) * 180) / Math.PI) + 360) % 360)
      update()
    }
    dial.onpointerdown = (e) => {
      if (e.button !== 0) return
      dial.setPointerCapture?.(e.pointerId)
      point(e)
    }
    dial.onpointermove = (e) => {
      if (dial.hasPointerCapture?.(e.pointerId)) point(e)
    }
    source.oninput = update
  } else source.onchange = update
  strength.oninput = update
  paint()
  return { read, focus: () => source.focus() }
}
