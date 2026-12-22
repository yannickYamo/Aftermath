import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {inspect,digest} from '../backend/inspect.js'
import {simulator} from '../frontend/runtime.js'
import {network} from '../frontend/velstand.js'
import lock from '../backend/assets.lock.json' with {type:'json'}
import runtime from '../backend/runtime.lock.json' with {type:'json'}

function read(path,hash){
  const b=readFileSync('.artifacts/'+path)
  if(createHash('sha256').update(b).digest('hex')!==hash)throw Error('Digest mismatch: '+path)
  return new Uint8Array(b)
}
export async function setup(){
  const files=new Map()
  for(const [p,hash] of Object.entries(lock.sha256)){
    const b=read('rl/'+p,hash)
    if(p.startsWith('src/'))files.set(p.split('/microduck/')[1],b)
  }
  read('mujoco.js',runtime['mujoco.js'][1])
  const wasmBinary=read('mujoco.wasm',runtime['mujoco.wasm'][1])
  const {default:load}=await import('../.artifacts/mujoco.js')
  const mj=await load({wasmBinary})
  const {tensors}=inspect()
  const run=simulator(mj,files,61,network(tensors),digest,'velstand-js-1')
  return {run,tensors}
}
