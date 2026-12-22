import { HZ } from './contract.js'
import { disturbanceArt } from './disturbance-art.js'
import { surfaceArt } from './platform-art.js'
import { testFloor } from './test-floor.js'
import * as T from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { indexedMesh } from './mesh-codec.js'
import { warehouseScene } from './warehouse-scene.js'

const numbers = (element, attr, fallback) =>
  (element.getAttribute(attr) || fallback).trim().split(/\s+/).map(Number)

function transform(object, element) {
  object.position.fromArray(numbers(element, 'pos', '0 0 0'))
  const [w, x, y, z] = numbers(element, 'quat', '1 0 0 0')
  object.quaternion.set(x, y, z, w).normalize()
}

// STL duplicates positions at every triangle. Preserve exact Float32 coordinates
// and winding. Flat-shaded materials derive face normals from screen derivatives.
export function compactSTL(source) {
  const positions = source.getAttribute('position')
  const vertices = positions.array
  const bits = new Uint32Array(vertices.buffer, vertices.byteOffset, vertices.length)
  const mask = 2 ** Math.ceil(Math.log2(positions.count * 2)) - 1
  const slots = new Uint32Array(mask + 1)
  const unique = new Float32Array(vertices.length)
  const index =
    positions.count < 65535 ? new Uint16Array(positions.count) : new Uint32Array(positions.count)
  let count = 0
  for (let i = 0; i < positions.count; i++) {
    const offset = 3 * i
    const x = vertices[offset],
      y = vertices[offset + 1],
      z = vertices[offset + 2]
    const hash =
      Math.imul(bits[offset], 73856093) ^
      Math.imul(bits[offset + 1], 19349663) ^
      Math.imul(bits[offset + 2], 83492791)
    let slot = (hash ^ (hash >>> 16)) & mask
    while (slots[slot]) {
      const start = 3 * (slots[slot] - 1)
      if (unique[start] === x && unique[start + 1] === y && unique[start + 2] === z) break
      slot = (slot + 1) & mask
    }
    if (!slots[slot]) {
      unique[3 * count] = x
      unique[3 * count + 1] = y
      unique[3 * count + 2] = z
      slots[slot] = ++count
    }
    index[i] = slots[slot] - 1
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(unique.slice(0, 3 * count), 3))
  geometry.setIndex(new T.BufferAttribute(index, 1))
  return geometry
}

// Follow XML preorder for this MJCF. Keep body nodes flat so that world-space
// simulation poses never inherit their parents' rotations twice.
export function robot(xmlString, assets) {
  const doc = new DOMParser().parseFromString(xmlString, 'application/xml')
  const nodes = [...doc.querySelectorAll('worldbody body')]
  if (!nodes.length) throw Error('Missing Microduck body tree')
  const loader = new STLLoader()
  const definitions = new Map()
  const geometries = new Map()
  const paints = new Map()
  for (const mesh of doc.querySelectorAll('asset mesh[file]')) {
    const file = mesh.getAttribute('file')
    definitions.set(mesh.getAttribute('name') || file.replace(/\.stl$/i, ''), mesh)
  }
  const root = new T.Group()
  root.rotation.x = -Math.PI / 2
  const bodies = new Map()
  for (const node of nodes) {
    const group = new T.Group()
    group.name = node.getAttribute('name')
    transform(group, node)
    const parent = bodies.get(node.parentElement)
    if (parent) group.applyMatrix4(parent.matrix)
    group.updateMatrix()
    bodies.set(node, group)
    root.add(group)
    for (const geom of node.children) {
      if (geom.tagName.toLowerCase() !== 'geom' || geom.getAttribute('class') !== 'visual') continue
      const name = geom.getAttribute('mesh')
      const def = definitions.get(name)
      if (!def) throw Error('Missing mesh definition: ' + name)
      if (!geometries.has(name)) {
        const path = 'assets/' + def.getAttribute('file')
        const bytes = assets.get(path)
        if (!bytes) throw Error('Missing CAD file: ' + path)
        const mesh = indexedMesh(bytes)
        let geometry
        if (mesh) {
          geometry = new T.BufferGeometry()
          // Scale mutates positions. Retain unscaled coordinates for scene retries.
          geometry.setAttribute('position', new T.BufferAttribute(mesh.floats.slice(), 3))
          geometry.setIndex(new T.BufferAttribute(mesh.indices, 1))
        } else {
          const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
          geometry = compactSTL(loader.parse(buffer))
        }
        geometry.scale(...numbers(def, 'scale', '1 1 1'))
        geometries.set(name, geometry)
      }
      // Lab enamel palette on the source visual meshes.
      const color = /shell|upper_leg|^neck$/.test(name)
        ? 0xffc612
        : /foot|ankle|jaw|mouth/.test(name)
          ? 0xff7815
          : /bearing|^leg$/.test(name)
            ? 0xa1acb2
            : /lens|noenoeil/.test(name)
              ? 0x080c14
              : 0x303842
      if (!paints.has(color))
        paints.set(
          color,
          new T.MeshStandardMaterial({
            flatShading: true,
            color,
            roughness: color === 0x080c14 ? 0.17 : 0.43,
            metalness: 0.1
          })
        )
      // Shadow vertex shaders still normalize this attribute even when
      // normal bias is zero. Fragment lighting uses the true face normal.
      paints.get(color).defaultAttributeValues = { normal: [0, 0, 1] }
      const mesh = new T.Mesh(geometries.get(name), paints.get(color))
      transform(mesh, geom)
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
  }
  return root
}

export function pose(root, { xpos, xquat }) {
  if (
    xpos.length !== 3 * (root.children.length + 1) ||
    xquat.length !== 4 * (root.children.length + 1)
  )
    throw Error('Microduck body count mismatch')
  root.children.forEach((body, i) => {
    const q = 4 * (i + 1)
    body.position.fromArray(xpos, 3 * (i + 1))
    body.quaternion.set(xquat[q + 1], xquat[q + 2], xquat[q + 3], xquat[q])
  })
}

// Unit quaternions q and -q describe identical rotations.
export function separated(a, b) {
  for (let i = 3; i < a.xpos.length; i++) if (Math.abs(a.xpos[i] - b.xpos[i]) > 1e-5) return true
  for (let i = 4; i < a.xquat.length; i += 4) {
    let same = 0,
      opposite = 0
    for (let j = i; j < i + 4; j++) {
      same += (a.xquat[j] - b.xquat[j]) ** 2
      opposite += (a.xquat[j] + b.xquat[j]) ** 2
    }
    if (Math.min(same, opposite) > 1e-8) return true
  }
  return false
}

export const labCamera = () => new T.PerspectiveCamera(31, 1, 0.012, 20)

export function frameCamera(camera, focus, other) {
  const x = (focus.x + other.x) / 2,
    z = -(focus.y + other.y) / 2
  const spread = Math.hypot(focus.x - other.x, focus.y - other.y)
  const scale = Math.max(1.04, 1.05 / camera.aspect) + spread * Math.max(1.5, 2.35 / camera.aspect)
  camera.position.set(0.48, 0.22, 0.59).multiplyScalar(scale)
  camera.position.x += x
  // Hold a steady horizon while walking, then lower the framing with the
  // trunk during a fall. Never move either robot to fit the camera.
  const center = 0.129 - Math.max(0, 0.095 - (focus.z + other.z) / 2) * 0.65
  camera.position.y += center
  camera.position.z += z
  camera.lookAt(x, center, z)
  return scale
}

// Use precomputed world positions so a seek renders exactly the same trail
// as playback. Geometry and line distances change once per experiment.
export function groundTrail(ghost) {
  const material = ghost
    ? new T.LineDashedMaterial({ color: 0x78dbcb, dashSize: 0.015, gapSize: 0.008 })
    : new T.LineBasicMaterial({ color: 0xffce45 })
  const path = new T.Line(new T.BufferGeometry(), material)
  path.frustumCulled = false
  const ring = new T.Mesh(
    new T.RingGeometry(0.042, 0.046, 48),
    new T.MeshBasicMaterial({
      color: material.color,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    })
  )
  ring.rotation.x = -Math.PI / 2
  const group = new T.Group()
  group.add(path, ring)
  let record, points, lengths
  function seek(trial, tick, first) {
    group.visible = !!trial && tick >= first
    if (!group.visible) {
      if (!trial) record = undefined
      return
    }
    if (record !== trial) {
      const count = trial.rows.length
      if (!points || points.count < count) {
        path.geometry.dispose()
        path.geometry = new T.BufferGeometry()
        points = new T.BufferAttribute(new Float32Array(count * 3), 3)
        lengths = new T.BufferAttribute(new Float32Array(count), 1)
        path.geometry.setAttribute('position', points)
        path.geometry.setAttribute('lineDistance', lengths)
      }
      let distance = 0
      for (const row of trial.rows) {
        const i = row.tick
        // During deck motion the free joint may be platform-relative.
        // The trail is always a world-space history of trunk projections.
        const x = row.platform ? row.xpos[3] : row.qpos[0]
        const y = row.platform ? row.xpos[4] : row.qpos[1]
        points.setXYZ(i, x, 0.001 + (row.platform?.[1] ?? 0), -y)
        if (i) {
          const prev = trial.rows[i - 1]
          distance += row.platform
            ? Math.hypot(x - prev.xpos[3], y - prev.xpos[4], row.platform[1] - prev.platform[1])
            : Math.hypot(x - prev.qpos[0], y - prev.qpos[1])
        }
        lengths.setX(i, distance)
      }
      points.needsUpdate = lengths.needsUpdate = true
      record = trial
    }
    const start = Math.max(first, tick - HZ)
    path.geometry.setDrawRange(start, tick - start + 1)
    ring.position.fromBufferAttribute(points, tick)
  }
  return { group, seek }
}

const mounted = new WeakMap()

export function scene(view, xmlString, assets) {
  mounted.get(view)?.()
  const solid = robot(xmlString, assets)
  const ghost = solid.clone()
  const teal = new T.MeshStandardMaterial({
    color: 0x52c5b7,
    emissive: 0x0f433f,
    flatShading: true,
    transparent: true,
    opacity: 0.48
  })
  ghost.traverse((m) => {
    if (m.isMesh) {
      m.material = teal
      m.castShadow = m.receiveShadow = false
    }
  })
  ghost.visible = false
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const world = new T.Scene(),
    camera = labCamera()
  const originalPath = groundTrail(true),
    alternativePath = groundTrail(false)
  const effects = disturbanceArt()
  world.add(originalPath.group, alternativePath.group, effects.group)
  world.add(solid, ghost, new T.HemisphereLight(0xf1fbff, 0x91a6af, 1.55))
  const key = new T.DirectionalLight(0xfff5dc, 2.55)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, {
    left: -0.35,
    right: 0.35,
    top: 0.35,
    bottom: -0.35,
    near: 0.05,
    far: 4
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00015
  world.add(key, key.target)
  const rim = new T.DirectionalLight(0xb5eaff, 2.45)
  rim.position.set(-3, 3, -3)
  world.add(rim)
  const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ opacity: 0.53, depthWrite: false }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const grid = testFloor()
  grid.renderOrder = -3
  floor.renderOrder = -2
  world.fog = new T.Fog(0x1b2426, 0.86, 2.6)
  const surface = surfaceArt(grid, floor)
  world.add(floor, grid, surface.group)
  view.replaceChildren(renderer.domElement)
  let last = [],
    guest = null,
    disposed = false
  function draw(a, b, context) {
    if (disposed) return
    last = [a, b, context]
    if (!guest) paint(a, b, context)
  }
  function paint(a, b, context) {
    if (guest && context?.trials && context.route) {
      guest.path ??= warehouseScene({ solid, ghost, pose, separated, frameCamera })
      const lens = guest.path.seek(context, camera)
      if (lens) renderer.render(guest.path.world, lens)
      return
    }
    if (a) pose(solid, b || a)
    ghost.visible = !!b && separated(a, b)
    if (ghost.visible) pose(ghost, a)
    originalPath.seek(b && context?.original, a?.tick, context?.first)
    alternativePath.seek(b && context?.alternative, a?.tick, context?.first)
    const focus = solid.children[0].position
    const other = ghost.visible ? ghost.children[0].position : focus
    const scale = frameCamera(camera, focus, other)
    effects.seek(a, context?.original, b, camera)
    surface.seek(a, context?.original, b)
    key.target.position.set(focus.x, 0.1, -focus.y)
    key.position.set(focus.x + 0.6, 1.2, 0.55 - focus.y)
    world.fog.near = scale * 0.9
    world.fog.far = scale * 2.6
    renderer.render(world, camera)
  }
  function resize() {
    const target = guest?.target ?? view
    const w = target.clientWidth,
      h = target.clientHeight
    if (!w || !h || disposed) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    restore()
  }
  const observer = new ResizeObserver(resize)
  // The modal borrows the existing renderer, meshes and GPU context. Keep
  // the main walk's pose independent even if it updates behind the dialog.
  draw.borrow = (target) => {
    if (guest || disposed || renderer.getContext().isContextLost()) throw Error('3D unavailable')
    const session = { target, frame: [] }
    const show = (...frame) => {
      if (guest !== session) return
      session.frame = frame
      paint(...frame)
    }
    show.dispose = () => {
      if (guest !== session) return
      session.path?.dispose()
      guest = null
      observer.unobserve(target)
      view.append(renderer.domElement)
      resize()
    }
    guest = session
    try {
      target.append(renderer.domElement)
      observer.observe(target)
      resize()
    } catch (error) {
      show.dispose()
      throw error
    }
    return show
  }
  draw.dispose = () => {
    if (disposed) return
    disposed = true
    guest?.path?.dispose()
    observer.disconnect()
    renderer.domElement.removeEventListener('webglcontextrestored', restore)
    const resources = new Set()
    world.traverse((node) => {
      if (node.geometry) resources.add(node.geometry)
      if (node.material) resources.add(node.material)
    })
    for (const resource of resources) resource.dispose()
    key.shadow.dispose()
    renderer.dispose()
    renderer.domElement.remove()
    mounted.delete(view)
    guest = null
    last = []
  }
  function restore() {
    guest?.path?.invalidate()
    if (!disposed && (!guest || guest.frame.length)) paint(...(guest?.frame ?? last))
  }
  renderer.domElement.addEventListener('webglcontextrestored', restore)
  mounted.set(view, draw.dispose)
  try {
    resize()
    observer.observe(view)
  } catch (error) {
    draw.dispose()
    throw error
  }
  return draw
}
