import * as T from 'three'
import { BOUNDS, ZONES, START, GOAL, TRIGGER_RADIUS } from './warehouse.js'
import { forceVector } from './faults.js'
import { pulseTicks } from './push-schedule.js'

const [left, bottom, right, top] = BOUNDS
const width = right - left,
  depth = top - bottom
const center = (left + right) / 2
const gold = 0xffce45,
  mint = 0x78dbcb

// Register the drawing with the floor in metres. One static texture carries
// all grid lines, keep-out stripes, labels and route dashes for a given plan.
function deckTexture(route) {
  const canvas = globalThis.document?.createElement('canvas')
  if (!canvas) return null
  canvas.width = 1500
  canvas.height = 900
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('The route drawing needs a 2D canvas.')
  const scale = canvas.width / width
  ctx.scale(scale, scale)
  ctx.translate(-left, top)
  ctx.fillStyle = '#253133'
  ctx.fillRect(left, -top, width, depth)
  ctx.lineWidth = 0.0017
  ctx.strokeStyle = '#38474a'
  ctx.beginPath()
  for (let x = -1; x <= 10; x++) {
    ctx.moveTo(x / 10, -top)
    ctx.lineTo(x / 10, -bottom)
  }
  for (let y = -3; y <= 3; y++) {
    ctx.moveTo(left, y / 10)
    ctx.lineTo(right, y / 10)
  }
  ctx.stroke()
  ctx.lineWidth = 0.004
  ctx.strokeStyle = '#738589'
  ctx.strokeRect(left, -top, width, depth)
  for (const [a, b, c, d] of ZONES) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(a, -d, c - a, d - b)
    ctx.strokeStyle = '#ff9277'
    ctx.stroke()
    ctx.clip()
    ctx.fillStyle = '#512f2b'
    ctx.fill()
    ctx.beginPath()
    for (let x = a - (d - b); x < c; x += 0.022) {
      ctx.moveTo(x, -b)
      ctx.lineTo(x + d - b, -d)
    }
    ctx.lineWidth = 0.009
    ctx.stroke()
    ctx.restore()
  }
  ctx.strokeStyle = '#acb8b7'
  ctx.lineWidth = 0.005
  ctx.setLineDash([0.021, 0.013])
  ctx.beginPath()
  for (const [x, y] of route) ctx.lineTo(x, -y)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.font = 'bold 30px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  function label(text, x, y, color) {
    ctx.save()
    ctx.translate(x, -y)
    ctx.scale(1 / scale, 1 / scale)
    ctx.fillStyle = color
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }
  route.forEach(([x, y], i) => {
    if (!i || i === route.length - 1) return
    ctx.beginPath()
    ctx.arc(x, -y, 0.022, 0, Math.PI * 2)
    ctx.fillStyle = '#dce3df'
    ctx.fill()
    label(i, x, y, '#101619')
  })
  for (const point of [START, GOAL]) {
    const [x, y] = point
    const dock = point === GOAL
    const color = dock ? '#7ee0cc' : '#c1ccca'
    ctx.beginPath()
    ctx.arc(x, -y, dock ? 0.1 : 0.05, 0, Math.PI * 2)
    ctx.fillStyle = dock ? '#245750' : '#344546'
    ctx.fill()
    ctx.strokeStyle = color
    ctx.stroke()
    label(dock ? 'DOCK' : 'START', x, y - (dock ? 0.14 : 0.09), color)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

// Cargo sits *inside* the scored boundaries. These display meshes never
// enter the solver. Stack and strap dimensions are deliberately illustrative.
function cargo() {
  const parts = []
  for (const [a, b, c, d] of ZONES) {
    const x = (a + c) / 2,
      z = -(b + d) / 2
    const w = c - a - 0.032,
      l = d - b - 0.032
    const add = (u, y, v, sx, sy, sz, color) => parts.push([u, y, v, sx, sy, sz, color])
    for (const side of [-1, 1]) add(x + side * w * 0.36, 0.006, z, 0.017, 0.012, l, 0x906645)
    add(x, 0.015, z, w, 0.006, l, 0xb28a62)
    // Two banded cartons on a slatted pallet, with a shipping label.
    for (const side of [-1, 1]) {
      const u = x + side * w * 0.25
      const h = side === 1 ? 0.067 : 0.084
      add(u, 0.018 + h / 2, z, w * 0.5 - 0.003, h, l - 0.004, 0xb98553)
      add(u, 0.0185 + h, z, 0.012, 0.001, l - 0.004, 0xeed2a3)
      add(u, 0.018 + h / 2, z + l / 2 - 0.001, 0.028, 0.023, 0.002, 0xf2e9ce)
      for (const dx of [-0.009, -0.003, 0.002, 0.009])
        add(u + dx, 0.018 + h / 2, z + l / 2 + 0.0005, 0.002, 0.014, 0.001, 0x364446)
    }
  }
  const boxes = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), parts.length)
  boxes.name = 'Cargo · visual boundary guides'
  boxes.castShadow = boxes.receiveShadow = true
  const matrix = new T.Matrix4()
  parts.forEach(([x, y, z, w, h, l, color], i) => {
    boxes.setMatrixAt(i, matrix.makeScale(w, h, l).setPosition(x, y, z))
    boxes.setColorAt(i, new T.Color(color))
  })
  return boxes
}

function trail(other) {
  const material = other
    ? new T.LineDashedMaterial({ color: mint, dashSize: 0.018, gapSize: 0.012 })
    : new T.LineBasicMaterial({ color: gold })
  const line = new T.Line(new T.BufferGeometry(), material)
  let previous
  function seek(trial, tick) {
    line.visible = !!trial
    if (!trial) return
    const { frames } = trial
    if (trial !== previous) {
      line.geometry.dispose()
      line.geometry = new T.BufferGeometry().setFromPoints(
        frames.map((f) => new T.Vector3(f.x, 0.002, -f.y))
      )
      if (other) line.computeLineDistances()
      previous = trial
    }
    // Match the chart exactly, including onset samples between 10 Hz frames.
    const i = frames.findLastIndex((f) => f.tick <= tick)
    line.geometry.setDrawRange(0, i + 1)
    return frames[i]
  }
  return { line, seek }
}

// A placed circle is a trigger region. The diamond is the actual entry
// point. A timed disturbance has only a diamond, starting at its onset.
function marker() {
  const ring = new T.Mesh(
    new T.RingGeometry(TRIGGER_RADIUS - 0.004, TRIGGER_RADIUS, 48),
    new T.MeshBasicMaterial()
  )
  ring.rotation.x = -Math.PI / 2
  const hit = new T.Mesh(
    new T.CircleGeometry(0.018, 4),
    new T.MeshBasicMaterial({ color: 0xff7759 })
  )
  hit.rotation.x = -Math.PI / 2
  function seek(h, tick) {
    const fired = h?.at != null && h.at <= tick
    ring.visible = !!h?.position
    hit.visible = fired && !!h.hit
    if (ring.visible) {
      ring.position.set(h.position[0], 0.003, -h.position[1])
      ring.material.color.setHex(fired ? 0xff7759 : 0xfda387)
    }
    if (hit.visible) hit.position.set(h.hit[0], 0.004, -h.hit[1])
  }
  return { ring, hit, seek }
}

// A fixed oblique surveying view keeps the dock and full route visible.
// For a wide screen the vertical span governs framing, and vice versa.
function wideCamera() {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
  camera.position.set(center + 0.48, 1.56, 2.1)
  camera.lookAt(center, 0.075, 0)
  const frame = new T.Box3()
  camera.updateMatrixWorld()
  const point = new T.Vector3()
  function add(x, y, z) {
    frame.expandByPoint(point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse))
  }
  function fit(trials) {
    frame.makeEmpty()
    for (const x of [left, right])
      for (const y of [bottom, top]) {
        add(x, -0.023, -y)
        add(x, 0.1, -y)
      }
    // Include the actual articulated bodies even for a fall near an edge.
    for (const { frames } of trials)
      for (const { xpos } of frames) {
        for (let i = 3; i < xpos.length; i += 3) add(xpos[i], xpos[i + 2], -xpos[i + 1])
      }
  }
  function resize(aspect) {
    const { min, max } = frame
    const h = Math.max(max.y - min.y + 0.15, (max.x - min.x + 0.15) / aspect) * 0.5
    const cx = (min.x + max.x) / 2,
      cy = (min.y + max.y) / 2
    camera.left = cx - h * aspect
    camera.right = cx + h * aspect
    camera.top = cy + h
    camera.bottom = cy - h
    camera.updateProjectionMatrix()
  }
  return { camera, fit, resize }
}

// Either trial can include an extra frame at a hazard trigger. Do not
// reveal a ghost just because one tape sampled a few ticks earlier.
function firstSplit([a, b], separated) {
  let j = 0
  for (const frame of a.frames) {
    while (b.frames[j]?.tick < frame.tick) j++
    const paired = b.frames[j]
    if (paired?.tick === frame.tick && separated(frame, paired)) return frame.tick
  }
  return a.tick === b.tick ? Infinity : Math.min(a.tick, b.tick)
}

// One modal borrows the existing WebGL context. Clone only the object
// hierarchy. CAD buffers and robot materials still belong to the main lab.
export function warehouseScene({ solid, ghost, pose, separated, frameCamera }) {
  const world = new T.Scene()
  const duck = solid.clone(),
    peer = ghost.clone()
  duck.name = 'Selected delivery'
  peer.name = 'Paired delivery'
  const key = new T.DirectionalLight(0xfff4d9, 2.45)
  key.position.set(center + 0.3, 1.2, 0.6)
  key.target.position.set(center, 0, 0)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, {
    left: -0.85,
    right: 0.85,
    top: 0.8,
    bottom: -0.8,
    near: 0.05,
    far: 4
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00018
  const rim = new T.DirectionalLight(0xc8f1ff, 1.8)
  rim.position.set(-3, 3, -3)
  world.add(duck, peer, key, key.target, rim, new T.HemisphereLight(0xe6faff, 0x9cafba, 1.65))
  const plinth = new T.Mesh(
    new T.BoxGeometry(width, 0.023, depth),
    new T.MeshStandardMaterial({ color: 0x314044 })
  )
  plinth.position.set(center, -0.012, 0)
  const floor = new T.Mesh(new T.PlaneGeometry(width, depth), new T.MeshBasicMaterial())
  floor.rotation.x = -Math.PI / 2
  floor.position.x = center
  const shadows = new T.Mesh(
    new T.PlaneGeometry(width, depth),
    new T.ShadowMaterial({ opacity: 0.52, depthWrite: false })
  )
  shadows.receiveShadow = true
  shadows.rotation.x = -Math.PI / 2
  shadows.position.set(center, 0.0002, 0)
  const selected = trail(false),
    other = trail(true)
  const markers = Array.from({ length: 4 }, marker)
  for (const m of markers) world.add(m.ring, m.hit)
  const arrow = new T.ArrowHelper(
    new T.Vector3(1, 0, 0),
    new T.Vector3(),
    0.12,
    0xff7759,
    0.04,
    0.04
  )
  world.add(plinth, floor, shadows, cargo(), other.line, selected.line, arrow)
  const wide = wideCamera()
  let plan, lastTrials, split, last
  function invalidate() {
    last = null
  }
  function seek({ route, trials, index, tick, view }, camera) {
    if (plan !== route) {
      floor.material.map?.dispose()
      floor.material.map = deckTexture(route)
      floor.material.needsUpdate = true
      plan = route
      invalidate()
    }
    if (lastTrials?.length !== trials.length || trials.some((t, i) => lastTrials[i] !== t)) {
      wide.fit(trials)
      split = trials.length === 2 ? firstSplit(trials, separated) : Infinity
      lastTrials = trials
      invalidate()
    }
    const trial = trials[index]
    const frame = selected.seek(trial, tick)
    const reference = other.seek(tick >= split ? trials[1 - index] : null, tick)
    const hazards = trial.hazards ?? []
    const push = hazards.find((h) => h.kind === 'push')
    const pushing =
      !!push?.effective && tick >= push.at && tick < push.at + pulseTicks && tick < trial.tick
    // The timeline runs at display cadence. Reuse the previous GPU frame
    // between recorded samples, including a pulse ending between samples.
    if (
      last?.frame === frame &&
      last.reference === reference &&
      last.view === view &&
      last.aspect === camera.aspect &&
      arrow.visible === pushing
    )
      return null
    last = { frame, reference, view, aspect: camera.aspect }
    pose(duck, frame)
    peer.visible = !!reference && separated(frame, reference)
    if (peer.visible) pose(peer, reference)
    markers.forEach((m, i) => m.seek(hazards[i], tick))
    arrow.visible = pushing
    if (arrow.visible) {
      const [x, y] = forceVector(1, push.fromDeg)
      arrow.setDirection(new T.Vector3(x, 0, -y))
      arrow.position.set(frame.xpos[3] - x * 0.17, frame.xpos[5], -frame.xpos[4] + y * 0.17)
    }
    if (view === 'follow') {
      const focus = duck.children[0].position
      frameCamera(camera, focus, focus)
      return camera
    }
    wide.resize(camera.aspect)
    return wide.camera
  }
  function dispose() {
    world.remove(duck, peer)
    floor.material.map?.dispose()
    key.shadow.dispose()
    world.traverse((node) => {
      if (node.isInstancedMesh) node.dispose()
      node.geometry?.dispose()
      node.material?.dispose()
    })
  }
  return { world, seek, invalidate, dispose }
}
