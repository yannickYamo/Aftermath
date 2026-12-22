import curves from '../reports/request-curves.json' with { type: 'json' }
import { END, HZ } from './contract.js'
import { seconds } from './evidence.js'
import { inspectPlots } from './inspector.js'

const degrees = (rad) => (rad * 180) / Math.PI

// Both arms are recorded simulations of Update. Their time axis is independent
// of the underlying Current / Update pairing, even when that pairing was run live.
function inspectRequest(dialog, curve) {
  const { at, fork, first, original, alternative } = curve
  const arms = [original, alternative]
  const start = Math.min(END - HZ, fork - 10)
  const common = {
    labels: ['Original', 'Override'],
    start,
    end: start + HZ,
    at: fork,
    first,
    event: 'Request'
  }
  const panels = [
    {
      ...common,
      signal: { name: 'Request', unit: ' cm/s', hold: true },
      ticks: [0, 10, 20, 30],
      // The final interval ends at 6 s. No request is issued at tick 300.
      lines: arms.map(({ issuedMps }) => [...issuedMps, issuedMps.at(-1)].map((v) => v * 100))
    },
    {
      ...common,
      signal: { name: 'Trunk tilt', unit: '°', limit: degrees(1.2) },
      ticks: [0, 45, 90, 135, 180],
      lines: arms.map(({ tiltRad }) => tiltRad.map(degrees))
    }
  ]
  const fall = original.fallAt
  const result =
    alternative.fallAt === fall
      ? `Both falls began at ${seconds(fall)}. The motion changed, but the fall time stayed the same.`
      : alternative.fallAt === null
        ? `The original fall began at ${seconds(fall)}. The override avoided a fall through 6 s.`
        : `The original fall began at ${seconds(fall)}. With the override it began at ${seconds(alternative.fallAt)}.`
  inspectPlots(dialog, {
    panels,
    tick: fall,
    source: 'Recorded simulations',
    intro: `<h2>Would 20 cm/s prevent the fall?</h2>
      <p class="sequence">${result}</p>
      <p>Both runs used Update with 60 ms of sensor lag from ${seconds(at)}. At ${seconds(fork)}, the override replaced the zero request with 20 cm/s through the finish. The unchanged rerun matched.</p>`,
    jumps: [
      ['requestTick', 'Override', fork],
      ['splitTick', 'Motion split', first],
      ['fallTick', alternative.fallAt === fall ? 'Fall onset' : 'Original fall', fall]
    ],
    note: 'The orange line marks the tilt threshold. A fall begins at the first of five consecutive samples at or above 68.8° (rounded). We chose the final stretch of zero requests after observing this walk. An earlier change remains untested here.'
  })
}

export function offerRequestReview(box, { candidate }, dialog, pause) {
  const curve = curves.find(
    (c) => c.at === candidate.identity.at && c.original.traceHash === candidate.traceHash
  )
  if (!curve || curve.original.fallAt == null) return
  const button = document.createElement('button')
  button.id = 'testRequest'
  button.textContent = 'What if Update kept asking for 20 cm/s? ↗'
  button.setAttribute('aria-haspopup', 'dialog')
  button.onclick = () => {
    pause()
    inspectRequest(dialog, curve)
  }
  box.querySelector('#pairLead').after(button)
}
