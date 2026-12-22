// Run the official browser checks separately from the detector experiment.
// Never put screenshots or the tool's internal review files in dist/.
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const skill = resolve(process.env.POMERANIAN_DIR || '../pomeranian/skills/pomeranian')
const cwd = resolve('.artifacts/pomeranian-browser')
mkdirSync(cwd, { recursive: true })
const run = spawnSync(
  process.execPath,
  [
    resolve(skill, 'scripts/measure.mjs'),
    resolve('dist/index.html'),
    '--widths',
    '1440x900,900x900,390x844,320x800',
    '--ready',
    '#play:enabled',
    '--timeout',
    '60',
    '--steps',
    resolve('tests/pomeranian.walk.mjs'),
    '--axe',
    '--full',
    '--shots',
    'shots',
    '--summary',
    'summary.md'
  ],
  { cwd, stdio: 'inherit', env: { ...process.env, POMERANIAN_DIR: skill } }
)
if (run.error) throw run.error
process.exitCode = run.status ?? 2
