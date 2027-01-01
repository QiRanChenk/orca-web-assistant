import {randomUUID} from 'node:crypto'
import {problem} from './channel.mjs'
import {hostKind} from './host.mjs'
import {allowed,request,stateOf,stopped} from './adapt.mjs'

const backoff=[1200,4200,14000]
const now=()=>Date.now()
const tick=state=>state==='ready'?25000:8000

export class Controller {
  constructor(adapter,publish,host='',help=null) {
    const orca=adapter?.hostVersion||host
    this.adapter=adapter
    this.publish=publish
    this.abort=new AbortController()
    this.state={generation:randomUUID(),epoch:0,revision:0,local:adapter?'checking':'unavailable',desktop:'unknown',
      relay:'unknown',edge:'unknown',desired:false,owned:false,edgeAt:0,orca,host:orca?hostKind(orca):'tested',issues:orca&&hostKind(orca)==='other'?['version']:[],adapt:'off'}
    // {desk, store}: present only when the owner configured where requests go.
    this.help=help
    this.closed=false
    this.failures=0
    this.samples=0
    this.deadlines={local:0,desktop:0,edge:0}
    this.queue=Promise.resolve()
  }
  snapshot(){return {...this.state}}
  update(patch){
    if(this.closed)return
    // Protect queued buttons against a handover or a child restart while
    // the person is reading an older panel. Routine checks keep the epoch.
    if(['owned','desired'].some(k=>k in patch&&this.state[k]!==patch[k]))this.state.epoch++
    Object.assign(this.state,patch)
    if(this.record!==undefined)this.state.adapt=this.adapting?'sending':stateOf(this.state,this.record)
    this.state.revision++
    this.publish(this.snapshot())
    if(this.record!==undefined&&!this.adapting&&!this.automatic&&allowed(this.state,this.record,'auto')){
      // One attempt per start. A record for this Orca version stops any later one.
      this.automatic=true
      void this.adapt('auto').catch(()=>{})
    }
  }
  async openHelp(){
    if(!this.help?.desk||this.closed||this.record!==undefined)return
    const r=await this.help.store.get()
    // An unreadable record must not turn into a second request.
    if(r!=null&&!(typeof r.orca==='string'&&Number.isSafeInteger(r.at)&&['sending','sent','failed','unknown'].includes(r.state)))throw problem('storage')
    this.record=r??null
    this.update({})
  }
  adapt(by){
    if(this.closed||this.record===undefined)return Promise.reject(problem('unavailable'))
    if(this.adapting)return this.adapting
    if(!allowed(this.state,this.record,by))return Promise.resolve(this.snapshot())
    const note=async state=>{
      this.record={orca:this.state.orca,web:request(this.state,by).web,at:now(),by,state}
      await this.help.store.set(this.record)
    }
    const work=async()=>{
      // Orca may still be starting. Waiting sends nothing and leaves no record.
      for(let n=0;!await this.help.desk.ready();n++){
        if(this.closed||n>=(by==='auto'?20:0))throw problem('offline')
        await new Promise(r=>{const t=setTimeout(r,this.help.pause??15000);t.unref?.()})
      }
      if(this.closed||by==='auto'&&!stopped(this.state))return
      const body=request(this.state,by)
      // Written before sending, so a crash in between can never send twice by itself.
      await note('sending')
      let result='unknown'
      try{result=await this.help.desk.submit(body)}catch(e){if(e.code==='unsafe')result='failed'}
      await note(result)
    }
    this.adapting=work().finally(()=>{this.adapting=undefined;this.update({})}).then(()=>this.snapshot())
    this.update({})
    return this.adapting
  }
  serial(action){
    const task=this.queue.then(async()=>{if(!this.closed)await action();return this.snapshot()})
    this.queue=task.catch(()=>{})
    return task
  }
  boot(desired){
    if(this.started||this.closed)return
    this.started=true
    if(!this.adapter){this.update({local:'unavailable'});return}
    if(typeof desired!=='boolean'){this.update({local:'storage'});return}
    this.update({desired,local:desired?'checking':'paused'})
    // Activation must return before the desktop runtime can become ready.
    // No panel or external request is required to initiate these timers.
    this.timer=setInterval(()=>this.poll(),1000)
    this.timer.unref()
    this.poll()
  }
  poll(){
    if(this.closed||!this.timer)return
    if(now()>=this.deadlines.desktop)void this.inspectDesktop()
    if(now()>=this.deadlines.edge)void this.inspectEdge()
    if(!this.pendingLocal&&now()>=this.deadlines.local)void this.inspectLocal()
  }
  async inspectDesktop(){
    if(this.closed||!this.timer)return
    if(this.desktopTask)return this.desktopTask
    const signal=this.abort.signal
    this.desktopTask=Promise.all([
      this.adapter.desktop(signal).catch(()=>'offline'),
      this.adapter.relay(signal).catch(()=>'unknown')
    ]).then(([desktop,relay])=>{
      const changed=desktop!==this.state.desktop
      if(relay==='version'&&!this.state.issues.length)this.state.issues=['external']
      this.update({desktop,relay})
      this.deadlines.desktop=now()+tick(desktop)
      if(changed && !this.child && !this.blocked && this.state.desired){
        this.deadlines.local=0
        void this.inspectLocal()
      }
    }).finally(()=>{this.desktopTask=undefined})
    return this.desktopTask
  }
  async inspectEdge(){
    if(this.closed||!this.timer)return
    if(this.edgeTask)return this.edgeTask
    this.edgeTask=this.adapter.probe(this.abort.signal).catch(()=>'down').then(edge=>{
      this.update({edge,edgeAt:now()})
      this.deadlines.edge=now()+(edge==='online'?90000:30000)
    }).finally(()=>{this.edgeTask=undefined})
    return this.edgeTask
  }
  inspectLocal(){
    if(!this.timer||this.closed)return Promise.resolve()
    if(!this.pendingLocal)this.pendingLocal=this.serial(()=>this.sync()).catch(()=>{
      if(!this.closed)this.fail('failed')
    }).finally(()=>{this.pendingLocal=undefined})
    return this.pendingLocal
  }
  async refresh(){
    if(!this.timer||this.closed)return this.snapshot()
    // Manual requests coalesce and cannot turn the external probe into a flood.
    const jobs=[this.inspectDesktop()]
    if(now()-this.state.edgeAt>=10000)jobs.push(this.inspectEdge())
    if(this.state.local!=='retry')jobs.push(this.inspectLocal())
    await Promise.all(jobs)
    return this.snapshot()
  }
  async detach(){
    const child=this.child
    this.child=null
    this.samples=0
    if(child)await child.stop()
  }
  fail(code){
    if(this.closed)return
    this.blocked=true
    this.deadlines.local=Infinity
    this.update({local:code,owned:!!this.child})
  }
  retry(){
    if(this.closed||!this.state.desired)return
    const wait=backoff[this.failures++]
    if(!wait){this.fail('failed');return}
    this.deadlines.local=now()+wait
    this.update({local:'retry',owned:false})
  }
  lost(child){
    void this.serial(async()=>{
      if(this.child!==child)return
      await this.detach()
      this.blocked=false
      this.retry()
    })
  }
  async sync(){
    if(this.blocked||this.closed)return
    this.deadlines.local=now()+20000
    if(!this.lease){
      try{this.lease=this.adapter.acquire()}
      catch(e){
        if(e.code!=='held'){this.fail('unsafe');return}
        this.deadlines.local=now()+(this.state.desired?3000:15000)
        this.update({local:'held',owned:false})
        return
      }
    }
    if(!this.lease.valid()){
      // Directory identity changed. Do not read, replace, or release another path.
      await this.detach();this.fail('unsafe');return
    }
    if(!this.state.desired){this.update({local:'paused',owned:false});return}
    if(this.child){
      const peer=this.child
      try{
        const status=await peer.check()
        if(this.closed||this.child!==peer)return
        if(status==='ok'){
          if(++this.samples>=3)this.failures=0
          this.update({local:'online',owned:true})
        }else{
          // The same server can recover after a transient desktop outage.
          // Do not discard its in-memory logins on a failed status check.
          this.samples=0
          this.deadlines.local=now()+8000
          this.update({local:['runtime','version','offline','health'].includes(status)?status:'dependency',owned:true})
          this.deadlines.desktop=0
        }
      } catch (error) {
        // CHECK cannot safely overlap another CHECK. On an ambiguous timeout
        // never terminate a potentially active user session automatically.
        if(this.child===peer&&!this.closed){
          if(error.code!=='timeout'){this.fail('unresponsive');return}
          this.deadlines.local=now()+8000
          this.update({local:'unresponsive',owned:true})
        }
      }
      return
    }
    if(this.state.desktop!=='ready'){
      this.deadlines.local=now()+7000
      this.update({local:'waiting',owned:false})
      return
    }
    this.update({local:'starting',owned:false})
    try {
      const entry=await this.adapter.verify(this.abort.signal)
      if(this.closed)return
      if(!this.lease.valid())throw problem('unsafe')
      if(this.state.desktop!=='ready'){this.update({local:'waiting'});return}
      const child=this.adapter.launch(entry,()=>this.lost(child))
      this.child=child
      await child.ready()
      if(this.state.host==='newer'&&child.issues)this.state.issues=await child.issues().catch(()=>['fields'])
      if(this.closed||this.child!==child)return
      // READY itself follows HTTP, binding and desktop checks in menu.cjs.
      this.deadlines.local=now()+20000
      this.update({local:'online',owned:true})
    }catch(e){
      await this.detach()
      if(this.closed)return
      if(e.code==='offline'){
        this.deadlines.desktop=0;this.deadlines.local=now()+8000
        this.update({local:'waiting',owned:false});return
      }
      if(['busy','binding','version','unsafe','node','package','private'].includes(e.code)){
        if(e.code==='version')this.state.issues=[e.detail||'version']
        this.fail(e.code==='private'?'unsafe':e.code);return
      }
      this.retry()
    }
  }
  control(desired,before){
    if(typeof desired!=='boolean'||!this.timer)return Promise.reject(problem('unavailable'))
    return this.serial(async()=>{
      if(before)await before(this.snapshot())
      if(this.closed)return
      this.blocked=false
      this.failures=0
      this.update({desired})
      if(!desired){
        this.update({local:'stopping'})
        await this.detach()
      }
      if(!this.closed)await this.sync()
    })
  }
  async copy(){
    if(!this.adapter||this.closed)throw problem('unavailable')
    await this.adapter.copy(this.abort.signal)
    return true
  }
  rules(){
    if(!this.adapter||this.closed)throw problem('unavailable')
    return this.adapter.rules.view()
  }
  // 填错或已被别处改动时给出说明和最新内容，不当作故障。
  async changeRules(op){
    if(!this.adapter||this.closed)throw problem('unavailable')
    try{return {view:await this.adapter.rules.change(op),refused:''}}
    catch(e){if(e.code!=='refused')throw e;return {view:this.adapter.rules.view(),refused:e.text}}
  }
  close(){
    if(this.closing)return this.closing
    this.closed=true
    clearInterval(this.timer);this.timer=undefined
    this.abort.abort()
    this.closing=(async()=>{
      const peer=this.child
      if(peer)await peer.stop()
      await this.queue
      await this.detach()
      this.lease?.release()
      this.lease=undefined
      await Promise.allSettled([this.desktopTask,this.edgeTask])
    })()
    return this.closing
  }
}
