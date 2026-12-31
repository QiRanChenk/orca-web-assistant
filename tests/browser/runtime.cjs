'use strict';
// Lab only. No live identity, desktop RPC, production directory or customer data.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.umask(0o077);
const home=require('node:os').homedir(),root=path.resolve(process.argv[2]);
assert(/^\/private\/tmp\/och126-test-[a-z0-9_]{8}$/.test(home)&&fs.existsSync(home+'/LAB'));
globalThis.fetch=()=>{throw Error('network disabled in lab')};
const app='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/';
const {chatAttachmentParts,isAbsoluteChatPath}=require(app+'shared/native-chat/attachments/chat-attachment-tokens.js');
const rpc=app+'cli/runtime/client.js';
require(root+'/deployment.cjs').bind(process.argv[3]);
const lib=k=>require(path.join(root,'lib',k+'.cjs')),{token,Failure,PORT,PRIVATE}=lib('base');
const uuid=crypto.randomUUID,run=uuid(),epoch='lab-epoch',fence=4;
const sequence=process.argv.includes('--sequence'),labReply=process.argv.includes('--reply');
const labOffice=process.argv.includes('--office-chat');
const bots=(labOffice?['应用助手','设备助手','游戏助手']:sequence?['协调助手','文案助手','游戏助手']:['设计助手','文案助手','游戏助手']).map((name,i)=>({name,id:uuid(),paused:false,chats:[{id:uuid(),title:'合成会话 '+(i+1),home:true,lastActivityAt:Date.now()},{id:uuid(),title:'已结束',closed:true,home:false}]}));
const history=new Map(),receipts=new Map();
function config(){return fs.existsSync(home+'/changed')?JSON.parse(fs.readFileSync(home+'/changed')):{}}
async function fileData(p){
 assert(p.startsWith(PRIVATE+'/私有附件/')&&fs.realpathSync(p)===p);
 const st=fs.lstatSync(p);
 assert(st.isFile()&&(st.mode&0o777)===0o600&&st.nlink===1&&(fs.statSync(path.dirname(p)).mode&0o777)===0o700);
 const hash=crypto.createHash('sha256');
 for await(const block of fs.createReadStream(p,{highWaterMark:1024*1024}))hash.update(block);
 return {bytes:st.size,sha256:hash.digest('hex'),slot:crypto.createHash('sha256').update(p).digest('hex').slice(0,12)};
}
async function receive(text,cid){
 const bot=bots.find(b=>b.chats.some(c=>c.id===cid));assert(bot);
 const tag=lib('files').uploadTag,at=text.lastIndexOf(tag);
 const body=at<0?text:text.slice(0,at),lines=at<0?[]:text.slice(at+tag.length).split('\n').slice(1),refs=[];
 const parsed=chatAttachmentParts(text,isAbsoluteChatPath).filter(x=>x.path);
 assert.equal(lines.length,parsed.length);
 for(const [i,l]of lines.entries()){
  const match=l.match(/^(\[文件\d+[^\]]*\]) (".*") @("[^"]+")$/);assert(match);
  const name=JSON.parse(match[2]),p=JSON.parse(match[3]);assert.equal(p,parsed[i].path);
  refs.push({label:match[1],name,...await fileData(p)});
 }
 fs.appendFileSync(home+'/received.ndjson',JSON.stringify({bot:bot.name,home:!!bot.chats.find(c=>c.id===cid).home,refs,...(process.argv.includes('--refs')||labReply?{body}:{}),...(sequence?{destination:cid,hash:crypto.createHash('sha256').update(text.trim()).digest('hex')}:{})})+'\n');
 const rows=history.get(cid)||[];
 rows.push({itemId:uuid(),observedAt:Date.now(),revision:1,body:{kind:'message',role:'user',typedBy:{own:true},blocks:[{type:'text',text:text.trim()}]}});
 if(sequence)rows.push({itemId:uuid(),observedAt:Date.now(),revision:1,body:{kind:'message',role:'assistant',blocks:[{type:'text',text:'合成应答'}]}});
 history.set(cid,rows);
}
const {VERSION}=lib('orca');
const choices=new Map(),operations=new Set();
const log=v=>fs.appendFileSync(home+'/rpc.ndjson',JSON.stringify(v)+'\n');
const providers=['claude','codex'],levels=l=>l.map(value=>({value,label:value}));
const samples=agent=>[
 ...sequence?[agent==='codex'?{id:'gpt-6.3-astra',label:'GPT-6.3-Astra',efforts:levels(['medium','high']),defaultEffort:'high'}:{id:'claude-opus-5-6',label:'Opus 5.6',efforts:levels(['low','medium','high']),defaultEffort:'medium'}]:[],
 {id:'common',label:'通用模型',isDefault:true,efforts:levels(agent==='codex'?['medium','high','xhigh']:['low','high']),defaultEffort:agent==='codex'?'medium':'low'},
 ...agent==='codex'?[{id:'lab/deep-v1',label:'推理模型',efforts:levels(['high','xhigh']),defaultEffort:'high'},{id:'fast',label:'快速模型',efforts:[]}]:[{id:'image-b',label:'图文模型',efforts:levels(['low']),chatEfforts:levels(['high']),defaultEffort:'low'}]
];
const sessions=new Map();
bots.forEach((b,i)=>{
 b.agent=providers[i===0?1:0];b.folderWorkspaceId=uuid();b.launch={model:'common',options:{effort:i===0?'xhigh':'low'}};
 for(const c of b.chats)sessions.set(c.id,b.agent);
});
const yesterday=uuid();
if(sequence){
 // Same eligible settings on both sides of the native choice. Time or
 // position in the list cannot identify the target returned by Orca.
 for(const [id,title,age] of [[uuid(),'同配置甲',3],[yesterday,'昨天的空对话',1],[uuid(),'同配置乙',.25]]){
  bots[0].chats.push({id,title,home:false,lastActivityAt:Date.now()-age*86400000});
  sessions.set(id,'claude');choices.set(id,{model:'claude-opus-5-6',effort:'medium'});
 }
}
const original=JSON.stringify(bots.map(b=>[b.agent,b.launch]));

const replies=labReply&&require('./reply-fixture.cjs')({home,app,bots,lib,history,receive,epoch,fence,log});
const labSample=labOffice&&require('./office-fixture.cjs')({app,bots,uuid});
class IsolatedRuntime{
 async getCliStatus(){return {result:{target:{kind:'local'},app:{pid:11,running:true,desktopWindowStatus:'available'},runtime:{runtimeId:run,reachable:true,state:'ready',appVersion:VERSION,capabilities:['bots.mobile.v1']}}}}
 async call(method,a,opt){
  assert.equal(opt.preflightRuntimeId,run);const cfg=config();
  const b=bots.find(v=>v.id===a.botId);let result;
  if(labSample){
   result=labSample(method,a,cfg,b);
   if(result)return {ok:true,_meta:{runtimeId:run},result:structuredClone(result)};
  }
  if(replies&&['bots.items.list','bots.items.show','agent.show','agent.send'].includes(method)){
   result=await replies.call(method,a,opt,cfg);
   return {ok:true,_meta:{runtimeId:run},result:structuredClone(result)};
  }
  if(cfg.steerTest&&['agentSession.options','agentSession.history','agent.send','agent.wait'].includes(method)){
   result=await require('./steer-fixture.cjs')({a,opt,method,cfg,history,sessions,bots,epoch,fence,receive,log,samples,app});
   return {ok:true,_meta:{runtimeId:run},result:structuredClone(result)};
  }
  switch(method){
   case 'accounts.list':{
    assert.deepEqual(a,{refreshUsage:false,refreshStaleUsage:false});
    assert.equal(opt.timeoutMs,2500);
    const rate=(provider,usedPercent)=>({provider,status:'ok',updatedAt:Date.now()-60000,weekly:{windowMinutes:10080,usedPercent},usageMetadata:{private:'synthetic-hidden-account'}});
    result={rateLimits:{claude:rate('claude',41.8),codex:rate('codex',25.3)},private:'synthetic-hidden-account'};
    break;
   }
   case 'bots.roster':result={bots:bots.map(({chats,...v})=>({...v,paused:!!cfg.paused}))};break;
   case 'bots.chats':result={botId:b.id,bot:b.name,chats:b.chats.map(c=>({...c,...(labReply&&cfg.labRename?{title:'已更名的合成会话'}:{}),closed:c.closed||cfg.closed}))};break;
   case 'bots.items.list':result={botId:b.id,botName:b.name,items:[]};break;
   case 'bots.list':assert.equal(original,JSON.stringify(bots.map(b=>[b.agent,b.launch])));result={botsEnabled:true,bots:bots.map(({id,name,agent,folderWorkspaceId,launch})=>({id,name,agent,folderWorkspaceId,launch}))};break;
   case 'bots.agentChoices':
    result={agents:['NOT_A_CHAT_PROVIDER'],newChatAgents:cfg.none?[]:[{agent:'claude'},...(cfg.single?[]:[{agent:'codex',...(cfg.disabled?{unavailable:'too-old'}:{})}])]};break;
   case 'agentSession.modelCatalog':{
    assert(providers.includes(a.agent));assert(bots.some(b=>'id:folder:'+b.folderWorkspaceId===a.worktree));
    assert(a.savedOnly||a.waitForListing);
    if(cfg.slow&&a.agent==='codex')await new Promise(r=>setTimeout(r,270));
    result=cfg.missing?{origin:'unknown'}:{origin:'probe',models:samples(a.agent),modelsDifferByWorkspace:true};
    break;
   }
   case 'session.tabs.list':{
    const x=bots.find(b=>'id:folder:'+b.folderWorkspaceId===a.worktree);assert(x);
    result={worktree:cfg.wrongBot?'folder:'+uuid():a.worktree.slice(3),tabs:x.chats.map(c=>({type:'agent-session',sessionId:c.id,agent:cfg.wrongAgent?'claude':sessions.get(c.id)}))};break;
   }
   case 'bots.session.start':{
    const provider=a.agent||b.agent;assert(providers.includes(provider));
    const sessionId=cfg.reuse?b.chats[0].id:cfg.yesterday?yesterday:uuid();
    assert(a.newChatId&&a.botId);
    if(cfg.createError){
     log({method,provider,error:cfg.createError});
     throw Object.assign(Error('synthetic'),{code:cfg.createError});
    }
    if(!cfg.reuse&&!cfg.yesterday){
     b.chats.push({id:sessionId,title:'独立收件',home:false,lastActivityAt:Date.now()});
     sessions.set(sessionId,provider);
    }
    log({method,provider,explicit:!!a.agent,sessionId,target:b.name,defaultAgent:b.agent,yesterday:sessionId===yesterday});
    if(cfg.createLost)throw Error('synthetic timeout');
    if(cfg.delayCreate)await new Promise(resolve=>setTimeout(resolve,250));
    result={sessionId};break;
   }

   case 'agentSession.history':{
    if(process.argv.includes('--scenes')){
     // 合成历史由测试随时改写，键为「助手序号-会话序号」。
     const all=JSON.parse(fs.readFileSync(home+'/scenes.json')),n=bots.findIndex(b=>b.chats.some(c=>c.id===a.sessionId)),k=n+'-'+bots[n].chats.findIndex(c=>c.id===a.sessionId),rows=(all[k]||[]).filter(i=>a.direction!=='before'||i.sequence<a.cursor.sequence),items=rows.slice(-a.limit);
     result={ok:true,page:{sessionId:a.sessionId,epoch,fence,working:false,hasOlder:rows.length>items.length,window:{nextCursor:{epoch,sequence:items[0]?.sequence}},actionablePromptIds:[],items}};break;
    }
    result={ok:true,page:{sessionId:a.sessionId,epoch:cfg.epoch||epoch,fence,working:!!(labOffice&&cfg.otherFirst&&a.sessionId===yesterday),hasOlder:false,actionablePromptIds:cfg.pending?['P']:[],items:(history.get(a.sessionId)||[]).slice(-a.limit)}};break;}
   case 'agentSession.options':{
    const id=a.sessionId;assert(bots.some(v=>v.chats.some(c=>c.id===id)));
    const provider=sessions.get(id),models=samples(provider);
    const current=choices.get(id)||{model:'common',effort:models[0].defaultEffort};
    if(cfg.afterMismatch&&choices.has(id))current.model='different';
    const used=history.has(id)?{kind:'report',usedTokens:44000,windowTokens:100000,percentage:44}:null;
    result={current,models,sessionNeverStarted:!history.has(id),contextUsage:{current:{used}},conversationCommands:['clear','compact','unavailable']};break
   }
   case 'agentSession.setOption':case 'agentSession.conversationCommand':{
    const {envelope,...fields}=a,{sessionId,expectedRuntimeFence,clientOperationId,payloadFingerprint}=envelope;
    assert(bots.some(b=>b.chats.some(c=>c.id===sessionId&&!c.home))&&expectedRuntimeFence===fence);
    assert(!!clientOperationId&&!operations.has(clientOperationId));operations.add(clientOperationId);
    const M=require(app+'shared/agent-session/lifecycle/operations/structured-agent-session-mutation.js');
    assert.equal(payloadFingerprint,M.structuredAgentSessionPayloadFingerprint({method,sessionId,fields}));
    if(fields.key){
     assert(['model','effort'].includes(fields.key));
     if(cfg.rejectTune&&fields.key==='effort'){result={ok:false};break}
     const rows=samples(sessions.get(sessionId)),m=fields.key==='model'&&rows.find(x=>x.id===fields.value);
     const settings=choices.get(sessionId)||{model:rows[0].id,effort:rows[0].defaultEffort};
     if(cfg.ignoreTune){result={ok:true};break}
     choices.set(sessionId,m?{model:m.id,effort:m.defaultEffort||''}:{...settings,effort:fields.value});
    }else assert(['clear','compact'].includes(fields.command));
    log({method,sessionId,...fields});result={ok:true,value:{state:'completed'}};break;
   }
   case 'agent.send':{
    assert.deepEqual(Object.keys(a).sort(),['id','text']);
    const id=opt.orchestrationRequestId,cid=a.id.slice('orca_session_id:'.length);
    if(receipts.has(id)){result=receipts.get(id);break}
    assert(!opt.orchestrationReplayOnly);
    if(cfg.refuse){result={status:'refused'};break}
    const provider=sessions.get(cid),setting=choices.get(cid)||{model:'common',effort:samples(provider)[0].defaultEffort};
    log({sessionId:cid,method,provider,settings:setting,target:bots.find(x=>x.chats.some(c=>c.id===cid)).name,originalUnchanged:original===JSON.stringify(bots.map(b=>[b.agent,b.launch]))});
    try{await receive(a.text,cid)}catch(e){console.error('receiver failure',e);throw e}
    result={status:'accepted',receipt:{requestId:id,orcaSessionId:cid,delivery:'admitted_submitted',chat:{fence,epoch,sessionId:cid}}};
    receipts.set(id,result);
    if(cfg.lose)throw Error('lost receipt');
    break;
   }
   case 'agent.wait':result={requestId:a.requestId,status:'done',outcome:'success'};break;
   default:throw Error('unexpected '+method);
  }
  return {ok:true,_meta:{runtimeId:run},result:structuredClone(result)};
 }
}
require.cache[rpc]={exports:{RuntimeClient:IsolatedRuntime},loaded:true,filename:rpc};
const {serve}=lib('http'),{Files}=lib('files'),bridge=new (lib('orca').LocalOrca)();
fs.mkdirSync(PRIVATE,{recursive:true,mode:0o700});
if(sequence){
 const old=uuid();
 new (lib('replies').ReplyBook)(PRIVATE).reserve(lib('base').digest('new/'+old))('unknown');
 fs.writeFileSync(home+'/legacy-id',old);
}
(async()=>{
 const {Identity,OIDC,CALLBACK}=lib('identity');
 const auth=new OIDC({subjectTag:replies?replies.tag:token()},async()=>{throw Error('disabled')});
 auth.begin=async()=>({flow:{state:'fixture'},url:'https://auth.example.org/login/oauth/authorize?state=fixture&redirect_uri='+encodeURIComponent(CALLBACK)});
 auth.complete=async()=>({until:Date.now()+3500000,active:async()=>{if(config().revoked)throw Error();return Date.now()+3600000}});
 const identity=new Identity({provider:auth,policy:async()=>true});
 const s=serve({bridge,identity,files:new Files()});
 if(PORT)fs.writeFileSync(home+'/port',String(await s.start()));else await s.start(home+'/test.sock');
 process.once('SIGTERM',()=>{s.shutdown();process.exit(0)});
})().catch(e=>{console.error(e);process.exit(1)});
