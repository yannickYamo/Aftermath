import * as T from 'three'
import { HZ } from './contract.js'
import { forceVector } from './faults.js'
import { pushCue } from './overhead.js'

// Display annotations only. The input tape applies a horizontal force to
// the trunk and changes traction over the whole floor. Neither an actual
// hand collision nor fluid dynamics are present in the MuJoCo model.
function glove() {
  // Local millimetres. The index tip sits at the origin and the cuff extends
  // toward +Z, allowing each annotation to pivot around its point of impact.
  const hand = new T.Group()
  hand.name = 'Push'
  const enamel = (color) => new T.MeshStandardMaterial({ color, roughness: 0.55 })
  const ivory = enamel(0xfff6dd)
  const ink = enamel(0x10383e)
  const jade = enamel(0x009b91)
  const gold = enamel(0xffb216)
  const up = new T.Vector3(0, 1, 0)
  function part(geometry, color, x, y, z) {
    const mesh = new T.Mesh(geometry, color)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    hand.add(mesh)
    return mesh
  }
  const ball = new T.SphereGeometry(1, 20, 14)
  function finger(from, to, radius) {
    const a = new T.Vector3(...from)
    const b = new T.Vector3(...to)
    const tube = new T.CapsuleGeometry(radius, a.distanceTo(b), 6, 16)
    const phalanx = part(tube, ivory, 0, 0, 0)
    phalanx.position.lerpVectors(a, b, 0.5)
    phalanx.quaternion.setFromUnitVectors(up, b.sub(a).normalize())
  }
  part(ball, ivory, -3, -21, 86).scale.set(21, 34, 36)
  finger([0, -1, 72], [0, 0, 10], 10)
  // Three folded fingers, each curling toward the palm.
  for (let i = 0; i < 3; i++) {
    const y = -17 - i * 13
    const joint = [11, y, 49 + i * 5]
    finger([-6, y, 69 + i * 5], joint, 9 - i * 0.5)
    finger(joint, [18, y - 1, 69 + i * 4], 8.6 - i * 0.5)
  }
  finger([11, -9, 94], [23, -9, 76], 12)
  finger([23, -9, 76], [24, -18, 62], 11)
  // Rolled cuff, two narrow piped bands and a contrasting watch stud.
  function cuff(radius, depth, z, material) {
    const band = part(new T.CylinderGeometry(radius, radius, depth, 32), material, 0, -21, z)
    band.rotation.x = Math.PI / 2
  }
  cuff(27, 28, 123, ink)
  cuff(28, 5, 131, gold)
  cuff(28, 2, 115, ivory)
  part(new T.TorusGeometry(27, 4, 10, 32), jade, 0, -21, 109)
  part(ball, jade, 27, -21, 122).scale.set(3, 8, 8)
  part(ball, ivory, 29, -21, 122).scale.set(2, 4, 4)

  const pressure = new T.Group()
  pressure.name = 'Force applied'
  hand.add(pressure)
  const ray = new T.CapsuleGeometry(1.8, 11, 4, 8)
  const spark = new T.MeshBasicMaterial({ color: 0xf17429 })
  for (const angle of [-0.55, 0, 0.55]) {
    const mark = new T.Mesh(ray, spark)
    mark.rotation.x = 0.14 + angle
    mark.position.set(5, 26 * Math.cos(mark.rotation.x), 12 + 26 * Math.sin(mark.rotation.x))
    pressure.add(mark)
  }
  return { hand, pressure }
}

// A floor decal anchored to the support plane. Local ripples mark the
// onset of the friction change, independent of the duck's foot motion.
function wetFloor() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      age: { value: 0 },
      onset: { value: new T.Vector2() },
      traction: { value: 0 },
      other: { value: new T.Vector2() }
    },
    vertexShader: `
      varying vec2 ground;
      varying vec2 uvLocal;
      void main(){
        vec4 world = modelMatrix * vec4(position, 1.);
        ground = world.xz;
        uvLocal = position.xy;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 ground;
      varying vec2 uvLocal;
      uniform float age, traction;
      uniform vec2 onset, other;
      float ring(float radius, float d) {
        float width = max(0.002, fwidth(d));
        return 1. - smoothstep(0., width * 1.8, abs(d - radius));
      }
      void main(){
        vec2 p = ground - onset;
        float d = length(p);
        vec2 q = p * vec2(5., 7.);
        float wave = sin(q.x * 2. + sin(q.y * 3.))
                   + cos(q.y * 2.7 + q.x)
                   + .38 * sin(5.2 * q.y - 3. * q.x);
        float pool = smoothstep(-.6, -.46, wave);
        float shine = smoothstep(1.48, 1.6, wave);
        float rim = 1. - smoothstep(.05, .15, abs(wave + .55));
        float ripples = (ring(.05 + age * .18, d) + ring(.09 + age * .18, d))
                      * (1. - smoothstep(.25, 1.1, age));
        float glare = clamp(.85 * ripples + .55 * rim + .6 * shine, 0., 1.);
        vec3 water = mix(vec3(.014, .415, .55), vec3(.28, .79, .89), pool);
        float alpha = (.19 + .18 * pool + .42 * glare) * (1. - .48 * traction);
        // Leave the undisturbed walk on dry ground as the paths separate.
        alpha *= 1. - smoothstep(.35, .7, length(uvLocal));
        float separation = distance(ground - uvLocal * vec2(1.,-1.), other);
        alpha *= 1. - smoothstep(.04, .15, separation)
                    * (1. - smoothstep(.03, .14, distance(ground, other)));
        gl_FragColor = vec4(mix(water, vec3(1.), glare), alpha);
        #include <colorspace_fragment>
      }`
  })
  const surface = new T.Mesh(new T.PlaneGeometry(1.4, 1.4), material)
  surface.name = 'Slick floor'
  surface.rotation.x = -Math.PI / 2
  surface.renderOrder = -1
  return surface
}

// One revolution per second. The controller reads the earlier (amber) sample.
function sensorClock() {
  const face = new T.Group()
  face.name = 'Sensor lag'
  function add(geometry, color, z) {
    const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ color }))
    mesh.position.z = z
    face.add(mesh)
    return mesh
  }
  add(new T.CircleGeometry(0.022, 48), 0x10383e, 0)
  add(new T.RingGeometry(0.0195, 0.0205, 48), 0x65dfcb, 0.0001)
  const now = add(new T.PlaneGeometry(0.002, 0.016).translate(0, 0.008, 0), 0xffffff, 0.0003)
  const sensed = add(new T.PlaneGeometry(0.003, 0.013).translate(0, 0.0065, 0), 0xffcb30, 0.0005)
  add(new T.CircleGeometry(0.0024, 12), 0xffcb30, 0.0007)
  return { face, now, sensed }
}

export function disturbanceArt() {
  const group = new T.Group()
  const { hand, pressure } = glove()
  const { face, now, sensed } = sensorClock()
  const water = wetFloor()
  const uniforms = water.material.uniforms
  group.add(hand, water, face)
  function seek(row, original, alternative, camera) {
    hand.visible = pressure.visible = water.visible = face.visible = false
    if (!row || !original) return
    const { identity, rows } = original
    const setting = identity.event ?? identity
    if (row.lag > 0) {
      face.visible = true
      face.position.set(row.xpos[3] - 0.105, row.xpos[5] + 0.102, -row.xpos[4] + 0.064)
      if (camera) face.quaternion.copy(camera.quaternion)
      now.rotation.z = (-2 * Math.PI * row.tick) / HZ
      sensed.rotation.z = (-2 * Math.PI * (row.tick - row.lag)) / HZ
    }
    if (row.slick) {
      water.visible = true
      water.position.set(row.xpos[3], (row.platform?.[1] ?? 0) + 0.0004, -row.xpos[4])
      uniforms.age.value = (row.tick - setting.at) / HZ
      uniforms.traction.value = setting.friction
      const start = rows[setting.at].xpos
      // The deck starts with zero offset and positive Y moves toward -Z.
      uniforms.onset.value.set(start[3], -start[4] - (row.platform?.[0] ?? 0))
      if (alternative) uniforms.other.value.set(alternative.xpos[3], -alternative.xpos[4])
      else uniforms.other.value.set(100, 100)
    }
    const cue = pushCue(original, row)
    if (!cue) return
    const { anchor, gap, fromDeg, active } = cue
    hand.visible = true
    if (setting.fromDeg != null || setting.seed != null) {
      // Wrist is local +Z. Its offset opposes the applied force and the
      // MuJoCo +Y axis maps to Three.js −Z, independent of body yaw.
      const [fx, fy] = forceVector(1, fromDeg)
      const distance = 0.044 + 0.1 * gap
      hand.rotation.y = Math.atan2(-fx, fy)
      // A second pulse can arrive after a fall. Fit the palm and
      // curled fingers above the deck without displacing the fingertip.
      const height = anchor.xpos[5] + 0.005 - (anchor.platform?.[1] ?? 0)
      const size = T.MathUtils.clamp(height / 56, 0, 0.001)
      hand.scale.setScalar(size * (1 - T.MathUtils.smoothstep(gap, 0, 1)))
      hand.position.set(
        anchor.xpos[3] - fx * distance,
        anchor.xpos[5] + 0.005 + 0.04 * gap,
        -anchor.xpos[4] + fy * distance
      )
    } else {
      // The original fixed lateral example uses a three-quarter wrist pose.
      hand.rotation.y = -0.56
      hand.scale.setScalar(0.001 * (1 - T.MathUtils.smoothstep(gap, 0.65, 1)))
      hand.position.set(
        anchor.xpos[3] - 0.023 - 0.1 * gap * gap,
        anchor.xpos[5] + 0.005 + 0.04 * gap,
        -anchor.xpos[4] + 0.041 + 0.12 * gap
      )
    }
    pressure.visible = active
    pressure.scale.setScalar(0.75 + row.force * 0.05)
  }
  seek()
  return { group, seek }
}
