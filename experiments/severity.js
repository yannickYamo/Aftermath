// Exploratory baseline sweep. Never enters candidate selection or release scoring.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {setup} from './local.js'
import {score,split} from './evaluate.js'

const {run}=await setup()
const onsets=[65,84,103,122,139]
if(onsets.some(t=>Object.values(split).flat().includes(t)))throw Error('Onset already used')
const hashes=Object.fromEntries(['experiments/severity.js','experiments/evaluate.js','frontend/runtime.js','frontend/contract.js','frontend/replay.js',
  'experiments/local.js','frontend/velstand.js','backend/runtime.lock.json','backend/assets.lock.json']
  .map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))
const cases=[
  ['push','forceN',[2,4,6,8]],
  ['slip','friction',[.8,.4,.2,.05]],
  ['delay','lagTicks',[2,4,6,8]]
]
const groups=[]
for(const [scenario,field,levels] of cases){
  for(const value of levels){
    const trials=[]
    for(const at of onsets){
      const {rows}=await run(scenario,{at,[field]:value})
      const measuredAt=rows.findIndex(r=>scenario==='push'?r.force>0:scenario==='delay'?r.lag>0:r.slick)
      const active=rows.slice(at,-1)
      if(measuredAt!==at)throw Error('Onset mismatch')
      if(scenario==='push'&&active.some((r,i)=>r.force!==(i<5?value:0)))throw Error('Incorrect push')
      if(scenario==='delay'&&active.some(r=>r.lag!==value))throw Error('Incorrect delay')
      let contactAt=null
      if(scenario==='slip'){
        contactAt=active.find(r=>r.contacts.length)?.tick
        if(contactAt===undefined||active.some(r=>r.contacts.some(f=>Math.abs(f-value)>1e-6)))
          throw Error('Contact mismatch')
      }
      trials.push({at,measuredAt,contactAt,...score(rows)})
    }
    const distances=trials.map(t=>t.x)
    const group={scenario,field,value,n:trials.length,success:trials.filter(t=>t.success).length,
      falls:trials.filter(t=>t.fallAt!==null).length,minX:Math.min(...distances),maxX:Math.max(...distances),trials}
    console.log(scenario,value,group.success,group.falls)
    groups.push(group)
  }
}
writeFileSync('reports/severity.json',JSON.stringify({
  policy:'base',node:process.version,hashes,onsets,
  target:{commandMetersPerSecond:.2,minimumForwardMeters:.45,maximumAbsoluteYExclusiveMeters:.2,fallTiltRadians:1.2,fallDwellTicks:5},
  limits:'Exploratory sweep at five fixed onsets outside training, validation and locked disturbances. No tuning. Onsets are control ticks of 20 ms. Slip contactAt is the first observed altered foot contact. Counts describe only these runs.',
  groups
},null,2)+'\n')
