import test from 'node:test'
import assert from 'node:assert/strict'
import { localModel } from '../experiments/long-local.js'
import { compilerFiles } from '../frontend/worker-model.js'

// Compile both copies in the same WASM module, using separate filesystem roots.
// Include the file copies to measure the entire compile stage on the worker path.
function compile(mj, files, root) {
  const start = performance.now()
  mj.FS.mkdir(root)
  mj.FS.mkdir(root + '/assets')
  for (const [name, bytes] of files) mj.FS.writeFile(root + '/' + name, bytes)
  const model = mj.MjModel.mj_loadXML(root + '/scene_backlash.xml')
  return { model, ms: Math.round(performance.now() - start), bytes: Number(mj.mj_sizeModel(model)) }
}

function meshData(model, geom, field) {
  const id = model.geom_dataid[geom]
  if (id === -1) return null
  const at = model[field + 'adr'][id]
  const n = model[field + 'num'][id]
  return model[field].subarray(3 * at, 3 * (at + n))
}

test('the worker retains every contact shape and all inertial, motor and sensor parameters', async (ctx) => {
  const { mj, files } = await localModel()
  const key = 'robot_allcollisions_backlash.xml'
  const full = new Map(files)
  const serial = new TextDecoder()
    .decode(files.get(key))
    .replace('<compiler ', '<compiler usethread="false" ')
  full.set(key, new TextEncoder().encode(serial))
  const selected = await compilerFiles(files)
  assert.equal(files.size, 40)
  assert.equal(selected.size, 11)
  for (const [file, data] of selected) if (file !== key) assert.equal(data, files.get(file))
  // In repeated standalone probes alternate which model gets a cold compiler.
  const original = () => compile(mj, full, '/full')
  const worker = () => compile(mj, selected, '/worker')
  const [reference, reduced] = process.argv.includes('--worker-first')
    ? [worker(), original()].reverse()
    : [original(), worker()]
  const { model: before, ms, bytes } = reference
  const { model: after, ms: workerMs, bytes: workerBytes } = reduced
  try {
    ctx.diagnostic(JSON.stringify({ ms, workerMs, bytes, workerBytes }))
    // Mesh IDs and array offsets are local to each model. Compare the
    // physical data those IDs refer to, including all hull source vertices.
    const contacts = Array.from({ length: before.ngeom }, (_, i) => i).filter(
      (i) => before.geom_contype[i] || before.geom_conaffinity[i]
    )
    assert.equal(contacts.length, 12)
    assert.equal(after.ngeom, contacts.length)
    assert.equal(after.nmesh, 9)
    // dof_length estimates the angular length scale from body bounds,
    // which include visual geoms. Fail if sleeping is ever enabled.
    for (const model of [before, after]) {
      assert.equal(model.opt.enableflags & mj.mjtEnableBit.mjENBL_SLEEP.value, 0)
      assert.equal(model.nbody, 16)
      assert.equal(model.nv, 34)
      assert.equal(model.nu, 14)
    }
    const addressFields = new Set([
      'body_geomadr',
      'body_geomnum',
      'body_bvhadr',
      'body_bvhnum',
      'geom_dataid'
    ])
    for (const field of Object.getOwnPropertyNames(Object.getPrototypeOf(before))) {
      if (field === 'dof_length' || addressFields.has(field)) continue
      if (/^(body|actuator|jnt|dof|sensor)_/.test(field))
        assert.deepEqual(before[field], after[field], field)
      if (!field.startsWith('geom_')) continue
      const width = before[field].length / before.ngeom
      const expected = contacts.flatMap((i) =>
        Array.from(before[field].subarray(i * width, (i + 1) * width))
      )
      assert.deepEqual(Array.from(after[field]), expected, field)
    }
    for (const [i, source] of contacts.entries()) {
      for (const field of ['mesh_vert', 'mesh_face'])
        assert.deepEqual(meshData(before, source, field), meshData(after, i, field), field)
    }
  } finally {
    before.delete()
    after.delete()
  }
  await assert.rejects(compilerFiles(full), /Robot XML digest mismatch/)
  const missing = new Map(files)
  missing.delete('assets/sole_right.stl')
  await assert.rejects(compilerFiles(missing), /Missing collision mesh/)
})
