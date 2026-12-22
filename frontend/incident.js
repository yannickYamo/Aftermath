import { incidentLimit, serializeIncident } from './incident-core.js'
import { describe, names, seconds, traceLabels } from './evidence.js'
import { settingsLabel } from './mixes.js'
import { HZ } from './contract.js'
import { surfaceLabel } from './surface-view.js'
import { centimetres, lateralLimit } from './paired.js'

export { serializeIncident, replayIncident } from './incident-core.js'

const vault = 'aftermath.incidents.v1'
const capacity = 12

function fixtures() {
  const stored = window.localStorage.getItem(vault)
  if (!stored) return []
  if (stored.length > capacity * incidentLimit) throw Error('Unreadable cases')
  const rows = JSON.parse(stored)
  if (
    !Array.isArray(rows) ||
    rows.length > capacity ||
    rows.some((row) => typeof row !== 'string' || row.length > incidentLimit)
  )
    throw Error('Unreadable cases')
  return rows
}

function setup({ scenario, identity }) {
  const { at, secondAt, forceN, friction, lagTicks } = identity
  if (scenario === 'clean') return 'Normal walk · No disturbance'
  const timing = seconds(at) + (secondAt != null ? ' and ' + seconds(secondAt) : '')
  if (scenario === 'compound')
    return 'Starts at ' + seconds(at) + ' · ' + settingsLabel(identity.input)
  if (identity.event) return timing + ' · ' + names[scenario] + ' · ' + surfaceLabel(identity.event)
  const uses = (kind) => scenario === kind || scenario === 'combined'
  return [
    timing,
    uses('push') && forceN + ' N push',
    uses('slip') && 'Floor friction ' + friction.toFixed(2),
    uses('delay') && (lagTicks * 1000) / HZ + ' ms sensor lag'
  ]
    .filter(Boolean)
    .join(' · ')
}

// Plot both recorded displacements on one scale. Keep the lane boundaries
// fixed in world coordinates even when the robot travels far beyond them.
function sidePlot(walks, first) {
  const extent = Math.max(
    0.26,
    ...walks.flatMap(([, walk]) => walk.rows.map((r) => Math.abs(r.qpos[1])))
  )
  const y = (value) => +(60 - (value / extent) * 54).toFixed(2)
  const edge = y(lateralLimit)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 600 120')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = `<rect width="600" y="${edge}" height="${120 - 2 * edge}" fill="var(--wash)"/>
    <path d="M0 ${edge}h600 M0 ${120 - edge}h600" stroke="var(--muted)" stroke-dasharray="3 4"/>
    <path d="M0 60h600" stroke="var(--line)"/>`
  if (first != null) {
    const marker = document.createElementNS(svg.namespaceURI, 'path')
    marker.setAttribute('d', 'M' + (600 * first) / (walks[0][1].rows.length - 1) + ' 0v120')
    marker.setAttribute('stroke', 'var(--ink)')
    svg.append(marker)
  }
  for (const [index, [, { rows }]] of walks.entries()) {
    const line = document.createElementNS(svg.namespaceURI, 'polyline')
    const points = rows.map(
      (r) => ((r.tick * 600) / (rows.length - 1)).toFixed(2) + ',' + y(r.qpos[1])
    )
    line.setAttribute('points', points.join(' '))
    line.setAttribute('fill', 'none')
    line.setAttribute('stroke-width', '2')
    line.setAttribute('vector-effect', 'non-scaling-stroke')
    line.setAttribute('stroke', 'currentColor')
    line.setAttribute('class', index || walks.length === 1 ? 'ib-solid' : 'ib-dashed')
    svg.append(line)
  }
  return svg
}

function outcomeText(pair, results) {
  const [a, b] = results
  if (!b) {
    if (a.fall !== null) return 'Microduck fell.'
    return a.completed ? 'Microduck finished.' : 'Microduck missed the goal.'
  }
  if (a.fall !== null && b.fall !== null) return 'Both walks fell.'
  if (a.completed === b.completed)
    return a.completed ? 'Both walks finished.' : 'Both walks missed the goal.'
  if (!pair) return a.completed ? 'Only the original finished.' : 'Only the replay finished.'
  // A paired case comes from matchedPair, which has verified the lost finish.
  return b.fall === null
    ? 'Current finished. Update missed the goal.'
    : 'Current finished. Update fell.'
}

// Draw from the verified in-memory walk only. The saved shelf and file picker
// never render an imported score, label, graph or link.
function ticket(context, host) {
  const { original, pair, alternative, first } = context
  const [before, after] = traceLabels(original)
  const walks = pair
    ? [
        ['Current', pair.base],
        ['Update', pair.candidate]
      ]
    : [[before, original]]
  if (alternative) walks.push([after, alternative])
  function add(tag, text, style) {
    const el = document.createElement(tag)
    el.textContent = text
    if (style) el.className = style
    host.append(el)
    return el
  }
  const kind = pair ? 'Controller pair' : alternative ? 'One change' : 'Single walk'
  const duration = seconds(original.rows.at(-1).tick)
  add('small', 'CURRENT CASE / ' + kind.toUpperCase())
  const results = walks.map(([, walk]) => describe(walk.rows))
  add('h3', outcomeText(pair, results)).id = 'incidentVerdict'
  add('p', setup(original))
  add('p', 'Sideways motion · 0 to ' + duration + ' · ±20 cm limits', 'ib-note')
  host.append(sidePlot(walks, first))
  for (const [i, [name]] of walks.entries()) {
    const { x, lateral, fall } = results[i]
    const row = add('div', '', 'ib-result')
    const key = document.createElement('b')
    key.className = i || walks.length === 1 ? 'ib-solid' : 'ib-dashed'
    key.textContent = name
    const reading = document.createElement('span')
    reading.textContent =
      fall !== null
        ? 'Fell at ' + seconds(fall)
        : centimetres(x, 0.45) +
          ' cm forward · ' +
          centimetres(Math.abs(lateral)) +
          ' cm off center'
    row.append(key, reading)
  }
  add('p', 'Finish upright, at least 45 cm forward and less than 20 cm off center.', 'ib-note')
  add(
    'p',
    pair
      ? 'Both controllers ran from reset. We know which walk missed the goal. The pair alone cannot tell us which command caused the miss.'
      : alternative
        ? 'The unchanged repeat matched. The vertical line marks the first motion difference at ' +
          seconds(first) +
          '.'
        : 'This case captures one outcome. A comparison is needed to test an explanation.'
  )
}

export function renderIncident(host, { current, restore, download, recorded }) {
  const wrap = document.createElement('section')
  wrap.id = 'incidentLab'
  wrap.innerHTML = `
    <h2>What happened on this walk?</h2>
    <div class="ib-grid">
      <div id="incidentTicket"></div>
      <div>
        <div class="ib-actions">
          <h3>Check the current case</h3>
          <p>${
            recorded
              ? 'Compare this case with the archive. A match opens the recorded replay.'
              : 'Run the simulation again from reset. The replay opens only if the full traces match.'
          }</p>
          <button class="primary" id="incidentCheck">${recorded ? 'Check recording' : 'Rerun and check'} →</button>
          <p>Keep a test in this browser or save a file for another engineer with the same simulator.</p>
          <button id="incidentKeep">Keep as regression</button>
          <button id="incidentSave">Save .aftermath ↓</button>
        </div>
        <p role="status" id="incidentStatus"></p>
        <details><summary>Saved cases on this device</summary>
          <p>Keep up to 12 cases in this browser. Select one to check it again. Save the file for a permanent copy.</p>
          <div id="incidentShelf"></div>
        </details>
        <div id="incidentDrop">
          <button id="incidentChoose">Choose file</button>
          <span>or drop one .aftermath file here</span>
          <input id="incidentFile" type="file" accept=".aftermath" hidden>
        </div>
        <details><summary>What does a match prove?</summary>
          <p>The file contains settings, model identifiers, trace digests and expected outcomes. The lab checks the rebuilt evidence against the file. A match confirms reproducibility in this version, even if the robot fell. It cannot authenticate the sender or predict hardware behavior.</p>
          <p>Custom settings require live simulation. To add a checked case to the repository, run this in a local checkout.</p>
          <code>npm run incident:check -- --promote case.aftermath</code>
          <p id="incidentStamp"></p>
        </details>
      </div>
    </div>`
  host.replaceChildren(wrap)
  const $ = (q) => wrap.querySelector(q)
  const status = (value) => {
    $('#incidentStatus').textContent = value
  }
  let text
  const keep = $('#incidentKeep')
  try {
    text = serializeIncident(current)
    ticket(current, $('#incidentTicket'))
    $('#incidentStamp').textContent =
      'Selected trace · SHA-256 · ' + current.original.traceHash.slice(0, 16) + '…'
    $('#incidentCheck').onclick = () => load(() => text)
  } catch {
    $('#incidentTicket').textContent =
      'Open a playground walk or a saved study example to make a portable file.'
    $('.ib-actions').hidden = true
  }
  $('#incidentSave').onclick = () =>
    download(
      text,
      'application/octet-stream',
      'aftermath',
      '-' + current.original.traceHash.slice(0, 12)
    )

  let loading = false
  async function load(read) {
    if (loading) return
    loading = true
    $('#incidentCheck').disabled = true
    wrap.setAttribute('aria-busy', 'true')
    status(recorded ? 'Checking archive…' : 'Replaying and checking evidence…')
    try {
      const value = await read()
      if (!wrap.isConnected) return
      await restore(value)
    } catch (error) {
      status('Could not open this walk. ' + error.message)
    } finally {
      loading = false
      $('#incidentCheck').disabled = false
      wrap.removeAttribute('aria-busy')
    }
  }
  function openFiles(files) {
    if (
      files?.length !== 1 ||
      !files[0].name.endsWith('.aftermath') ||
      files[0].size > incidentLimit
    )
      return status('Choose one .aftermath file up to 8 KiB.')
    const file = files[0]
    load(() => file.text())
  }
  const input = $('#incidentFile')
  $('#incidentChoose').onclick = () => input.click()
  input.onchange = () => {
    openFiles(input.files)
    input.value = ''
  }
  const drop = $('#incidentDrop')
  drop.ondragover = (event) => {
    event.preventDefault()
    drop.classList.add('ib-over')
  }
  drop.ondragleave = () => drop.classList.remove('ib-over')
  drop.ondrop = (event) => {
    event.preventDefault()
    drop.classList.remove('ib-over')
    openFiles(event.dataTransfer?.files)
  }

  function storageError() {
    keep.disabled = true
    $('#incidentShelf').textContent = 'Local storage unavailable. Use Save .aftermath instead.'
    status('Browser storage unavailable. Use Save .aftermath for a copy.')
  }
  function refresh() {
    const rows = fixtures()
    const shelf = $('#incidentShelf')
    shelf.replaceChildren()
    keep.disabled = rows.includes(text)
    keep.textContent = keep.disabled ? 'Regression kept here' : 'Keep as regression'
    if (!rows.length) shelf.textContent = 'No saved cases yet.'
    for (const [i, value] of rows.entries()) {
      const row = document.createElement('div')
      const check = document.createElement('button')
      const remove = document.createElement('button')
      let tag = 'Case ' + (i + 1)
      try {
        const { recipe } = JSON.parse(value)
        // Only display allowlisted recipe labels. Check the entire file on open.
        const key =
          recipe.kind === 'lab'
            ? recipe.key.split('-')[0]
            : recipe.kind === 'compound'
              ? 'compound'
              : (recipe.scenario ?? recipe.setting.kind)
        if (typeof key === 'string' && Object.hasOwn(names, key)) tag += ' · ' + names[key]
      } catch {
        /* Keep malformed storage removable. */
      }
      if (value === text) tag += ' · Current'
      check.textContent = 'Check ' + tag + ' →'
      check.onclick = () => load(() => value)
      remove.textContent = 'Remove'
      remove.setAttribute('aria-label', 'Remove ' + tag)
      remove.onclick = () => {
        try {
          window.localStorage.setItem(vault, JSON.stringify(fixtures().filter((v) => v !== value)))
          refresh()
          status('Removed from this browser.')
          keep.focus()
        } catch {
          storageError()
        }
      }
      row.append(check, remove)
      shelf.append(row)
    }
  }
  keep.onclick = () => {
    try {
      const rows = fixtures()
      if (rows.length >= capacity) return status('All 12 spaces are in use. Remove a case first.')
      if (!rows.includes(text)) window.localStorage.setItem(vault, JSON.stringify([...rows, text]))
      refresh()
      shelfDetails.open = true
      status('Kept as a regression in this browser. Select Check to verify again.')
    } catch {
      storageError()
    }
  }
  const shelfDetails = $('#incidentShelf').closest('details')
  try {
    refresh()
  } catch {
    storageError()
  }
}
