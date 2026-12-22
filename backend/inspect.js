// Read the pinned VelStand graph only. No executable model code or arbitrary ONNX operators.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const digest='ce894d30b3343036d499bfac1102bdaa58d59a21c1b58401ecb70fb6a2f63e0a'
function proto(bytes){
  let pos=0
  const fields={}
  function num(){
    let n=0,factor=1
    while(pos<bytes.length){
      const b=bytes[pos++]
      n+=factor*(b&127)
      if(b<128)return n
      factor*=128
    }
    throw Error('Truncated field')
  }
  while(pos<bytes.length){
    const tag=num(),kind=tag&7
    let value
    if(kind===0)value=num()
    else {
      const size=kind===2?num():kind===5?4:kind===1?8:-1
      assert(size>=0&&pos+size<=bytes.length)
      value=bytes.subarray(pos,pos+size)
      pos+=size
    }
    ;(fields[tag>>3]??=[]).push(value)
  }
  return fields
}
export function inspect(path='.artifacts/velstand.onnx'){
  const bytes=readFileSync(path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),digest)
  const model=proto(bytes),graph=proto(model[7][0])
  const meta=Object.fromEntries(model[14].map(proto).map(e=>[String(e[1][0]),String(e[2][0])]))
  const tensors=Object.fromEntries(graph[5].map(proto).map(t=>{
    assert.equal(t[2][0],1)
    const raw=t[9][0]
    return [String(t[8][0]),new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length))]
  }))
  const ops=graph[1].map(proto).map(n=>[String(n[4][0]),(n[5]||[]).map(proto).map(p=>[String(p[1][0]),p[2]?.[0].readFloatLE()??p[3]?.[0]])])
  return {meta,tensors,ops}
}
