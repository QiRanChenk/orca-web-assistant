import {assert,mockHost,mountWorker,test} from 'orca/testing'
import * as entry from './worker'
import {moduleFor} from './worker'
import type {Adapter} from './controller.mjs'
import {rulebook} from './rulebook.mjs'
import {hostKind,pendingText} from './host.mjs'
import {allowed,desk,request,stateOf,FILE,type AdaptRecord,type Desk} from './adapt.mjs'
import {Controller} from './controller.mjs'
import {up} from './samples'
import rules from './rules.cjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {RuleOp,Snapshot} from './protocol'

function lab(){
 const log:string[]=[]
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'owa-rules-')))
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
  async copy(){log.push('copy')},
  rules:rulebook(home)
 }
 return {log,fixture,home,alive:()=>alive,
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

const sum=(c:string)=>c.repeat(64)
// 网页服务写下的最近被拦清单，全部为合成内容。
function report(home:string,rows:object[],name='blocked-menu.json'){
 const d=path.join(home,'文件规则')
 fs.mkdirSync(d,{recursive:true,mode:0o700})
 fs.writeFileSync(path.join(d,name),JSON.stringify(rows),{mode:0o600})
}
const row=(c:string,name:string,key='words:备份',more={})=>({hash:sum(c),size:9,name,at:1800000000000,why:'文件名含“备份”',key,fixed:false,...more})
const saved=(home:string)=>JSON.parse(fs.readFileSync(path.join(home,'文件规则','rules.json'),'utf8'))
test('rule changes are private, atomic, validated and take plain words only',async()=>{
 const {home}=lab(),book=rulebook(home),file=path.join(home,'文件规则','rules.json')
 assert.equal(book.view().standard,true);assert.equal(fs.existsSync(file),false)
 let v=await book.change({kind:'toggle',list:'words',text:'备份',on:false})
 assert.equal(v.standard,false);assert.equal(v.words.find(r=>r.text==='备份')?.on,false)
 assert.equal(fs.statSync(file).mode&0o777,0o600);assert.equal(fs.statSync(path.dirname(file)).mode&0o777,0o700)
 v=await book.change({kind:'add',list:'words',text:'  合同.*  底稿 '});assert.equal(v.words[0]?.text,'合同.* 底稿')
 v=await book.change({kind:'add',list:'endings',text:'.BAK'});assert.equal(v.endings[0]?.text,'bak')
 for(const op of [{kind:'add',list:'words',text:'合同.* 底稿'},{kind:'add',list:'words',text:' '},{kind:'add',list:'words',text:'a/b'},{kind:'add',list:'words',text:'字'.repeat(41)},
  {kind:'add',list:'endings',text:'a b'},{kind:'limit',mb:0},{kind:'limit',mb:2048},{kind:'release',id:sum('a')}])
  await assert.rejects(book.change(op as RuleOp),e=>(e as {code:string}).code==='refused'&&(e as {text:string}).text.length>5)
 for(const op of [null,{},{kind:'add',list:'released',text:'x'},{kind:'switch',name:'version',on:false},{kind:'switch',name:'hidden',on:'no'},{kind:'reset',extra:1},{kind:'path',path:'/x'}])
  await assert.rejects(book.change(op as never))
 v=await book.change({kind:'limit',mb:50});v=await book.change({kind:'switch',name:'hidden',on:false})
 assert.deepEqual([v.maxMB,v.hidden,v.password],[50,false,true])
 v=await book.change({kind:'remove',list:'words',text:'备份'});assert.equal(v.words.some(r=>r.text==='备份'),false)
 v=await book.change({kind:'reset'});assert.equal(v.standard,true)
 assert.deepEqual(fs.readdirSync(path.dirname(file)),['rules.json'])
})
test('concurrent saves from two panels keep every change',async()=>{
 const {home}=lab(),a=rulebook(home),b=rulebook(home)
 await Promise.all(Array.from({length:24},(_,i)=>(i%2?a:b).change({kind:'add',list:'words',text:'合成词'+i})))
 const d=saved(home)
 assert.equal(d.words.filter((r:{text:string})=>r.text.startsWith('合成词')).length,24);assert.ok(rules.valid(d))
})
test('one blocked file can be released and revoked; fixed protection cannot',async()=>{
 const {home}=lab(),book=rulebook(home)
 report(home,[row('a','示例备份.pdf'),row('b','私钥样本.txt','fixed',{fixed:true}),row('c','坏行.txt','x',{hash:'zz'})])
 report(home,[row('a','示例备份.pdf'),row('d','备份表.xlsx','words:备份',{at:1800000000009})],'blocked-connector.json')
 let v=book.view()
 assert.deepEqual(v.blocked.map(r=>[r.name,r.fixed]),[['备份表.xlsx',false],['示例备份.pdf',false],['私钥样本.txt',true]])
 v=await book.change({kind:'release',id:sum('a')})
 assert.deepEqual(v.released.map(r=>r.name),['示例备份.pdf']);assert.equal(v.blocked.some(r=>r.id===sum('a')),false)
 assert.deepEqual([saved(home).released[0].hash,saved(home).released[0].size],[sum('a'),9])
 await assert.rejects(book.change({kind:'release',id:sum('b')}));await assert.rejects(book.change({kind:'release',id:sum('e')}))
 v=await book.change({kind:'reset'});assert.equal(v.released.length,1)
 v=await book.change({kind:'revoke',id:sum('a')});assert.equal(v.released.length,0);assert.equal(v.blocked.some(r=>r.id===sum('a')),true)
 v=await book.change({kind:'toggle',list:'words',text:'备份',on:false});assert.deepEqual(v.blocked.map(r=>r.name),['私钥样本.txt'])
})
test('a damaged, widened or linked rule file falls back to the defaults and can be rebuilt',async()=>{
 const {home}=lab(),book=rulebook(home),file=path.join(home,'文件规则','rules.json')
 await book.change({kind:'switch',name:'password',on:false})
 for(const spoil of [()=>fs.writeFileSync(file,'{'),()=>fs.chmodSync(file,0o644),()=>{fs.renameSync(file,file+'.x');fs.symlinkSync(file+'.x',file)}]){
  spoil()
  const v=book.view();assert.deepEqual([v.damaged,v.standard,v.password],[true,true,true])
  const next=await book.change({kind:'switch',name:'password',on:false});assert.deepEqual([next.damaged,next.password],[false,false])
  assert.ok(fs.lstatSync(file).isFile());assert.equal(fs.statSync(file).mode&0o777,0o600)
 }
})
test('only the control panel can change rules; a refusal returns the latest view',async()=>{
 const a=lab(),h=host(),w=await mountWorker(moduleFor(()=>a.fixture),{host:h})
 try{
  await wait(a.alive)
  const {generation}=await w.request('assistant.state'),op:RuleOp={kind:'switch',name:'hidden',on:false}
  await assert.rejects(w.request('assistant.rules.change',{generation,op},{panel:'unrelated'}))
  await assert.rejects(w.request('assistant.rules.change',{generation:'old',op},caller))
  await assert.rejects(w.request('assistant.rules.change',{generation,op,path:'/tmp'} as never,caller))
  assert.equal((await w.request('assistant.rules')).hidden,true)
  const done=await w.request('assistant.rules.change',{generation,op},caller)
  assert.deepEqual([done.refused,done.view.hidden],['',false])
  const no=await w.request('assistant.rules.change',{generation,op:{kind:'limit',mb:-1}},caller)
  assert.ok(/1 到 1024/.test(no.refused));assert.equal(no.view.hidden,false)
  assert.deepEqual(h.callsOf('storage.set'),[]);assert.deepEqual(w.refusals,[])
 }finally{await w.deactivate()}
})

test('a newer patch release runs with a clear label; an unsupported one names the version and starts nothing',async()=>{
 for(const [v,kind] of [['__OWA_ORCA_VERSION__','tested'],['0.0.1','other'],['99.0.0','other'],['__OWA_ORCA_VERSION__-beta','other'],['<b>','other']])assert.equal(hostKind(v),kind)
 assert.equal(hostKind('1.4.10','1.4.9'),'newer');assert.equal(hostKind('1.4.9','1.4.10'),'other');assert.equal(hostKind('1.5.0','1.4.9'),'other')
 const a=lab(),h=host(),newer='__OWA_ORCA_VERSION__'.replace(/\d+$/,n=>String(Number(n)+1))
 const w=await mountWorker(moduleFor(()=>({...a.fixture,hostVersion:newer})),{host:h})
 try{
  await wait(a.alive)
  assert.equal(await w.command('assistant.refresh'),'本机在线 · 外网可达 · 聊天依赖就绪 · 新版本未完整验证')
  const s=await w.request('assistant.state');assert.equal(s.host,'newer');assert.equal(s.orca,newer)
 }finally{await w.deactivate()}
 const h2=host(),w2=await mountWorker(moduleFor(notify=>{notify(pendingText('99.0.0'),'99.0.0');return null}),{host:h2})
 try{
  const s=await w2.request('assistant.state');assert.equal(s.local,'unavailable');assert.equal(s.host,'other');assert.equal(s.orca,'99.0.0')
  assert.ok(JSON.stringify(h2.callsOf('statusBar.update')).includes('待适配 Orca 99.0.0'))
  assert.ok(w2.logs.some(x=>JSON.stringify(x).includes('Orca 已更新到 99.0.0，网页助手待适配')))
 }finally{await w2.deactivate()}
})

const bumped='__OWA_ORCA_VERSION__'.replace(/\d+$/,n=>String(Number(n)+1))
function requests(result:'sent'|'failed'|'unknown'='sent',saved:unknown=null){
 const bodies:any[]=[],marks:string[]=[];let record:any=saved,ready=true,broken=false
 const d:Desk={async ready(){return ready},async submit(b){marks.push(record?.state);bodies.push(b);return result}}
 return {bodies,marks,record:()=>record,wake:()=>{ready=true},sleep:()=>{ready=false},spoil:()=>{broken=true},
  help:{desk:d,pause:5,store:{async get(){if(broken)throw Error('store');return record},async set(r:AdaptRecord){if(broken)throw Error('store');record={...r}}}}}
}
test('a full stop after an Orca update is reported once by itself, with versions and failed checks only',async()=>{
 const q=requests();let c=new Controller(null,()=>{},'99.0.0',q.help)
 c.boot(true);await c.openHelp();await wait(()=>c.snapshot().adapt==='sent')
 assert.equal(q.bodies.length,1);assert.deepEqual(q.marks,['sending'],'recorded before it is sent')
 const body=q.bodies[0]!
 assert.deepEqual(Object.keys(body),['format','by','at','orca','web','plugin','stopped','issues'])
 assert.deepEqual([body.by,body.orca,body.stopped,body.issues],['auto',{verified:'__OWA_ORCA_VERSION__',installed:'99.0.0'},true,['版本号超出自检范围']])
 for(let i=0;i<4;i++)c.update({})
 await c.adapt('auto');await c.adapt('person');assert.equal(q.bodies.length,1);await c.close()
 // Another start, with the same Orca, sends nothing. A different Orca version is a new case.
 c=new Controller(null,()=>{},'99.0.0',q.help);c.boot(true);await c.openHelp();await new Promise(r=>setTimeout(r,40))
 assert.equal(q.bodies.length,1);assert.equal(c.snapshot().adapt,'sent');await c.close()
 c=new Controller(null,()=>{},'99.0.1',q.help);c.boot(true);await c.openHelp();await wait(()=>q.bodies.length===2);await c.close()
})
test('failed or unclear requests are never repeated by themselves; waiting for Orca sends nothing',async()=>{
 for(const result of ['failed','unknown'] as const){
  const q=requests(result);let c=new Controller(null,()=>{},'99.0.0',q.help)
  c.boot(true);await c.openHelp();await wait(()=>c.snapshot().adapt===result);c.update({});await c.close()
  c=new Controller(null,()=>{},'99.0.0',q.help);c.boot(true);await c.openHelp();await new Promise(r=>setTimeout(r,40));assert.equal(q.bodies.length,1)
  await c.adapt('person');assert.equal(q.bodies.length,2);assert.equal(q.bodies[1].by,'person');await c.close()
 }
 const late=requests();late.sleep();let c=new Controller(null,()=>{},'99.0.0',late.help);c.boot(true);await c.openHelp()
 await new Promise(r=>setTimeout(r,30));assert.equal(late.bodies.length,0);assert.equal(late.record(),null);late.wake();await wait(()=>late.bodies.length===1);await c.close()
 const never=requests();never.sleep();c=new Controller(null,()=>{},'99.0.0',never.help);c.boot(true);await c.openHelp();await new Promise(r=>setTimeout(r,400))
 assert.equal(never.bodies.length,0);assert.equal(never.record(),null);assert.equal(c.snapshot().adapt,'idle');await c.close()
 for(const damaged of ['text',{orca:'99.0.0'},{orca:'99.0.0',at:1,state:'other'}]){
  const q=requests('sent',damaged);c=new Controller(null,()=>{},'99.0.0',q.help);c.boot(true);await assert.rejects(c.openHelp());c.update({});assert.equal(q.bodies.length,0);await c.close()
 }
 const lost=requests();lost.spoil();c=new Controller(null,()=>{},'99.0.0',lost.help);c.boot(true);await assert.rejects(c.openHelp());c.update({})
 assert.equal(lost.bodies.length,0);assert.equal(c.snapshot().adapt,'off');await assert.rejects(c.adapt('person'));await c.close()
})
test('a running newer version waits for the button; the panel is the only way in',async()=>{
 const a=lab(),h=host(),q=requests();let refuse=''
 const fixture:Adapter={...a.fixture,hostVersion:bumped,launch(e,lost){const child=a.fixture.launch(e,lost);return {...child,async issues(){return ['send','new']},
  async ready(){if(refuse)throw Object.assign(Error(refuse),{code:'version',detail:refuse})}}}}
 const w=await mountWorker(moduleFor((_notify,offer)=>{offer(q.help.desk);return fixture}),{host:h})
 try{
  await wait(a.alive);await w.command('assistant.refresh');const s=await w.request('assistant.state')
  assert.equal(s.local,'online');assert.equal(s.adapt,'idle');assert.deepEqual(s.issues,['send','new']);assert.equal(q.bodies.length,0)
  await assert.rejects(w.request('assistant.adapt',{generation:s.generation}));await assert.rejects(w.request('assistant.adapt',{generation:'old'},caller))
  await assert.rejects(w.request('assistant.adapt',{generation:s.generation,to:'x'} as never,caller));assert.equal(q.bodies.length,0)
  const done=await w.request('assistant.adapt',{generation:s.generation},caller)
  assert.equal(done.adapt,'sent');assert.deepEqual(q.bodies[0].issues,['发送和答复','新建对话']);assert.equal(q.bodies[0].stopped,false)
  await w.request('assistant.adapt',{generation:s.generation},caller);assert.equal(q.bodies.length,1)
  assert.equal((h.data().storage['adapt-request-v1'] as any).state,'sent')
 }finally{await w.deactivate()}
 refuse='history'
 const h2=host(),q2=requests(),w2=await mountWorker(moduleFor((_notify,offer)=>{offer(q2.help.desk);return fixture}),{host:h2})
 try{
  await wait(()=>q2.bodies.length===1);assert.deepEqual(q2.bodies[0].issues,['对话记录']);assert.equal(q2.bodies[0].by,'auto')
  assert.equal((await w2.request('assistant.state')).local,'version')
 }finally{await w2.deactivate()}
 // Not configured, or the verified version: no button and no request.
 const h3=host(),w3=await mountWorker(moduleFor((notify,offer)=>{notify('x','99.0.0');offer(null);return null}),{host:h3})
 try{const s=await w3.request('assistant.state');assert.equal(s.adapt,'off');await assert.rejects(w3.request('assistant.adapt',{generation:s.generation},caller))}finally{await w3.deactivate()}
})
test('repeat rules and the exact official command',async()=>{
 const s={...up,host:'other' as const,orca:'99.0.0',issues:['history','<x>','token=1']},t=1e12
 const r=(state:AdaptRecord['state'],patch={}):AdaptRecord=>({orca:'99.0.0',web:request(s,'auto').web,at:t,by:'auto',state,...patch})
 assert.deepEqual(request({...s,orca:'9 rm'},'auto',t).issues,['对话记录']);assert.equal(request({...s,orca:'9 rm'},'auto',t).orca.installed,'unknown')
 for(const state of ['sending','sent','failed','unknown'] as const)assert.equal(allowed(s,r(state),'auto',t+9e9),false)
 assert.equal(allowed({...s,host:'tested'},null,'person',t),false);assert.equal(allowed({...s,host:'newer',local:'online'},null,'auto',t),false)
 assert.equal(allowed(s,r('sent'),'person',t+1000),false);assert.equal(allowed(s,r('sent'),'person',t+9e7),true);assert.equal(allowed(s,r('sent',{web:'0'}),'person',t),true)
 assert.equal(allowed(s,r('sending'),'person',t+1000),false);assert.equal(stateOf(s,r('sending'),t+121000),'unknown');assert.equal(stateOf(s,r('sent'),t+9e7),'again')
 const id=[8,4,4,4,12].map(n=>'a'.repeat(n)).join('-'),folder=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'owa-adapt-')));fs.chmodSync(folder,0o700)
 let reply='',calls:any[]=[];const run=(bin:string,args:string[],o:any,cb:any)=>{calls.push([bin,args,o.shell,Object.keys(o.env)]);cb(null,reply)}
 const base={cli:'/orca',env:{HOME:'/h'},profile:'/p',folder,valid:()=>true,run}
 for(const bad of ['','x','--id',id+'0'])assert.equal(desk({...base,id:bad}),null)
 const d=desk({...base,id})!
 for(const [text,out] of [['{"ok":true}','sent'],['{"ok":false,"error":{"code":"runtime_error"}}','failed'],['{"ok":false,"error":{"code":"runtime_timeout"}}','unknown'],['','unknown'],['null','unknown']]){
  reply=text!;assert.equal(await d.submit(request(s,'auto',t)),out)
 }
 assert.deepEqual(calls[0],['/orca',['automations','run','--id',id,'--environment','local','--json'],false,['HOME','ORCA_USER_DATA_PATH']])
 const f=path.join(folder,FILE);assert.equal(fs.statSync(f).mode&0o777,0o600);assert.deepEqual(JSON.parse(fs.readFileSync(f,'utf8')),request(s,'auto',t));assert.deepEqual(fs.readdirSync(folder),[FILE])
 fs.chmodSync(folder,0o755);calls=[];await assert.rejects(d.submit({}));await assert.rejects(desk({...base,id,valid:()=>false})!.submit({}));assert.equal(calls.length,0)
 reply='{"result":{"target":{"kind":"local"},"app":{"running":true},"runtime":{"reachable":true,"state":"starting"}}}';assert.equal(await d.ready(),false)
 reply=reply.replace('starting','ready');assert.equal(await d.ready(),true);fs.rmSync(folder,{recursive:true})
})
