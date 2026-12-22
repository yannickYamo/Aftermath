import {isDeepStrictEqual} from 'node:util'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'

const scenarios=['clean','push','slip','delay','combined']
const policies=['base','rule','learned']
const rule=[1.15,2,.04]
const searchSeed=16813, scheduleSeed=8279
function random(seed){
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
}
const rng=random(scheduleSeed)
const ticks=Array.from({length:76},(_,i)=>65+i)
for(let i=ticks.length-1;i>0;i--){
  const j=Math.floor(rng()*(i+1))
  ;[ticks[i],ticks[j]]=[ticks[j],ticks[i]]
}
export const split={train:ticks.slice(0,2),validation:ticks.slice(2,4),locked:ticks.slice(4,24)}

export function score(rows){
  if(rows.length!==301)throw Error('Incomplete episode')
  let dwell=0,fallAt=null
  for(const [i,{tick,tilt}] of rows.entries()){
    if(tick!==i)throw Error("Tick discontinuity")
    if(!Number.isFinite(tilt)||tilt<0||tilt>Math.PI)throw Error('Invalid tilt')
    dwell=tilt>=1.2?dwell+1:0
    if(dwell===5 && fallAt===null)fallAt=tick-4
  }
  const x=rows.at(-1).qpos[0]-rows[0].qpos[0],y=rows.at(-1).qpos[1]
  if(!Number.isFinite(x+y))throw Error('Invalid pose')
  return {x,y,fallAt,success:fallAt===null&&x>=.45&&Math.abs(y)<.2}
}
function reward(rows){
  // Continuous progress and stability objective independent of release thresholds.
  const {x,y}=score(rows)
  return Math.min(1.2,x)-.5*Math.abs(y)-rows.reduce((sum,r)=>sum+r.tilt,0)/rows.length
}
function mean(xs){return xs.reduce((a,b)=>a+b,0)/xs.length}
export function summarize(group,baseline){
  const n=group.length
  if(!n||n!==baseline.length||group.some((r,i)=>r.at!==baseline[i].at||r.scenario!==baseline[i].scenario))
    throw Error('Mismatched onsets')
  const success=group.filter(r=>r.success).length
  const p=success/n,z=1.96,k=z*z/n,d=z*Math.sqrt((p*(1-p)+k/4)/n)
  const losses=group.filter((r,i)=>!r.success&&baseline[i].success).length
  const wins=group.filter((r,i)=>r.success&&!baseline[i].success).length
  const {scenario,policy}=group[0]
  const at=group.toSorted((a,b)=>a.x-b.x)[Math.floor((n-1)/2)].at
  const falls=group.filter(r=>r.fallAt!==null).length
  return {scenario,policy,n,success,at,wins,losses,falls,meanX:mean(group.map(r=>r.x)),
    low:n===1?0:Math.max(0,(p+k/2-d)/(1+k)),high:n===1?1:Math.min(1,(p+k/2+d)/(1+k))}
}
export function aggregate(trials){
  const count=1+(scenarios.length-1)*split.locked.length
  if(!Array.isArray(trials)||trials.length!==count*policies.length)throw Error('Incomplete coverage')
  for(const {x,y,fallAt,success,reward} of trials){
    if(![x,y,reward].every(Number.isFinite)||
      (fallAt!==null&&(!Number.isInteger(fallAt)||fallAt<0||fallAt>296))||
      success!==(fallAt===null&&x>=.45&&Math.abs(y)<.2))throw Error('Invalid trial result')
  }
    const cells=scenarios.flatMap(s=>{
      const get=p=>trials.filter(t=>t.scenario===s&&t.policy===p)
      return policies.map(p=>{
        const group=get(p)
        if(!isDeepStrictEqual(group.map(t=>t.at),s==='clean'?[100]:split.locked))
          throw Error('Incomplete or unpaired schedule')
        return summarize(group,get('base'))
      })
    })
    const totals=policies.map(policy=>{
      const group=cells.filter(c=>c.policy===policy)
      return {policy,n:group.reduce((n,c)=>n+c.n,0),success:group.reduce((n,c)=>n+c.success,0),
        worst:Math.min(...group.map(c=>c.success/c.n))}
    })
  if(cells.some(c=>!Number.isFinite(c.meanX)))throw Error('Invalid distance')
  return {cells,totals}
}

// Only consider review after reconstructing every paired comparison from trials.
export function gate(cells,trials,totals){
  try{
    if(!isDeepStrictEqual({cells,totals},aggregate(trials)))return 'Hold'
  }catch{return 'Hold'}
  const total=p=>cells.filter(c=>c.policy===p).reduce((s,c)=>s+c.success,0)
  if(cells.some(c=>c.policy==='learned'&&(c.losses>0||!c.success)))return 'Hold'
  return total('learned')>Math.max(total('base'),total('rule'))?'Review':'Hold'
}

if(!isMainThread){
  const {setup}=await import('./local.js')
  const {run}=await setup()
  parentPort.on('message',async ({scenario,at,weights})=>{
    const {rows}=await run(scenario,{at,weights})
    parentPort.postMessage({...score(rows),reward:reward(rows)})
  })
}else if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const workers=Array.from({length:4},()=>new Worker(new URL(import.meta.url)))
  async function batch(tasks){
    let next=0
    const out=[]
    await Promise.all(workers.map(async w=>{
      while(next<tasks.length){
        const i=next++,t=tasks[i]
        const result=await new Promise(resolve=>{
          w.once('message',resolve)
          w.postMessage(t)
        })
        out[i]={scenario:t.scenario,policy:t.policy,at:t.at,...result}
        if((i+1)%40===0)console.log('Batch',i+1,'/',tasks.length)
      }
    }))
    return out
  }
  const jobs=(onsets,policy,weights,includeCombined=false)=>
    scenarios.slice(0,includeCombined?5:4).flatMap(scenario=>
      (scenario==='clean'?[100]:onsets).map(at=>({scenario,policy,weights,at})))
  try{
    const draw=random(searchSeed)
    const candidates=Array.from({length:8},()=>[1+.3*draw(),.2+4*draw(),.12*draw()])
    async function rank(pool,onsets){
      const scores=await batch(pool.flatMap((w,i)=>jobs(onsets,i,w)))
      return pool.map((weights,i)=>({weights,reward:mean(scores.filter(r=>r.policy===i).map(r=>r.reward))}))
        .sort((a,b)=>b.reward-a.reward)
    }
    const train=await rank(candidates,split.train)
    const validation=await rank(train.slice(0,2).map(c=>c.weights),split.validation)
    const weights=validation[0].weights
    console.log('Selected',weights)
    const trials=await batch(policies.flatMap(p=>jobs(split.locked,p,{rule,learned:weights}[p],true)))
    const {cells,totals}=aggregate(trials)
    const summary={weights,rule,recommendation:gate(cells,trials,totals),cells,totals}
    const hashes=Object.fromEntries(['frontend/runtime.js','frontend/contract.js','frontend/replay.js','frontend/velstand.js','backend/assets.lock.json',
      'backend/runtime.lock.json','experiments/local.js','experiments/evaluate.js'].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))
    const save=(p,r)=>writeFileSync(p,JSON.stringify(r,null,2)+'\n')
    save('reports/robustness.json',{...summary,hashes,node:process.version,searchSeed,scheduleSeed,split,train,validation,trials,
      limits:'One deterministic clean run per policy. Clean interval [0,1] means no uncertainty estimate. Disturbance intervals are descriptive Wilson 95% over sampled onset ticks only. One training search. No hardware inference.'})
    save('frontend/results.json',summary)
    console.table(totals)
  }finally{await Promise.all(workers.map(w=>w.terminate()))}
}
