import {assert,mockHost,mountWorker,test} from 'orca/testing'
import * as entry from './worker'
import {moduleFor} from './worker'
import type {Adapter} from './controller.mjs'
import type {Snapshot} from './protocol'

function lab(){
 const log:string[]=[]
 let status:Snapshot['desktop']='ready',edge:Snapshot['edge']='online',relay:Snapshot['relay']='ready',alive=false
 const fixture:Adapter={
  acquire(){log.push('lock');return {valid:()=>true,release(){log.push('unlock')}}},
  async verify(){log.push('verify');return 'tested-service'},
  launch(e){
   assert.equal(e,'tested-service')
   log.push('spawn')
   alive=true
   return {async ready(){},async check(){return status==='ready'?'ok':'offline'},async stop(){if(alive)log.push('stop');alive=false}}
  },
  async desktop(){return status},async relay(){return relay},async probe(){return edge},
  async copy(){log.push('copy')}
 }
 return {log,fixture,alive:()=>alive,
  offline:()=>{status='window'},unplug:()=>{edge='down';relay='offline'},restore:()=>{status='ready';edge='online';relay='ready'}}
}
const caller={panel:'control'}
const host=()=>mockHost({capabilities:['storage:own']})
const wait=async(ok:()=>boolean)=>{
 for(let i=0;i<120;i++){if(ok())return;await new Promise(r=>setTimeout(r,25))}
 assert.ok(ok())
}
test('official offline entry will not acquire a real lock, access the internet, or launch the app',async()=>{
 const h=host(),w=await mountWorker(entry,{host:h})
 try{
  const s=await w.request('assistant.state')
  assert.equal(s.local,'unavailable')
  assert.equal(s.owned,false)
  await assert.rejects(w.request('assistant.copy',{generation:s.generation},caller))
  assert.ok(h.calls.every(c=>['storage.get','statusBar.update'].includes(c.method)))
 }finally{await w.deactivate()}
})
test('activation without a panel starts exactly once; status item matches readiness; no automatic browser',async()=>{
 const a=lab(),h=host(),w=await mountWorker(moduleFor(()=>a.fixture),{host:h})
 try {
  await wait(()=>a.alive()&&JSON.stringify(h.callsOf('statusBar.update').at(-1)).includes('本机在线'))
  assert.deepEqual(a.log,['lock','verify','spawn'])
  assert.deepEqual(h.callsOf('shell.openExternal'),[])
  assert.equal(await w.command('assistant.refresh'),'本机在线 · 外网可达 · 聊天依赖就绪')
  a.offline()
  assert.equal(await w.command('assistant.refresh'),'本机桌面离线 · 外网可达 · 桌面窗口不可用')
  assert.ok(a.alive())
  a.restore()
  assert.equal(await w.command('assistant.refresh'),'本机在线 · 外网可达 · 聊天依赖就绪')
  assert.deepEqual(w.logs,[]);assert.deepEqual(w.refusals,[])
 }finally{await w.deactivate()}
 assert.deepEqual(a.log,['lock','verify','spawn','stop','unlock'])
})
test('one on/off preference survives a reload, paused does not start any process',async()=>{
 const a=lab(),h=host(),worker=moduleFor(()=>a.fixture),w=await mountWorker(worker,{host:h})
 try{
  await wait(a.alive)
  const {generation,epoch}=await w.request('assistant.state')
  const stopped=await w.request('assistant.control',{run:false,generation,epoch},caller)
  assert.equal(stopped.local,'paused');assert.equal(a.alive(),false)
  assert.deepEqual(h.data().storage,{'auto-local-v1':false})
 }finally{await w.deactivate()}
 const w2=await mountWorker(worker,{host:h})
 try{
  const s=await w2.request('assistant.refresh')
  assert.equal(s.local,'paused');assert.equal(a.alive(),false)
  const x=await w2.request('assistant.control',{run:true,generation:s.generation,epoch:s.epoch},caller)
  assert.equal(x.local,'online')
  assert.deepEqual(h.data().storage,{'auto-local-v1':true})
 }finally{await w2.deactivate()}
})
test('missing or corrupted permission state fails closed',async()=>{
 for(const h of [mockHost({capabilities:[]}),mockHost({capabilities:['storage:own'],storage:{'auto-local-v1':'bad'}})]){
  const a=lab(),w=await mountWorker(moduleFor(()=>a.fixture),{host:h})
  try{
   const s=await w.request('assistant.refresh')
   assert.equal(s.local,'storage');assert.deepEqual(a.log,[])
   await assert.rejects(w.request('assistant.control',{run:true,generation:s.generation,epoch:s.epoch},caller))
  }finally{await w.deactivate()}
 }
})
test('only the contribution can control the service and copy a fixed URL; stale and extended messages fail',async()=>{
 const a=lab(),h=host(),w=await mountWorker(moduleFor(()=>a.fixture),{host:h})
 try{
  await wait(a.alive)
  const {generation,epoch}=await w.request('assistant.state')
  await assert.rejects(w.request('assistant.control',{run:false,generation,epoch},{panel:'unrelated'}))
  await assert.rejects(w.request('assistant.control',{run:false,generation:'old',epoch},caller))
  await assert.rejects(w.request('assistant.control',{run:false,generation,epoch:epoch-1},caller))
  const q={run:true,generation,epoch,role:'edge'}
  await assert.rejects(w.request('assistant.control',q,caller))
  await assert.rejects(w.request('assistant.copy',{generation},{panel:'unrelated'}))
  const inp={generation,value:'arbitrary'}
  await assert.rejects(w.request('assistant.copy',inp,caller))
  assert.equal(await w.request('assistant.copy',{generation},caller),true)
  assert.deepEqual(a.log,['lock','verify','spawn','copy'])
  assert.deepEqual(h.callsOf('storage.set'),[])
 }finally{await w.deactivate()}
})
test('a delayed cancellation from the waiting panel cannot stop a newly acquired service',async()=>{
 const a=lab(),h=host()
 let held=true
 const fixture:Adapter={...a.fixture,acquire(){
  if(held)throw Object.assign(Error('held'),{code:'held'})
  return a.fixture.acquire()
 }}
 const w=await mountWorker(moduleFor(()=>fixture),{host:h})
 try{
  const s=await w.request('assistant.refresh')
  assert.equal(s.local,'held')
  held=false
  const up=await w.request('assistant.refresh')
  assert.equal(up.local,'online')
  assert.ok(up.epoch>s.epoch)
  await assert.rejects(w.request('assistant.control',{run:false,generation:s.generation,epoch:s.epoch},caller))
  assert.ok(a.alive())
  assert.deepEqual(h.callsOf('storage.set'),[])
 }finally{await w.deactivate()}
})
test('a delayed health check retains its original process until recovery',async()=>{
 const a=lab(),h=host()
 let delayed=false
 const fixture:Adapter={...a.fixture,launch(entry,lost){
  const p=a.fixture.launch(entry,lost)
  return {...p,async check(){
   if(delayed)throw Object.assign(Error('delayed'),{code:'timeout'})
   return p.check()
  }}
 }}
 const w=await mountWorker(moduleFor(()=>fixture),{host:h})
 try{
  await wait(a.alive);delayed=true
  const waiting=await w.request('assistant.refresh')
  assert.ok(waiting.owned);assert.equal(waiting.local,'unresponsive')
  delayed=false
  const healthy=await w.request('assistant.refresh')
  assert.equal(healthy.local,'online')
  assert.equal(healthy.epoch,waiting.epoch)
  assert.deepEqual(a.log,['lock','verify','spawn'])
 }finally{await w.deactivate()}
})
test('a disabled external entry is not reported as a problem',async()=>{
 const a=lab(),h=host()
 const fixture:Adapter={...a.fixture,async relay(){return 'disabled'},async probe(){return 'disabled'}}
 const w=await mountWorker(moduleFor(()=>fixture),{host:h})
 try{
  await wait(a.alive)
  assert.equal(await w.command('assistant.refresh'),'本机在线 · 桌面就绪')
  const last=h.callsOf('statusBar.update').at(-1) as {tone:string;tooltip:string}
  assert.equal(last.tone,'success');assert.ok(!last.tooltip.includes('外网'))
 }finally{await w.deactivate()}
})
