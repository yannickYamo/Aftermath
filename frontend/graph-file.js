import { pushLabel } from './push-schedule.js'
import { settingsLabel } from './mixes.js'
import { isSurface, surfaceLabel } from './surface-view.js'
import { scopePeak, scopePlot } from './scope.js'
import { responseEvidence } from './response.js'
import { comparisonPlots, responsePlots, sensorTimes, drawing, readings } from './telemetry.js'
import { studyLabel } from './study.js'
import { describe, seconds } from './evidence.js'
import { HZ } from './contract.js'

function condition({ scenario, identity }) {
  if (scenario === 'compound' && identity.input.events.length > 2)
    return identity.input.events.length + ' simultaneous conditions'
  if (isSurface(scenario)) return surfaceLabel(identity.event)
  if (scenario === 'compound') return settingsLabel(identity.input)
  const { lagTicks, friction } = identity
  const parts = {
    push: pushLabel(identity),
    slip: 'friction ' + friction,
    delay: (1000 * lagTicks) / HZ + ' ms delay'
  }
  if (scenario === 'clean') return 'Undisturbed'
  return scenario === 'combined' ? Object.values(parts).join(' · ') : parts[scenario]
}

// All labels are internal constants or validated numbers. The standalone SVG
// uses no scripts, fonts, remote resources, robot assets or live DOM state.
export function graphFile({ data, tick, context }, view = 'signal') {
  const stack = view !== 'signal'
  const response = view === 'response' ? responseEvidence(context) : null
  if (view === 'response' && !response) throw Error('Unavailable controller response')
  const { signal, lines, labels, event, ticks } = data
  const { original, pair, alternative, selected } = context
  const records = pair ? [pair.base, pair.candidate] : [original, alternative].filter(Boolean)
  const hashes = records.map((r) => r.traceHash)
  if (hashes.some((h) => !/^[0-9a-f]{64}$/.test(h))) throw Error('Missing trace digest')
  const mode = context.source === 'worker' ? 'Local simulation' : 'Recorded simulation'
  const title = response
    ? 'Controller response · ' + response.joint.replaceAll('_', ' ')
    : stack
      ? 'Motion comparison'
      : signal.name + ' (' + signal.unit.trim() + ')'
  const caption = selected
    ? studyLabel(selected, !!pair)
    : alternative
      ? 'Disturbance removed · unchanged replay matched'
      : 'Single trial'
  const panels = response
    ? responsePlots(context, response)
    : stack
      ? comparisonPlots(context)
      : [data]
  if (!Number.isInteger(tick) || tick < panels[0].start || tick > panels[0].end)
    throw Error('Cursor outside displayed window')
  const height = stack ? 222 + 186 * panels.length : 450
  const plots = panels
    .map((panel, index) => {
      const plot = drawing(panel, 874, stack ? 127 : 187, tick, index === 0)
      const y = stack ? 186 + 186 * index : 158
      if (!stack)
        return `<g class="plot" transform="translate(42 ${y})">${plot.markup}
  </g>`
      const labelY = y - (index ? 6 : 19)
      const values = readings(panel, tick)
      const note = response
        ? `<text x="916" y="${labelY}" text-anchor="end" class="mono">${index === 0 ? 'Sensor times · ' + sensorTimes(context, tick, response) : panel.signal.note}</text>`
        : panel.signal.limit <= panel.ticks.at(-1)
          ? `<path d="M668 ${labelY - 5}h26" class="boundary"/><text x="702" y="${labelY}" class="annotation">${panel.signal.note}</text>`
          : ''
      return `<g>
    <text x="42" y="${labelY}" style="font:bold 17px sans-serif">${panel.signal.name}</text>
    <text x="246" y="${labelY}" class="mono" style="fill:#00716e;font-weight:bold">${values[0]}</text>
    <text x="441" y="${labelY}" class="mono" style="fill:#9c5100;font-weight:bold">${values[1]}</text>
    ${note}
    <g class="plot" transform="translate(42 ${y})">${plot.markup}</g>
    </g>`
    })
    .join('')
  const series = readings(panels[0], tick)
    .map((value, i) => {
      const color = i ? '#a65400' : '#00716e'
      const dash = lines.length === 2 && i === 0 ? 'stroke-dasharray="5 4"' : ''
      const name =
        stack && i === 0
          ? 'Original · ' + event.toLowerCase()
          : lines.length === 2
            ? labels[i]
            : 'Microduck'
      return `<g transform="translate(${stack ? 212 + i * 195 : 160 + i * 250} 132)">
    <path d="M0 -5h26" stroke="${color}" stroke-width="3" ${dash}/>
    <text x="34" font-weight="bold">${name}${stack ? '' : ' · ' + value}</text></g>`
    })
    .join('')
  const limit =
    !stack && signal.limit == null
      ? `<text x="916" y="132" text-anchor="end" class="mono">${signal.note}</text>`
      : !stack && signal.limit <= ticks.at(-1)
        ? `<path d="M668 127h26" class="boundary"/><text x="702" y="132" class="annotation">${signal.note}</text>`
        : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}">
  <title>Aftermath · ${event} · ${title} at ${seconds(tick)}</title>
  <desc>${original.scenario === 'compound' ? settingsLabel(original.identity.input) + '. ' : ''}${mode} · ${caption}. Trace digests in series order · ${hashes.join(', ')}</desc>
  <style>
    text {font:14px sans-serif;fill:#143638} .mono {font:13px monospace;fill:#3a5b59}
    .plot text {font:12px monospace} .grid {stroke:#dce6df}
    .series {fill:none;stroke-width:2.5;stroke-linejoin:round} .s0 {stroke:#00716e} .s1 {stroke:#a65400}
    ${lines.length === 2 ? 'polyline.s0 {stroke-dasharray:5 4}' : ''}
    .cursor line {stroke:#143638;stroke-width:1.5} .cursor circle {fill:white;stroke-width:2}
    .boundary {stroke:#9c3b09;stroke-dasharray:4 4;stroke-width:1.5}
    .spread {fill:#33a79a;fill-opacity:.12} .onset {stroke:#b64b0d;stroke-width:1.5}
    .fork {stroke:#00716e;stroke-dasharray:2 3;stroke-width:1.5}
    .diamond {fill:#00716e}
    text.forkLabel {font:bold 13px sans-serif;fill:#00716e}
    text.annotation {font: bold 13px sans-serif;fill:#983d08}
  </style>
  <rect width="960" height="${height}" fill="#fffef9"/>
  <g transform="translate(38 21)" fill="none" stroke-width="5" stroke-linecap="round">
    <path d="M4 18h8c10 0 10 11 20 11h3" stroke="#007c76"/>
    <path d="M4 18h8C22 18 22 7 32 7h3" stroke="#143638"/>
    <circle cx="35" cy="29" r="4.5" fill="#007c76"/>
    <circle cx="35" cy="7" r="6" fill="#ffcb30" stroke="#143638" stroke-width="2"/>
  </g>
  <text x="90" y="47" style="font:bold 24px sans-serif">Aftermath</text>
  <text x="916" y="45" text-anchor="end" class="mono">MICRODUCK · MUJOCO 3.5.1 · 50 Hz</text>
  <text x="42" y="94" style="font:bold 26px sans-serif">${title}</text>
  <text x="916" y="93" text-anchor="end">${original.scenario === 'compound' && original.identity.input.events.length > 2 ? condition(original) : event + ' · ' + condition(original)}</text>
  <text x="42" y="132" class="mono">${seconds(tick)}</text>${series}${limit}
  ${plots}
  <path d="M42 ${height - 60}H918" stroke="#c6d8ce"/>
  <text x="42" y="${height - 28}">${mode} · ${caption}</text>
  <text x="917" y="${height - 28}" class="mono" text-anchor="end">SHA-256 · ${hashes.map((h) => h.slice(0, 12)).join(' / ')}</text>
  </svg>`
}

// Preserve the inspected range and cursor. Rebuild from samples at print
// resolution so SVG output is independent of CSS, viewport and display scale.
export function scopeFile({ data, tick, context, windowTicks }) {
  const { original, pair, alternative, selected } = context
  const records = pair ? [pair.base, pair.candidate] : [original, alternative].filter(Boolean)
  const hashes = records.map((r) => r.traceHash)
  const { lines, labels, signal, first } = data
  const [start, end] = windowTicks
  if (hashes.length !== lines.length || hashes.some((h) => !/^[0-9a-f]{64}$/.test(h)))
    throw Error('Missing trace digest')
  if (![start, end, tick].every(Number.isInteger) || start < 0 || end >= lines[0].length ||
      start >= end || tick < start || tick > end) throw Error('Invalid plot window')
  const dual = lines.length === 2
  const colors = dual ? ['#5fd4c4', '#ffcb30'] : ['#ffcb30']
  const series = dual ? labels : ['Microduck']
  const values = readings(data, tick)
  const legend = values.map((v, i) =>
    `<g transform="translate(${44 + i * 322} 139)">
       <path stroke="${colors[i]}" stroke-width="3" ${dual && !i ? 'stroke-dasharray="6 4"' : ''} d="M0 -6h32"/>
       <text x="44" font-size="18">${series[i]} · ${v}</text>
     </g>`
  ).join('')
  const { markup } = scopePlot(data, windowTicks, 1192, 444, tick)
  const peak = scopePeak(lines)
  const caption = selected ? studyLabel(selected, !!pair)
    : alternative ? 'Unchanged replay matched · First split at ' + seconds(first) : 'Single walk'
  const source = context.source === 'worker' ? 'LIVE SIMULATION' : 'RECORDED SIMULATION'
  const landmark = !pair && describe(original.rows).fall === tick
    ? (alternative ? 'Original fall onset' : 'Fall onset')
    : 'Cursor'
  const summary = (dual ? 'Largest gap' : 'Maximum') + ' over full walk · ' +
    peak.value.toFixed(2) + signal.unit + ' at ' + seconds(peak.tick)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="766" viewBox="0 0 1280 766" role="img">
  <title>Aftermath · ${data.event} · ${signal.name} at ${seconds(tick)}</title>
  <desc>${original.scenario === 'compound' ? settingsLabel(original.identity.input) + '. ' : ''}${caption}. ${summary}. ${signal.note}.</desc>
  <style>
    text{fill:#efebe0;font-family:'Geist Mono',monospace}
    .plot text,.meta{font-size:14px;fill:#c2bcac}
    .scopeBand{fill:#282720}.scopeGrid{stroke:#534f44;stroke-dasharray:1 4}
    .scopeOnset{stroke:#ff9276}.scopeSplit{stroke:#5fd4c4;stroke-dasharray:3 3}
    .scopeBoundary{stroke:#ff7f78;stroke-dasharray:6 4}
    .plot .rule{display:none}
    .scopeLine,.scopeMark{stroke-width:2.5;fill:none;stroke-linejoin:round}
    .scopeMark{fill:#1b1a16}
    .channel0{stroke:${colors[0]}}.channel1{stroke:#ffcb30}
    ${dual ? '.scopeLine.channel0{stroke-dasharray:6 4}' : ''}
    .scopeRange{stroke:#c2bcac;stroke-dasharray:2 4}
    .scopeCursor path{stroke:#efebe0}.scopeCursor circle{fill:#1b1a16;stroke-width:3}
    .scopeFlag rect{fill:#efebe0}.scopeFlag text{fill:#1b1a16;font-size:12px}
  </style>
  <rect width="1280" height="766" fill="#1b1a16"/>
  <path d="M44 103H1236M44 626H1236" stroke="#565247"/>
  <text x="44" y="41" style="fill:#ffcb30;letter-spacing:2px">AFTERMATH / MICRODUCK</text>
  <text x="1236" y="41" class="meta" text-anchor="end">${source} · ${HZ} Hz · ${seconds(start)} – ${seconds(end)}</text>
  <text x="44" y="82" style="font:700 30px 'Funnel Sans',sans-serif">${data.event} / ${signal.name}</text>
  <text x="1236" y="80" text-anchor="end">${condition(original)} · ${caption}</text>
  ${legend}
  <text x="1236" y="139" text-anchor="end">${landmark} · ${seconds(tick)}</text>
  <g class="plot" transform="translate(44 166)">${markup}</g>
  <text x="44" y="664" font-size="20">${summary}</text>
  <text x="1236" y="664" text-anchor="end" style="fill:#ffaaa0;font-size:15px">${signal.note}</text>
  ${hashes.map((h, i) => `<text x="44" y="${708 + 24 * i}" class="meta">${series[i]} · SHA-256 · ${h}</text>`).join('')}
</svg>`
}
