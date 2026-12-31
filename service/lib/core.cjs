
'use strict';
const {randomUUID,createHmac}=require('node:crypto');
const displays=require('./work-screen.cjs');
const {token,digest,check,expectInput,Failure,clean,uid}=require('./base.cjs');
const {exposure,quote,safeTitle,pagesBack}=require('./messages.cjs');
const replies=require('./replies.cjs');
const {mask,MARK}=require('./masks.cjs');
const titled=i=>said(mask(i.title).text,200);
const {publicFile,uploadTag}=require('./files.cjs');
const {checkTarget}=require('./uploads.cjs');
const {tidy,neutral}=require('./delivery.cjs');
const said=(t,max)=>tidy(clean(neutral(t),max));
const {publicHref}=require('../web/safe-url.js');
// 同一范围内另行交付的文件，可作为网页预览的配套资源。
const directories=require('./folders.cjs');
const withPeers=(f,all)=>f&&f.preview==='html'?{...f,peers:[...all].filter(x=>!['seen','upload','input','member'].includes(x.trust)).map(x=>x.path)}:f;
const stale=()=>new Failure(409,'stale','原事项或问题已更新，请重新打开核对。');
const active=(i)=>i.status==='needs_you'&&(!i.snoozedUntil||i.snoozedUntil<=Date.now());
const states={needs_you:'需要你',waiting:'等待中',working:'进行中',planned:'已计划',done:'已完成',canceled:'已取消'};
const dateOf=n=>Number.isSafeInteger(n)?n:0;
function statusInfo(i){
 const snooze=i.status==='needs_you'&&!active(i);
 return {questions:i.question?Math.max(1,i.question.decisions?.length||0):0,kind:!i.question?'查看事项':i.question.decisions?.length>1?i.question.decisions.length+' 题':i.question?.decisions?.some(q=>q.multi)?'多选':i.question?.decisions?.some(q=>q.replies?.length)?'单选':'文字回复',
  state:snooze?'已稍后提醒':Object.hasOwn(states,i.status)?states[i.status]:'状态未提供',
  working:i.status==='working'&&!i.closedAt,waiting:i.status==='waiting',done:['done','canceled'].includes(i.status),snooze:snooze?dateOf(i.snoozedUntil):0};
}
function sanitizeQ(v,b,c){
 const item=v.item,q=item.question;
 if(!q)return null;
 const {text,decisions,masked}=replies.present(v,b,c);
 const questions=(Array.isArray(q.decisions)?q.decisions:[]).slice(0,5).map((x,j)=>({
  title:clean(decisions[j].title,500),multi:x?.multi===true,options:(Array.isArray(x?.replies)?x.replies:[]).slice(0,8).map((r,k)=>({label:clean(decisions[j].options[k].label,150),detail:clean(decisions[j].options[k].detail,500),recommended:r?.recommended===true}))
 }));
 const w=replies.asker(v,c),bound=!!w&&(!q.asked||q.asked.actor?.kind==='bot'&&q.asked.actor.botId===item.owner.botId&&q.asked.actor.chatId===w.id);
 const exact=questions.length===(q.decisions?.length||0)&&questions.every((x,j)=>{
  const raw=decisions[j];return !!raw.title&&x.title===raw.title&&x.options.length===raw.options.length&&x.options.every((o,k)=>!!raw.options[k].label&&o.label===raw.options[k].label&&o.detail===raw.options[k].detail&&!/[\r\n]/.test(o.label))
 });
 return {text:clean(text,32000),questions,masked,eligible:!!(q.eventId&&bound&&exact&&!q.partiallyAnswered&&(!item.waitingAsk||item.waitingAsk===q.eventId)&&clean(text,32000)===text)};
}
const asksForText=label=>/^(?:其他|其它|另填|others?\b)/iu.test(label.trim());
const answerText=t=>/[^\s\u200b-\u200f\u2060\ufeff]/u.test(t);
function formatAnswer(q,body){
 expectInput(Array.isArray(body.answers)&&body.answers.length===q.questions.length);
 const note=body.note;
 expectInput(typeof note==='string'&&note.length<=2000);
 const manual=j=>['approve','reject'].includes(body.decisions?.[j])?replies.decisionText[body.decisions[j]]:'';
 const lines=q.questions.map((d,j)=>{
  const a=body.answers[j];expectInput(Array.isArray(a?.picks)&&a.picks.length===(new Set(a.picks)).size&&a.picks.every(i=>Number.isInteger(i)&&i>=0&&i<d.options.length));
  expectInput(d.multi||a.picks.length<=1,'单选题只能选择一项。');
  expectInput(typeof a.text==='string'&&a.text.length<=1500);
  expectInput(Object.keys(a).every(k=>k==='text'||k==='picks'));
  const words=a.picks.slice().sort((a,b)=>a-b).map(k=>d.options[k].label);
  expectInput(!words.some(asksForText)||answerText(a.text),'选择其他后，请填写该题的具体内容。');
  if(manual(j))words.push(manual(j));
  if(answerText(a.text))words.push(a.text.trim().replace(/[\r\n]+/g,' '));
  expectInput(words.length>0,'请逐项选择或填写答复。');
  return (q.questions.length===1?'':d.title.split('\n')[0]+' → ')+words.join(', ');
 });
 if(!lines.length&&manual(0))lines.push(manual(0));
 if(answerText(note))lines.push((lines.length?'补充意见　':'')+note.trim());
 const text=lines.join('\n');
 expectInput(text.length>0&&text.length<=7800,'请填写答复，合计不超过 7800 字。');
 return text;
}
// 提问会话只决定能否答复，不决定事项是否列出。
function matchesItem(i,b,c,orig){
 return i&&Number.isSafeInteger(i.number)&&Number.isSafeInteger(i.version)&&i.owner?.botId===b.id&&i.chat?.id===c.id&&i.uid===orig.uid&&i.number===orig.number&&!i.people?.length&&(!i.madeBy?.botId||i.madeBy.botId===b.id);
}
// 当前这道题由谁提出。只在同一助手、当前获准的会话名单内查找。
function askerOf(i,b,c,chats){
 const a=i.question?.asked?.actor;
 if(!a)return c;
 if(a.kind!=='bot'||a.botId!==b.id)return null;
 return a.chatId===c.id?c:chats.find(x=>x.id===a.chatId&&!x.unsafe)||null;
}
// 不能在网页展示内容的事项仍按 Orca 状态计数。只给编号、状态和原因，不带标题或正文。
const limitedWhy=(i,b,byId)=>i.people?.length?'这条事项与他人共享，网页不显示它的内容。请在 Orca 查看。':
 i.madeBy?.botId&&i.madeBy.botId!==b.id?'这条事项由其他助手创建，网页不显示它的内容。请在 Orca 查看。':
 !byId.has(i.chat?.id)?'这条事项所属的会话不在网页范围内。请在 Orca 查看。':'这条事项的信息不完整，网页无法核对。请在 Orca 查看。';
const activeCommands=new WeakMap();
function officeRest(b,chats,rows,items,itemsFailed){
 if(b.paused||itemsFailed||!rows.recentComplete)return false;
 const open=chats.filter(c=>!c.closed);
 return open.length>0&&open.every(c=>['done','idle','completed'].includes(c.state))&&
  !items.some(i=>i.working||i.waiting||i.state==='状态未提供');
}
class Session{
 constructor({bridge,files,identity,proof,until,ledger,preferences}){
  this.ownerTag=identity?.provider?.cfg?.subjectTag;this.ownerGeneration=identity?.generation;
  this.bridge=bridge;this.files=files;this.identity=identity;this.proof=proof;this.until=until;this.ledger=ledger;
  this.preferences=preferences;this.saved=false;this.restored=false;this.notice='';
  this.officeSlots=new Map();this.salt=token();this.allow=new Map();this.ops=new Map();
  this.queue=Promise.resolve();this.index=new Map();this.epoch=0;this.ended=false;
 }
 valid(){
  return !this.ended&&Date.now()<this.until&&this.ownerGeneration===this.identity?.generation&&
   this.ownerTag===this.identity?.provider?.cfg?.subjectTag;
 }
 assert(){
  check(this.valid(),401,'expired','登录已过期，请重新验证本人。');
  if(this.changed){
   this.grantLosses++;this.changed=false;this.tasks.clear();this.lastDownload=null;this.directoryGrants?.clear();this.dirZip=null;this.files.inbox?.close(this);this.allow.clear();
   this.index.clear();this.ops.clear();this.epoch++;this.restored=false;this.saved=false;
   throw new Failure(409,'access','其他设备已调整助手权限，请刷新。');
  }
 }
 // Never share a successful introspection with another request. An older
 // success cannot overtake a failed concurrent check or a grant change.
 // Monotonic across restores. A simultaneous hello can acknowledge
 // changed, but it cannot clear another request's revocation boundary.
 grantLosses=0;
 authFailures=0;
 async confirm(){
  this.assert();
  const failures=this.authFailures,epoch=this.epoch;
  try{
   const expiry=await this.refresh();
   if(!Number.isSafeInteger(expiry)||expiry<=Date.now())throw Error();
   this.until=Math.min(this.until,expiry);
  }catch(e){
   if(e instanceof Failure&&e.code==='offline'){this.authFailures++;this.assert();throw e}
   this.close();
  }
  this.assert();
  check(epoch===this.epoch,409,'access','助手权限已变化，请刷新。');
  check(failures===this.authFailures,503,'offline','暂时无法核实登录，请稍后重试。');
 }
 // Only HTTP sessions have a bound issuer. They also pass mandatory
 // checks at dispatch and release, independent of these write barriers.
 async beforeWrite(){
  this.assert();
  if(this.refresh)await this.confirm();
  this.assert();
 }
 close(){this.officeSlots.clear();this.tasks.clear();this.lastDownload=null;this.directoryGrants?.clear();this.dirZip=null;this.files.inbox?.close(this);this.refresh=null;this.ended=true;this.allow.clear();this.ops.clear();this.index.clear()}
 key(...args){return createHmac('sha256',this.salt).update(JSON.stringify(args)).digest('base64url').slice(0,28)}
 botKey(b){return this.key('bot',b.id,b.name)}
 chatKey(b,c){return this.key('chat',b.id,c.id)}
 itemKey(b,c,i){return this.key('item',b.id,c.id,i.uid)}
 stamp(i){return this.key('version',i.uid,i.number,i.expiresAt,i.title,i.description,i.doneMeans,i.assignee,i.madeBy,i.owner.botId,i.chat.id,i.status,i.version,i.lastEventId,i.question,i.wait,i.snoozedUntil,i.links)}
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
  if(this.saved&&this.preferences){
   const visible=this.preferences.load(all);
   if(!visible.saved||[...this.allow].some(([id,name])=>!visible.bots.some(b=>b.id===id&&b.name===name))){
    this.pruneOffice(visible.saved?visible.bots:[]);
    this.lastDownload=null;this.directoryGrants?.clear();this.dirZip=null;this.files.inbox?.close(this);this.allow.clear();this.index.clear();this.ops.clear();this.epoch++;this.restored=false;this.saved=false;
    throw new Failure(409,'access','助手授权已变化，请刷新。');
   }
   if(visible.bots.length!==this.allow.size)this.allow=new Map(visible.bots.map(b=>[b.id,b.name]));
  }
  return all.filter(b=>this.allow.get(b.id)===b.name);
 }
 async scope(b,needItems,allowPartial=false){
  const chats=(await this.bridge.chats(b)).filter(c=>!c.unsafe);
  const byId=new Map(chats.map(c=>[c.id,c]));
  let rows=[],itemsFailed=false,limited=[],closedCount=null;
  if(needItems)try{
   const listing=await this.bridge.items(b);
   rows=listing.filter(i=>byId.has(i.chat?.id)&&matchesItem(i,b,byId.get(i.chat.id),i));
   limited=listing.filter(i=>!rows.includes(i)&&!['done','canceled'].includes(i.status)&&Number.isSafeInteger(i.number));
   closedCount=listing.closedCount??null;
   Object.defineProperty(rows,'recentComplete',{value:listing.recentComplete===true});
  }catch(e){
   // 只对列表中的临时错误保留会话树。详情、文件、审批以及身份变化均按原策略拒绝。
   if(!allowPartial||!['offline','limit','native'].includes(e.code))throw e;
   itemsFailed=true;
  }
  this.assert();return {b,chats,rows,byId,itemsFailed,limited,closedCount};
 }
 pruneOffice(allowed){
  const keep=new Set(allowed.map(b=>this.key('office',b.id)));
  for(const id of this.officeSlots.keys())if(!keep.has(id))this.officeSlots.delete(id);
 }
 async snapshot(deskView=false){
  const all=await this.permitted();
  this.pruneOffice(all);
  // Only pseudonymous positions are remembered in this session. Bot access
  // is still checked by ID and name. A seat is never an authorization token.
  const order=['robot','code','chief','game','design','copy'];
  const rank=b=>order.includes(b.icon)?order.indexOf(b.icon):order.length;
  const seats=new Map(),occupied=new Set();
  const id=b=>this.key('office',b.id);
  const reserve=(b,slot,role)=>{
   const mark=id(b);occupied.add(slot);
   this.officeSlots.set(mark,{slot,role});seats.set(mark,{officeId:mark,officeSlot:slot,officeRole:role});
  };
  for(const b of all){
   const old=this.officeSlots.get(id(b));
   if(old&&!occupied.has(old.slot))reserve(b,old.slot,old.role);
  }
  for(const b of [...all].sort((a,b)=>rank(a)-rank(b)||a.id.localeCompare(b.id))){
   if(seats.has(id(b)))continue;
   let slot=0;while(occupied.has(slot))slot++;
   reserve(b,slot,b.icon||'other');
  }
  const bots=await Promise.all(all.map(async b=>{
   const {chats,rows,byId,itemsFailed,limited,closedCount}=await this.scope(b,true,true);
   const now=Date.now();
   const items=rows.map(i=>{
    const c=byId.get(i.chat.id);
    return {key:this.itemKey(b,c,i),chat:this.chatKey(b,c),number:i.number,title:titled(i),when:dateOf(i.updatedAt)||dateOf(i.lastActivityAt),
     pending:active(i),...statusInfo(i),...(deskView&&(i.status==='working'||i.status==='waiting'||active(i))?{desk:displays.task(this,b,c,i,now)}:{})};
   }).concat(limited.map(i=>({key:this.key('limited',b.id,i.uid),chat:'',limited:limitedWhy(i,b,byId),number:i.number,title:'内容未在网页显示',
     when:dateOf(i.updatedAt)||dateOf(i.lastActivityAt),pending:active(i),...statusInfo(i),questions:0,kind:'查看原因'}))).sort((a,b)=>b.when-a.when);
   const listed=items.filter(i=>i.done).length;
   return {key:this.botKey(b),name:b.name,icon:b.icon,paused:b.paused,items,itemsFailed,closedMore:closedCount===null?0:Math.max(0,closedCount-listed),
    ...seats.get(id(b)),rest:officeRest(b,chats,rows,items,itemsFailed),
    chats:chats.map(c=>({key:this.chatKey(b,c),title:safeTitle(c.title)||(c.home?'主对话':'未命名对话'),home:c.home,closed:c.closed,at:dateOf(c.at),working:c.state==='working',...(deskView&&c.state==='working'&&!c.closed&&!b.paused?{deskName:displays.caption(c.title)||'对话进行中'}:{})})).sort((a,b)=>Number(a.closed)-Number(b.closed)||b.at-a.at)};
  }));
  this.assert();this.index=new Map(bots.flatMap(b=>b.items.map(i=>[i.key,i])));
  return {bots,epoch:this.epoch,saved:this.saved,notice:this.notice,view:this.key('view'),until:this.until};
 }
 async detail(b,c,i,chats=[c]){
  const view=await this.bridge.detail(i);
  check(matchesItem(view?.item,b,c,i));this.assert();
  // 只在服务端使用，不进入任何返回值。
  Object.defineProperty(view,'asker',{value:askerOf(view.item,b,c,chats)});
  if(active(view.item)&&view.item.question&&view.asker){
   const p=replies.present(view,b,c);
   Object.defineProperty(view,'places',{value:['restricted','unclear'].includes(p.flaw)?[]:p.places});
  }
  return view;
 }
 // Bind the exact item projection seen on entry. File grants are independently
 // re-collected before preflight and again immediately before reserving delivery.
 answerBinding(b,c,v,refs=this.files.collect(this,b,c,v)){
  return this.key('answer-form-v3',this.epoch,b.id,b.name,!!b.paused,c.id,c.title,!!c.home,!!c.closed,
   ...(w=>[w?.id,w?.title,!!w?.home,!!w?.closed])(replies.asker(v,c)),
   this.stamp(v.item),v.openAsk,replies.questionEvent(v,b,c),refs.rows.map(f=>[f.id,f.name,f.size,!!f.onQuestion]),refs.missing,refs.lost);
 }
 async publicItem(b,c,v){
  const i=v.item,w=replies.asker(v,c),q=active(i)&&w?sanitizeQ(v,b,c):null;
  const replyReason=q?replies.eligibility(b,c,v,q):active(i)&&!w?replies.outside:'';
  const review=q?replies.classify(q):null;
  const delivery=q&&i.question.eventId?this.ledger.lookupQuestion(replies.keyOf(b,c,i)):null;
  const history=(Array.isArray(v.events)?v.events:[]).filter(e=>e.actor?.kind==='owner'&&!e.actor.person||
   e.actor?.kind==='bot'&&e.actor.botId===b.id&&[c.id,w?.id].includes(e.actor.chatId));
  const refs=this.files.collect(this,b,c,v),written=(e,text)=>{const t=refs.texts.get(e?.id);return t&&t.raw===text?t:null};
  const describe=e=>{
   const change=states[e.data?.to];
   // 带空格的原生附件标记不可交给普通交付路径分词。历史记录也不显示路径残片。
   if(e.kind==='commented'&&typeof e.data?.text==='string'&&e.data.text.includes('/agent-session-attachments/')){
    const current=q&&e.id===i.question.eventId&&e.data.text===i.question.text;
    return {me:e.actor.kind==='owner',text:current?q.text:clean(e.data.text,6000),refs:[],when:dateOf(e.at)};
   }
   // 已遮住路径的当前题不在记录里重复，除非其中有可打开的文件。
   if(q?.masked&&e.id===i.question.eventId&&!written(e,e.data?.text)?.refs?.some(r=>r.id))return {me:false,text:q.text,refs:[],when:dateOf(e.at)};
   const mine=written(e,e.kind==='commented'?e.data?.text:e.data?.note);
   const text=e.kind==='commented'?mine?.text||said(e.data?.text,6000):
    e.kind==='status'&&typeof change==='string'?'状态改为「'+change+'」'+(e.data?.note?'　'+(mine?.text||said(e.data.note,500)):''):
    ({made:'创建事项',edited:'更新事项说明',linked:'添加关联记录',snoozed:'稍后提醒',unsnoozed:'恢复提醒',wait_ended:'本次等待结束'})[e.kind]||'';
   return {me:e.actor.kind==='owner',text,refs:mine?.refs||[],when:dateOf(e.at)};
  };
  if(q){
   const t=written({id:i.question.eventId},i.question.text);
   if(typeof i.question.text==='string'&&i.question.text.includes('/agent-session-attachments/')||q.masked){
    q.refs=[];q.linked=[];let n=0;
    // 遮住的位置换成该处文件或文件夹的卡片。核验不了的仍显示已隐藏和原因。
    const spots=refs.places.filter(p=>!p.where).map(p=>p.ref&&'\ue010'+(q.refs.push(p.ref)-1)+'\ue011');
    q.text=q.text.split(MARK).reduce((s,t,k)=>k?s+(spots[n++]||MARK)+t:t,'');
    for(const p of refs.places)if(p.where&&p.ref)q.linked.push({where:p.where,n:q.refs.push(p.ref)-1});
   }
   else{q.text=t?t.text:said(i.question.text,32000);q.refs=t?.refs||[]}
  }
  const closing=history.map(e=>e.kind==='status'?written(e,i.closeNote):null).findLast(Boolean);
  const logs=history.map(describe).filter(e=>e.text&&e.text!==q?.text);
  const work=(i.links||[]).filter(l=>l.kind==='dispatch'&&!l.host&&!l.hostEnvironmentId);
  const progress=work.length?{total:work.length,done:work.filter(l=>l.state==='completed').length,working:work.filter(l=>l.state==='working'&&l.idle!==true).length,failed:work.filter(l=>l.state==='failed'||l.state==='stopped').length}:null;
  const lastStatus=history.findLast(e=>e.kind==='status')?.data;
  const wait=i.status==='waiting'?i.wait:null;
  const reason=i.status==='waiting'?clean([wait?.text,wait?.note,typeof wait==='string'?wait:'',lastStatus?.to==='waiting'?lastStatus.note:''].find(x=>typeof x==='string'&&x.trim()),1500):'';
  const wake=wait?dateOf(wait.until)||dateOf(wait.resumeAt)||dateOf(wait.wakeAt):0;
  const state=statusInfo(i);
  const links=(i.links||[]).filter(l=>!l.host&&!l.hostEnvironmentId).map(l=>publicHref(l.kind==='url'?l.ref:l.kind==='pr'&&l.pr?.shown?l.pr.url:'')).filter(Boolean).slice(0,40);
  return {key:this.itemKey(b,c,i),stamp:this.stamp(i),number:i.number,title:titled(i),...state,
   when:dateOf(i.updatedAt)||dateOf(i.lastActivityAt),pending:active(i),q,review,native:replyReason===replies.systemRequest,replyReason,retryable:replyReason===replies.incomplete,delivery,questionKey:q&&i.question.eventId?this.key('decision',b.id,c.id,i.uid,i.title,i.description,i.doneMeans,i.question):null,
   answerBinding:q?this.answerBinding(b,c,v,refs):null,
   askedIn:w&&w!==c?{title:safeTitle(w.title)||(w.home?'主对话':'未命名对话'),home:!!w.home}:null,
   events:logs.slice(-60),earlier:logs.length>60||!!v.nextCursor||!!v.gap,
   description:said(i.description,16000),note:closing?.text||said(i.closeNote,6000),noteRefs:closing?.refs||[],doneMeans:said(i.doneMeans,3000),
   reason,wake:wake>946684800000&&wake<32503680000000?wake:0,progress,links,
   missing:refs.missing,lost:refs.lost,files:refs.rows.map(publicFile)};
 }

 // Bind the click to this login, bot, conversation and observed native turn.
 // Neither a client flag nor an inferred "busy" indication can request steering.
 turnKey(b,c,t){
  if(!t||t.id!==c.id||!t.epoch||!Number.isSafeInteger(t.fence)||typeof t.working!=='boolean'||
     (t.working&&(!t.turnItem||!t.turnId||t.phase!=='running')))return '';
  return this.key('delivery-v1',this.epoch,b.id,b.name,c.id,t.epoch,t.fence,t.working,t.turnItem,t.turnId,t.phase);
 }
 async route(b,c,key,connected){
  const allowed=(await this.permitted()).find(x=>x.id===b.id&&x.name===b.name&&!x.paused);
  check(allowed,409,'closed','助手已暂停或授权已更改，未发送。');
  const current=(await this.scope(allowed,false)).chats.find(x=>x.id===c.id&&!x.closed&&!!x.home===!!c.home);
  check(current,409,'closed','原会话已关闭或改变，未发送。');
  check(typeof this.bridge.deliveryTarget==='function',409,'turn','无法核实当前轮次，未发送。请重新打开原对话。');
  const target=await this.bridge.deliveryTarget(current);
  this.assert();check(connected(),409,'halt','连接已中断，未发送。');
  check(key&&key===this.turnKey(allowed,current,target),409,'turn','当前轮次已变化或暂无法核实，未发送。请核对原对话后再发。');
  return target;
 }
 // agent.wait is read-only. Accept only the original request id, and
 // require a positive session match before resolving a lost admission.
 async observe(c,op){
  if(!this.bridge.wait||op.mismatch||op.conflict||op.changedEpoch||op.status==='refused'||op.replied)return;
  const r=await this.bridge.wait(op.req);
  if(this.ended||this.changed||op.replied||op.changedEpoch||op.conflict||this.ops.get(op.id)!==op)return;
  if(!r||r.requestId!==op.req||r.orcaSessionId&&r.orcaSessionId!==c.id)return;
  const known=op.admission;
  if(!known){
   if(r.orcaSessionId!==c.id)return;
   if(r.status==='done'&&['success','failure','cancellation'].includes(r.outcome))op.admission='accepted';
   else if(r.status==='timed_out'&&['queued','submitted','turn_running'].includes(r.stage))
    op.admission=r.stage==='queued'?'queued':'accepted';
   else return;
  }
  if(r.status==='done'){
   op.status=r.outcome==='success'?'success':['failure','cancellation'].includes(r.outcome)?'failed':'unproven';
   op.stage='submitted';
   if(op.now&&r.turn==='own'&&!op.steered)op.otherTurn=true;
   if(op.status==='success'&&op.operation)op.payload=null;
  }else if(r.status==='timed_out'){
   op.status='timed_out';
   if(['queued','submitted','turn_running'].includes(r.stage))op.stage=r.stage;
  }else if(r.status==='shared')op.status='shared';
  else if(r.status==='refused')op.status='failed';
  else if(r.status==='fenced'||r.status==='unproven'&&['edited','admission_mismatch','removed'].includes(r.reason))
   op.status=r.status;
 }
 track(c,records){
  if(this.tracking||typeof this.bridge.wait!=='function')return;
  const now=Date.now();
  const rec=records.filter(x=>!x.mismatch&&!x.changedEpoch&&!x.conflict&&['queued','accepted','timed_out','unknown','unproven'].includes(x.status)&&
   now-(x.checked||0)>=(x.admission?1500:5000)).sort((a,b)=>(a.checked||0)-(b.checked||0))[0];
  if(!rec)return;
  rec.checked=now;
  this.tracking=this.observe(c,rec).catch(()=>{}).finally(()=>{this.tracking=null});
 }
 async lookup(c,op){
  if(!op||op.replied||op.changedEpoch||op.status==='refused')return;
  if(this.tracking)await this.tracking;
  this.assert();
  if(op.replied||op.changedEpoch||this.ops.get(op.id)!==op)return;
  op.checked=Date.now();delete op.lookupIssue;
  // Only an explicit query may request a replay-only copy of a missing
  // admission. It cannot open an upload, reconfigure a bot or submit content.
  if(!op.operation&&op.payload&&this.bridge.lookupReceipt){
   try{
    const admission=await this.bridge.lookupReceipt(c,op);
    if(!op.admission)op.status=admission;
    op.admission=admission;op.mismatch=false;
   }catch(e){
    // A refusal to look up an earlier request is not a negative delivery
    // receipt. Only an original, definite refusal enables resubmission.
    op.lookupIssue=e.code==='uncertain'?'收件信息与原目标不符':'暂时未取得原始收件回执';
   }
  }
  this.assert();
  if(!['failed','success'].includes(op.status))try{await this.observe(c,op)}catch{op.lookupIssue='Orca 暂时无法返回处理记录'}
 }
 delivery(rec){
  const status=rec.status;
  const verify=['fenced','unknown','unproven','checking'].includes(status);
  const queued=rec.stage==='queued'||!rec.stage&&rec.admission==='queued';
  let label=rec.steered?'已插话':queued?'已排队':'已接收';
  if(rec.changedEpoch)label=rec.admission?'原会话已接收 · 历史已更换，勿重复发送':'结果待核对 · 原会话历史已更换';
  else if(status==='refused')label='发送失败 · Orca 明确拒收';
  else if(verify)label=(rec.admission?'已接收 · ':'')+'结果待核对 · '+
   (rec.lookupIssue||(rec.conflict?'历史记录与原消息不符':rec.mismatch?'收件信息不匹配':'未取得完整回执'));
  else if(rec.replied)label='已接收 · 已回复';
  else if(rec.otherTurn)label='已接收 · 归属轮次有变，请查看原对话';
  else if(status==='failed')label+=' · 本轮未成功完成，请查看原对话';
  else if(status==='success')label+=' · 本轮已结束';
  else if(queued&&!rec.steered)label+=rec.now?' · 等待 Orca 调度':' · 等待后续处理';
  else if(rec.now&&!rec.steered)label+=' · 等待插话确认';
  else if(rec.stage==='turn_running')label+=' · 正在处理';
  return {id:rec.id,status,label,at:rec.at,received:!!rec.admission,
   checkable:verify||!rec.replied&&(!!rec.otherTurn||!rec.operation&&!!rec.admission),retryable:false};
 }
 async chat(b,c,back=0,lookup){
  const records=[...this.ops.values()].filter(r=>r.type==='send'&&r.b===b.id&&r.c===c.id);
  const requested=lookup&&records.find(r=>r.id===lookup);
  if(lookup!==undefined)expectInput(uid(lookup));
  if(requested&&!b.paused&&!c.closed)await this.lookup(c,requested);
  let r;
  try{
   r=await this.bridge.read(c,back);
   if(r.orcaSessionId===c.id){
    r.outbound=new Map();
    for(const op of records){
     // Epoch replacement is a hard boundary. A change of runtime fence
     // within that epoch alone must not destroy an existing admission.
     if(r.route&&op.target&&op.target.epoch!==r.route.epoch){
      op.changedEpoch=true;op.status='fenced';op.payload=null;op.preview='';op.attachments=null;continue;
     }
     if(op.changedEpoch)continue;
     const link=this.bridge.linkDelivery?.(op,r);
     if(link)r.outbound.set(link,op.id);
    }
   }
  }catch(e){
   if(e.code!=='native')throw e;
   r={entries:[],unavailable:true};
  }
  check(!r.orcaSessionId||r.orcaSessionId===c.id);
  if(!lookup&&!b.paused&&!c.closed)this.track(c,records);
  await this.files.snapshots?.prime(r.items);this.assert();
  const {entries}=exposure(this,b,c,r);
  const busy=r.state==='working'||entries.length===0&&c.state==='working';
  const visible=new Set(entries.map(e=>e.outgoing).filter(Boolean));
  const receipts=records.filter((op,i)=>op===requested||visible.has(op.id)||i>=records.length-24||
   ['queued','checking','accepted','timed_out','unproven','unknown'].includes(op.status)).map(op=>{
   const d=this.delivery(op);
   if(b.paused||c.closed)d.retryable=d.checkable=false;
   if(!visible.has(op.id)&&op.status!=='refused'){
    if(op.preview&&r.route&&!op.changedEpoch)d.summary=op.preview;
    if(!op.link&&op.operation&&op.fingerprint&&op.status!=='success'&&r.route&&!op.changedEpoch)d.preview=op.preview;
    d.unlinked=!!(d.checkable||!op.link&&op.status!=='success');
   }
   return d;
  });
  const receipt=receipts.at(-1)||null;
  const turnKey=this.turnKey(b,c,r.route);
  const channelKey=r.route?this.key('channel',this.epoch,b.id,b.name,c.id,r.route.epoch):'';
  const runtimeKey=r.route?this.key('runtime',channelKey,r.route.fence):'';
  const queried=lookup?(receipts.find(d=>d.id===lookup)||{id:lookup,status:'missing',label:'当前登录未找到这次发送记录'}):undefined;
  const readOrder=this.readOrder=(this.readOrder||0)+1;
  return {entries,turnKey,channelKey,runtimeKey,queried,readOrder,receipts,structured:!!r.items,limited:!!r.limited||r.entries?.length>=100,older:!!r.items&&!!r.limited&&back<9,unavailable:!!r.unavailable,busy,requiresMac:(!!r.pending||(r.entries||[]).some(e=>e.pending))&&!c.closed,receipt};
 }
 // 每条附件记录都已单独授权并完整读取，之后才比较内容。标记只在本次登录、本授权批次、
 // 同一助手的同一会话内有效，不暴露内容摘要，也不能用来代替授权。原图请求不参与。
 picture(b,c,body,r){
  if(body.thumb!==true||body.offset!==undefined||body.view!==undefined||!r.image)return r;
  const have=body.have??[];
  expectInput(Array.isArray(have)&&have.length<=4&&have.every(x=>typeof x==='string'&&/^[\w-]{28}$/.test(x)));
  const tag=this.key('picture',this.epoch,b.id,c.id,r.mime,digest(r.data));
  return have.includes(tag)?{same:tag}:{...r,tag};
 }
 alloc(id,info){
  expectInput(uid(id));
  if(this.ops.has(id))return false;
  check(this.ops.size<800,429,'limit','本次登录操作较多，请重新登录。');
  this.ops.set(id,{id,...info,req:randomUUID()});
  return true;
 }
 // 压缩可能耗时几分钟，不占用会话请求队列。结果由后续读取带回。
 tasks=new Map();
 async tuning(c){
  if(typeof this.bridge.tuning!=='function')return {models:[],commands:[],context:null,task:null};
  const t=this.tasks.get(c.id),r=await this.bridge.tuning(c);this.assert();
  return {...r,task:t?{command:t.command,state:t.state,at:t.at}:null};
 }
 async setTuning(b,c,body,connected){
  check(!b.paused&&!c.closed,409,'closed','助手已暂停或会话已关闭，不能更改。');
  expectInput(body.human===true&&['model','effort'].includes(body.key)&&typeof body.value==='string');
  const now=await this.bridge.tuning(c),m=now.models.find(x=>x.id===(body.key==='model'?body.value:now.model));
  expectInput(m&&(body.key==='model'||m.efforts.some(e=>e.value===body.value)),'当前模型不支持这个选项，请刷新后重选。');
  const live=()=>{this.assert();check(connected(),409,'halt','连接中断，未改变设置。')};
  // Changing an existing chat never changes a pending draft's declared choice.
  const first=this.first(b,c);
  if(first&&!c.state){
   const current=await this.bridge.fileTarget(c);live();
   if(current.empty)this.firstSlot(c,current);
  }
  await this.beforeWrite();live();await this.bridge.tune(c,body.key,body.value,live);this.assert();
  const result=await this.tuning(c);
  check(result[body.key]===body.value,409,'provider','Orca 未应用所选设置，请重新核对。');
  return result;
 }
 async command(b,c,body,connected){
  check(!b.paused&&!c.closed,409,'closed','助手已暂停或会话已关闭，不能操作。');
  expectInput(body.human===true&&['clear','compact'].includes(body.command)&&typeof (body.text??'')==='string'&&(body.text??'').length<=2000&&(body.command==='compact'||!body.text));
  expectInput(body.command!=='clear'||body.confirm===true,'请先确认要清空当前对话的上下文。');
  const options=await this.bridge.tuning(c);this.assert();
  expectInput(options?.commands?.includes(body.command),'当前会话不支持这条命令。');
  await this.beforeWrite();
  const running=activeCommands.get(this.bridge)||new Set();activeCommands.set(this.bridge,running);
  check(!running.has(c.id)&&this.tasks.get(c.id)?.state!=='running',409,'busy','上一条命令还在执行，请稍候。');
  expectInput(uid(body.id));check(this.alloc(body.id,{type:'command',b:b.id,c:c.id}),409,'duplicate','这次操作已提交。');
  const t={command:body.command,state:'running',at:Date.now()};this.tasks.set(c.id,t);
  const live=()=>{this.assert();check(connected(),409,'halt','连接中断，未提交命令。')};
  running.add(c.id);
  const work=Promise.resolve().then(()=>{live();return this.bridge.command(c,body.command,(body.text||'').trim(),live,()=>this.valid()&&!this.changed&&this.allow.get(b.id)===b.name)}).then(v=>{t.state=v?.state==='completed'&&!v.error?'done':'failed'},e=>{t.state='failed';throw e}).finally(()=>running.delete(c.id));
  work.catch(()=>{});
  // 很快被拒绝时直接说明原因，否则转为后台等待。
  await Promise.race([work,new Promise(r=>setTimeout(r,1500))]);
  this.assert();return {state:t.state};
 }
 async newOptions(b,body){
  check(!b.paused,409,'closed','助手已暂停。');
  expectInput(body.agent===undefined||typeof body.agent==='string'&&/^[\w-]{1,80}$/.test(body.agent));
  expectInput(body.refresh===undefined||typeof body.refresh==='boolean');
  check(typeof this.bridge.newOptions==='function',409,'provider','当前 Orca 暂未提供新对话模型目录。');
  const r=await this.bridge.newOptions(b,body.agent,body.refresh===true);
  this.assert();return r;
 }
 first(b,c){
  return [...this.ops.values()].find(x=>x.b===b.id&&x.type==='new'&&x.freshId===c.id&&x.key&&x.choice&&!x.sent&&!x.attempt);
 }
 async confirmChoice(b,c,rec,live,apply=false){
  const choice=rec.choice;
  live();let actual=await this.bridge.verifyNew(b,c,choice,!apply);live();
  if(apply){
   // Only a genuinely new chat may be tuned. Never retune a returned old tab.
   for(const key of ['model','effort']){
    if(!choice[key])continue;
    const m=actual.models.find(m=>m.id===choice.model);
    check(m&&(key==='model'||m.efforts.some(e=>e.value===choice.effort)),
     409,'provider','该会话不再支持所选模型或强度，未发送。请重新选择。');
    if(actual[key]!==choice[key]){
     await this.bridge.tune(c,key,choice[key],live);live();
     actual=await this.bridge.verifyNew(b,c,choice);live();
    }
    check(actual[key]===choice[key],409,'provider','Orca 没有应用所选模型或强度。已保留草稿，请核对设置。');
   }
  }
  const m=actual.models.find(m=>m.id===choice.model);
  check(m&&actual.model===choice.model&&(choice.effort?actual.effort===choice.effort&&m.efforts.some(e=>e.value===choice.effort):!m.efforts.length&&!actual.effort),
   409,'provider',rec.reused?'Orca 返回的空对话与所选模型或强度不同。未改动原对话，请在 Orca 中核对设置后再继续。':'新对话的模型或推理强度已变化，未发送。请在当前会话重新确认。');
 }
 async emptyTarget(c,rec,live){
  const target=await this.bridge.fileTarget(c);live();
  check(target?.id===c.id&&target.empty===true,409,'occupied','此对话已有内容、正在使用或无法证明为空，未发送。请核对原对话。');
  if(rec.target)checkTarget(rec.target,target);else rec.target=target;
  this.firstSlot(c,target);
  return target;
 }
 // A single first delivery per native chat epoch, even for simultaneous
 // sessions on the local and public listeners. A refused call has no effect.
 firstSlot(c,target){
  for(let i=0;i<32;i++){
   const key=digest(JSON.stringify(['first-v1',c.id,target.epoch,i]));
   const previous=this.ledger.lookupQuestion(key);
   if(!previous)return key;
   check(previous==='refused',409,'occupied','这条对话已有首条投递记录，请先核对是否收到，不要重复发送。');
  }
  throw new Failure(409,'occupied','首条投递被多次拒绝，请在 Orca 中核对。');
 }
 async creationStatus(b,prior,id){
  const rec=this.ops.get(id);
  if(!rec)return {phase:this.ledger.lookupQuestion(digest('new/'+id))?'unknown':'absent'};
  check(rec.type==='new'&&rec.b===b.id,409,'duplicate','这个编号不属于当前助手的新对话。');
  const c=prior.find(x=>x.id===rec.freshId&&!x.home&&!x.closed&&!x.unsafe);
  const send=rec.attempt&&this.ops.get(rec.attempt);
  let phase=send||rec.sent?'submitted':rec.refused?'refused':!rec.freshId?'unknown':!c?'missing':rec.reused?'emptyCheck':'created';
  if(c&&!send&&!rec.sent){
   try{
    const target=await this.bridge.fileTarget(c);this.assert();
    if(target.id!==c.id||!target.empty)phase='occupied';
    else{
     if(rec.target)checkTarget(rec.target,target);
     this.firstSlot(c,target);
    }
   }catch(e){
    if(!['occupied','pending','upload'].includes(e.code))throw e;
    phase='occupied';
   }
  }
  return {phase,launch:rec.choice,...(c?{key:this.chatKey(b,c)}:{}),...(send?{receipt:send.status,label:this.delivery(send).label}:{})};
 }
 async newChat(b,prior,body,connected){
  const {id,launch}=body;
  const live=()=>{this.assert();check(connected(),409,'halt','网络已中断，请核对新会话后再试。')};
  expectInput(uid(id));
  if(body.inspect===true)return this.creationStatus(b,prior,id);
  check(launch&&body.human===true,409,'provider','请刷新页面并选择新对话的供应商和模型。');
  expectInput(typeof launch==='object'&&!Array.isArray(launch)&&
    Object.keys(launch).every(k=>['agent','model','effort'].includes(k))&&
    ['agent','model','effort'].every(k=>typeof launch[k]==='string'&&launch[k].length<=240)&&launch.agent&&launch.model);
  const sig=digest(JSON.stringify([launch.agent,launch.model,launch.effort]));
  let rec=this.ops.get(id);
  const uncertain='未取得本次创建回执，本次请求没有继续投递。请先核对列表和原草稿，不会自动重建。';
  if(rec){
   check(rec.b===b.id&&rec.type==='new'&&rec.sig===sig,409,'duplicate','本次新建的目标已改变，请先核对原尝试。');
   check(!rec.attempt&&!rec.sent,409,'submitted','这次新建已提交首条消息，请查看原会话或核对回执，勿重复发送。');
   check(!rec.refused,409,'createRefused','本次创建已被拒绝。请核对后重新准备新对话。');
   check(rec.freshId,409,'creationUnknown',uncertain);
  }else{
   check(!this.ledger.lookupQuestion(digest('new/'+id)),409,'creationUnknown','已有旧版或其他窗口的记录，无法确认是否发出。请先核对原会话，勿重复发送。');
  }
  const menu=await this.newOptions(b,{agent:launch.agent});
  const m=menu.models.find(m=>m.id===launch.model);
  check(menu.agent===launch.agent&&menu.providers.some(p=>p.id===launch.agent&&!p.reason)&&m&&(launch.effort?m.efforts.some(e=>e.value===launch.effort):!m.efforts.length),
   409,'provider','供应商、模型或推理强度已不可用，未发送。请刷新模型目录并重选。');
  if(!rec){
   await this.beforeWrite();live();check(this.alloc(id,{type:'new',b:b.id,sig,choice:{...launch}}),409,'busy','正在核对同一份草稿。');
   rec=this.ops.get(id);
   let finish;
   try{finish=this.ledger.reserveQuestion(digest('new/'+id))}
   catch(e){this.ops.delete(id);throw e}
   try{
    const r=await this.bridge.create(b,rec.req,launch.agent);
    if(uid(r?.sessionId)){
     // Preserve the returned native target even if HTTP disconnected or
     // subsequent checks fail. Owner-mode Orca can ignore newChatId.
     rec.freshId=r.sessionId;
     rec.reused=prior.some(c=>c.id===r.sessionId);
    }
   }catch(e){
    rec.refused=e.code==='createRefused';
    if(rec.refused)throw e;
    throw new Failure(409,'creationUnknown',uncertain);
   }finally{finish(rec.freshId?'accepted':rec.refused?'refused':'unknown')}
   live();check(rec.freshId,409,'creationUnknown',uncertain);
  }
  const now=await this.bridge.chats(b);live();
  const fresh=now.find(c=>c.id===rec.freshId&&!c.home&&!c.closed&&!c.unsafe);
  check(fresh&&prior.filter(c=>c.home&&!c.closed).every(c=>now.some(n=>n.home&&n.id===c.id&&!n.closed)),409,'occupied','返回的不是可核实的独立对话，未发送。请核对聊天列表。');
  const target=await this.emptyTarget(fresh,rec,live);
  // Two devices can both have taken their snapshots before a single native
  // tab appeared. Only the first intent may perform initial configuration.
  if(!rec.reused&&!rec.configured){
   const setting=digest(JSON.stringify(['new-settings-v1',fresh.id,target.epoch]));
   if(this.ledger.lookupQuestion(setting))rec.reused=true;
   else{
    try{this.ledger.reserveQuestion(setting)('accepted');rec.configured=true}
    catch(e){if(e.code!=='duplicate')throw e;rec.reused=true}
   }
  }
  await this.confirmChoice(b,fresh,rec,live,!rec.reused&&!rec.key);
  const key=this.chatKey(b,fresh);
  rec.key=key;return {key,reused:rec.reused};
 }
 async readyFiles(b,c,rec,connected){
  if(!rec.attachments)return;
  const live=(await this.permitted()).find(x=>x.id===b.id&&!x.paused);
  check(live);
  const channel=(await this.scope(live,false)).chats.find(x=>x.id===c.id&&!x.closed);
  check(channel,409,'closed','原会话已关闭，附件没有发送。');
  checkTarget(rec.target,await this.bridge.fileTarget(channel));
  this.files.inbox.verify(rec.attachments,b,c);
  this.assert();check(connected(),409,'upload','连接中断，附件已暂停。');
 }
 async send(b,c,body,connected){
  check(!b.paused&&!c.closed,409,'closed','助手已暂停或会话已关闭，不能发送。');
  const id=body.id;
  if(body.action==='send'){
   expectInput(typeof body.text==='string'&&body.text.length<=18000&&!body.text.includes('\0'));
   expectInput(uid(id)&&Array.isArray(body.files)&&body.files.length<=20,'每次最多 20 件附件。');
   expectInput(body.intent===undefined||uid(body.intent));
   expectInput(body.retryOf===undefined||uid(body.retryOf)&&!body.intent);
   const hash=digest(JSON.stringify([body.text,body.quote,body.files,body.intent,body.turnKey,body.retryOf]));
   const content=digest(JSON.stringify([body.text,body.quote,body.files.map(f=>[f?.number,f?.seal])]));
   const prior=body.retryOf?this.ops.get(body.retryOf):null;
   if(this.ops.has(id)){
    const old=this.ops.get(id);
    check(old.b===b.id&&old.c===c.id&&old.hash===hash&&old.type==='send',409,'duplicate','这条发送记录已用于其他内容，请核对原会话。');
    return this.delivery(old);
   }
   if(body.retryOf)check(prior?.type==='send'&&prior.b===b.id&&prior.c===c.id&&prior.content===content&&
    !prior.intent&&!prior.admission&&!prior.retried&&!prior.changedEpoch&&prior.status==='refused',
    409,'receipt','仅明确未送达的原消息可以重发，请核对原会话。');
   const extra=await quote(this,b,c,body.quote);
   const outgoing=(extra.text+body.text.trim()).trim();
   const attached=body.files.length||extra.files.length;
   expectInput(outgoing||attached,'请输入消息或选择附件。');
   // Only the exact initiating draft may deliver its first message. A
   // second device may instead have started the conversation in the meantime.
   const first=body.intent?this.ops.get(body.intent):null;
   if(body.intent)check(first?.type==='new'&&first.b===b.id&&first.freshId===c.id&&first.key===this.chatKey(b,c)&&!first.attempt&&!first.sent,
    409,'submitted','请先核对原新对话和发送记录。不能将旧草稿直接续发到这条对话。');
   let target=attached||first||(!c.home&&!c.state&&this.bridge.verifyNew)?await this.bridge.fileTarget(c):null;
   if(!first&&target?.empty)check(!this.first(b,c),409,'occupied','请返回原新对话草稿，核对首次投递。');
   if(first)checkTarget(first.target,target);
   this.assert();
   const attachments=attached?await this.files.inbox.collect(this,b,c,body.files,extra.files,target,connected):null;
   const payload=attached?this.files.inbox.format(attachments,b,c,outgoing,uploadTag):outgoing;
   // An upload may need a new storage handle after a takeover. The
   // original name, number, bytes and resolved quotation must still match.
   const resolved=digest(JSON.stringify([outgoing,attachments?.map(f=>[f.number,f.name,f.hash])]));
   if(prior)check(prior.resolved===resolved,409,'receipt','原附件或引用内容有变化，未重新发送。');
   this.assert();
   if(attachments)await this.readyFiles(b,c,{attachments,target},connected);
   if(first){
    const live=()=>{this.assert();check(connected(),409,'halt','连接已中断，未发送。')};
    const allowed=(await this.permitted()).find(x=>x.id===b.id&&!x.paused);
    check(allowed);
    const current=(await this.scope(allowed,false)).chats.find(x=>x.id===c.id&&!x.closed&&!x.home);
    check(current,409,'occupied','目标对话已改变或关闭。未发出首条消息。');
    await this.emptyTarget(current,first,live);
    await this.confirmChoice(allowed,current,first,live);
    await this.emptyTarget(current,first,live);
   }
   if(!first){
    const live=await this.route(b,c,body.turnKey,connected);
    if(target)checkTarget(target,live);
    if(prior)check(prior.target?.epoch===live.epoch,409,'turn','原会话历史已更换，未发送。');
    target=live;
    if(target.empty)check(!this.first(b,c),409,'occupied','请核对原新对话的首次投递。');
   }
   const now=!!(!first&&target?.working&&target.inject);
   const preview=clean(body.text.trim(),180)||(attached?'附件消息':'引用消息');
   await this.beforeWrite();
   check(connected(),409,'halt','连接中断，草稿已保留。');
   if(prior)check(!prior.retried&&!prior.admission&&prior.status==='refused'&&!prior.changedEpoch,
    409,'receipt','原记录已使用，未重复投递。');
   check(this.alloc(id,{type:'send',b:b.id,c:c.id,status:'checking',at:Date.now(),content,resolved,hash,payload,attachments,target,now,preview,intent:body.intent}),409,'busy','这条消息正在核对。');
   const op=this.ops.get(id);
   try{
    // reserveQuestion is the existing atomic, cross-listener receipt book.
    // An unresolved native call stays occupied, even if its HTTP reply was lost.
    if(first||target?.empty&&!c.home)op.closeFirst=this.ledger.reserveQuestion(this.firstSlot(c,target));
    this.ledger.reserve(digest('send/'+id))('unknown');
    if(first)first.attempt=id;
    if(prior)prior.retried=true;
   }catch(e){op.closeFirst?.('refused');this.ops.delete(id);throw e}
  }
  const rec=this.ops.get(id);
  check(rec&&rec.type==='send'&&rec.b===b.id&&rec.c===c.id,409,'receipt','未查到匹配的收件记录，请核对原对话。');
  if(body.action==='replay'&&(rec.admission||!['unknown','unproven'].includes(rec.status)||!rec.payload))return this.delivery(rec);
  this.assert();
  if(body.action==='replay'){
   await this.readyFiles(b,c,rec,connected);await this.beforeWrite();
   check(connected(),409,'halt','连接已中断，未发送。');
  }
  try{
   rec.status=await this.bridge.send(c,rec.payload,rec.req,body.action==='replay',rec.target,rec);
   rec.admission=rec.status;
   if(rec.intent){const first=this.ops.get(rec.intent);if(first)first.sent=true}
  }catch(e){
   if(body.action==='send'&&e.code==='rejected'){
    rec.status='refused';rec.payload=null;
    if(rec.intent&&body.action==='send'){const first=this.ops.get(rec.intent);if(first)delete first.attempt}
    throw e;
   }
   rec.status='unknown';rec.checked=Date.now();rec.mismatch=e.code==='uncertain';
  }finally{
   if(rec.closeFirst){rec.closeFirst(rec.status);delete rec.closeFirst}
  }
  return this.delivery(rec);
 }
 // Only reuse the expensive parsing of an identical source. The full live
 // session, bot permissions, conversation and history are checked each time.
 // Neither a grant, a request, a payload nor any data bytes are prefetched.
 async servePart(b,c,body,raw,find,connected){
  const chunk=body.offset!==undefined&&body.view===undefined;
  const proof=chunk?digest(JSON.stringify([this.epoch,b.id,b.name,c.id,body.action,body.item,body.message,body.stamp,body.file,raw])):'';
  const cached=chunk&&this.lastDownload?.proof===proof&&!this.lastDownload.file?.parents;
  const f=cached?this.lastDownload.file:find();
  this.assert();check(connected(),409,'halt','下载已中断。');
  // Files.serve always re-opens with NOFOLLOW. Owner, path, version, size and
  // the descriptor must match the authorized file before AND after reading.
  const result=f.directory?await directories.serve(this,f,body):await this.files.serve(f,body);
  this.assert();check(connected(),409,'halt','下载已中断。');
  if(chunk)this.lastDownload=!f.parents&&body.offset+result.data.length<f.size?{proof,file:f}:null;
  return this.picture(b,c,body,result);
 }
 onSelection(allowed){
  if(this.saved)this.pruneOffice(allowed);
  if(this.saved&&[...this.allow].some(([id,name])=>!allowed.some(b=>b.id===id&&b.name===name)))this.changed=true;
 }
 async act(body,connected=()=>true,share=()=>{}){
  this.assert();const a=body.action;
  if(a==='catalog'||a==='snapshot')await this.restore();
  if(a==='catalog')return {bots:await this.catalog(),notice:this.notice};
  if(a==='grantBots'){
   expectInput(body.save===true);
   const rows=await this.bridge.bots();this.assert();
   expectInput(Array.isArray(body.keys)&&body.keys.length<=rows.length&&new Set(body.keys).size===body.keys.length);
   const allowed=rows.filter(b=>body.keys.includes(this.botKey(b)));
   check(allowed.length===body.keys.length);
   await this.beforeWrite();check(connected());
   this.restored=true;this.saved=false;this.notice='';this.lastDownload=null;this.directoryGrants?.clear();this.dirZip=null;this.files.inbox?.close(this);this.allow.clear();this.index.clear();this.epoch++;
   try{this.preferences?.save(allowed)}
   catch(e){this.officeSlots.clear();this.ops.clear();this.notice='上次保存没有完成。请重新选择并保存。';throw e}
   this.pruneOffice(allowed);this.saved=true;this.allow=new Map(allowed.map(b=>[b.id,b.name]));share(allowed);
   for(const [k,op] of this.ops)if(!this.allow.has(op.b)||op.type==='decision')this.ops.delete(k);
   return this.snapshot();
  }
  if(a==='snapshot')return this.snapshot(body.deskView===true);
  check(body.epoch===this.epoch,409,'access','助手权限已变化，请刷新。');
  const b=(await this.permitted()).find(x=>this.botKey(x)===body.bot);
  check(b);
  if(['file','chatFile'].includes(a))expectInput(!Object.keys(body).some(k=>/path|ref|url|name/i.test(k))&&typeof body.file==='string'&&/^[\w-]{28}$/.test(body.file));
  if(a==='newOptions')return this.newOptions(b,body);
  const needs=['item','guard','file','prepare','deliverReply','checkAnswer'].includes(a);
  // 仅限已通过登录和助手授权的答复预检、手动重核。真实断线和撤权仍由原流程遮蔽。
  const checking=a==='prepare'||a==='item'&&!!body.stamp;
  const {chats,rows,itemsFailed}=await this.scope(b,needs,checking);
  if(itemsFailed)throw new Failure(409,'recheck','暂时无法读全事项列表，请重新核对。');
  if(a==='new'){check(!b.paused);return this.newChat(b,chats,body,connected)}
  const c=chats.find(c=>this.chatKey(b,c)===body.chat);check(c);
  if(a==='chat')return this.chat(b,c,pagesBack(body),body.lookup);
  if(a==='tuning')return this.tuning(c);
  if(a==='setTuning')return this.setTuning(b,c,body,connected);
  if(a==='command')return this.command(b,c,body,connected);
  if(a==='chatFile'){
   const r=await this.bridge.read(c,pagesBack(body));
   check(!r.orcaSessionId||r.orcaSessionId===c.id);
   await this.files.snapshots?.prime(r.items);
   return this.servePart(b,c,body,r,()=>{
    const all=exposure(this,b,c,r).files,f=all.get(body.file)||directories.child(this,all,body.file);
    check(f&&f.source===body.message);return withPeers(f,all.values());
   },connected);
  }
  if(a==='openUpload'||a==='appendUpload'){
   check(!c.closed&&!b.paused,409,'closed','助手已暂停或会话已关闭，不能上传。');
   check(Object.keys(body).every(k=>['epoch','bot','chat','item','back','human','action','upload',...(a==='openUpload'?['name','size','type','mime']:['offset','bytes','sha256'])].includes(k)),400,'input','附件参数无效，不能指定本机路径。');
   if(a==='openUpload')expectInput([body.mime,body.type].every(v=>v==null||typeof v==='string'&&v.length<=4096),'文件类型信息过长。');
   const dest=a==='openUpload'?await this.bridge.fileTarget(c):null;
   await this.beforeWrite();check(connected(),409,'upload','连接已中断。');
   return dest?this.files.inbox.open(this,b,c,body,dest):this.files.inbox.append(this,b,c,body);
  }
  if(a==='send'||a==='replay')return this.send(b,c,body,connected);
  // Former UI versions offered another delivery after a failed *turn*.
  // A processing error never authorizes a second delivery.
  if(a==='redo')throw new Failure(409,'receipt','已接收或结果不明的消息不能重新投递，请查询发送结果。');
  check(needs);
  const record=rows.find(i=>i.chat.id===c.id&&this.itemKey(b,c,i)===body.item);check(record,403,'denied','事项已移出当前范围或权限有变，请刷新列表。');
  const note=a==='item'&&body.deskNote!==undefined;
  const currentNote=i=>displays.owned(b,c,i)&&body.deskNote===displays.stamp(this,b,c,i);
  if(note&&!currentNote(record))return {stale:true};
  let v;
  try{v=await this.detail(b,c,record,chats)}
  catch(e){
   this.assert();
   if(checking&&['offline','limit','native'].includes(e.code))throw new Failure(409,'recheck','暂时无法读取原题，请重新核对。若仍失败，请在 Orca 检查事项和访问权限。');
   throw e;
  }
  const i=v.item;
  if(note){
   if(!currentNote(i))return {stale:true};
   const still=(await this.permitted()).find(x=>x.id===b.id&&x.name===b.name);
   this.assert();check(still&&!still.paused&&connected()&&body.epoch===this.epoch,409,'access','助手权限已变化，请刷新。');
   return {key:this.itemKey(b,c,i),proof:body.deskNote,note:displays.recent(b,c,v,Date.now())};
  }
  if(a==='item'){
   if(checking&&(body.stamp!==this.stamp(i)||record.version!==i.version))throw stale();
   return this.publicItem(b,c,v);
  }
  if(a==='checkAnswer')return replies.checkResult(this,b,c,v,body);
  if(body.stamp!==this.stamp(i)||['prepare','deliverReply'].includes(a)&&record.version!==i.version)throw stale();
  if(a==='file'||a==='guard'){
   if(a==='guard')return {files:this.files.references(this,b,c,v).map(f=>f.id),pending:active(i)};
   return this.servePart(b,c,body,v,()=>{
    const {rows,roots}=this.files.collect(this,b,c,v),f=rows.find(f=>f.id===body.file);if(f)return withPeers(f,rows);
    const all=new Map(roots.map(r=>[r.id,r])),d=all.get(body.file)||directories.child(this,all,body.file);
    // 事项里的文件夹只供浏览和逐个下载，不提供打包。
    check(d,409,'file','文件或文件夹有变化，请重新打开事项。');
    if(d.directory)expectInput(body.view==='list');
    return withPeers(d,all.values());
   },connected);
  }
  const q=sanitizeQ(v,b,c);if(!active(i)||!q)throw stale();
  if(a==='deliverReply')return replies.deliver(this,b,c,v,body,connected);
  check(a==='prepare');
  return replies.prepare(this,b,c,v,q,body,formatAnswer(q,body));
 }
}
module.exports={Session,active,formatAnswer};
