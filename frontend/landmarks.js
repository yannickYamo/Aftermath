import { offsets, lengthLabel } from './motion-print.js'
import { seconds } from './evidence.js'

// Let a visitor see a millimetre-scale split without altering either pose.
// All three lengths use the same ruler at a given instant. The axis expands
// at explicit thresholds so the first difference remains legible.
export function ruler(host, context, print) {
  host.replaceChildren()
  const { original, alternative, first } = context
  host.hidden = !alternative
  if (!alternative) return
  const { lead } = print
  const note = document.createElement('p')
  note.textContent =
    'At ' +
    seconds(first) +
    ', the ' +
    lead.label.toLowerCase() +
    ' positions differed by ' +
    lengthLabel(lead.mm) +
    '.'
  const chart = document.createElement('div')
  chart.innerHTML =
    '<small>Distance between poses</small><div class="scale"><span>0</span><span></span></div>'
  const axis = chart.querySelector('.scale span:last-child')
  const series = offsets(original.rows[first], alternative.rows[first]).map(({ label }) => {
    const line = document.createElement('div')
    line.className = 'offset'
    line.innerHTML =
      '<span>' + label + '</span><output aria-live="off"></output><i aria-hidden="true"></i>'
    chart.append(line)
    return { value: line.querySelector('output'), mark: line.querySelector('i') }
  })
  host.append(note, chart)
  let lastScale
  return (i) => {
    const data = offsets(original.rows[i], alternative.rows[i])
    const max = Math.max(...data.map((d) => d.mm))
    const scale = [1, 5, 20, 100, 500, 1000].find((n) => n >= max) ?? Math.ceil(max)
    if (scale !== lastScale) {
      axis.textContent = scale < 10 ? scale + ' mm' : scale / 10 + ' cm'
      lastScale = scale
    }
    series.forEach(({ value, mark }, j) => {
      value.textContent = lengthLabel(data[j].mm)
      mark.style.width = (data[j].mm / scale) * 100 + '%'
    })
  }
}
