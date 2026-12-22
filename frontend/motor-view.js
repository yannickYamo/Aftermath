import { channels, motorFrame, motorMap, motorFigure } from './motor-map.js'
import { seconds } from './evidence.js'
import joints from './joints.json' with { type: 'json' }

// Keep the selected cell and frame on return. A single tab stop lets
// keyboard users leave the table without traversing all 56 readings.
export function motorView(host, sweep, inspect, download) {
  const map = motorMap(sweep)
  const { rows, frames, initial, limit } = map
  const state = (sweep.motor ??= { step: initial, channel: 'applied' })
  const find = (selector) => host.querySelector(selector)
  host.innerHTML = `<div class="motorControls">
    <label>Compare
      <select id="motorChannel">${Object.entries(channels)
        .map(([key, name]) => '<option value="' + key + '">' + name + '</option>')
        .join('')}</select></label>
    <button id="motorPlay" type="button">Play · 1/20×</button>
    <div><button id="motorPrev" aria-label="Previous motor sample">−20 ms</button>
      <output id="motorTime"></output>
      <button id="motorNext" aria-label="Next motor sample">+20 ms</button></div>
    </div>
    <p class="fine">First 100 ms · Disturbed minus clean, in degrees. One scale from −${limit}° to +${limit}° for all signals and times.</p>
    <div id="motorFinding" role="status"></div>
    <div class="motorSheet">
      <div class="motorHint" id="motorHint">Select a reading to trace the joint. Use arrow keys to move.</div>
      <table aria-label="Joint differences from clean walk in degrees" aria-describedby="motorHint">
        <colgroup><col class="jointCol"><col span="4"></colgroup>
        <thead><tr><th colspan="5" id="motorStamp"></th></tr>
        <tr><th scope="col">Joint</th>${rows.map((r) => '<th scope="col">' + r.text + '</th>').join('')}</tr></thead>
        <tbody>${joints.map((joint) => '<tr><th scope="row">' + joint.replaceAll('_', ' ') + '</th>' + rows.map(() => '<td><button type="button" aria-haspopup="dialog"><span></span><i></i></button></td>').join('') + '</tr>').join('')}</tbody>
      </table>
    </div>
    <p class="fine">The actual angle is measured before this step’s target acts. A large difference alone cannot identify a faulty motor.</p>
    <button id="motorSave">Save motor plot ↓</button>`
  const channel = find('#motorChannel')
  const prev = find('#motorPrev')
  const next = find('#motorNext')
  const buttons = [...host.querySelectorAll('td button')]
  channel.value = state.channel
  const play = find('#motorPlay')
  const dialog = host.closest('dialog')
  let timer, frame
  function pause() {
    clearInterval(timer)
    timer = null
    play.textContent = 'Play · 1/20×'
    dialog?.removeEventListener('close', pause)
  }
  play.onclick = () => {
    if (timer != null) return pause()
    if (state.step === frames.length - 1) state.step = 0
    draw()
    play.textContent = 'Pause'
    dialog?.addEventListener('close', pause)
    // One real 20 ms sample every 400 ms. Do not interpolate motor values.
    timer = setInterval(() => {
      if (!play.isConnected || host.closest('[hidden]') || (dialog && !dialog.open)) return pause()
      state.step++
      draw()
      if (state.step === frames.length - 1) pause()
    }, 400)
  }
  host.addEventListener('click', (event) => {
    if (event.target !== play) pause()
  }, true)
  channel.addEventListener('change', pause)
  function select(index, focus) {
    if (state.index != null) buttons[state.index].tabIndex = -1
    state.index = index
    buttons[index].tabIndex = 0
    if (focus) buttons[index].focus()
  }
  function draw() {
    frame = motorFrame(map, state.step, state.channel)
    const { tick, offset, summary, largest, title, cells } = frame
    find('#motorTime').textContent = seconds(tick) + ' · +' + offset + ' ms'
    find('#motorStamp').textContent = title + ' · Δ° · ' + seconds(tick)
    const allEqual =
      state.channel === 'applied' &&
      largest.value !== 0 &&
      cells.every((c) => c.changes.actual === 0)
    find('#motorFinding').textContent =
      summary + (allEqual ? ' · All 14 actual angles still match at every setting.' : '')
    prev.disabled = state.step === 0
    next.disabled = state.step === frames.length - 1
    buttons.forEach((button, i) => {
      const { text, value, size, joint, setting } = cells[i]
      const reading =
        Math.abs(value) > 0 && Math.abs(value) < 0.0005
          ? value.toExponential(2)
          : Number(value.toFixed(3))
      button.tabIndex = -1
      button.dataset.sign = Math.sign(value)
      button.classList.toggle('strongest', cells[i] === largest && value !== 0)
      button.setAttribute(
        'aria-label',
        setting +
          ', ' +
          joint.replaceAll('_', ' ') +
          ', ' +
          title +
          ' difference ' +
          reading +
          ' degrees at ' +
          seconds(tick) +
          '. Trace joint.'
      )
      button.querySelector('span').textContent = text
      button.querySelector('i').style.width = size * 50 + '%'
    })
    select(state.index ?? cells.indexOf(largest), false)
  }
  for (const [i, button] of buttons.entries()) {
    button.onfocus = () => select(i, false)
    button.onkeydown = (e) => {
      const n = rows.length
      const shifts = {
        ArrowUp: -n,
        ArrowDown: n,
        ArrowLeft: i % n ? -1 : 0,
        ArrowRight: (i + 1) % n ? 1 : 0,
        Home: -(i % n),
        End: n - 1 - (i % n)
      }
      if (!Object.hasOwn(shifts, e.key)) return
      e.preventDefault()
      const index = i + shifts[e.key]
      if (index >= 0 && index < buttons.length) select(index, true)
    }
    button.onclick = () => {
      select(i, false)
      const { joint, index, text, setting } = frame.cells[i]
      inspect(rows[index].key, { joint, tick: frame.tick, setting, channel: frame.title, gap: text })
    }
  }
  channel.onchange = () => {
    state.channel = channel.value
    draw()
  }
  prev.onclick = () => {
    if (state.step > 0) {
      state.step--
      draw()
      if (prev.disabled) next.focus()
    }
  }
  next.onclick = () => {
    if (state.step < frames.length - 1) {
      state.step++
      draw()
      if (next.disabled) prev.focus()
    }
  }
  find('#motorSave').onclick = () =>
    download(
      motorFigure(map, state.step, state.channel),
      'image/svg+xml',
      'svg',
      '-motors-' + state.channel + '-' + frame.offset + 'ms',
      rows[0].scenario
    )
  draw()
  return { focusCell: () => select(state.index, true), pause }
}
