
'use strict';
const {check,Failure,uid,clean}=require('./base.cjs');
const CLIENT='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js';
const FAMILY=[__OWA_ASSISTANTS__];
const compat=require('./compat.cjs'),VERSION=compat.TESTED;
// 使用桌面安装包自带的 CLI 客户端。启动器清空远程环境和代理，进程参数里没有正文。
// 只允许这里的固定方法，浏览器无法传 RPC 方法名、原始参数或调用者身份。
const validId=x=>typeof x==='string'&&/^[\w.:/@+#[\],~-]{1,240}$/.test(x)&&!/(?:^\/|:\/\/|(?:^|\/)\.\.(?:\/|$))/.test(x)&&!/^([a-z]+-)?sk-/i.test(x);
function visibleModels(rows){
 const models=[],seen=new Set();
 for(const m of Array.isArray(rows)?rows:[]){
  if(!validId(m?.id)||seen.has(m.id)||m.unavailable||m.disabled||m.selectable===false)continue;
  const efforts=[];
  for(const source of [m.efforts,m.chatEfforts])for(const e of Array.isArray(source)?source:[]){
   if(validId(e?.value)&&!efforts.some(x=>x.value===e.value)&&!e.unavailable&&!e.disabled)
    efforts.push({value:e.value,label:clean(e.label,50)||e.value});
  }
  const initial=[m.defaultEffort,m.declaredDefaultEffort].find(x=>efforts.some(e=>e.value===x))||'';
  seen.add(m.id);
  models.push({id:m.id,label:clean(m.label,96)||m.id,efforts,defaultEffort:initial,isDefault:m.isDefault===true});
 }
 return models;
}
const METHODS=new Set(['accounts.list','bots.roster','bots.agentChoices','bots.list','session.tabs.list','agentSession.modelCatalog','bots.chats','bots.items.list','bots.items.show','bots.session.start','agent.read','agent.show','agentSession.history','agent.send','agent.wait','agentSession.options','agentSession.setOption','agentSession.conversationCommand']);
const offline=()=>new Failure(503,'offline','本机 Orca 暂不可用。请检查桌面是否已打开。');
// Keep native identifiers server-side. A tool call is still part of a running turn.
function route(p){
 const last=p.latestTurn,turn=last?.turn;
 return {id:p.sessionId,epoch:p.epoch,fence:p.fence,working:p.working,
  turnItem:last?.itemId||'',turnId:turn?.turnId||'',phase:turn?.state||'',lead:turn?.userItemId||''};
}
class LocalOrca{
 #client;#pin;#caps;#trial;#trialRun;
 constructor(){
  const {RuntimeClient}=require(CLIENT);
  this.#client=new RuntimeClient(undefined,10000,null,null);
 }
 async status(){
  let d;try{d=(await this.#client.getCliStatus()).result}catch{throw offline()}
  const r=d?.runtime;
  if(d?.target?.kind!=='local'||!d.app?.running||d.app.desktopWindowStatus!=='available'||!r?.reachable||!r.runtimeId||r.state!=='ready')throw offline();
  const kind=compat.kind(r.appVersion);
  if(kind==='other')throw Object.assign(new Failure(503,'version',compat.pendingText(r.appVersion)),{why:'version'});
  const pin=r.runtimeId+'@'+d.app.pid;
  check(!this.#pin||this.#pin===pin,409,'runtime','Orca 已重新启动，请停止并重开本机聊天。');
  this.#pin=pin;this.runtime=r.runtimeId;this.#caps=new Set(r.capabilities);
  if(kind==='tested')return;
  // 每个桌面进程只自检一次。结论固定下来，只有连接中断才允许重试。
  this.#trialRun??=compat.inspect(r.appVersion,(m,a)=>this.#call(m,a),FAMILY);
  const run=this.#trialRun;
  try{this.#trial=await run}
  catch(e){if(e.code!=='version'&&this.#trialRun===run)this.#trialRun=undefined;throw e}
 }
 notice(){return compat.notice(this.#trial)}
 issues(){return compat.issues(this.#trial)}
 // 新版本里定义对不上的写入方法保持停用。此时请求还没有离开网页助手。
 #allow(method,code){
  check(!this.#trial||this.#trial.writes.has(method),409,code,
   'Orca 已更新到 '+this.#trial?.version+'，这项操作待适配，没有执行。请在 Orca 里操作。');
 }
 async #call(method,args,options={}){
  check(METHODS.has(method)&&this.runtime);
  try{
   const r=await this.#client.call(method,args,{...options,preflightRuntimeId:this.runtime});
   check(r.ok&&r._meta?.runtimeId===this.runtime,409,'runtime','本机 Orca 已改变，请重新打开。');
   return r.result;
  }catch(e){
   if(e instanceof Failure)throw e;
   // Only a definite refusal before execution can be called a failed create.
   if(method==='bots.session.start'&&['invalid_argument','method_not_found','permission_denied','not_owner','forbidden','agent_not_offered'].includes(e.code))
    throw new Failure(409,'createRefused','Orca 拒绝了这次创建，未发送。请检查供应商及权限。');
   if(['invalid_argument','method_not_found','not_owner','unsupported','permission_denied','forbidden','question_closed','item_changed','item_closed','not_found','agent_no_transcript','agent_unavailable','agent_unknown','agent_send_unkeyed','structured_agent_session_unsupported'].includes(e.code))
    throw new Failure(409,'native','当前 Orca 接口未返回这项操作的有效结果。');
   throw offline();
  }
 }
 // Fixed local, cached snapshot. Never request a provider refresh or pass through
 // the account lists, native errors, identities, or any inactive-account data.
 async weeklyUsage(){
  const {rateLimits}=await this.#call('accounts.list',{refreshUsage:false,refreshStaleUsage:false},{timeoutMs:2500});
  const now=Date.now();
  function read(provider){
   const r=rateLimits?.[provider],w=r?.weekly;
   if(r?.provider!==provider||r.status!=='ok'||r.error||r.usageMetadata?.signedOutAt!=null||
      w?.windowMinutes!==10080||!Number.isFinite(w.usedPercent)||w.usedPercent<0||w.usedPercent>100||
      !Number.isSafeInteger(r.updatedAt)||r.updatedAt<=0||r.updatedAt>now)return null;
   const end=r.updatedAt+10080*60000;
   if(w.resetsAt!=null&&!Number.isSafeInteger(w.resetsAt))return null;
   const expiresAt=Math.min(end,w.resetsAt??end);
   if(expiresAt<=now)return null;
   return {used:Math.round(w.usedPercent),updatedAt:r.updatedAt,expiresAt};
  }
  return {claude:read('claude'),codex:read('codex')};
 }
 async bots(){
  await this.status();
  const r=await this.#call('bots.roster',{allComputers:false,withoutChats:true});
  return r.bots.filter(b=>uid(b.id)&&FAMILY.includes(b.name)&&!b.server&&!b.on&&!b.hostEnvironmentId&&!b.remote&&r.bots.filter(y=>y.id===b.id||y.name===b.name).length===1)
   .map(b=>({id:b.id,name:b.name,icon:['chief','robot','code','game','design','copy'][FAMILY.indexOf(b.name)],paused:b.paused===true,agent:b.agent}))
   .sort((a,b)=>FAMILY.indexOf(a.name)-FAMILY.indexOf(b.name));
 }
 async chats(b){
  const r=await this.#call('bots.chats',{botId:b.id,excludeWorkers:true,all:true});
  check(r.bot===b.name&&(!r.botId||r.botId===b.id)&&Array.isArray(r.chats));
  const ids=new Set();
  for(const x of r.chats){check(!ids.has(x.id));ids.add(x.id)}
  return r.chats.filter(x=>uid(x.id)&&(!x.homeOf||x.homeOf==='owner')&&!x.worker&&!x.roomId).map(c=>({
   id:c.id,home:!!c.home,closed:!!c.closed,title:c.title,
   unsafe:!!(c.remote||c.hostEnvironmentId||c.server||c.person||c.people?.length||c.team||c.shared||c.automation||c.thread||c.botId&&c.botId!==b.id),at:c.lastActivityAt||0,state:c.lastTurn?.state
  }));
 }
 async items(b){
  const get=async params=>{
   const r=await this.#call('bots.items.list',{botId:b.id,limit:100,...params});
   check(r.botId===b.id&&r.botName===b.name&&Array.isArray(r.items));return r;
  };
  // 未结束的四种状态全部翻完，已结束只取最近一页，总数取 Orca 自己的计数。
  const statuses=['working','needs_you','waiting','planned'];
  const [recent,first]=await Promise.all([get({all:true}),get({statuses})]);
  const rows=new Map(),cursors=new Set();
  // 归属本助手即列入。能否显示标题、正文和答复由会话层另行判定，这里不悄悄丢弃。
  const accept=i=>i?.owner?.botId===b.id&&typeof i.uid==='string'&&i.uid;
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
  const result=[...rows.values()];
  const count=k=>Number.isSafeInteger(recent.counts?.[k])&&recent.counts[k]>=0?recent.counts[k]:0;
  Object.defineProperty(result,'recentComplete',{value:recent.nextCursor==null});
  Object.defineProperty(result,'closedCount',{value:recent.counts?count('done')+count('canceled'):null});
  return result;
 }
 async detail(i){
  const first=await this.#call('bots.items.show',{item:i.uid});
  const same=x=>x?.uid===i.uid&&x.owner?.botId===i.owner.botId&&x.chat?.id===i.chat.id&&x.number===i.number&&!x.people?.length;
  check(same(first.item)&&Array.isArray(first.events));
  const cursors=new Set(),number=id=>/^e[1-9]\d*$/.test(id)?Number(id.slice(1)):0;
  const ask=number(first.item.question?.eventId);
  while(first.nextCursor&&cursors.size<24){
   // 历史过长时跳到当前提问之前继续读，保证当前这组题和其后的答复始终完整。
   const skip=cursors.size>=12&&ask-1>number(first.nextCursor);
   const after=skip?'e'+(ask-1):first.nextCursor;
   if(skip)first.gap=true;
   check(typeof after==='string'&&after.length<=2048&&!cursors.has(after));cursors.add(after);
   const more=await this.#call('bots.items.show',{item:i.uid,after});
   check(same(more.item)&&Array.isArray(more.events));
   check(more.item.version===first.item.version&&more.item.lastEventId===first.item.lastEventId,409,'stale','事项正在更新，请刷新。');
   first.events=first.events.concat(more.events);first.nextCursor=more.nextCursor;
  }
  return first;
 }
 // back 为向前多读的批数。每批仍由 Orca 按同一会话和历史代次返回。
 async read(c,back=0){
  try{
   const r=await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:200});
   if(r.ok){
    const p=r.page;
    check(p?.sessionId===c.id&&typeof p.epoch==='string'&&Array.isArray(p.items));
    let items=p.items,older=!!p.hasOlder,cursor=p.window?.nextCursor;
    const submissions=new Map();
    // Prefer the tail snapshot when older history pages overlap.
    const include=page=>{for(const s of page.submissions||[])if(!submissions.has(s.clientMessageId))submissions.set(s.clientMessageId,s)};
    include(p);
    for(let n=0;n<back&&older&&cursor;n++){
     const more=await this.#call('agentSession.history',{sessionId:c.id,direction:'before',cursor,limit:200}),q=more?.page;
     check(more?.ok&&q?.sessionId===c.id&&q.epoch===p.epoch&&Array.isArray(q.items),409,'native','较早的记录未能完整读取，请重试。');
     include(q);
     const have=new Set(items.map(i=>i.itemId));
     items=q.items.filter(i=>!have.has(i.itemId)).concat(items);older=!!q.hasOlder&&q.items.length>0;cursor=q.window?.nextCursor;
    }
    return {orcaSessionId:c.id,epoch:p.epoch,items,route:route(p),submissions:[...submissions.values()],queued:p.queuedMessages,pending:!!p.actionablePromptIds?.length,state:p.working?'working':'done',limited:older};
   }
  }catch(e){if(e.code!=='native')throw e}
  const r=await this.#call('agent.read',{id:'orca_session_id:'+c.id,limit:100});
  check(r.orcaSessionId===c.id);return r;
 }
 // agent.send accepts a text block. File paths are generated on this host.
 async fileTarget(c){
  const r=await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:1});
  const p=r?.page;
  check(r?.ok&&p?.sessionId===c.id&&typeof p.epoch==='string'&&p.epoch&&Array.isArray(p.actionablePromptIds),
   409,'native','无法核实附件接收会话，未发送。请重新打开对话后重试。');
  check(!p.actionablePromptIds.length,409,'pending','此对话有待处理的原生请求，请先在 Orca 中核对。');
  const empty=Number.isSafeInteger(p.fence)&&p.working===false&&!p.latestTurn&&p.hasOlder===false&&Array.isArray(p.items)&&p.items.length===0;
  return {...route(p),empty};
 }
 async deliveryTarget(c){
  // Capability is advisory. Always re-read the actual turn *after* this lookup.
  const options=await this.#call('agentSession.options',{sessionId:c.id});
  const target=await this.fileTarget(c);
  return {...target,inject:options?.steering==='inject'};
 }
 // A released queue card may have a different submission id. Bind only the
 // original operation, generation and identical payload, never the bubble text.
 linkDelivery(rec,r){
  const id=rec.operation,t=rec.target;
  if(!id||!t||r.route?.epoch!==t.epoch||r.route.id!==t.id||r.orcaSessionId!==t.id)return;
  // A runtime takeover changes its fence (not necessarily the conversation).
  // Only the read path may follow it. Writes still require the live fence.
  const moved=r.route.fence!==t.fence;
  const {agentJournalSubmissionKey}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/agent-session/journal/agent-session-journal-item-key.js');
  if(!r.deliveryIndex){
   const direct=new Map(),released=new Map(),turns=new Map(),answers=new Set(),owners=new Map();
   const unique=(map,key,value)=>{if(key)map.set(key,map.has(key)?null:value)};
   for(const i of r.items){
    const m=i.body;
    if(i.shortened||m?.shortened||!i.itemId)continue;
    if(m?.kind==='turn')unique(turns,m.userItemId,i);
    if(m?.kind==='message'&&m.role==='assistant'&&m.state==='completed'&&i.turnScope?.kind==='turn'&&
       i.turnScope.turnItemId&&Array.isArray(m.blocks)&&m.blocks.some(b=>b.type==='text'&&typeof b.text==='string'&&b.text.trim()))
     answers.add(i.turnScope.turnItemId);
   }
   for(const s of r.submissions||[]){
    unique(direct,s.clientMessageId,s);
    unique(owners,s.providerItemId,s.clientMessageId);
    if(s.queuedMessageId&&s.queuedMessageId!==s.clientMessageId){
     const key=s.queuedMessageId;
     released.set(key,released.has(key)?null:s);
    }
   }
   r.deliveryIndex={direct,released,turns,answers,owners,queued:new Set((r.queued||[]).map(q=>q.messageId)),items:new Set(r.items.map(i=>i.itemId))};
  }
  const {direct,released,turns,answers,owners,queued,items}=r.deliveryIndex;
  const sub=released.has(id)?released.get(id):direct.get(id);
  const conflict=()=>{
   delete rec.link;delete rec.steered;delete rec.replied;rec.conflict=true;rec.status='unproven';
  };
  if(sub===null)return conflict();
  if(!sub){
   if(rec.conflict)return;
   if(queued.has(id))rec.stage='queued';
   // Older pages can include the exact client message but omit submission
   // metadata. Merge by its native key without claiming a successful steer.
   const key=agentJournalSubmissionKey(id);
   if(!moved&&!rec.link&&items.has(key))rec.link=key;
   return rec.link;
  }
  if(!Number.isSafeInteger(sub.fence)||![t.fence,r.route.fence].includes(sub.fence)||
     !rec.fingerprint||sub.payloadFingerprint!==rec.fingerprint||
     typeof sub.clientMessageId!=='string'||!sub.clientMessageId){
   return conflict();
  }
  const link=agentJournalSubmissionKey(sub.clientMessageId);
  if(sub.dispatchState==='accepted'){
   rec.stage='submitted';delete rec.conflict;
   // A direct canonical item id (Codex) and a unique provider item id
   // (Claude) are both native links. Never infer this from text or position.
   const provider=sub.providerItemId;
   const owner=provider&&owners.get(provider)===sub.clientMessageId?turns.get(provider):undefined;
   const directTurn=turns.get(link);
   const own=directTurn===null||owner===null||directTurn&&owner&&directTurn!==owner?null:directTurn||owner;
   if(rec.admission&&['fenced','unproven','unknown'].includes(rec.status))rec.status='accepted';
   if(own?.body.state==='completed'&&answers.has(own.itemId)&&items.has(link)&&
      !['failure','cancellation'].includes(own.body.outcome)&&rec.status!=='failed'){
    rec.replied=true;rec.status='success';rec.payload=null;
   }
   if(rec.now&&r.route?.lead===link&&r.route.turnItem!==t.turnItem)rec.otherTurn=true;
   const answer=sub.answeredInTurn;
   if(answer?.turnItemId&&rec.now){
    rec.otherTurn=answer.turnItemId!==t.turnItem;
    rec.steered=answer.via==='steer'&&!rec.otherTurn;
   }
  }
  if(moved&&sub.dispatchState!=='accepted')return rec.link;
  rec.link=link;
  return link;
 }
 async channel(c,ask){
  // 同一次对话的会话标识、历史代次和原生提示。只使用元数据，不透传消息。
  const response=await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:200});
  const p=response?.page;
  check(response?.ok&&p?.sessionId===c.id&&typeof p.epoch==='string'&&p.epoch&&Array.isArray(p.actionablePromptIds),409,'native','无法核实目标会话或原生请求。');
  if(p.actionablePromptIds.length)return {id:p.sessionId,epoch:p.epoch,pending:true};
  // /clear 后 Orca 的公开 ID 可以沿用。1.4.325 的 agent show 会给出当前
  // 结构化对话的位置。必须能把该位置与题目的会话逐一核对，只保留匹配证据。
  const show=await this.#call('agent.show',{id:'orca_session_id:'+c.id});
  const prefix='structured-agent-session-'+c.id+':',places=show?.places;
  // places 为空只表示会话此刻没在窗口里打开，不等于被清空。Orca 收到消息会自行唤醒它。
  // 打开着的必须与题目的会话逐一相符；没打开的必须在自己的历史里找到这道题的原生记录。
  check(show?.kind==='chat'&&show.orcaSessionId===c.id&&Array.isArray(places)&&(!places.length||
   places.every(x=>x.kind==='chat'&&x.orcaSessionId===c.id&&!x.terminalHandle&&typeof x.paneKey==='string'&&
    x.paneKey.startsWith(prefix)&&uid(x.paneKey.slice(prefix.length)))&&new Set(places.map(x=>x.paneKey)).size===1),
   409,'place','提问的对话已换到别处，无法确认答复会送到原处。');
  const note=await this.#asked(c,p,ask);
  check(note!=='cleared',409,'cleared','提问的对话在这道题之后被清空过。');
  check(places.length||note,409,'asked','提问的对话没有打开，历史里也找不到这道题。');
  return {id:p.sessionId,epoch:p.epoch,pending:false,place:places[0]?.paneKey||'closed:'+note,fence:p.fence};
 }
 // 助手提问时，Orca 会在提问会话的历史里写一条 bot-item-note，带事项号和提问编号。
 // 从最新处往前找到它，途中若有晚于提问的 /clear 记录，说明助手已看不到原题。
 async #asked(c,page,ask){
  if(!ask?.uid||!ask.eventId||!Number.isSafeInteger(ask.at))return '';
  let p=page;const cursors=new Set();
  for(let n=0;;n++){
   let note='',oldest=Infinity;
   for(const i of Array.isArray(p.items)?p.items:[]){
    const b=i?.body;if(Number.isSafeInteger(i?.observedAt))oldest=Math.min(oldest,i.observedAt);
    if(b?.kind==='status'&&b.contextClear&&!(b.contextClear.clearedAt<=ask.at))return 'cleared';
    if(b?.kind==='bot-item-note'&&b.by==='bot'&&Array.isArray(b.entries)&&b.entries.some(e=>e?.uid===ask.uid&&e.question?.id===ask.eventId))note=String(b.noteId||i.itemId);
   }
   const cursor=p.window?.nextCursor;
   if(note||n>=14||!p.hasOlder||!cursor||cursors.has(cursor)||oldest<ask.at-60000)return note;
   cursors.add(cursor);
   const more=await this.#call('agentSession.history',{sessionId:c.id,direction:'before',cursor,limit:200});
   check(more?.ok&&more.page?.sessionId===c.id&&more.page.epoch===page.epoch,409,'native','读取提问记录时对话有变化。');
   p=more.page;
  }
 }
 // New Bot chats choose a provider before a session exists. Never project an
 // existing conversation's catalog across providers, even for identical IDs.
 async profile(b){
  const list=await this.#call('bots.list',{});
  const matches=list?.bots?.filter(x=>x.id===b.id&&x.name===b.name&&!x.paused&&!x.remote&&!x.server&&!x.hostEnvironmentId);
  const row=matches?.[0];
  check(matches?.length===1&&row.agent===b.agent&&uid(row.folderWorkspaceId)&&list.botsEnabled!==false,
   409,'provider','无法核对当前助手的默认配置或所属工作区。请刷新后重选。');
  return {defaultAgent:row.agent,workspace:'folder:'+row.folderWorkspaceId,model:row.launch?.model||'',effort:row.launch?.options?.effort||''};
 }
 async newOptions(b,requested,refresh=false){
  const {defaultAgent,workspace,model:assigned,effort:level}=await this.profile(b);
  const raw=await this.#call('bots.agentChoices',{},{timeoutMs:14000});
  const names=new Map(Object.entries({codex:'Codex',claude:'Claude',gemini:'Gemini',opencode:'OpenCode',copilot:'Copilot',grok:'Grok',cursor:'Cursor',codebuddy:'CodeBuddy',antigravity:'Antigravity'}));
  const reasons=new Map(Object.entries({'too-old':'需要更新','not-installed':'未安装','off':'已关闭','check-failed':'检测失败',windows:'当前系统不支持','not-on-host':'当前主机不可用'}));
  const offers=Array.isArray(raw?.newChatAgents)?raw.newChatAgents:[];
  const providers=offers.filter(x=>typeof x?.agent==='string'&&/^[\w-]{1,80}$/.test(x.agent)&&offers.filter(y=>y?.agent===x.agent).length===1)
   .map(({agent:id,unavailable})=>({id,label:names.get(id)||id,reason:unavailable?reasons.get(unavailable)||'暂不可用':''}));
  const agent=requested||defaultAgent,selected=providers.find(p=>p.id===agent);
  const base={agent,defaultAgent,providers,models:[],model:'',effort:'',commands:[],context:null};
  if(!selected||selected.reason)return {...base,notice:!providers.some(x=>!x.reason)?'Orca 没有提供可用的供应商，请在电脑上检查安装、登录和授权。':'此供应商暂不可用，请另选供应商。'};
  // No speculative parallel probes. Only query the requested provider. Use
  // the built-in saved catalog first; an explicit refresh can request listing.
  const read=full=>this.#call('agentSession.modelCatalog',{agent,worktree:'id:'+workspace,...(full?{waitForListing:true}:{savedOnly:true})},{timeoutMs:18000});
  let cat;
  try{
   cat=await read(refresh);
  }catch(e){
   if(!(e instanceof Failure)||!['native','offline'].includes(e.code))throw e;
   return {...base,notice:'无法读取该供应商的模型。请重试或在电脑端检查登录。'};
  }
  if(cat?.unavailable||cat?.origin==='unknown'||cat?.waitExpired||cat?.listingInProgress||!Array.isArray(cat?.models))
   return {...base,notice:'当前模型目录不可用或仍在加载，请稍后刷新或改选供应商。'};
  const models=visibleModels(cat.models);
  const defaultRow=agent===defaultAgent&&assigned?models.find(m=>m.id===assigned):models.find(m=>m.isDefault);
  const effort=defaultRow?.efforts.some(x=>x.value===level)&&agent===defaultAgent?level:defaultRow?.defaultEffort||'';
  return {...base,models,model:defaultRow?.id||'',effort,
   notice:!models.length?'此供应商没有可用的聊天模型，请换一个或刷新。':!defaultRow?'默认模型不在当前目录，请明确选择模型。':''};
 }
 async verifyNew(b,c,choice,final=false){
  if(final){
   const offers=(await this.#call('bots.agentChoices',{},{timeoutMs:14000}))?.newChatAgents;
   check(Array.isArray(offers)&&offers.filter(x=>x?.agent===choice.agent).length===1&&offers.some(x=>x?.agent===choice.agent&&!x.unavailable),
    409,'provider','首条发送前供应商已不可用，请检查 Orca 授权。草稿已保留。');
  }
  const {workspace}=await this.profile(b);
  const tree=await this.#call('session.tabs.list',{worktree:'id:'+workspace});
  const tabs=tree?.tabs?.filter(x=>x.type==='agent-session'&&x.sessionId===c.id);
  check(tree?.worktree===workspace&&tabs?.length===1&&tabs[0].agent===choice.agent&&!tabs[0].stagedTargetSelection,
   409,'provider','Orca 返回的助手工作区、会话或供应商与所选项不符，未发送。请在电脑上核对新对话。');
  const actual=await this.tuning(c);
  check(actual.neverStarted===true,409,'occupied','无法确认对话尚未开始。请核对历史记录，未发送首条消息。');
  return actual;
 }
 async create(b,nonce,agent){
  this.#allow('bots.session.start','createRefused');
  check(this.#caps.has('bots.mobile.v1')&&uid(nonce),409,'createRefused','当前 Orca 版本不支持创建独立聊天。');
  return this.#call('bots.session.start',{botId:b.id,newChatId:nonce,...(agent?{agent}:{})});
 }
 // Explicit receipt lookup uses the installed 1.4.325 replay-only contract.
 // No ordinary send fallback. A missing receipt stays unresolved.
 async lookupReceipt(c,op){
  check(op.req&&op.payload&&op.target?.id===c.id&&!op.operation,409,'receipt','缺少原始收件标识。');
  return this.send(c,op.payload,op.req,true,op.target,op);
 }
 async send(c,text,requestId,replay,expected,op){
  // 查询旧回执时不能说成“已拒收”，原消息可能早已送达。
  this.#allow('agent.send',replay?'native':'rejected');
  const r=await this.#call('agent.send',{id:'orca_session_id:'+c.id,text,...(op?.now?{now:true}:{})},{orchestrationRequestId:requestId,orchestrationReplayOnly:!!replay});
  if(r.status==='refused'){
   const reasons={agent_session_deleted:'原会话已删除',agent_unavailable:'助手当前不可用',
    agent_session_conflict:'会话状态冲突',agent_session_host_unavailable:'宿主暂时不可用',
    agent_session_not_attached:'会话尚未连接',agent_session_dispatch_rejected:'原生调度拒绝了本次请求',
    agent_session_workspace_removed:'工作区已移除',agent_session_identity_required:'需要在 Orca 中验证身份'};
   const why=Object.hasOwn(reasons,r.code)?reasons[r.code]:'原生接口未接收这条消息';
   throw new Failure(409,'rejected','Orca 拒收，'+why+'。请核对后再试。');
  }
  check(r.status==='accepted'&&r.receipt?.orcaSessionId===c.id&&r.receipt.requestId===requestId,409,'uncertain','未取得匹配的收件回执。请核对原会话，勿重复发送。');
  if(expected)check(['admitted_queued','admitted_submitted'].includes(r.receipt.delivery)&&
   r.receipt.chat?.sessionId===c.id&&r.receipt.chat.epoch===expected.epoch&&
   (expected.fence==null||r.receipt.chat.fence===expected.fence),409,'uncertain','未能核实原会话收件信息，请先检查聊天。');
  if(op&&expected){
   check(!op.operation||op.operation===r.receipt.chat.operationId&&op.fingerprint===r.receipt.chat.fingerprint,
    409,'uncertain','原收件编号对应的操作有变化，请核对原对话，勿重复发送。');
   if(typeof r.receipt.chat.operationId==='string'&&typeof r.receipt.chat.fingerprint==='string'){
    op.operation=r.receipt.chat.operationId;op.fingerprint=r.receipt.chat.fingerprint;
   }
  }
  return r.receipt.delivery==='admitted_queued'?'queued':'accepted';
 }
 // 模型、推理强度、上下文占用均取自 Orca 会话接口。只透传可显示的字段。
 async tuning(c){
  const r=await this.#call('agentSession.options',{sessionId:c.id}),now=r?.current||{},id=validId;
  const models=visibleModels(r?.models);
  const u=r?.contextUsage?.current,k=u?.used,n=x=>Number.isFinite(x)&&x>=0?x:0;let context=null;
  if(k?.kind==='report'&&Number.isFinite(k.percentage))context={used:n(k.usedTokens),window:n(k.windowTokens),percent:n(k.percentage)};
  else if(k?.kind==='estimate'){const used=n(k.usage?.inputTokens)+n(k.usage?.cacheCreationInputTokens)+n(k.usage?.cacheReadInputTokens),window=n(u.window?.tokens);if(window&&k.usage)context={used,window,percent:used/window*100,estimate:true}}
  else if(k?.kind==='percentage'&&Number.isFinite(k.percentage))context={used:null,window:n(u.window?.tokens),percent:n(k.percentage)};
  return {models,neverStarted:r?.sessionNeverStarted,model:id(now.model)?now.model:'',effort:id(now.effort)?now.effort:'',context,commands:(r?.conversationCommands||[]).filter(x=>['clear','compact'].includes(x))};
 }
 // 与 Orca 桌面同一操作信封：每次点击一个操作号，并绑定会话代次。
 async #operate(c,method,fields,options,live){
  this.#allow(method,'native');
  const M=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/agent-session/lifecycle/operations/structured-agent-session-mutation.js');
  const h=await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:1}),p=h?.page;
  check(h?.ok&&p?.sessionId===c.id&&Number.isSafeInteger(p.fence),409,'native','无法核实目标会话，请刷新后重试。');
  if(method==='agentSession.conversationCommand')check(!p.working&&!p.actionablePromptIds?.length,409,'native','助手正在处理，请等这一轮结束再试。');
  live?.();
  const r=await this.#call(method,{envelope:{sessionId:c.id,clientOperationId:M.createStructuredAgentSessionOperationId(()=>require('node:crypto').randomUUID()),expectedRuntimeFence:p.fence,payloadFingerprint:M.structuredAgentSessionPayloadFingerprint({method,sessionId:c.id,fields})},...fields},options);
  check(r?.ok===true,409,'native','Orca 没有接受这次操作，请刷新后重试。');return r.value;
 }
 async tune(c,key,value,live){check(['model','effort'].includes(key));return this.#operate(c,'agentSession.setOption',{key,value},undefined,live)}
 async command(c,command,instructions,live,visible){
  check(['clear','compact'].includes(command));
  const done=await this.#operate(c,'agentSession.conversationCommand',{command,...(instructions?{instructions}:{})},{timeoutMs:200000},live);
  // Orca 接受命令后可能仍在后台执行。等会话不再忙碌才算结束，最多约五分钟。
  for(let n=0;n<150;n++){
   await new Promise(r=>setTimeout(r,n?2000:700));
   if(visible&&!visible())return {state:"unknown"};
   const p=(await this.#call('agentSession.history',{sessionId:c.id,direction:'tail',limit:1}))?.page;
   if(p&&!p.working){
    const t=p.latestTurn?.turn;
    return command==='compact'&&t?.outcome==='failure'&&String(t.turnId).startsWith('compact:')?{state:'completed',error:'failed'}:done;
   }
  }
  return {state:'unknown'};
 }
 async wait(id){return this.#call('agent.wait',{requestId:id,timeoutMs:1000},{timeoutMs:4500})}
}
module.exports={LocalOrca,FAMILY,VERSION};
