import lock from '../backend/assets.lock.json' with {type:'json'}

import {AT, END, HOME, SCENARIOS, speedCommand, disturbance} from './contract.js'
import {traceHash, validate} from './replay.js'
const assert=(v,msg)=>{if(!v)throw Error(msg)}
export function simulator(mj,files,width,infer,policySHA256,evaluator,{vx=.2,lagSteps=4}={}){
  mj.FS.mkdir('/duck')
  mj.FS.mkdir('/duck/assets')
  for(const [name,bytes] of files)mj.FS.writeFile('/duck/'+name,bytes)
  const m=mj.MjModel.mj_loadXML('/duck/scene_backlash.xml')
  assert(m.nu===14 && m.nq===35 && m.nv===34,'Wrong backlash joint contract')
  m.opt.timestep=.005
  assert(m.opt.timestep===.005,'Physics timestep mismatch')
  const addresses=Array.from({length:14},(_,i)=>{
    const j=m.actuator_trnid[2*i]
    return [m.jnt_qposadr[j],m.jnt_dofadr[j]]
  })
  assert(addresses.every(([p,v],i)=>p===7+2*i && v===6+2*i),'Unexpected joint order')
  const gyro=m.sensor_adr[m.sensor('imu_ang_vel').id]
  const floor=m.geom('floor').id
  const feet=['left','right'].map(side=>m.geom(side+'_foot_collision').id)
  const trunk=m.body('trunk_base').id
  const identity={revision:lock.revision,assets:lock.sha256,policySHA256,width,engine:mj.mj_versionString(),evaluator,command:[vx,0,0],lagSteps,at:AT,dt:.005,decimation:4,scale:1}
  const input={data:new Float32Array(width)}
  const normal=[floor,...feet].map(id=>m.geom_friction[3*id])
  return async function run(scenario='clean',{at=AT,weights=null,forceN=8,friction=.05,lagTicks=8}={}){
    assert(Number.isFinite(forceN)&&forceN>=0,'Invalid lateral force')
    assert(Number.isFinite(friction)&&friction>0,'Invalid friction')
    assert(Number.isInteger(lagTicks)&&lagTicks>=0&&lagTicks<=at,'Invalid sensor lag')
    assert(Number.isInteger(at)&&at>=8&&at<END,'Invalid intervention time')
    assert(!weights||(weights.length===3&&weights.every(Number.isFinite)),'Invalid supervisor')
    assert(SCENARIOS.includes(scenario),'Unknown experiment')
    const config={...identity,at,weights,forceN,friction,lagTicks}
    const d=new mj.MjData(m)
    const rows=[],latency=[]
    const queue=Array.from({length:lagSteps},()=>HOME)
    let prev=new Float32Array(14)
    try{
      d.qpos.set([0,0,.125,1,0,0,0])
      addresses.forEach(([p],i)=>d.qpos[p]=HOME[i])
      d.ctrl.set(HOME)
      mj.mj_forward(m,d)
      for(let tick=0;tick<=END;tick++){
        assert(Math.abs(d.time-tick*.02)<1e-8,'Unexpected physics reset')
        const {force,lag,slick}=disturbance(scenario,tick,config)
        const sensed=Array.from(d.sensordata.slice(gyro,gyro+3))
        const rot=d.xmat.slice(9*trunk,9*trunk+9)
        sensed.push(-rot[6],-rot[7],-rot[8])
        addresses.forEach(([p],i)=>sensed.push(Math.fround(d.qpos[p])-HOME[i]))
        for(const [,v] of addresses)sensed.push(d.qvel[v])
        input.data.fill(0)
        input.data.set(lag?rows[tick-lag].sensed:sensed)
        input.data.set(prev,34)
        input.data[48]=speedCommand(input.data,vx,weights)
        const row={tick,time:d.time,qpos:[...d.qpos],qvel:[...d.qvel],act:[...d.act],warm:[...d.qacc_warmstart],
          xpos:[...d.xpos],xquat:[...d.xquat],sensed,obs:[...input.data],force,lag,slick,contacts:[],
          tilt:Math.acos(Math.min(1,Math.max(-1,rot[8])))}
        rows.push(row)
        if(tick===END)break
        const start=performance.now()
        prev=await infer(input.data)
        latency.push(performance.now()-start)
        assert(prev.length===14&&prev.every(Number.isFinite),'Invalid motor targets')
        row.action=[...prev]
        const target=HOME.map((v,i)=>v+prev[i])
        row.ctrl=[]
        d.xfrc_applied[trunk*6+1]=force
        for(const [i,id] of [floor,...feet].entries())m.geom_friction[3*id]=slick ? friction : normal[i]
        for(let sub=0;sub<4;sub++){
          queue.push(target)
          d.ctrl.set(queue.shift())
          row.ctrl.push(...d.ctrl)
          mj.mj_step(m,d)
          if(!d.ncon)continue
          const contacts=d.contact
          for(let i=0;i<d.ncon;i++){
            const c=contacts.get(i)
            if(c.geom.includes(floor)&&feet.some(id=>c.geom.includes(id)))row.contacts.push(c.friction[0])
            c.delete?.()
          }
          contacts.delete?.()
        }
        mj.mj_forward(m,d)
        if(tick%25===0)await new Promise(resolve=>setTimeout(resolve,0))
      }
      const record={scenario,identity:config,rows,latency,end:'horizon'}
      validate(record)
      record.traceHash=await traceHash(record)
      return record
    }finally{
      for(const [i,id] of [floor,...feet].entries())m.geom_friction[3*id]=normal[i]
      d.delete()
    }
  }
}
