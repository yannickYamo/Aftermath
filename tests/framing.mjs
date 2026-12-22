import { readFileSync } from 'node:fs'
import { checkFraming } from './check-framing.mjs'

const { map, ...trials } = JSON.parse(readFileSync('.artifacts/trials.json'))
const scenes = map.map((r, i) => ['cell' + i, r.rows])
for (const [name, entry] of Object.entries(trials)) {
  scenes.push([name, entry.original.rows])
  if (name !== 'clean')
    scenes.push([
      name + ' comparison',
      (entry.alternative ?? trials.clean.original).rows,
      entry.original.rows
    ])
}

const extended = JSON.parse(readFileSync('.artifacts/long-trials.json'))
for (const [name, entry] of Object.entries(extended)) {
  scenes.push(['long ' + name, entry.original.rows])
  if (entry.control) scenes.push([
    'long ' + name + ' comparison',
    (entry.alternative ?? extended.clean.original).rows,
    entry.original.rows
  ])
}

checkFraming(scenes)
