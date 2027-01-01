import type {OrcaWorkerApi} from 'orca/worker'
import {Controller,type Adapter} from './controller.mjs'
import type {AdaptRecord,Desk} from './adapt.mjs'
import {production} from './mac.mjs'
import {summary,canControl,type Snapshot} from './protocol'

const key='auto-local-v1'
const requestKey='adapt-request-v1'
const deny=()=>Object.assign(Error('操作已失效，请重新检测。'),{code:'invalid_params'})
export function moduleFor(factory:(notify:(reason:string,host?:string)=>void,offer:(desk:Desk|null)=>void)=>Adapter|null){
 let current:Controller|undefined
 async function activate(orca:OrcaWorkerApi){
  if(current)throw Error('Already running')
  let render=Promise.resolve()
  let latest:Snapshot
  function publish(s:Snapshot){
   if(current!==owner)return
   latest=s
   try{orca.panels.post('assistant.changed',s)}catch{orca.log('面板状态未更新，请重新检测。')}
   render=render.then(async()=>{
    if(current!==owner||s!==latest)return
    const ok=s.desktop==='ready'&&(s.edge==='disabled'||s.edge==='online'&&s.relay==='ready')
    const tone=['unsafe','binding','version','storage','failed','package','node','unresponsive'].includes(s.local)?'danger':
     ok&&s.local==='online'?'success':ok&&s.local==='paused'?'neutral':s.local==='checking'?'accent':'warning'
    await orca.host.call('statusBar.update',{id:'services',text:summary(s),tone,
     tooltip:s.edge==='disabled'?'点击检测服务。':'点击检测服务。外网仅验证匿名入口和桌面依赖，实际收发需本人登录。'})
   }).catch(()=>orca.log('状态栏更新失败，请查看网页助手面板。'))
  }
  let host=''
  let desk:Desk|null=null
  const adapter=factory((reason,version)=>{host=version||host;orca.log(reason)},d=>{desk=d})
  const owner=new Controller(adapter,publish,host,{desk,store:{
   get:()=>orca.storage.get(requestKey),set:(r:AdaptRecord)=>orca.storage.set(requestKey,{...r})}})
  current=owner
  let prior=Promise.resolve()
  function queue<T>(work:()=>Promise<T>){
   const task=prior.then(async()=>{
    if(current!==owner)throw deny()
    const output=await work()
    await render
    return output
   })
   prior=task.then(()=>{},()=>{})
   return task
  }
  try {
   let desired:boolean|null=null
   try {
    const saved=await orca.storage.get(key)
    if(saved===null)desired=true
    else if(typeof saved==='boolean')desired=saved
   } catch {orca.log('无法读取本机服务开关，未自动启动。')}
   if(current!==owner)return
   orca.commands.register('assistant.refresh',async()=>summary(await owner.refresh()))
   orca.panels.handle('assistant.state',()=>owner.snapshot())
   orca.panels.handle('assistant.refresh',()=>owner.refresh())
   orca.panels.handle('assistant.control',(input,ctx)=>queue(async()=>{
    if(ctx?.panel?.contributionId!=='control'||!input||
       Object.keys(input).length!==3||typeof input.run!=='boolean')throw deny()
    return owner.control(input.run,async s=>{
     // Validate inside the lifecycle queue. An old "cancel handover" must
     // never stop an instance which has since acquired the lease.
     if(current!==owner||input.generation!==s.generation||input.epoch!==s.epoch||!canControl(s))throw deny()
     await orca.storage.set(key,input.run)
     if(current!==owner)throw deny()
    })
   }))
   orca.panels.handle('assistant.copy',(input,ctx)=>queue(async()=>{
    if(ctx?.panel?.contributionId!=='control'||!input||Object.keys(input).length!==1||
       input.generation!==owner.snapshot().generation)throw deny()
    return owner.copy()
   }))
   // 只有这台 Mac 上的面板能人工提交。网页服务和外网没有通到这里的入口。
   orca.panels.handle('assistant.adapt',(input,ctx)=>queue(async()=>{
    if(ctx?.panel?.contributionId!=='control'||!input||Object.keys(input).length!==1||
       input.generation!==owner.snapshot().generation||owner.snapshot().adapt==='off')throw deny()
    return owner.adapt('person')
   }))
   orca.panels.handle('assistant.rules',()=>owner.rules())
   // 规则只能由这个面板里的操作修改。网页、聊天和助手输出都没有通到这里的入口。
   orca.panels.handle('assistant.rules.change',(input,ctx)=>queue(async()=>{
    if(ctx?.panel?.contributionId!=='control'||!input||Object.keys(input).length!==2||
       input.generation!==owner.snapshot().generation)throw deny()
    return owner.changeRules(input.op)
   }))
   owner.boot(desired)
   await owner.openHelp().catch(()=>orca.log('无法读取适配请求记录，不会自动提交。'))
   await render
  }catch(e){
   if(current===owner)current=undefined
   await owner.close()
   throw e
  }
 }
 async function deactivate(){
  const owner=current
  current=undefined
  await owner?.close()
 }
 return {default:activate,deactivate}
}
const worker=moduleFor(production)
export default async function activate(orca:OrcaWorkerApi){await worker.default(orca)}
export async function deactivate(){await worker.deactivate()}
