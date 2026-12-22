import { sha256 } from './replay.js'
import assets from '../backend/assets.lock.json' with { type: 'json' }

const root = 'src/mjlab_microduck/robot/microduck/'

// This transformation is specific to the reviewed XML. Its 15 bodies have
// explicit inertials and all 70 visual geoms have zero collision masks.
// Recheck those assumptions before adopting a new robot or scene revision.
const reviewed = {
  'robot_allcollisions_backlash.xml':
    '248c712e13258104ccab3f96c5cc47c7faa8f718f56f2c7de03efda653c8fb6b',
  'scene_backlash.xml': '9ad82184844332f3999a3bb4e634700e8d8010f9974744c16f9ac174243cf488'
}

export async function compilerFiles(files) {
  for (const [name, hash] of Object.entries(reviewed)) {
    if (assets.sha256[root + name] !== hash) throw Error('Review worker model for new assets')
    if (!files.has(name) || (await sha256(files.get(name))) !== hash)
      throw Error('Robot XML digest mismatch')
  }

  // Three.js retains the original CAD. Removing render-only definitions
  // *before* mj_loadXML avoids building collision trees for unused meshes.
  // Retain every mesh referenced by any other geom, including self contacts.
  const name = 'robot_allcollisions_backlash.xml'
  const xml = new TextDecoder().decode(files.get(name))
  const physical = xml.replace(/<geom type="mesh" class="visual" [^<>]*\/>/g, '')
  const used = new Set([...physical.matchAll(/ mesh="([^"]+)"/g)].map((match) => match[1]))
  const result = new Map()
  const meshes = physical.replace(/<mesh file="([^"]+)\.stl"\/>/g, (tag, mesh) => {
    if (!used.has(mesh)) return ''
    const file = 'assets/' + mesh + '.stl'
    if (!files.has(file)) throw Error('Missing collision mesh ' + file)
    result.set(file, files.get(file))
    return tag
  })
  if (used.size !== 9 || result.size !== used.size) throw Error('Unexpected collision mesh set')

  // This WASM build can deadlock on a nested worker join during mj_loadXML.
  const serial = meshes.replace('<compiler ', '<compiler usethread="false" ')
  result.set('scene_backlash.xml', files.get('scene_backlash.xml'))
  return result.set(name, new TextEncoder().encode(serial))
}
