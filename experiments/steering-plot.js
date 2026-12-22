// Draw every recorded pose. Equal x and y scaling preserves the plan view.
export function steeringPlot(traces, results) {
  const colors = ['#c3cdd0', '#ffcf60', '#7ce1d2']
  const names = ['Straight', 'Turn left', 'Turn right']
  const labels = []
  const marks = []
  function text(x, y, label, color = '#a3b2b6', size = 14, anchor = 'start') {
    labels.push(
      `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}">${label}</text>`
    )
  }
  function line(x, y, x2, y2, major = false) {
    marks.push(`<path d="M${x} ${y}L${x2} ${y2}" stroke="${major ? '#718489' : '#2b383b'}"/>`)
  }
  text(38, 36, 'AFTERMATH    /    LOCOMOTION     +     01', '#ffcf60', 13)
  text(38, 78, 'Where does a two-second turn take Microduck?', '#f3f4ee', 29)
  text(
    38,
    108,
    'VelStand    /    20 cm/s forward request    /    one dry start    /    50 Hz    /    every run repeated exactly'
  )
  text(38, 170, '01    Trunk path · top view', '#f3f4ee', 19)
  text(545, 170, '02    Trunk heading · degrees', '#f3f4ee', 19)
  const peak = Math.max(...traces.flat().map((p) => Math.abs(p.heading)))
  const limit = Math.ceil(peak / 10) * 10
  const t = (tick) => 585 + tick * 1.25
  const angle = (value) => 337 - (value * 120) / limit
  const x = (value) => 80 + value * 575
  const y = (value) => 353 - value * 575
  marks.push('<rect x="710" y="217" width="125" height="240" fill="#293332"/>')
  for (let i = -2; i <= 2; i++) {
    const a = angle((i * limit) / 2)
    line(585, a, 960, a, i === 0)
    text(572, a + 5, (i * limit) / 2, '#a3b2b6', 13, 'end')
    const b = y(i / 10)
    line(80, b, x(0.7), b, i === 0)
    text(67, b + 5, i * 10, '#a3b2b6', 13, 'end')
  }
  for (let i = 0; i <= 6; i++) {
    line(t(50 * i), 217, t(50 * i), 457, i === 2 || i === 4)
    text(t(50 * i), 494, i + ' s', '#a3b2b6', 13, 'middle')
  }
  for (let i = 0; i <= 7; i++) {
    line(x(i / 10), 238, x(i / 10), 468)
    text(x(i / 10), 494, String(i * 10), '#a3b2b6', 13, 'middle')
  }
  text(80, 213, 'Left (+) / right (−) in cm')
  text(482, 523, 'Forward (cm)', '#a3b2b6', 14, 'end')
  text(772, 204, 'Turn request', '#e0e9e5', 13, 'middle')
  text(960, 523, 'Time since reset', '#a3b2b6', 14, 'end')
  traces.forEach((points, i) => {
    const color = colors[i]
    const r = results[i]
    const plan = (p) => [x(p.x), y(p.y)]
    const yaw = (p, k) => [t(k), angle(p.heading)]
    for (const project of [plan, yaw]) {
      const dots = points.map((p, k) =>
        project(p, k)
          .map((n) => n.toFixed(2))
          .join(',')
      )
      marks.push(
        `<polyline points="${dots.join(' ')}" fill="none" stroke="${color}" stroke-width="2.1" ${i === 0 ? 'stroke-dasharray="5 3"' : ''}/>`
      )
      const [cx, cy] = project(points.at(-1), points.length - 1)
      marks.push(`<circle cx="${cx}" cy="${cy}" r="4" fill="${color}"/>`)
    }
    const col = 38 + i * 327
    text(col, 577, names[i] + '    /    ' + r.yawRate + ' rad/s', color, 17)
    text(
      col,
      606,
      r.headingAt4sDeg.toFixed(1) + '° at 4 s    →    ' + r.headingAt6sDeg.toFixed(1) + '° at 6 s',
      '#f3f4ee',
      15
    )
  })
  text(38, 655, 'Measured in MuJoCo. No target, camera or navigation controller was used.')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="682" viewBox="0 0 1024 682" font-family="DejaVu Sans,sans-serif">
  <title>Microduck steering response</title>
  <desc>Each turn request starts at two seconds and ends at four seconds. The left and right paths diverge. Heading continues to change after four seconds. The table below gives the measured endpoints.</desc>
  <rect width="1024" height="682" fill="#0e1315"/>
  ${marks.join('\n')}
  ${labels.join('\n')}
</svg>`
}
