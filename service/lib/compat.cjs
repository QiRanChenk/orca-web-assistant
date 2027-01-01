'use strict';
// Orca 小版本更新后的自检。签名、团队和应用标识始终严格核验，版本号只决定要不要自检。
// 全部只读：从不调用任何写入方法来试探，也不用 replay 参数试探发送。
const fs=require('node:fs'),path=require('node:path'),{execFile}=require('node:child_process'),{createHash}=require('node:crypto');
const {Failure}=require('./base.cjs');
const TESTED='__OWA_ORCA_VERSION__';
const RESOURCES='/Applications/Orca.app/Contents/Resources',OUT=RESOURCES+'/app.asar.unpacked/out/';
const REQUIREMENT='=anchor apple generic and certificate leaf[subject.OU] = "6CX3WHS9HZ" and identifier "com.stablyai.orca"';
const parts=v=>/^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(typeof v==='string'?v:'')?.slice(1).map(Number);
// 只有同一主次版本里更新的修订号可以自检后继续。其他一律等适配。
function kind(v){
 if(v===TESTED)return 'tested';
 const a=parts(v),b=parts(TESTED);
 return a&&b&&a[0]===b[0]&&a[1]===b[1]&&a[2]>b[2]?'newer':'other';
}
const shown=v=>parts(v)?v:'其他版本';
const pendingText=v=>'Orca 已更新到 '+shown(v)+'，网页助手待适配。';
// 对外只给固定代号，不带原始报错。
const FAILS=Object.freeze({version:'version',signature:'signature','shared modules':'modules','refused read':'read','bots.roster':'roster','bots.list':'bots',
 'bots.chats':'chats','bots.items.list':'items','bots.items.show':'item','agentSession.history':'history','agentSession.options':'options'});
const CLOSED=Object.freeze({'agent.send':'send','bots.session.start':'new','agentSession.setOption':'model','agentSession.conversationCommand':'command'});
const failure=e=>e?.code==='version'?Object.hasOwn(FAILS,e.why)?FAILS[e.why]:'fields':'';
const issues=r=>r?r.closed.map(k=>CLOSED[k]).join(',')||'none':'none';
const refuse=(v,why)=>Object.assign(new Failure(503,'version',pendingText(v)),{why});

// 写入方法在 Orca 主程序里的定义，以及收件回执的结构。去掉压缩产生的短变量名后取摘要。
// 适配新版时，先核对含义，再用 tests/service/orca-compat.cjs 给出的值更新这里。
const WRITES=Object.freeze({
 'agent.send':'9cd9b9b2f065027950ff9a22',
 'bots.session.start':'1fe4442e7e98df24e848b964',
 'agentSession.setOption':'f6adbcb008ddc9bb0b89b62a',
 'agentSession.conversationCommand':'79068de1e406294913b1bc6f'
});
const RECEIPT='c22d81a40c72d33739942240';
const plain=s=>s.replace(/\b[A-Za-z_$][\w$]{0,3}\.[A-Za-z_$][\w$]{0,2}(?![\w$])/g,'·').replace(/(?<![\w$.`'"-])[A-Za-z_$][\w$]{0,2}(?![\w$:`'"-])/g,'·');
function enclosed(t,i){
 let d=0;
 for(let k=i;k<t.length&&k<i+6000;k++){
  if('{(['.includes(t[k]))d++;
  else if('})]'.includes(t[k])&&--d<0)return t.slice(i,k);
 }
 return '';
}
const sum=s=>createHash('sha256').update(plain(s)).digest('hex').slice(0,24);
function* bundles(){
 const file=RESOURCES+'/app.asar',fd=fs.openSync(file,'r');
 try{
  const head=Buffer.alloc(16);fs.readSync(fd,head,0,16,0);
  const size=head.readUInt32LE(12),base=8+head.readUInt32LE(4);
  if(!(size>0&&size<64e6))throw Error('asar');
  const json=Buffer.alloc(size);fs.readSync(fd,json,0,size,16);
  let node=JSON.parse(json.toString('utf8'));
  for(const k of ['out','main','chunks'])node=node.files[k];
  for(const [name,f]of Object.entries(node.files)){
   if(!name.endsWith('.js')||f.link||f.files)continue;
   if(f.unpacked){yield fs.readFileSync(path.join(OUT,'main/chunks',path.basename(name)));continue}
   if(!(f.size>=0&&f.size<64e6))throw Error('asar');
   const b=Buffer.alloc(f.size);fs.readSync(fd,b,0,f.size,base+Number(f.offset));yield b;
  }
 }finally{fs.closeSync(fd)}
}
// 每个定义必须恰好出现一次，否则视为对不上。
function definitions(source=bundles){
 const found=new Map(),keys=[...Object.keys(WRITES).map(k=>[k,'name:`'+k+'`']),['receipt','requestId:']];
 for(const b of source()){
  for(const [key,needle]of keys){
   if(!b.includes(needle))continue;
   const t=b.toString('utf8');
   if(key==='receipt'){
    for(const m of t.matchAll(/delivery:[\w$.]+\(\[`admitted_queued`,`admitted_submitted`\]\)/g)){
     const start=t.lastIndexOf('orcaSessionId:',m.index);
     found.set(key,[...(found.get(key)||[]),start>0&&m.index-start<900?sum(t.slice(start,m.index)+m[0]):'']);
    }
   }else for(let i=t.indexOf(needle);i>=0;i=t.indexOf(needle,i+1))found.set(key,[...(found.get(key)||[]),sum(enclosed(t,i))]);
  }
 }
 return Object.fromEntries(keys.map(([k])=>[k,found.get(k)?.length===1?found.get(k)[0]:'']));
}
function writable(defs){
 const ok=new Set(Object.keys(WRITES).filter(k=>defs[k]===WRITES[k]));
 if(defs.receipt!==RECEIPT)ok.delete('agent.send');
 // 没有可靠的发送，就不该创建等待首条消息的新对话。
 if(!ok.has('agent.send'))ok.delete('bots.session.start');
 return ok;
}
// 共享模块用固定样本核对结果，不只看函数是否存在。
function helpers(load=require){
 const session='shared/agent-session/';
 const M=load(OUT+session+'lifecycle/operations/structured-agent-session-mutation.js'),K=load(OUT+session+'journal/agent-session-journal-item-key.js');
 const A=load(OUT+'shared/bots/items/bot-item-ask.js'),T=load(OUT+'shared/native-chat/attachments/chat-attachment-tokens.js');
 const ask=A.BotItemAskSchema.parse({context:'背景',questions:[{prompt:'甲？',options:[{label:'一',detail:'说明'},{label:'二'}],recommended:1},{prompt:'乙？',multi:true,options:[{label:'三'},{label:'四'}]},{prompt:'丙？',options:[]}]});
 const file=['','Users','example','Library','Application Support','orca','agent-session-attachments','sample','图.png'].join('/');
 return createHash('sha256').update(JSON.stringify([
  M.structuredAgentSessionPayloadFingerprint({method:'agentSession.setOption',sessionId:'sample',fields:{key:'model',value:'sample'}}),
  M.createStructuredAgentSessionOperationId(()=>[8,4,4,4,12].map(n=>'0'.repeat(n)).join('-')).replace(/\d{10,}/g,'#'),
  K.agentJournalSubmissionKey('sample'),A.botItemAskText(ask),T.chatAttachmentParts('@"'+file+'"',T.isChatAttachmentStorePath)
 ])).digest('hex').slice(0,24);
}
const HELPERS='d63b173a304e594258a27c9d';
function signature(){
 return new Promise(resolve=>execFile('/usr/bin/codesign',['--verify','--strict','-R'+REQUIREMENT,'/Applications/Orca.app'],
  {env:{PATH:'/usr/bin:/bin'},timeout:8000},e=>resolve(!e)));
}
const id=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x),int=Number.isSafeInteger,list=Array.isArray;
// 用真实桌面的只读结果核对字段。返回能否确认对话结构；对不上时抛出固定的原因。
async function reads(call,family){
 const need=(ok,why)=>{if(!ok)throw Error(why)};
 const roster=await call('bots.roster',{allComputers:false,withoutChats:true});
 need(list(roster?.bots)&&roster.bots.every(b=>typeof b?.id==='string'&&typeof b.name==='string'),'bots.roster');
 const rows=await call('bots.list',{});need(list(rows?.bots),'bots.list');
 let turns=false;
 for(const b of roster.bots.filter(b=>id(b.id)&&family.includes(b.name)&&!b.server&&!b.remote&&!b.hostEnvironmentId)){
  need(rows.bots.some(x=>x?.id===b.id&&x.name===b.name&&id(x.folderWorkspaceId)),'bots.list');
  const chats=await call('bots.chats',{botId:b.id,excludeWorkers:true,all:true});
  need(chats?.bot===b.name&&list(chats.chats)&&chats.chats.every(c=>typeof c?.id==='string'),'bots.chats');
  const items=await call('bots.items.list',{botId:b.id,limit:100,all:true});
  need(items?.botId===b.id&&items.botName===b.name&&list(items.items)&&items.counts&&typeof items.counts==='object'&&
   items.items.every(i=>typeof i?.uid==='string'&&int(i.version)&&int(i.number)&&typeof i.status==='string'&&i.owner?.botId===b.id),'bots.items.list');
  const item=items.items.find(i=>!i.people?.length);
  if(item){
   const d=await call('bots.items.show',{item:item.uid});
   need(d?.item?.uid===item.uid&&int(d.item.version)&&list(d.events)&&d.events.every(e=>/^e[1-9]\d*$/.test(e?.id)&&typeof e.kind==='string'),'bots.items.show');
  }
  for(const c of chats.chats.filter(c=>id(c.id)&&!c.remote&&!c.server&&!c.roomId).slice(0,4)){
   if(turns)break;
   let h;try{h=await call('agentSession.history',{sessionId:c.id,direction:'tail',limit:20})}catch(e){if(e.code!=='native')throw e;continue}
   if(!h?.ok)continue;
   const p=h.page;
   need(p?.sessionId===c.id&&typeof p.epoch==='string'&&p.epoch&&int(p.fence)&&typeof p.working==='boolean'&&list(p.actionablePromptIds)&&
    list(p.items)&&p.items.every(i=>typeof i?.itemId==='string'&&typeof i.body?.kind==='string'),'agentSession.history');
   if(!p.items.length)continue;
   const o=await call('agentSession.options',{sessionId:c.id});
   need(o?.current&&typeof o.current==='object'&&list(o.models)&&typeof o.sessionNeverStarted==='boolean','agentSession.options');
   turns=true;
  }
  if(turns)break;
 }
 return turns;
}
// 结果：{writes, closed}。连接中断照原样抛出，留给下次再试，不当作不兼容。
async function inspect(version,call,family,parts={}){
 const {sign=signature,help=helpers,defs=definitions}=parts;
 if(kind(version)!=='newer')throw refuse(version,'version');
 if(!await sign())throw refuse(version,'signature');
 let same=false;try{same=help()===HELPERS}catch{}
 if(!same)throw refuse(version,'shared modules');
 let turns;
 try{turns=await reads(call,family)}
 catch(e){
  if(['offline','runtime'].includes(e?.code))throw e;
  throw refuse(version,e instanceof Failure?'refused read':e.message);
 }
 let writes=new Set();
 // 定义读不出，或没有一段真实对话可以核对结构时，只开放读取。
 if(turns)try{writes=writable(defs())}catch{}
 return {version,writes,closed:Object.keys(WRITES).filter(k=>!writes.has(k))};
}
function notice(r){
 if(!r)return '';
 const names=['agent.send','bots.session.start','agentSession.setOption','agentSession.conversationCommand'].filter(k=>r.closed.includes(k))
  .map(k=>({'agent.send':'发送和答复','bots.session.start':'新建对话','agentSession.setOption':'切换模型','agentSession.conversationCommand':'清空和压缩'})[k]);
 return 'Orca '+shown(r.version)+' 是新版本，网页助手未完整验证。'+(names.length?names.join('、')+'已停用，请在 Orca 里操作。':'');
}
module.exports={failure,issues,TESTED,WRITES,RECEIPT,HELPERS,kind,pendingText,definitions,writable,helpers,signature,reads,inspect,notice,plain};
