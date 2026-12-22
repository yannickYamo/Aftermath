import { lengthLabel } from './motion-print.js'

function coordinate(meters) {
  const cm = Math.abs(meters * 100).toFixed(1)
  return (Number(cm) === 0 ? '' : meters < 0 ? '−' : '+') + cm
}

// Camera metadata stays in the same coordinate system when switching
// between perspective and top view. A velocity split can have zero gap.
export function positionLabel(a, b) {
  if (!b) return 'X ' + coordinate(a.xpos[3]) + '   Y ' + coordinate(a.xpos[4]) + ' cm'
  const delta = (k) => a.xpos[k] - b.xpos[k]
  return 'Trunk gap ' + lengthLabel(1000 * Math.hypot(delta(3), delta(4), delta(5)))
}

export function viewRail(stage) {
  const camera = stage.querySelector('#cameraName')
  const position = stage.querySelector('#position')
  return (a, b, first, in3d) => {
    const split = !!b && a.tick >= first
    const name = (in3d ? 'Track' : 'Top') + (b ? (split ? ' / Split' : ' / Paired') : ' / Trunk')
    if (camera.textContent !== name) camera.textContent = name
    stage.toggleAttribute('data-fork', split)
    const label = positionLabel(a, b)
    if (position.textContent !== label) position.textContent = label
  }
}
