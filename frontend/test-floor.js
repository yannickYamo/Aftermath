import * as T from 'three'

// One static line buffer, in metres. Painting the task bounds never adds
// collisions or changes friction. The finish score is still evaluated at end.
export function testFloor() {
  const grid = 0x495658,
    major = 0x626f70,
    register = 0x93a09d
  const gate = 0x7fbaad
  const points = [],
    colors = []
  const color = new T.Color()
  function line(x, y, u, v, paint) {
    points.push(x, 0, -y, u, 0, -v)
    color.set(paint)
    colors.push(color.r, color.g, color.b, color.r, color.g, color.b)
  }
  for (let i = -60; i <= 60; i++) {
    const p = i / 10
    const paint = i % 5 ? grid : major
    line(p, -6, p, 6, paint)
    line(-6, p, 6, p, paint)
    if (!(i % 2)) {
      for (let j = -10; j <= 10; j += 2) {
        const q = j / 10
        line(p - 0.006, q, p + 0.006, q, register)
        line(p, q - 0.006, p, q + 0.006, register)
      }
    }
  }
  for (const side of [-1, 1]) {
    // Half-centimetre ticks on the two rulers, with longer 5 and 10 cm marks.
    for (let i = -150; i <= 400; i++) {
      const x = i / 200
      const length = i % 10 ? 0.004 : i % 20 ? 0.009 : 0.016
      line(x, 0.218 * side, x, (0.218 + length) * side, i % 10 ? major : register)
    }
    for (let i = 0; i < 75; i++) {
      const start = 0.45 + i * 0.02
      line(start, 0.2 * side, start + 0.012, 0.2 * side, gate)
    }
    line(0, 0.2 * side, 0, 0.14 * side, register)
    line(0, 0.2 * side, 0.06, 0.2 * side, register)
    line(0.45, 0.2 * side, 0.45, 0.16 * side, gate)
  }
  for (let i = -8; i < 8; i++) line(0.45, i * 0.02, 0.45, i * 0.02 + 0.012, gate)
  // Forward bearings repeat in the world frame as the camera follows the walk.
  for (let i = -2; i <= 10; i++) {
    for (const side of [-1, 1]) {
      const x = i * 0.2
      line(x - 0.011, side * 0.01, x, 0, register)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return new T.LineSegments(
    geometry,
    new T.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    })
  )
}
