'use strict';
const {check,Failure,uid,clean}=require('./base.cjs');
const CLIENT='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js';
const VERSION='1.4.325';
// 使用桌面安装包自带的 CLI 客户端。启动器清空远程环境和代理，进程参数里没有正文。
// 只允许这里的固定方法，浏览器无法传 RPC 方法名、原始参数或调用者身份。
const METHODS=new Set(['bots.roster','bots.chats','bots.items.list','bots.items.show','bots.session.start','agent.read','agent.show','agentSession.history','agent.send','agent.wait']);
const offline=()=>new Failure(503,'offline','本机 Orca 暂不可用。请检查桌面是否已打开。');
class LocalOrca{
 #client;#pin;#caps;
 constructor(client){
  // Adapter boundary. The caller supplies a mock in tests.
  if(client){this.#client=client;return}
  const {RuntimeClient}=require(CLIENT);
  this.#client=new RuntimeClient(undefined,10000,null,null);
 }
 async status(){
  let d;try{d=(await this.#client.getCliStatus()).result}catch{throw offline()}
  const r=d?.runtime;
  if(d?.target?.kind!=='local'||!d.app?.running||d.app.desktopWindowStatus!=='available'||!r?.reachable||!r.runtimeId||r.state!=='ready')throw offline();
  check(r.appVersion===VERSION,503,'version','Orca 已更换版本。请先核对接口兼容性。');
  const pin=r.runtimeId+'@'+d.app.pid;
  check(!this.#pin||this.#pin===pin,409,'runtime','Orca 已重新启动，请停止并重开本机聊天。');
  this.#pin=pin;this.runtime=r.runtimeId;this.#caps=new Set(r.capabilities);
 }
 async #call(method,args,options={}){
  check(METHODS.has(method)&&this.runtime);
  try{
   const r=await this.#client.call(method,args,{...options,preflightRuntimeId:this.runtime});
   check(r.ok&&r._meta?.runtimeId===this.runtime,409,'runtime','本机 Orca 已改变，请重新打开。');
   return r.result;
  }catch(e){
   if(e instanceof Failure)throw e;
   if(['invalid_argument','method_not_found','not_owner','unsupported','permission_denied','forbidden','question_closed','item_changed','item_closed','not_found','agent_no_transcript','agent_unavailable','agent_unknown','agent_send_unkeyed','structured_agent_session_unsupported'].includes(e.code))
    throw new Failure(409,'native','当前 Orca 接口未返回这项操作的有效结果。');
   throw offline();
  }
 }
 async bots(){
  await this.status();
  const r=await this.#call('bots.roster',{allComputers:false,withoutChats:true});
  check(Array.isArray(r?.bots),503,'native','无法读取本机助手。');
  const local=r.bots.filter(b=>uid(b.id)&&typeof b.name==='string'&&b.name.trim()&&b.name===clean(b.name,150)&&!/[\n\r]/.test(b.name)&&
   !b.server&&!b.on&&!b.hostEnvironmentId&&!b.remote&&!b.shared&&!b.team&&!b.person&&!b.people?.length&&
   r.bots.filter(y=>y.id===b.id||y.name===b.name).length===1);
  return local.map(b=>({id:b.id,name:b.name,icon:parseInt(b.id.slice(0,2),16)%5,paused:b.paused===true}));
 }
 async chats(b){
  const r=await this.#call('bots.chats',{botId:b.id,excludeWorkers:true,all:true});
  check(r.bot===b.name&&(!r.botId||r.botId===b.id)&&Array.isArray(r.chats));
  const ids=new Set();
  for(const x of r.chats){check(!ids.has(x.id));ids.add(x.id)}
  return r.chats.filter(x=>uid(x.id)&&(!x.homeOf||x.homeOf==='owner')&&!x.worker&&!x.roomId).map(c=>({
   id:c.id,home:!!c.home,closed:!!c.closed,title:c.title,
   unsafe:!!(c.remote||c.hostEnvironmentId||c.server||c.person||c.people?.length||c.team||c.shared||c.automation||c.thread||c.botId&&c.botId!==b.id),at:c.lastActivityAt||0,state:c.lastTurn?.state
  })).filter(c=>!c.unsafe);
 }
 async items(b){
  const get=async params=>{
   const r=await this.#call('bots.items.list',{botId:b.id,limit:100,...params});
   check(r.botId===b.id&&r.botName===b.name&&Array.isArray(r.items));return r;
  };
  // 复用原来的两条列表请求。近期列表只保留其他状态，进行中和待处理同批翻页。
  const statuses=['working','needs_you'];
  const [recent,first]=await Promise.all([get({all:true}),get({statuses})]);
  const rows=new Map(),cursors=new Set();
  const accept=i=>i?.owner?.botId===b.id&&typeof i.uid==='string'&&i.uid&&uid(i.chat?.id)&&
   !i.people?.length&&(!i.madeBy?.botId||i.madeBy.botId===b.id);
  const put=i=>{
   if(!accept(i))return;
   const old=rows.get(i.uid);
   if(!old||i.version>=old.version)rows.set(i.uid,i);
  };
  for(const i of recent.items)if(!statuses.includes(i?.status))put(i);
  let batch=first;
  for(;;){
   for(const i of batch.items)if(statuses.includes(i?.status))put(i);
   const cursor=batch.nextCursor;
   if(cursor==null)break;
   check(typeof cursor==='string'&&!!cursor&&cursor.length<=2048&&!cursors.has(cursor)&&cursors.size<99,
     503,'limit','事项列表未能完整加载，请重试。');
   cursors.add(cursor);batch=await get({statuses,cursor});
  }
  return [...rows.values()];
 }
 async detail(i){
  const first=await this.#call('bots.items.show',{item:i.uid});
  const same=x=>x?.uid===i.uid&&x.owner?.botId===i.owner.botId&&x.chat?.id===i.chat.id&&x.number===i.number&&!x.people?.length;
  check(same(first.item)&&Array.isArray(first.events));
  const cursors=new Set();
  while(first.nextCursor&&cursors.size<12){
   const after=first.nextCursor;
   check(typeof after==='string'&&after.length<=2048&&!cursors.has(after));cursors.add(after);
   const more=await this.#call('bots.items.show',{item:i.uid,after});
   check(same(more.item)&&Array.isArray(more.events));
   check(more.item.version===first.item.version&&more.item.lastEventId===first.item.lastEventId,409,'stale','事项正在更新，请刷新。');
   first.events=first.events.concat(more.events);first.nextCursor=more.nextCursor;
  }
  return first;
 }
 async read(c){
  try{
   const r=await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:200});
   if(r.ok){
    const p=r.page;
    check(p?.sessionId===c.id&&typeof p.epoch==='string'&&Array.isArray(p.items));
    return {orcaSessionId:c.id,epoch:p.epoch,items:p.items,pending:!!p.actionablePromptIds?.length,state:p.working?'working':'done',limited:!!p.hasOlder};
   }
  }catch(e){if(e.code!=='native')throw e}
  const r=await this.#call('agent.read',{id:'orca_session_id:'+c.id,limit:100});
  check(r.orcaSessionId===c.id);return r;
 }
 async channel(c){
  // 同一次对话的会话标识、历史代次和原生提示。只使用元数据，不透传消息。
  const response=await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:1});
  const p=response?.page;
  check(response?.ok&&p?.sessionId===c.id&&typeof p.epoch==='string'&&p.epoch&&Array.isArray(p.actionablePromptIds),409,'native','无法核实目标会话或原生请求。');
  if(p.actionablePromptIds.length)return {id:p.sessionId,epoch:p.epoch,pending:true};
  // /clear 后 Orca 的公开 ID 可以沿用。1.4.325 的 agent show 会给出当前
  // 结构化对话的位置。必须能把该位置与题目的会话逐一核对，只保留匹配证据。
  const show=await this.#call('agent.show',{id:'orca_session_id:'+c.id});
  const prefix='structured-agent-session-'+c.id+':',places=show?.places;
  check(show?.kind==='chat'&&show.orcaSessionId===c.id&&Array.isArray(places)&&places.length>0&&
   places.every(x=>x.kind==='chat'&&x.orcaSessionId===c.id&&!x.terminalHandle&&typeof x.paneKey==='string'&&
    x.paneKey.startsWith(prefix)&&uid(x.paneKey.slice(prefix.length)))&&new Set(places.map(x=>x.paneKey)).size===1,
   409,'place','当前无法核实原会话的位置，可能已清空、替换或不在运行。仅保留草稿。');
  return {id:p.sessionId,epoch:p.epoch,pending:false,place:places[0].paneKey,fence:p.fence};
 }
 async create(b,nonce){
  check(this.#caps.has('bots.mobile.v1')&&uid(nonce),409,'native','当前 Orca 版本不支持创建独立聊天。');
  return this.#call('bots.session.start',{botId:b.id,newChatId:nonce});
 }
 async send(c,text,requestId,replay,expected){
  const r=await this.#call('agent.send',{id:'orca_session_id:'+c.id,text},{orchestrationRequestId:requestId,orchestrationReplayOnly:!!replay});
  if(r.status==='refused')throw new Failure(409,'rejected','Orca 明确拒收了消息，可以修改后再发。');
  check(r.status==='accepted'&&r.receipt?.orcaSessionId===c.id&&r.receipt.requestId===requestId,409,'uncertain','未取得匹配的收件回执。请核对原会话，勿重复发送。');
  if(expected)check(['admitted_queued','admitted_submitted'].includes(r.receipt.delivery)&&
   r.receipt.chat?.sessionId===c.id&&r.receipt.chat.epoch===expected.epoch,409,'uncertain','未能核实原会话收件信息，请先检查聊天。');
  return r.receipt.delivery==='admitted_queued'?'queued':'accepted';
 }
 async wait(id){return this.#call('agent.wait',{requestId:id,timeoutMs:1000},{timeoutMs:4500})}
}
module.exports={LocalOrca,VERSION};
