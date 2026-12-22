// Both axes are physical positions at the finish. A point can land in
// both target bands and still fail if the robot fell earlier in the trial.
const signed = (cm) => String(cm).replace('-', '−')
const percent = (x) => +(100 * x).toFixed(6) + '%'

export function positionScales(rows) {
  const all = rows.flatMap((row) => [row, row.base])
  if (!all.length || all.some((r) => !Number.isFinite(r.forwardM) || !Number.isFinite(r.lateralM)))
    throw Error('Missing sweep position')
  const nearest = (x) => 25 * Math.ceil(x * 4)
  const forward = all.map((r) => r.forwardM)
  const side = nearest(Math.max(0.25, ...all.map((r) => Math.abs(r.lateralM))))
  function scale(low, high, goal, upper) {
    const at = (cm) => percent((cm - low) / (high - low))
    return { low, high, goal, upper, at }
  }
  return {
    forward: scale(
      -nearest(Math.max(0, ...forward.map((x) => -x))),
      nearest(Math.max(0.5, ...forward)),
      45
    ),
    side: scale(-side, side, -20, 20)
  }
}

export function finishLabel({ completed, fallS, forwardM, lateralM }) {
  if (fallS !== null) return 'Fell · ' + fallS.toFixed(2) + ' s'
  if (completed) return 'Finished'
  return [forwardM < 0.45 && 'Short', Math.abs(lateralM) >= 0.2 && 'Wide']
    .filter(Boolean)
    .join(' + ')
}

// Keep near misses on their measured side of the boundary.
export function cmLabel(meters, limit) {
  const value = 100 * meters
  for (const digits of [1, 3]) {
    const rounded = value.toFixed(digits)
    if (Math.abs(Number(rounded)) !== limit || Math.abs(value) === limit) return signed(rounded)
  }
  const edge = Math.sign(value) * limit
  return (value < edge ? '<' : '>') + ' ' + signed(edge)
}

function axis(title, rule, { low, high }) {
  return `<span class="swAxis">${title} <b>${rule}</b>
    <span aria-hidden="true"><span>${signed(low)}</span><span>${high}</span></span></span>`
}

function marker({ goal, upper, at }, meters, text) {
  const finish = meters * 100
  const left = at(Math.min(0, finish))
  const right = at(Math.max(0, finish))
  return `<span class="swMeasure">
    <span class="swScale" aria-hidden="true">
      <i class="swBand" style="left:${at(goal)};right:${upper ? 'calc(100% - ' + at(upper) + ')' : 0}"></i>
      <i class="swZero" style="left:${at(0)}"></i>
      <i class="swLine" style="left:${left};width:calc(${right} - ${left})"></i>
      <i class="swPoint" style="left:${at(finish)}"></i>
    </span><span>${text}</span></span>`
}

export function sweepPlot(host, rows, onInspect) {
  const { forward, side } = positionScales(rows)
  const clean = rows[0].base
  if (
    rows.some(({ base }) =>
      ['forwardM', 'lateralM', 'completed', 'fallS'].some((k) => clean[k] !== base[k])
    )
  )
    throw Error('Different clean references')
  host.innerHTML = `<figure class="swPlot">
    <figcaption><b>Finish position · cm</b><span>Shaded bands meet each position goal</span></figcaption>
    <div class="swRow swHead"><span>Setting</span>${axis('Forward', '≥ 45', forward)}
      ${axis('Sideways', '±20 limit', side)}<span>Outcome</span></div>
    <div class="swRows"></div>
    <div class="swGuide">Choose a setting to replay it against the clean walk ↗</div>
  </figure>`
  const group = host.querySelector('.swRows')
  for (const row of [clean, ...rows]) {
    const reference = row === clean
    const element = document.createElement(reference ? 'div' : 'button')
    const setting = reference ? 'Clean' : row.text
    const x = cmLabel(row.forwardM, 45)
    const y = cmLabel(row.lateralM, 20)
    const result = finishLabel(row)
    element.className = 'swRow' + (reference ? ' swReference' : '')
    element.innerHTML = `<span class="swName"></span>${marker(forward, row.forwardM, x)}${marker(side, row.lateralM, y)}
      <span class="swFinish">${result}${reference ? '' : ' ↗'}</span>`
    element.querySelector('.swName').textContent = setting
    if (!reference) {
      element.type = 'button'
      element.dataset.inspect = row.key
      element.setAttribute(
        'aria-label',
        `Replay ${setting}, ${result}, forward ${x} cm, sideways ${y} cm. Compare with clean walk.`
      )
      element.onclick = () => onInspect(row.key)
    } else {
      element.setAttribute('role', 'img')
      element.setAttribute('aria-label', `Clean walk, ${result}, forward ${x} cm, sideways ${y} cm`)
    }
    group.append(element)
  }
}
