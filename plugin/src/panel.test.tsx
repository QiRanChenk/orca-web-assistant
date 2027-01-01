import type {Snapshot} from './protocol'
import {assert,mockHost,mount,test} from 'orca/testing'
import * as panel from './panel'
import {up,example,listed,sampleRules} from './samples'
import type {RuleOp} from './protocol'
import {loopback,external} from './contract.mjs'

// Rendered twice by the test runner, once with and once without the external entry.
const remote=external?test:()=>{}

remote('open is a separate gesture each time, never accepts an address from the worker',async()=>{
 const h=mockHost({requests:{'assistant.state':()=>up},results:{'shell.openExternal':{opened:true}}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try{
  assert.deepEqual(h.callsOf('shell.openExternal'),[])
  await p.press({text:'打开本机'})
  h.respond('shell.openExternal',{opened:false,reason:'cancelled'})
  await p.press({text:'打开外网'})
  assert.deepEqual(h.callsOf('shell.openExternal'),[{url:loopback},{url:external}])
  assert.ok(p.find({text:/已取消打开/}))
  assert.deepEqual(p.refusals,[]);assert.deepEqual(p.errors,[]);assert.deepEqual(p.warnings,[])
 }finally{await p.unmount()}
})
test('stop must be confirmed; cancellation, hiding, and closing the panel never stop the service',async()=>{
 const ops:boolean[]=[]
 const h=mockHost({requests:{'assistant.state':()=>up,'assistant.control':p=>{
  ops.push(p.run);return example({desired:p.run,owned:p.run,local:p.run?'online':'paused',revision:ops.length+2})
 }}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try {
  await p.press({text:'停止本机'})
  assert.ok(p.find({text:/保存草稿/}));await p.press({text:'取消'})
  await p.setVisible(false);await p.setVisible(true)
  assert.deepEqual(ops,[])
  await p.press({text:'停止本机'});await p.press({text:'确认停止'})
  assert.equal(p.find({text:'打开本机'})?.disabled,true)
  if(external)assert.equal(p.find({text:'打开外网'})?.disabled,false)
  await p.press({text:'启动本机'})
  assert.equal(p.find({text:'打开本机'})?.disabled,false)
  assert.deepEqual(p.refusals,[]);assert.deepEqual(p.errors,[])
 }finally{await p.unmount()}
 assert.deepEqual(ops,[false,true])
})
remote('copy sends no arbitrary text, does not open a browser, and handles failure',async()=>{
 const payload:unknown[]=[]
 const h=mockHost({requests:{'assistant.state':()=>up,'assistant.copy':q=>{payload.push(q);return payload.length===1}}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try{
  assert.deepEqual(payload,[])
  await p.press({text:'复制地址'})
  assert.ok(p.find({text:'已复制外网地址。'}))
  assert.deepEqual(payload,[{generation:up.generation}])
  await p.press({text:'复制地址'})
  assert.ok(p.find({text:/复制失败/}))
  assert.deepEqual(h.callsOf('shell.openExternal'),[])
 }finally{await p.unmount()}
})
test('reachable edge with unavailable desktop never claims chat is ready, reloaded state supersedes old replies',async()=>{
 const h=mockHost({requests:{'assistant.state':()=>up}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try {
  await p.post('assistant.changed',example({desktop:'window',revision:3}))
  assert.equal(p.find({text:'打开本机'})?.disabled,true)
  if(external)assert.equal(p.find({text:'打开外网'})?.disabled,false)
  if(external)assert.ok(p.find({text:/也可能无法聊天/}))
  await p.post('assistant.changed',up)
  assert.equal(p.find({text:'打开本机'})?.disabled,true)
  await p.post('assistant.changed',example({generation:'next'}))
  await p.post('assistant.changed',example({local:'paused',revision:55}))
  assert.equal(p.find({text:'打开本机'})?.disabled,false)
 } finally {await p.unmount()}
})
if(!external)test('without an external entry the panel shows only the local service',async()=>{
 const off=example({edge:'disabled',relay:'disabled'})
 const h=mockHost({requests:{'assistant.state':()=>off},results:{'shell.openExternal':{opened:true}}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try{
  for(const text of ['打开外网','复制地址','外网入口',/外网/])assert.equal(p.find({text}),null)
  await p.press({text:'打开本机'})
  assert.deepEqual(h.callsOf('shell.openExternal'),[{url:loopback}])
  await p.press({text:'停止本机'})
  assert.equal(p.find({text:/外网/}),null)
  assert.deepEqual(p.errors,[]);assert.deepEqual(p.warnings,[])
 }finally{await p.unmount()}
})

test('file rules: words, switches, size, release, revoke and reset are single explicit acts',async()=>{
 const ops:RuleOp[]=[];let view=sampleRules(listed)
 const h=mockHost({requests:{'assistant.state':()=>up,'assistant.rules':()=>view,'assistant.rules.change':q=>{
  assert.equal(q.generation,up.generation);ops.push(q.op)
  if(q.op.kind==='add'&&q.op.text==='备份')return {view,refused:'“备份”已经在列表里。'}
  if(q.op.kind==='release')view={...view,blocked:view.blocked.slice(1),released:[...view.released,view.blocked[0]!]}
  if(q.op.kind==='add'){const {list,text}=q.op;view={...view,standard:false,[list]:[{text,on:true},...view[list]]}}
  return {view,refused:''}
 }}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try{
  assert.ok(p.find({text:'文件拦截规则'}));assert.ok(p.find({text:/示例备份方案/}));assert.ok(p.find({text:'不能放行'}))
  assert.equal(p.findAll({text:'放行',type:'Button'}).length,2);assert.equal(ops.length,0)
  await p.press(p.findAll({text:'放行',type:'Button'})[0]!)
  assert.ok(p.find({text:/已放行「示例备份方案/}));await p.press(p.findAll({text:'撤销'})[0]!)
  await p.toggle({label:/拦隐藏文件/});await p.toggle({label:/拦疑似密码/})
  await p.select({label:'单个文件最大'},'100')
  const box=p.findAll({type:'Collapsible'});assert.equal(box.length,4)
  await p.toggle(box[0]!)
  await p.type({label:/添加到/},'备份');await p.press({text:'添加'});assert.ok(p.find({text:/已经在列表里/}))
  await p.type({label:/添加到/},'合同底稿',{replace:true});await p.press({text:'添加'})
  await p.toggle({label:'合同底稿'});await p.press({label:'删掉「合同底稿」'})
  await p.press({text:'恢复默认'});await p.press({text:'取消'});await p.press({text:'恢复默认'});await p.press({text:'确认恢复'})
  assert.deepEqual((ops as RuleOp[]).map(o=>o.kind),['release','revoke','switch','switch','limit','add','add','toggle','remove','reset'])
  assert.deepEqual(p.refusals,[]);assert.deepEqual(p.errors,[]);assert.deepEqual(p.warnings,[])
 }finally{await p.unmount()}
})

test('after an Orca update the panel says what happened instead of a generic refusal',async()=>{
 for(const [patch,text] of [[{local:'unavailable',desktop:'unknown',owned:false,orca:'99.0.0',host:'other'},/^Orca 已更新到 99\.0\.0，网页助手待适配。$/],
  [{local:'version',owned:false,orca:'99.0.1',host:'newer'},/^Orca 已更新到 99\.0\.1，网页助手待适配。$/],
  [{orca:'99.0.2',host:'newer'},/^Orca 99\.0\.2 是新版本，未完整验证。/]] as [Partial<Snapshot>,RegExp][]){
  const p=await mount(panel,{host:mockHost({requests:{'assistant.state':()=>({...up,...patch}),'assistant.rules':()=>sampleRules()}}),panelId:'control'})
  try{
   assert.ok(p.find({text}));assert.equal(p.findAll({text:/未通过宿主核验/}).length,0)
   assert.equal(p.findAll({text:/未完整验证/}).length,patch.local?0:1)
  }finally{await p.unmount()}
 }
})

test('the adaptation card appears only when configured and needed, and one press sends one request',async()=>{
 let state:Snapshot={...up,orca:'99.0.2',host:'newer',adapt:'idle',issues:['send']},asked=0
 const h=mockHost({requests:{'assistant.state':()=>state,'assistant.rules':()=>sampleRules(),'assistant.adapt':q=>{asked++;assert.deepEqual(q,{generation:up.generation});state={...state,revision:9,adapt:'sent'};return state}}})
 const p=await mount(panel,{host:h,panelId:'control'})
 try{
  assert.ok(p.find({text:'未通过：发送和答复'}));assert.equal(asked,0)
  await p.press({text:'开始适配'});assert.equal(asked,1);assert.ok(p.find({text:'已提交，处理中'}));assert.equal(p.findAll({text:'开始适配'}).length,0)
 }finally{await p.unmount()}
 for(const patch of [{host:'tested',adapt:'idle'},{host:'other',adapt:'off'}] as Partial<Snapshot>[]){
  const x=await mount(panel,{host:mockHost({requests:{'assistant.state':()=>({...up,orca:'99.0.2',...patch}),'assistant.rules':()=>sampleRules()}}),panelId:'control'})
  try{assert.equal(x.findAll({text:/开始适配/}).length,0)}finally{await x.unmount()}
 }
})
