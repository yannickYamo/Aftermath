import * as T from 'three'

// All distances are metres. These registration marks sit on an unbounded
// support surface. The ruled edges are visual references, never drop-offs.
function deckMarks() {
  const fixed = [], moving = [], hatches = []
  for (const side of [-1, 1]) {
    const z = side * 0.145
    for (let i = -26; i <= 72; ++i) {
      const x = i / 100
      const length = i % 5 ? 0.004 : 0.012
      fixed.push(x, 0, z, x, 0, z + side * length)
      // Broken mint stripes travel with the original in paired replay.
      if (i % 2) {
        moving.push(x, 0, z, x + 0.014, 0, z)
        hatches.push(
          x, 0, z, x + 0.008, 0, z, x + 0.016, 0, z + side * 0.008,
          x, 0, z, x + 0.016, 0, z + side * 0.008, x + 0.008, 0, z + side * 0.008
        )
      }
      if (i % 10 === 0) {
        fixed.push(x, -0.032, z, x, 0.032, z)
        for (let j = -3; j <= 3; ++j)
          fixed.push(x, j / 100, z, x + 0.006, j / 100, z)
        moving.push(x, 0, z, x, 0, z - side * 0.026)
      }
    }
    // The two opposed pointers meet at the same origin before the pulse.
    moving.push(0, 0, side * 0.08, 0.014, 0, side * 0.092,
                0, 0, side * 0.08, -0.014, 0, side * 0.092)
  }
  function geometry(points) {
    const buffer = new T.BufferGeometry()
    buffer.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    return buffer
  }
  const group = new T.Group()
  const datum = new T.LineSegments(
    geometry(fixed),
    new T.LineBasicMaterial({ color: 0xf2f1e8, transparent: true, opacity: 0.55, depthWrite: false })
  )
  datum.name = 'Fixed reference'
  const deck = new T.LineSegments(
    geometry(moving),
    new T.LineBasicMaterial({ color: 0x78dbcb, transparent: true, depthWrite: false })
  )
  deck.name = 'Moving platform'
  deck.add(new T.Mesh(
    geometry(hatches),
    new T.MeshBasicMaterial({
      color: 0x78dbcb, side: T.DoubleSide, transparent: true, opacity: 0.78, depthWrite: false
    })
  ))
  group.add(datum, deck)
  return { group, deck }
}

// Hex cells distinguish the adhesive treatment from the glossy slick floor.
// The highlight follows the robot. The hex pattern travels with the deck.
function adhesiveFloor() {
  const group = new T.Group()
  group.name = 'Sticky floor'
  const film = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      strength: { value: 0 },
      deckY: { value: 0 },
      other: { value: new T.Vector2() },
      paired: { value: false }
    },
    vertexShader: `
      varying vec2 local, ground;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        ground = world.xz;
        local = position.xy;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 local, ground;
      uniform float strength, deckY;
      uniform vec2 other;
      uniform bool paired;
      void main() {
        vec2 p = (ground + vec2(0., deckY)) * 36.;
        vec2 stepSize = vec2(1., 1.73205);
        vec2 a = abs(mod(p, stepSize) - stepSize * .5);
        vec2 b = abs(mod(p + stepSize * .5, stepSize) - stepSize * .5);
        vec2 cell = dot(a, a) < dot(b, b) ? a : b;
        float r = max(cell.x, dot(cell, vec2(.5, .866025)));
        float edge = smoothstep(.42 - fwidth(r), .49, r);
        float glow = 1. - smoothstep(.10, .40, length(local));
        if (paired) {
          float apart = length(ground - local * vec2(1., -1.) - other);
          glow *= 1. - smoothstep(.04, .15, apart) * (1. - smoothstep(.04, .14, distance(ground, other)));
        }
        vec3 honey = mix(vec3(.62,.135,.02), vec3(1.,.52,.11), edge);
        gl_FragColor = vec4(honey, (.15 + .19 * strength + .33 * edge) * glow);
        #include <colorspace_fragment>
      }`
  }))
  film.rotation.x = -Math.PI / 2
  film.renderOrder = -1
  group.add(film)
  // Pinned MJCF body IDs. Rings mark the ankle projections, not an inferred
  // pressure patch. Without a measured adhesive load the ring disappears.
  const marks = [6, 15].map((id) => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.028, 0.031, 36),
      new T.MeshBasicMaterial({ color: 0xffdc80, transparent: true, depthWrite: false })
    )
    ring.name = id === 6 ? 'Left adhesion' : 'Right adhesion'
    ring.rotation.x = -Math.PI / 2
    group.add(ring)
    return { ring, offset: 3 * id }
  })
  function seek(row, alternative, strength) {
    const { uniforms } = film.material
    // MuJoCo +Y maps to Three.js -Z. Ankle and trunk coordinates already
    // include the translation, so only the texture needs a lateral offset.
    const [y, z] = row.platform
    film.position.set(row.xpos[3], z + 0.0004, -row.xpos[4])
    uniforms.deckY.value = y
    uniforms.strength.value = strength / 8
    uniforms.paired.value = !!alternative
    if (alternative) uniforms.other.value.set(alternative.xpos[3], -alternative.xpos[4])
    for (let i = 0; i < marks.length; ++i) {
      const { ring, offset } = marks[i]
      const force = row.adhesion[i]
      ring.visible = force > 0
      if (!ring.visible) continue
      ring.position.set(row.xpos[offset], z + 0.001, -row.xpos[offset + 1])
      ring.scale.setScalar(1 + force / 16)
    }
  }
  return { group, seek }
}

export function surfaceArt(grid, floor) {
  const group = new T.Group()
  const platform = deckMarks(), sticky = adhesiveFloor()
  group.add(platform.group, sticky.group)
  function seek(row, original, alternative) {
    const setting = original?.identity.event ?? original?.identity
    const active = !!row && !!setting && row.tick >= setting.at
    platform.group.visible = active && (original.scenario === 'platform' || (original.scenario === 'compound' && setting.yMm != null))
    sticky.group.visible = active && (original.scenario === 'sticky' || (original.scenario === 'compound' && setting.adhesionN != null))
    // World poses already include platform displacement. Only move the
    // support grid beneath the single walk. In review the solid walk owns
    // the static floor, while the mint marks still follow the original.
    const moving = platform.group.visible && (!alternative || alternative.platform?.some(Boolean))
    grid.position.set(0, moving ? row.platform[1] : 0, moving ? -row.platform[0] : 0)
    floor.position.copy(grid.position)
    if (platform.group.visible) {
      const onset = original.rows[setting.at].xpos
      platform.group.position.set(onset[3], 0, -onset[4])
      platform.deck.position.set(0, row.platform[1], -row.platform[0])
    }
    if (sticky.group.visible) sticky.seek(row, alternative, setting.adhesionN)
  }
  seek()
  return { group, seek }
}
