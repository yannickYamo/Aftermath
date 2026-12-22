import { HZ } from './contract.js'
import { seconds } from './evidence.js'
import { horizon } from './horizon.js'

// This workspace changes only how the active walk is inspected. The same
// camera, evidence controls and timeline stay mounted across all three tasks.
export function labTools({ $, pause, resume }) {
  const main = $('main')
  const desk = $('#labDesk')
  const opener = $('#tools')
  const options = desk.querySelectorAll('[data-lab]')
  let walk, savedPlayback, draft

  function draftLabel() {
    const notice = $('#labDraft')
    const pending = draft && draft.key === walkKey()
    notice.hidden = !pending
    notice.textContent = pending
      ? 'Draft start ' + seconds(draft.tick) + ' · The graph, comparisons and exports still use ' +
        seconds(walk.original.identity.at) + '. Apply in Adjust or return later in this tab.'
      : ''
    opener.toggleAttribute('data-draft', !!pending)
    if (pending) opener.setAttribute('aria-description', notice.textContent)
    else opener.removeAttribute('aria-description')
  }

  // A comparison regenerates the evidence controls. Restore an unapplied
  // timing change only for its own walk, never as the recorded start.
  function walkKey() {
    return walk.original.traceHash
  }

  function changed(next) {
    if (draft && draft.key === walkKey() && walk.levelKey === next.levelKey &&
        horizon(walk.original) === horizon(next.original) && draft.tick === next.original.identity.at)
      draft = null
    walk = next
    const slider = $('#onset')
    if (slider) {
      const key = walkKey()
      if (draft?.key === key) {
        slider.value = String(draft.tick)
        slider.oninput()
        $('#timing').open = true
      }
      slider.addEventListener('input', () => {
        const value = Number(slider.value)
        draft = value === next.original.identity.at ? null : { key, tick: value }
        draftLabel()
      })
    }
    draftLabel()
    if (!desk.hidden) {
      savedPlayback = null
      select(defaultSection())
    }
  }

  const clean = () => $('#intro').hasAttribute('data-welcome')
  const adjustable = () => !!$('#strength, #surfaceSettings, #editMix') || !$('#editTiming').hidden || clean()
  const defaultSection = () =>
    !clean() && !walk.alternative && adjustable() ? 'adjust' : 'inspect'

  function select(section) {
    const { original, alternative } = walk
    const level = $('#strength [aria-pressed=true]')?.textContent
    const source = $('#mode').textContent
    const summary = clean() ? 'Steady walk' : $('#label').textContent
    const event = !clean() && Number.isInteger(original.identity.at)
      ? ' at ' + seconds(original.identity.at) : ''
    $('#labSource').textContent = source + ' · ' + horizon(original) / HZ + ' s' + (alternative ? ' comparison' : ' walk')
    $('#labIdentity').textContent = summary + (level ? ' · ' + level : '') + event
    main.dataset.tools = section
    for (const button of options) {
      button.hidden = button.dataset.lab === 'adjust' && !adjustable()
      button.setAttribute('aria-pressed', button.dataset.lab === section)
    }
    let guide
    if (section === 'export') {
      guide = (alternative ? 'Original trace · ' : 'Current trace · ') + original.traceHash.slice(0, 12)
      $('#traceDescription').textContent = alternative
        ? 'JSON · Original, unchanged repeat, alternative and diagnostics'
        : 'JSON · Selected walk, controls and diagnostics'
    } else if (clean()) {
      guide = 'No disturbance yet. Choose one below to start a new walk.'
    } else if (section === 'adjust') {
      guide = $('#strength')
        ? walk.source === 'recorded'
          ? 'Choose a preset to open its recording. Compare from the same start with the same controller.'
          : 'Choosing a strength restarts the walk at the displayed timing. Compare keeps the start and controller fixed.'
        : walk.surface ? 'Open the floor settings to try another walk.'
        : 'Edit the event on the timeline to rerun this walk.'
    } else {
      guide = 'Choose a moment to line up the pose and motor readings. Open Motor graphs to compare angles or Control loop to follow one request.'
    }
    $('#labGuide').textContent = guide
    $('#labTime').textContent = $('#clock').textContent
  }

  function show(open, focus = true) {
    if (open === !desk.hidden) return
    desk.hidden = $('#instruments').hidden = !open
    opener.setAttribute('aria-expanded', String(open))
    if (open) {
      savedPlayback = pause()
      select(defaultSection())
      if (focus) desk.querySelector('[aria-pressed=true]').focus()
    } else {
      main.removeAttribute('data-tools')
      if (focus) opener.focus()
      if (savedPlayback) resume(savedPlayback)
      savedPlayback = null
    }
  }
  for (const button of options) button.onclick = () => select(button.dataset.lab)
  opener.onclick = () => show(desk.hidden)
  $('#labBackWalk').onclick = () => show(false)
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || desk.hidden ||
      main.matches('[data-run],[data-factory]') || $('dialog[open]') || $('#labBackWalk').disabled) return
    event.preventDefault()
    show(false)
  })
  return {
    show, changed,
    progress(message) {
      if (!desk.hidden) $('#labGuide').textContent = message
    },
    stayPaused() { savedPlayback = null },
    clock() {
      if (!desk.hidden) $('#labTime').textContent = $('#clock').textContent
    }
  }
}
