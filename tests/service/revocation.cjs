'use strict';
// node revocation.cjs <Service> <menu|connector> <new-output-directory> <before|after>
// Retain the private fixture directory. No real settings, devices or external HTTP.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {randomUUID:uuid}=require('node:crypto'),{setTimeout:sleep}=require('node:timers/promises');
const [service,role,where,mode]=process.argv.slice(2);
assert(['before','after'].includes(mode)&&['menu','connector'].includes(role));
const dest=path.resolve(where),root=path.resolve(service),fixed=mode==='after';
fs.mkdirSync(dest,{mode:0o700});process.env.HOME=fs.realpathSync(dest);
const net=require('node:net'),connect=net.Socket.prototype.connect;
let blocked=0;
const block=()=>{blocked++;throw Error('external call forbidden')};
global.fetch=block;require('node:https').request=block;
net.Socket.prototype.connect=function(...args){
 const opt=Array.isArray(args[0])?args[0][0]:args[0];
 if(opt?.host!=='127.0.0.1')return block();
 return connect.apply(this,args);
};
const p=require(root+'/deployment.cjs').bind(role);
assert(p.home===process.env.HOME);
const lib=n=>require(root+'/lib/'+n+'.cjs'),{token,Failure}=lib('base');
const {Identity}=lib('identity'),{serve}=lib('http'),{SelectionStore}=lib('selection'),{ReplyBook}=lib('replies');
const report={version:p.version,role,mode,checks:[],cost:{},races:{}};
let stage='init',config={},introspections=0,delay=0,sendCount=0,visits=0;
const test=(name,value)=>{assert(value,name);report.checks.push(name)};
const flags=()=>config;
const issuer=require('./synthetic-issuer.cjs')(lib,flags),transport=issuer.http;
const hooks=new Map();
function pause(point){
 assert(!hooks.has(point));const ready=Promise.withResolvers(),resume=Promise.withResolvers();
 hooks.set(point,async()=>{ready.resolve();await resume.promise});
 return {wait:()=>Promise.race([ready.promise,sleep(3000,null,{ref:false}).then(()=>{throw Error('wait timeout '+point)})]),release:resume.resolve};
}
async function at(point){const f=hooks.get(point);if(f){hooks.delete(point);await f()}}
issuer.http=async(u,q)=>{
 if(!u.endsWith('/introspect'))return transport(u,q);
 const seq=++introspections;
 if(delay)await sleep(delay);
 if(config.transportDenied)throw Object.assign(Error(),{status:403});
 const r=await transport(u,q);
 if(config.wrongAudience)r.aud=[token()];
 if(config.wrongClient)r.client_id=token();
 if(config.wrongIssuer)r.iss='https://invalid.example';
 if(config.incomplete)delete r.active;
 await at('issued:'+seq);
 return r;
};
const identity=new Identity({provider:issuer,policy:async()=>true});
const b={id:uuid(),name:'Synthetic',icon:'code',paused:false},c={id:uuid(),home:true,title:'Fixture',at:Date.now(),state:'done'};
const kept={...b,id:uuid(),name:'Other'},second={...c,id:uuid(),title:'Remaining'};
const item={uid:'it_'+uuid(),number:1,owner:{botId:b.id},chat:{id:c.id},status:'done',updatedAt:Date.now(),title:'Sample',version:1,links:[]};
const route={id:c.id,epoch:'s',fence:1,working:false},f={id:token().slice(0,28),name:'fixture.bin',size:128,mime:'application/octet-stream'};
const mark='POST_CHANGE_215',prior='PRE_CHANGE_215';
let payload=prior,allowed=[b,kept],ops=new Set(),uploads=0;
SelectionStore.prototype.load=()=>({saved:true,bots:allowed});
SelectionStore.prototype.save=rows=>{allowed=rows};
ReplyBook.prototype.reserve=key=>{if(ops.has(key))throw new Failure(409,'duplicate','duplicate');ops.add(key);return ()=>{}};
const files={base:fs.realpathSync(dest),references:()=>[f],collect:()=>({rows:[f],lost:[],missing:0,texts:new Map()}),
 history:()=>({files:[f],lost:[]}),inline:(_s,_b,_c,q)=>({files:[],dirs:[],marked:q.text,refs:[]}),
 serve:async obj=>{assert(obj?.id===f.id);await at('bytes');return {data:Buffer.from(payload),mime:f.mime}},
 inbox:{close(){},open(){uploads++;return {accepted:true}},append(){return {kept:true}}}};
const bridge={
 status:async()=>{},bots:async()=>[b,kept],chats:async who=>[who===b?c:second],items:async who=>{if(who!==b)return [];await at('list');return [item]},
 detail:async()=>{await at('detail');return {item:{...item,description:payload},events:[]}},
 weeklyUsage:async()=>{await at('usage');return {reading:payload}},
 read:async target=>{
  if(target===second)return {orcaSessionId:second.id,state:'done',entries:[{kind:'message',role:'assistant',text:prior,at:item.updatedAt}]};
  visits++;await at('read');
  return {orcaSessionId:c.id,state:'done',epoch:'s',route,entries:[{kind:'message',role:'assistant',text:payload,at:item.updatedAt}]};
 },
 tuning:async()=>({model:payload,models:[],commands:[]}),
 fileTarget:async()=>{await at('destination');return route},deliveryTarget:async()=>{await at('route');return route},
 send:async()=>{sendCount++;await at('send');return 'accepted'}
};
const server=serve({bridge,files,identity});
let device=0;
class Client{
 constructor(){this.jar=new Map();this.tab=token();this.peer='192.0.2.'+(++device)}
 call(action,args={}){
  const raw=action.startsWith('/'),data=raw?'':JSON.stringify({...args,action,human:true});
  const headers={Host:p.host,Cookie:[...this.jar].map(x=>x.join('=')).join('; '),...(p.external?{'X-Orca-Peer':this.peer}:{}),
   ...raw?{}:{Origin:p.origin,'Content-Type':'application/json','X-Orca-Tab':this.tab,'Content-Length':Buffer.byteLength(data)}};
  return new Promise((ok,fail)=>{
   const r=http.request({host:'127.0.0.1',port:server.address().port,method:raw?'GET':'POST',path:raw?action:'/api',headers},q=>{
    const chunks=[];q.on('data',b=>chunks.push(b));q.on('end',()=>{
     for(const set of q.headers['set-cookie']||[]){const [k,v]=set.split(';')[0].split('=');if(v)this.jar.set(k,v);else this.jar.delete(k)}
     const bytes=Buffer.concat(chunks),binary=q.headers['content-type']==='application/octet-stream';
     const j=!binary&&bytes.length?JSON.parse(bytes.toString()):{};
     ok({st:q.statusCode,j,binary,marker:bytes.includes(mark),old:bytes.includes(prior),tag:!!q.headers['x-orca-picture']});
    });
   });r.on('error',fail);r.setTimeout(6000,()=>r.destroy(Error('fixture timeout')));r.end(data);
  });
 }
 async sign(){
  const start=await this.call('start');assert.equal(start.st,200,'start');
  const state=new URL(start.j.url).searchParams.get('state');
  const cb=await this.call('/oidc/callback?state='+state+'&code='+state);assert.equal(cb.st,303);
  const finish=await this.call('finish');assert.equal(finish.st,200,'finish');
  this.until=finish.j.until;
  const snap=await this.call('snapshot');assert.equal(snap.st,200,'snapshot');
  const bot=snap.j.bots[0];assert(bot&&bot.items[0]&&bot.chats[0],'fixture access');
  this.remain=snap.j.bots[1].key;
  this.ctx={epoch:snap.j.epoch,bot:bot.key,chat:bot.chats[0].key,item:bot.items[0].key};
  const chat=await this.api('chat'),detail=await this.api('item');
  assert.equal(chat.st,200,'chat');assert.equal(detail.st,200,'item');
  this.key=chat.j.entries[0].key;this.turn=chat.j.turnKey;this.stamp=detail.j.stamp;
  assert(this.turn&&this.key&&this.stamp&&chat.old&&detail.old);
  return this;
 }
 api(action,args={}){
  const extra=action==='weeklyUsage'?{epoch:this.ctx.epoch}:action==='openUpload'?{...this.ctx,upload:uuid(),name:'fixture.bin',size:128}:this.ctx;
  const params=action==='file'||action==='guard'?{file:f.id,stamp:this.stamp}:
    action==='chatFile'?{file:f.id,message:this.key}:action==='send'?{id:uuid(),text:'fixture',files:[],turnKey:this.turn}:{};
  return this.call(action,{...extra,...params,...args});
 }
}
const login=async()=>{config={};payload=prior;allowed=[b,kept];return new Client().sign()};
const summary=r=>({status:r.st,newMarker:r.marker,binary:r.binary});
const deny=(r,st=401)=>r.st===st&&!r.binary&&!r.tag&&!r.marker&&!r.old;
async function race(client,action,point,change){
 const gate=pause(point),pending=client.api(action);
 await gate.wait();try{await change()}finally{gate.release()}
 return pending;
}
async function run(){
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 stage='normal';
 let d=await login();
 test('anonymous',deny(await new Client().call('chat')));
 test('8h ceiling',d.until<=Date.now()+28800000&&d.until>Date.now()+28790000);
 for(const a of ['hello','catalog','snapshot','weeklyUsage','chat','tuning','item','guard','file','chatFile']){
  stage='normal '+a;const n=introspections,r=await d.api(a);report.cost[a]=introspections-n;
  test(stage,r.st===200&&(!['file','chatFile'].includes(a)||r.binary&&r.old)&&(!fixed||introspections-n===(a==='hello'?1:2)));
 }
 stage='performance';delay=8;
 const times=[],n=introspections;
 for(let i=0;i<20;i++){
  const start=performance.now(),response=await d.api('chat');
  times.push(performance.now()-start);assert(response.old&&response.st===200);
 }
 times.sort((x,y)=>x-y);
 report.perf={samples:20,simulatedIssuerMs:delay,p50ms:+times[9].toFixed(2),p95ms:+times[18].toFixed(2),calls:introspections-n};
 delay=0;
 stage='revoked then added';
 const before=visits,called=introspections;
 config.revoked=true;payload=mark;
 let result=await d.api('chat');
 report.afterRevoke={...summary(result),sourceReads:visits-before,checks:introspections-called};
 test(stage,fixed?deny(result)&&visits===before:result.st===200&&result.marker);
 const sent=sendCount;
 test('revoked send denied',deny(await d.api('send'))&&sendCount===sent);
 for(const [a,point] of [['chat','read'],['item','detail'],['file','bytes'],['chatFile','bytes'],['weeklyUsage','usage'],['snapshot','list']]){
  stage='in flight '+a;d=await login();
  const r=await race(d,a,point,()=>{config.revoked=true;payload=mark;item.title=mark});
  item.title='Sample';report.races[a]=summary(r);
  test(stage,fixed?deny(r):r.st===200&&r.marker);
 }
 if(!fixed)return;
 stage='offline all routes';d=await login();
 const actions=['hello','catalog','snapshot','grantBots','weeklyUsage','chat','tuning','setTuning','new','newOptions','command','openUpload','appendUpload','send','replay','redo','item','guard','file','chatFile','prepare','deliverReply','checkAnswer'];
 config.offline=true;payload=mark;
 for(const a of actions){
  const r=await d.api(a);test('issuer unavailable '+a,deny(r,503)&&r.j.err==='offline');
 }
 config.offline=false;test('issuer recovered',(await d.api('chat')).marker);
 stage='offline after source';d=await login();
 const miss=await race(d,'chat','read',()=>{config.offline=true;payload=mark});
 test(stage,deny(miss,503)&&miss.j.err==='offline');
 config.offline=false;test('read after fresh check',(await d.api('chat')).marker);
 for(const type of ['revoked','switched','past','wrongAudience','wrongClient','wrongIssuer','incomplete','transportDenied']){
  stage='terminal '+type;d=await login();payload=mark;
  if(type==='past')config.cutoff=Math.floor(Date.now()/1000)-1;else config[type]=true;
  test(stage,deny(await d.api('chat')));
  config={};test('no resurrection '+type,deny(await d.api('snapshot')));
 }
 stage='queued';d=await login();
 const barrier=pause('read'),v=visits,head=d.api('chat');await barrier.wait();
 const tail=[d.api('item'),d.api('chat'),d.api('send')];
 await sleep(10);payload=mark;config.revoked=true;barrier.release();
 const rows=await Promise.all([head,...tail]);test(stage,rows.every(x=>deny(x))&&v+1===visits&&sendCount===sent);
 for(const type of ['revoked','offline']){
  stage='out of order '+type;d=await login();
  const gate=pause('issued:'+(introspections+2)),old=d.api('chat');await gate.wait();
  config[type]=true;const latest=await d.api('hello');gate.release();
  const late=await old,code=type==='revoked'?401:503;
  test(stage,deny(latest,code)&&deny(late,code));
  config={};test(type+' next request',(await d.api('chat')).st===(code===401?401:200));
 }
 stage='logout in flight';d=await login();
 test(stage,deny(await race(d,'chat','read',async()=>{payload=mark;assert.equal((await d.call('logout')).st,200)})));
 stage='simultaneous tabs';d=await login();
 const e=await login(),other=new Client();other.jar=new Map(d.jar);
 test('wrong proof',deny(await other.api('chat')));
 test('old keys across sessions',deny(await e.call('chat',d.ctx),403));
 await d.call('logout');test('other device unaffected',(await e.api('chat')).old&&deny(await d.api('chat')));
 stage='selection revocation';
 const peer=await login();
 const r=await race(e,'file','bytes',async()=>{payload=mark;assert.equal((await peer.call('grantBots',{keys:[],save:true})).st,200)});
 test(stage,deny(r,409));
 report.grantRace={};
 for(const [a,point] of [['snapshot','list'],['file','bytes'],['send','route'],['openUpload','destination'],['weeklyUsage','usage']]){
  stage='three-way '+a;
  const host=await login(),picker=await login(),sent0=sendCount,uploads0=uploads;
  const late=await race(host,a,point,async()=>{
   item.title=mark;payload=mark;
   assert.equal((await picker.call('grantBots',{keys:[picker.remain],save:true})).st,200);
   const control=await host.api('hello');assert.equal(control.st,409);
  });
  item.title='Sample';
  const snap=await host.call('snapshot'),remain=snap.j.bots?.[0];
  test(stage+' rejects old scope',deny(late,a==='weeklyUsage'?403:409)&&sendCount===sent0&&uploads===uploads0);
  test(stage+' no old list',snap.st===200&&snap.j.bots?.length===1&&remain.key===host.remain&&!snap.marker);
  const old=await host.api('chat'),active=await host.call('chat',{epoch:snap.j.epoch,bot:remain.key,chat:remain.chats[0].key});
  test(stage+' retained grant',deny(old,409)&&active.st===200&&active.old&&!active.marker);
  report.grantRace[a]={...summary(late),remaining:snap.j.bots.length,oldRead:old.st,keptRead:active.st,submissions:sendCount-sent0,uploads:uploads-uploads0};
 }
 stage='local binding';d=await login();
 test(stage,deny(await race(d,'chat','read',()=>{payload=mark;identity.clear()})));
 stage='switch account during source';d=await login();
 test(stage,deny(await race(d,'item','detail',()=>{payload=mark;config.switched=true})));
 stage='new expiry';d=await login();
 config.cutoff=Math.floor(Date.now()/1000)+3600;
 const short=await d.api('snapshot');config={};const next=await d.api('snapshot');
 test(stage,short.j.until<d.until&&short.j.until===next.j.until);
 stage='closing expired session';d=await login();
 const clock=Date.now;try{
  Date.now=()=>d.until;
  test('expiry at deadline',deny(await d.api('chat')));
 }finally{Date.now=clock}
 stage='before send';d=await login();
 const lost=await race(d,'send','route',()=>{config.revoked=true});
 test(stage,deny(lost)&&sent===sendCount);
 stage='after dispatch';d=await login();
 const sendId=uuid(),pauseSend=pause('send'),sending=d.api('send',{id:sendId});await pauseSend.wait();
 config.offline=true;pauseSend.release();const unknown=await sending;
 test(stage,deny(unknown,503)&&unknown.j.err==='uncertain'&&sendCount===sent+1);
 config={};const found=await d.api('chat',{lookup:sendId});
 test('lookup only',found.st===200&&found.j.queried?.received&&sendCount===sent+1);
 const twice=await d.api('send',{id:sendId});
 test('dedup same id',twice.st===200&&sendCount===sent+1);
 stage='new browser sign-in invalidates old session';d=await login();
 const same=new Client();same.jar=new Map(d.jar);
 const held=await race(d,'chat','read',async()=>{await same.sign();payload=mark});
 test(stage,deny(held)&&deny(await d.api('chat'))&&(await same.api('chat')).marker);
 stage='revoked between chunks';d=await login();
 test('first chunk',(await d.api('file',{offset:0})).old);config.revoked=true;payload=mark;
 test(stage,deny(await d.api('file',{offset:prior.length})));
 stage='cross generation';d=await login();
 test(stage,deny(await race(d,'weeklyUsage','usage',()=>{payload=mark;identity.clear()}),403));
 test('no outgoing network',blocked===0);
}
run().then(()=>{
 report.status='pass';report.networkBlocks=blocked;report.syntheticSubmissions=sendCount;
 fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(p.version,role,mode,'pass',report.checks.length,JSON.stringify(report.afterRevoke),JSON.stringify(report.perf));
}).catch(e=>{
 console.error('failed',p.version,role,mode,stage,e.name,e.code||'',e.actual?.constructor===Number?e.actual:'',String(e.stack).split('\n').filter(x=>x.includes('revocation.cjs:')).slice(0,2));
 process.exitCode=1;
}).finally(()=>server.shutdown());
