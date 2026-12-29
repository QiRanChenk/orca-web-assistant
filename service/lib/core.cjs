'use strict';
const {randomUUID,createHmac}=require('node:crypto');
const {token,digest,check,expectInput,Failure,clean,uid}=require('./base.cjs');
const {exposure,quote,safeTitle}=require('./messages.cjs');
const replies=require('./replies.cjs');
const {publicFile}=require('./files.cjs');
const {publicHref}=require('../web/safe-url.js');
const stale=()=>new Failure(409,'stale','原事项或问题已更新，请重新打开核对。');
const active=(i)=>i.status==='needs_you'&&(!i.snoozedUntil||i.snoozedUntil<=Date.now());
const states={needs_you:'需要你',waiting:'等待中',working:'进行中',planned:'已计划',done:'已完成',canceled:'已取消'};
const dateOf=n=>Number.isSafeInteger(n)?n:0;
function statusInfo(i){
 const snooze=i.status==='needs_you'&&!active(i);
 return {kind:!i.question?'查看事项':i.question.decisions?.length>1?i.question.decisions.length+' 题':i.question?.decisions?.some(q=>q.multi)?'多选':i.question?.decisions?.some(q=>q.replies?.length)?'单选':'文字回复',
  state:snooze?'已稍后提醒':Object.hasOwn(states,i.status)?states[i.status]:'状态未提供',
  working:i.status==='working'&&!i.closedAt,waiting:i.status==='waiting',done:['done','canceled'].includes(i.status),snooze:snooze?dateOf(i.snoozedUntil):0};
}
const labels={queued:'已排队，等待当前轮结束',accepted:'Orca 已接收，等待回复',timed_out:'仍在排队或处理中',checking:'正在核对收件状态',unknown:'收件状态未知，请核对原会话，勿重复发送',refused:'Orca 拒收，可修改后重发',shared:'消息已并入其他轮次，请查看会话',fenced:'会话已变化，请刷新核对',unproven:'暂未核实处理结果，请刷新该对话',failed:'本轮未成功完成，重试会发起新一轮',success:'本轮已结束'};
function sanitizeQ(item){
 const q=item.question;
 if(!q)return null;
 const questions=(Array.isArray(q.decisions)?q.decisions:[]).slice(0,5).map(x=>({
  title:clean(x.question,500),multi:x.multi===true,options:(x.replies||[]).slice(0,8).map(r=>({label:clean(r.label,150),detail:clean(r.detail,500),recommended:r.recommended===true}))
 }));
 const bound=(!q.asked||q.asked.actor?.kind==='bot'&&q.asked.actor.botId===item.owner.botId&&q.asked.actor.chatId===item.chat.id);
 const exact=questions.length===(q.decisions?.length||0)&&questions.every((x,j)=>{
  const raw=q.decisions[j];return x.title===raw.question&&x.options.length===raw.replies?.length&&x.options.every((o,k)=>o.label===raw.replies[k].label&&o.detail===(raw.replies[k].detail||'')&&!/[\r\n]/.test(o.label))
 });
 return {text:clean(q.text,32000),questions,eligible:!!(q.eventId&&bound&&exact&&!q.partiallyAnswered&&(!item.waitingAsk||item.waitingAsk===q.eventId)&&clean(q.text,32000)===q.text)};
}
function formatAnswer(q,body){
 expectInput(Array.isArray(body.answers)&&body.answers.length===q.questions.length);
 const note=body.note;
 expectInput(typeof note==='string'&&note.length<=2000);
 const lines=q.questions.map((d,j)=>{
  const a=body.answers[j];expectInput(Array.isArray(a?.picks)&&a.picks.length===(new Set(a.picks)).size&&a.picks.every(i=>Number.isInteger(i)&&i>=0&&i<d.options.length));
  expectInput(d.multi||a.picks.length<=1,'单选题只能选择一项。');
  expectInput(typeof a.text==='string'&&a.text.length<=1500);
  const words=a.picks.slice().sort((a,b)=>a-b).map(k=>d.options[k].label);
  if(a.text.trim())words.push(a.text.trim().replace(/[\r\n]+/g,' '));
  expectInput(words.length>0,'请逐项选择或填写答复。');
  return (q.questions.length===1?'':d.title.split('\n')[0]+' → ')+words.join(', ');
 });
 if(note.trim())lines.push((lines.length?'补充意见　':'')+note.trim());
 const text=lines.join('\n');
 expectInput(text.length>0&&text.length<=7800,'请填写答复，合计不超过 7800 字。');
 return text;
}
function matchesItem(i,b,c,orig){
 const a=i?.question?.asked?.actor;
 if(a&&(a.botId&&a.botId!==b.id||a.chatId&&a.chatId!==c.id))return false;
 return i&&Number.isSafeInteger(i.number)&&Number.isSafeInteger(i.version)&&i.owner?.botId===b.id&&i.chat?.id===c.id&&i.uid===orig.uid&&i.number===orig.number&&!i.people?.length&&(!i.madeBy?.botId||i.madeBy.botId===b.id);
}
class Session{
 constructor({bridge,files,proof,until,ledger,preferences}){
  this.bridge=bridge;this.files=files;this.proof=proof;this.until=until;this.ledger=ledger;
  this.preferences=preferences;this.saved=false;this.restored=false;this.notice='';
  this.salt=token();this.allow=new Map();this.ops=new Map();
  this.queue=Promise.resolve();this.index=new Map();this.epoch=0;this.ended=false;
 }
 valid(){return !this.ended&&Date.now()<this.until}
 assert(){check(this.valid(),401,'expired','登录已过期，请重新验证本人。')}
 close(){this.ended=true;this.allow.clear();this.ops.clear();this.index.clear()}
 key(...args){return createHmac('sha256',this.salt).update(JSON.stringify(args)).digest('base64url').slice(0,28)}
 botKey(b){return this.key('bot',b.id,b.name)}
 chatKey(b,c){return this.key('chat',b.id,c.id)}
 itemKey(b,c,i){return this.key('item',b.id,c.id,i.uid)}
 stamp(i){return this.key('version',i.uid,i.owner.botId,i.chat.id,i.status,i.version,i.lastEventId,i.question,i.wait,i.snoozedUntil,i.links)}
 async catalog(){
  this.assert();const rows=await this.bridge.bots();this.assert();
  return rows.map(b=>({key:this.botKey(b),name:b.name,icon:b.icon,allowed:this.allow.get(b.id)===b.name}));
 }
 async restore(){
  if(this.restored||!this.preferences)return;
  const roster=await this.bridge.bots();this.assert();
  const data=this.preferences.load(roster);
  this.restored=true;this.saved=data.saved;this.notice=data.notice||'';
  this.allow=new Map(data.bots.map(b=>[b.id,b.name]));this.epoch++;
 }
 async permitted(){
  this.assert();
  const all=await this.bridge.bots();this.assert();
  return all.filter(b=>this.allow.get(b.id)===b.name);
 }
 async scope(b,needItems,allowPartial=false){
  const chats=(await this.bridge.chats(b)).filter(c=>!c.unsafe);
  const byId=new Map(chats.map(c=>[c.id,c]));
  let rows=[],itemsFailed=false;
  if(needItems)try{
   rows=(await this.bridge.items(b)).filter(i=>byId.has(i.chat?.id)&&matchesItem(i,b,byId.get(i.chat.id),i));
  }catch(e){
   // 只对列表中的临时错误保留会话树。详情、文件、审批以及身份变化均按原策略拒绝。
   if(!allowPartial||!['offline','limit','native'].includes(e.code))throw e;
   itemsFailed=true;
  }
  this.assert();return {b,chats,rows,byId,itemsFailed};
 }
 async snapshot(){
  const all=await this.permitted();
  const bots=await Promise.all(all.map(async b=>{
   const {chats,rows,byId,itemsFailed}=await this.scope(b,true,true);
   const items=rows.map(i=>{
    const c=byId.get(i.chat.id);
    return {key:this.itemKey(b,c,i),chat:this.chatKey(b,c),number:i.number,title:clean(i.title,200),when:dateOf(i.updatedAt)||dateOf(i.lastActivityAt),
     pending:active(i),...statusInfo(i)};
   }).sort((a,b)=>b.when-a.when);
   return {key:this.botKey(b),name:b.name,icon:b.icon,paused:b.paused,items,itemsFailed,
    chats:chats.map(c=>({key:this.chatKey(b,c),title:safeTitle(c.title)||(c.home?'主对话':'未命名对话'),home:c.home,closed:c.closed,at:dateOf(c.at),working:c.state==='working'})).sort((a,b)=>Number(a.closed)-Number(b.closed)||b.at-a.at)};
  }));
  this.assert();this.index=new Map(bots.flatMap(b=>b.items.map(i=>[i.key,i])));return {bots,epoch:this.epoch,saved:this.saved,notice:this.notice};
 }
 async detail(b,c,i){
  const view=await this.bridge.detail(i);
  check(matchesItem(view?.item,b,c,i));this.assert();
  return view;
 }
 async publicItem(b,c,v){
  const i=v.item,q=active(i)?sanitizeQ(i):null;
  const replyReason=q?replies.eligibility(b,c,v,q):'';
  const delivery=q&&i.question.eventId?this.ledger.lookup(replies.keyOf(b,c,i)):null;
  const history=(Array.isArray(v.events)?v.events:[]).filter(e=>e.actor?.kind==='owner'&&!e.actor.person||
   e.actor?.kind==='bot'&&e.actor.botId===b.id&&e.actor.chatId===c.id);
  const describe=e=>{
   const change=states[e.data?.to];
   const text=e.kind==='commented'?clean(e.data?.text,6000):
    e.kind==='status'&&typeof change==='string'?'状态改为「'+change+'」'+(e.data?.note?'　'+clean(e.data.note,500):''):
    ({made:'创建事项',edited:'更新事项说明',linked:'添加关联记录',snoozed:'稍后提醒',unsnoozed:'恢复提醒',wait_ended:'本次等待结束'})[e.kind]||'';
   return {me:e.actor.kind==='owner',text,when:dateOf(e.at)};
  };
  const logs=history.map(describe).filter(e=>e.text&&e.text!==q?.text);
  const work=(i.links||[]).filter(l=>l.kind==='dispatch'&&!l.host&&!l.hostEnvironmentId);
  const progress=work.length?{total:work.length,done:work.filter(l=>l.state==='completed').length,working:work.filter(l=>l.state==='working'&&l.idle!==true).length,failed:work.filter(l=>l.state==='failed'||l.state==='stopped').length}:null;
  const lastStatus=history.findLast(e=>e.kind==='status')?.data;
  const wait=i.status==='waiting'?i.wait:null;
  const reason=i.status==='waiting'?clean([wait?.text,wait?.note,typeof wait==='string'?wait:'',lastStatus?.to==='waiting'?lastStatus.note:''].find(x=>typeof x==='string'&&x.trim()),1500):'';
  const wake=wait?dateOf(wait.until)||dateOf(wait.resumeAt)||dateOf(wait.wakeAt):0;
  const state=statusInfo(i);
  const refs=this.files.collect(this,b,c,v);
  const links=(i.links||[]).filter(l=>!l.host&&!l.hostEnvironmentId).map(l=>publicHref(l.kind==='url'?l.ref:l.kind==='pr'&&l.pr?.shown?l.pr.url:'')).filter(Boolean).slice(0,40);
  return {key:this.itemKey(b,c,i),stamp:this.stamp(i),number:i.number,title:clean(i.title,200),...state,
   when:dateOf(i.updatedAt)||dateOf(i.lastActivityAt),pending:active(i),q,replyReason,delivery,questionKey:q&&i.question.eventId?this.key('decision',b.id,c.id,i.uid,i.title,i.question):null,
   events:logs.slice(-60),earlier:logs.length>60||!!v.nextCursor,
   description:clean(i.description,16000),note:clean(i.closeNote,6000),doneMeans:clean(i.doneMeans,3000),
   reason,wake:wake>Date.UTC(2000,0,1)&&wake<Date.UTC(3000,0,1)?wake:0,progress,links,
   missing:refs.missing,files:refs.rows.map(publicFile)};
 }

 async track(b,c,rec){
  if(rec&&['queued','checking','accepted','timed_out','unknown'].includes(rec.status)&&!rec.active){
   rec.active=true;
   this.bridge.wait(rec.req).then(r=>{
    if(r?.requestId&&r.requestId!==rec.req||r?.orcaSessionId&&r.orcaSessionId!==c.id){rec.status='unproven';return}
    if(r?.status==='done')rec.status=r.outcome==='success'?'success':'failed';
    else if(['shared','refused','timed_out','fenced','unproven'].includes(r?.status))rec.status=r.status;
    if(rec.status==='success')rec.payload=null;
   }).catch(()=>{}).finally(()=>{rec.active=false});
  }
 }
 async chat(b,c){
  const last=[...this.ops.values()].reverse().find(r=>r.type==='send'&&r.b===b.id&&r.c===c.id);
  await this.track(b,c,last);
  let r;
  try{r=await this.bridge.read(c)}catch(e){
   if(e.code!=='native')throw e;
   r={entries:[],unavailable:true};
  }
  check(!r.orcaSessionId||r.orcaSessionId===c.id);
  const {entries}=exposure(this,b,c,r);
  const busy=r.state==='working'||entries.length===0&&c.state==='working';
  const receipt=last?{status:last.status,label:labels[last.status]||labels.unknown,id:last.id,checkable:!!last.payload&&['unknown','unproven'].includes(last.status),retryable:!!last.payload&&['failed','refused'].includes(last.status)&&!last.retried}:null;
  return {entries,structured:!!r.items,limited:!!r.limited||r.entries?.length>=100,unavailable:!!r.unavailable,busy,requiresMac:(!!r.pending||(r.entries||[]).some(e=>e.pending))&&!c.closed,receipt};
 }
 alloc(id,info){
  expectInput(uid(id));
  if(this.ops.has(id))return false;
  check(this.ops.size<800,429,'limit','本次登录操作较多，请重新登录。');
  this.ops.set(id,{id,...info,req:randomUUID()});
  return true;
 }
 async newChat(b,prior,id){
  if(!this.alloc(id,{type:'new',b:b.id})){
   const op=this.ops.get(id);check(op.b===b.id&&op.type==='new'&&op.key);return {key:op.key};
  }
  const rec=this.ops.get(id),existing=new Set(prior.map(c=>c.id));
  this.assert();
  const r=await this.bridge.create(b,rec.req);
  check(uid(r?.sessionId)&&!existing.has(r.sessionId),409,'native','未核实独立聊天。未向主对话发送，请刷新聊天列表。');
  const now=await this.bridge.chats(b);
  const fresh=now.find(c=>c.id===r.sessionId&&!c.home&&!c.closed);
  check(fresh&&prior.filter(c=>c.home&&!c.closed).every(c=>now.some(n=>n.home&&n.id===c.id&&!n.closed)),409,'native','新聊天尚未核实，请刷新列表。');
  rec.key=this.chatKey(b,fresh);return {key:rec.key};
 }
 async send(b,c,body){
  check(!b.paused&&!c.closed,409,'closed','助手已暂停或会话已关闭，不能发送。');
  const id=body.id;
  if(body.action==='send'){
   expectInput(typeof body.text==='string'&&body.text.length<=18000&&!body.text.includes('\0'));
   const extra=await quote(this,b,c,body.quote);
   const uploads=[...extra.files,...this.files.prepareUploads(body.files)];
   expectInput(uploads.length<=4&&uploads.reduce((a,f)=>a+f.bytes.length,0)<=8388608,'包含引用在内最多 4 件，合计 8 MB。');
   const outgoing=(extra.text+body.text.trim()).trim();
   expectInput(outgoing||uploads.length,'请输入消息或选择附件。');
   const hash=digest(JSON.stringify([body.text,body.quote,uploads.map(x=>[x.name,x.hash])]));
   if(!this.alloc(id,{type:'send',b:b.id,c:c.id,status:'checking',hash})){
    const old=this.ops.get(id);check(old.b===b.id&&old.c===c.id&&old.hash===hash&&old.type==='send');
    return {status:old.status};
   }
   const rec=this.ops.get(id);
   try{this.assert();rec.payload=outgoing+this.files.stage(uploads,b,c,outgoing)}catch(e){rec.status='refused';throw e}
  }
  const rec=this.ops.get(id);
  check(rec&&rec.type==='send'&&rec.b===b.id&&rec.c===c.id&&rec.payload);
  if(body.action==='replay')check(['unknown','unproven'].includes(rec.status));
  this.assert();
  try{
   rec.status=await this.bridge.send(c,rec.payload,rec.req,body.action==='replay');
  }catch(e){
   if(body.action==='send'&&['rejected','native'].includes(e.code)){rec.status='refused';rec.payload=null;throw e}
   rec.status='unknown';
  }
  return {status:rec.status};
 }
 async act(body){
  this.assert();const a=body.action;
  if(a==='catalog'||a==='snapshot')await this.restore();
  if(a==='catalog')return {bots:await this.catalog(),notice:this.notice};
  if(a==='grantBots'){
   expectInput(body.save===true);
   const rows=await this.bridge.bots();this.assert();
   expectInput(Array.isArray(body.keys)&&body.keys.length<=32&&new Set(body.keys).size===body.keys.length);
   const allowed=rows.filter(b=>body.keys.includes(this.botKey(b)));
   check(allowed.length===body.keys.length);
   this.restored=true;this.saved=false;this.notice='';this.allow.clear();this.index.clear();this.epoch++;
   try{this.preferences?.save(allowed)}
   catch(e){this.ops.clear();this.notice='上次保存没有完成。请重新选择并保存。';throw e}
   this.saved=true;this.allow=new Map(allowed.map(b=>[b.id,b.name]));
   for(const [k,op] of this.ops)if(!this.allow.has(op.b)||op.type==='decision')this.ops.delete(k);
   return this.snapshot();
  }
  if(a==='snapshot')return this.snapshot();
  check(body.epoch===this.epoch,409,'access','助手权限已变化，请刷新。');
  const b=(await this.permitted()).find(x=>this.botKey(x)===body.bot);
  check(b);
  if(['file','chatFile'].includes(a))expectInput(!Object.keys(body).some(k=>/path|ref|url|name/i.test(k))&&typeof body.file==='string'&&/^[\w-]{28}$/.test(body.file));
  const needs=['item','guard','file','prepare','deliverReply','checkAnswer'].includes(a);
  const {chats,rows}=await this.scope(b,needs);
  if(a==='new'){check(!b.paused);return this.newChat(b,chats,body.id)}
  const c=chats.find(c=>this.chatKey(b,c)===body.chat);check(c);
  if(a==='chat')return this.chat(b,c);
  if(a==='chatFile'){
   const r=await this.bridge.read(c);
   check(!r.orcaSessionId||r.orcaSessionId===c.id);
   const {files}=exposure(this,b,c,r);
   const find=(id)=>{const f=files.get(id);check(f&&f.source===body.message);return f};
   this.assert();return this.files.read(find(body.file));
  }
  if(a==='send'||a==='replay')return this.send(b,c,body);
  if(a==='redo'){
   const original=this.ops.get(body.previous);
   check(!c.closed&&!b.paused&&original?.b===b.id&&original.c===c.id&&original.type==='send'&&original.payload&&['failed','refused'].includes(original.status)&&!original.retried);
   check(this.alloc(body.id,{type:'send',b:b.id,c:c.id,status:'checking',payload:original.payload,hash:original.hash}));
   original.retried=true;
   const rec=this.ops.get(body.id);
   this.assert();
   try{rec.status=await this.bridge.send(c,rec.payload,rec.req,false)}
   catch(e){rec.status=['rejected','native'].includes(e.code)?'refused':'unknown'}
   return {status:rec.status};
  }
  check(needs);
  const record=rows.find(i=>i.chat.id===c.id&&this.itemKey(b,c,i)===body.item);check(record,403,'denied','事项已移出当前范围或权限有变，请刷新列表。');
  const v=await this.detail(b,c,record),i=v.item;
  if(a==='item')return this.publicItem(b,c,v);
  if(a==='checkAnswer')return replies.checkResult(this,b,c,v,body);
  if(body.stamp!==this.stamp(i)||['prepare','deliverReply'].includes(a)&&record.version!==i.version)throw stale();
  if(a==='file'||a==='guard'){
   const refs=this.files.references(this,b,c,v);
   if(a==='guard')return {files:refs.map(f=>f.id),pending:active(i)};
   this.assert();return this.files.read(refs.find(f=>f.id===body.file));
  }
  const q=sanitizeQ(i);if(!active(i)||!q)throw stale();
  if(a==='deliverReply')return replies.deliver(this,b,c,v,body);
  check(a==='prepare');
  return replies.prepare(this,b,c,v,q,body,formatAnswer(q,body));
 }
}
module.exports={Session,active,formatAnswer};
