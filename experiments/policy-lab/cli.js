import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { evaluate, exportSupervisor, identify, replay } from './index.js'

const usage = `npm run --silent policy -- sample FILE.onnx [BIAS TILT GYRO]
npm run --silent policy -- check FILE.onnx
npm run --silent policy -- run FILE.onnx [clean|push|delay|slip|combined|all]
npm run --silent policy -- gate FILE.onnx
npm run --silent policy -- replay FILE.onnx REPORT.json [CASE]`
function read(path, max) {
  const info = statSync(path)
  if (!info.isFile() || info.size > max) throw Error('Expected a small local file')
  return readFileSync(path)
}

async function main([cmd, path, ...args]) {
  if (!path) throw Error(usage)
  if (cmd === 'sample' && [0, 3].includes(args.length)) {
    const bytes = exportSupervisor(args.length ? args.map(Number) : undefined)
    writeFileSync(path, bytes, { flag: 'wx' })
    return identify(bytes)
  }
  const bytes = read(path, 1024)
  if (cmd === 'check' && !args.length) return identify(bytes)
  if (cmd === 'run' && args.length <= 1) return evaluate(bytes, args[0])
  if (cmd === 'gate' && !args.length) {
    const report = await evaluate(bytes)
    if (report.evidence.outcome.status === 'Regression') process.exitCode = 2
    return report
  }
  if (cmd === 'replay' && [1, 2].includes(args.length))
    return replay(bytes, JSON.parse(read(args[0], 100000)), args[1])
  throw Error(usage)
}
try {
  const result = await main(process.argv.slice(2))
  process.stdout.write(JSON.stringify(result) + '\n')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
