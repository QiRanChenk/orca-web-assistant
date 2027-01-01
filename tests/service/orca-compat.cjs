'use strict';
// The self-check for a newer Orca patch release: real installed modules and definitions, synthetic replies only.
const assert=require('node:assert/strict'),path=require('node:path'),{randomUUID:uid}=require('node:crypto');
const root=path.resolve(process.argv[2]),load=n=>require(root+'/lib/'+n+'.cjs');
const compat=load('compat'),{Failure}=load('base');let count=0;
const ok=(c,m)=>{assert(c,m);count++},same=(a,b,m)=>{assert.deepEqual(a,b,m);count++};
const [x,y,z]=compat.TESTED.split('.').map(Number),newer=[x,y,z+1].join('.');

(async()=>{
 // Adapting to a release means these three match the installed app. Print the new values when they do not.
 const defs=compat.definitions(),{receipt,...writes}=defs;
 same(writes,{...compat.WRITES},'写入方法定义已变化，核对含义后更新 compat.cjs：'+JSON.stringify(writes));
 same(receipt,compat.RECEIPT,'收件回执结构已变化：'+receipt);same(compat.helpers(),compat.HELPERS,'共享模块结果已变化：'+compat.helpers());
 ok(await compat.signature(),'installed signature');

 for(const [v,k]of [[compat.TESTED,'tested'],[newer,'newer'],[[x,y,z+40].join('.'),'newer'],[[x,y,z-1].join('.'),'other'],[[x,y+1,0].join('.'),'other'],
  [[x+1,y,z+1].join('.'),'other'],[newer+'-beta','other'],[' '+newer,'other'],[undefined,'other'],[{},'other'],['','other']])same(compat.kind(v),k,String(v));
 ok(compat.pendingText(newer)==='Orca 已更新到 '+newer+'，网页助手待适配。');ok(!compat.pendingText('<b>').includes('<'),'no raw text');

 // Renamed minified variables keep the digest. Changed meaning does not.
 const sample=(a,b,c)=>[Buffer.from('var q={name:`agent.send`,permission:`workspace`,params:'+a+',handler:async('+b+','+c+')=>'+a+'('+b+','+c+')};')];
 const d=s=>compat.definitions(()=>s)['agent.send'];
 ok(d(sample('aB','e','t'))&&d(sample('aB','e','t'))===d(sample('zQ9','n','r')),'stable under minifier names');
 ok(d(sample('aB','e','t'))!==d([Buffer.from(String(sample('aB','e','t')[0]).replace('workspace','admin'))]),'changed permission');
 same(d([...sample('a','e','t'),...sample('a','e','t')]),'','ambiguous definition');same(d([]),'','missing definition');
 same([...compat.writable(defs)].sort(),Object.keys(compat.WRITES).sort());
 for(const k of Object.keys(compat.WRITES))ok(!compat.writable({...defs,[k]:'other'}).has(k),'closed '+k);
 for(const k of ['receipt','agent.send']){const w=compat.writable({...defs,[k]:''});ok(!w.has('agent.send')&&!w.has('bots.session.start'),'no send, no new chat '+k)}

 // Synthetic desktop replies.
 const family=load('orca').FAMILY,bot={id:uid(),name:family[0],agent:'codex'},chat={id:uid()},item={uid:'it_'+uid(),number:4,version:2,status:'done',owner:{botId:bot.id}};
 const good=()=>({'bots.roster':{bots:[bot]},'bots.list':{bots:[{id:bot.id,name:bot.name,folderWorkspaceId:uid()}]},'bots.chats':{bot:bot.name,chats:[chat]},
  'bots.items.list':{botId:bot.id,botName:bot.name,counts:{done:1},items:[{...item}]},'bots.items.show':{item:{...item},events:[{id:'e1',kind:'commented'}]},
  'agentSession.history':{ok:true,page:{sessionId:chat.id,epoch:'one',fence:2,working:false,actionablePromptIds:[],hasOlder:false,items:[{itemId:'m1',body:{kind:'message',role:'user'}}]}},
  'agentSession.options':{current:{model:'sample'},models:[],sessionNeverStarted:false}});
 let replies,calls,fail;
 const call=async m=>{calls.push(m);if(fail?.[m])throw fail[m];return structuredClone(replies[m])};
 const run=(parts={},v=newer)=>{calls=[];return compat.inspect(v,call,family,{sign:async()=>true,...parts})};
 const reset=()=>{replies=structuredClone(good());fail=null};
 const refused=async(p,why)=>{await assert.rejects(p,e=>e instanceof Failure&&e.code==='version'&&e.message.includes('待适配')&&(!why||e.why===why));count++};
 reset();let r=await run();
 same(r.closed,[]);ok(compat.notice(r).includes('未完整验证')&&!compat.notice(r).includes('停用'));
 ok(calls.every(m=>['bots.roster','bots.list','bots.chats','bots.items.list','bots.items.show','agentSession.history','agentSession.options'].includes(m)),'reads only');
 await refused(run({sign:async()=>false}),'signature');same(calls,[],'nothing is asked before the signature holds');
 await refused(run({help:()=>'changed'}),'shared modules');await refused(run({help:()=>{throw Error()}}),'shared modules');
 await refused(run({},[x,y+1,0].join('.')),'version');
 for(const [m,change]of [['bots.roster',r=>{r.bots=null}],['bots.list',r=>{delete r.bots[0].folderWorkspaceId}],['bots.chats',r=>{r.chats=[{}]}],['bots.chats',r=>{r.bot='其他'}],
  ['bots.items.list',r=>{r.items[0].version='2'}],['bots.items.list',r=>{delete r.counts}],['bots.items.show',r=>{r.events[0].id=1}],
  ['agentSession.history',r=>{delete r.page.fence}],['agentSession.history',r=>{r.page.epoch=''}],['agentSession.history',r=>{r.page.sessionId=uid()}],['agentSession.history',r=>{delete r.page.actionablePromptIds}],
  ['agentSession.options',r=>{delete r.sessionNeverStarted}]]){reset();change(replies[m]);await refused(run(),m)}
 reset();fail={'bots.list':new Failure(409,'native','x')};await refused(run(),'refused read');
 for(const code of ['offline','runtime']){reset();fail={'bots.chats':new Failure(503,code,'x')};await assert.rejects(run(),e=>e.code===code);count++}
 // No conversation could confirm the structure, or the definitions are unreadable: reading only.
 reset();replies['bots.chats'].chats=[];same((await run()).writes.size,0);
 reset();fail={'agentSession.history':new Failure(409,'native','x')};same((await run()).writes.size,0);
 reset();same((await run({defs:()=>{throw Error('asar')}})).writes.size,0);
 reset();r=await run({defs:()=>({...defs,'agent.send':'new'})});
 ok(compat.notice(r).includes('发送和答复、新建对话已停用'));ok(!r.writes.has('agent.send')&&r.writes.has('agentSession.setOption'));

 // The bridge itself. A closed method must never reach the desktop.
 const CLI='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js';
 let version=newer,runtime='run1',sent=[];
 class Stub{
  async getCliStatus(){return {result:{target:{kind:'local'},app:{pid:1,running:true,desktopWindowStatus:'available'},runtime:{runtimeId:runtime,reachable:true,state:'ready',appVersion:version,capabilities:['bots.mobile.v1']}}}}
  async call(m,a,o){if(m==='agent.send'||m==='bots.session.start')sent.push(m);if(fail?.[m])throw fail[m];
   if(m==='agent.send')return {ok:true,_meta:{runtimeId:runtime},result:{status:'accepted',receipt:{orcaSessionId:chat.id,requestId:o.orchestrationRequestId,delivery:'admitted_submitted'}}};
   if(m==='bots.session.start')return {ok:true,_meta:{runtimeId:runtime},result:{sessionId:chat.id}};
   return {ok:true,_meta:{runtimeId:runtime},result:structuredClone(replies[m])}}
 }
 require.cache[CLI]={exports:{RuntimeClient:Stub},loaded:true,filename:CLI};
 const {LocalOrca}=load('orca'),real=compat.inspect;let runs=0;
 const use=parts=>{runs=0;compat.inspect=(v,c,f)=>{runs++;return real(v,c,f,{sign:async()=>true,...parts})};return new LocalOrca()};
 reset();let o=use();await Promise.all([o.status(),o.status(),o.status()]);await o.status();
 same(runs,1,'one check per desktop process');ok(o.notice().includes(newer));
 same(await o.send(chat,'合成消息','r1',false),'accepted');same(sent,['agent.send'],'sent once');
 sent=[];o=use({defs:()=>({...defs,'agent.send':'new','agentSession.setOption':'new'})});await o.status();
 const denied=async(p,code)=>{await assert.rejects(p,e=>e.code===code&&e.message.includes('待适配'));count++};
 await denied(o.send(chat,'合成消息','r2',false),'rejected');await denied(o.send(chat,'合成消息','r2',true),'native');
 await denied(o.create(bot,uid()),'createRefused');await denied(o.tune(chat,'model','sample'),'native');
 same(sent,[],'closed methods never reach the desktop');ok((await o.bots()).length===1,'reading continues');
 reset();fail={'bots.list':Object.assign(Error(),{code:'method_not_found'})};o=use();
 await assert.rejects(o.status(),e=>e.code==='version');fail=null;await assert.rejects(o.status(),e=>e.code==='version');same(runs,1,'a refusal stays until Orca changes');count+=2;
 reset();fail={'bots.list':Object.assign(Error(),{code:'socket_closed'})};o=use();await assert.rejects(o.status(),e=>e.code==='offline');fail=null;await o.status();same(runs,2,'a lost connection is checked again');count++;
 version=[x,y+1,0].join('.');o=use();await assert.rejects(o.status(),e=>e.code==='version');same(runs,0);count++;
 version=compat.TESTED;o=use();await o.status();same(runs,0);same(o.notice(),'');sent=[];await o.create(bot,uid());same(sent,['bots.session.start']);
 runtime='run2';await assert.rejects(o.status(),e=>e.code==='runtime');count++;
 compat.inspect=real;

 // Short codes only, and the real menu process over its private channel.
 same(compat.failure(Object.assign(new Failure(503,'version','x'),{why:'bots.list'})),'bots');same(compat.failure(Object.assign(new Failure(503,'version','x'),{why:'/secret text'})),'fields');
 same(compat.failure(new Failure(503,'offline','x')),'');same(compat.issues(r),'send,new');same(compat.issues(undefined),'none');
 if(process.argv[3]==='menu'){
  const fs=require('node:fs'),home=require('node:os').homedir(),{support}=require(root+'/deployment.cjs').current(),{PORT,ROOT}=load('base');
  const {startChild}=await import(path.resolve(__dirname,'../../plugin/src/channel.mjs'));
  const begin=(name,stub)=>{const entry=path.join(home,name);fs.writeFileSync(entry,stub+'\nrequire('+JSON.stringify(root+'/start.cjs')+');');
   return startChild({node:process.execPath,entry,support,home,user:'example',port:PORT},()=>{})};
  let c=begin('refused.cjs',`const f=${JSON.stringify(root+'/runtime.cjs')};require.cache[f]={id:f,filename:f,loaded:true,exports:{start:async()=>{throw Object.assign(Error('private text'),{code:'version',why:'agentSession.history'})}}};`);
  await assert.rejects(c.ready(),e=>e.code==='version'&&e.detail==='history');await c.stop();count++;
  c=begin('partial.cjs',`const f=${JSON.stringify(root+'/runtime.cjs')};require.cache[f]={id:f,filename:f,loaded:true,exports:{start:async()=>{
   const machine=require('node:http').createServer((q,s)=>{q.resume();s.end(q.method==='GET'?require('node:fs').readFileSync(${JSON.stringify(ROOT+'/web/index.html')}):'{"active":false,"until":0}')});machine.shutdown=()=>machine.close();
   await new Promise(r=>machine.listen(${PORT},'127.0.0.1',r));return {machine,checkBinding(){},bridge:{status:async()=>{},issues:()=>'send,new'}}}}};`);
  await c.ready();same(await c.issues(),['send','new']);same(await c.check(),'ok');same(await c.issues(),['send','new']);await c.stop();
 }
 console.log('checks passed: '+count);
})().catch(e=>{console.error(e);process.exit(1)});
