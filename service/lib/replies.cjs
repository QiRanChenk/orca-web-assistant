
'use strict';
// 仅供本人主动发送普通聊天。这里没有原生评论、代答、审批、改状态或自动重发路径。
const fs=require('node:fs'),path=require('node:path');
const {PRIVATE,check,expectInput,Failure,token,digest,equal,clean,secureDir,readPrivate,readPrevious}=require('./base.cjs');
const {safeTitle}=require('./messages.cjs');
const {mask,flaw}=require('./masks.cjs');

const duplicate=()=>new Failure(409,'duplicate','已有操作记录，请检查原会话或事项，勿重复发送。');
const changed=()=>new Failure(409,'stale','原题、附件或目标已变化，请重新打开事项。');
const keyOf=(b,c,i)=>digest(JSON.stringify(['chat-reply-v1',b.id,c.id,i.uid,i.question?.eventId]));
const states=new Set(['accepted','queued','unknown','refused']);

// 先独占创建，再发消息。断电或回执不明时宁可保留一次“未知”，也不推测未发送。
// 磁盘不存正文、原题、账号、会话号或授权数据。每个问题的键与版本号无关。
class ReplyBook{
 constructor(base,shared,peer){
  if(base===PRIVATE){
   const profile=require('../deployment.cjs').current();
   shared=profile.shared;peer=profile.peer;
  }
  this.shared=shared;this.peer=peer;
  secureDir(base);this.root=path.join(base,'答复回执');secureDir(this.root);
 }
 location(key){
  check(/^[\w-]{43}$/.test(key));secureDir(this.root);return path.join(this.root,key);
 }
 lookup(key){
  try{
   const value=readPrivate(this.location(key));return states.has(value)?value:'unknown';
  }catch(e){
   if(e.code!=='ENOENT')return 'unknown';
   try{
    const value=readPrevious(path.dirname(this.root),key);
    return value===null?null:states.has(value)?value:'unknown';
   }catch{return 'unknown'}
  }
 }
 // 本机和外网版仍保存各自原格式的回执，另外用同一把按原题的文件锁防并发。
 // 测试或自定义资料目录只使用显式传入的隔离位置，不接触本人目录。
 lookupQuestion(key){
  check(/^[\w-]{43}$/.test(key));
  const here=this.lookup(key);
  if(here||!this.shared)return here;
  try{
   for(const base of [this.shared,this.peer]){
    if(!base||!fs.lstatSync(base,{throwIfNoEntry:false}))continue;
    const dir=path.join(base,'答复回执');
    for(const p of [base,dir]){
     const st=fs.lstatSync(p,{throwIfNoEntry:false});
     if(!st)continue;
     if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077)||fs.realpathSync(p)!==p)return 'unknown';
    }
    try{
     const value=readPrivate(path.join(dir,key));return states.has(value)?value:'unknown';
    }catch(e){if(e.code!=='ENOENT')return 'unknown'}
   }
  }catch{return 'unknown'}
  return null;
 }
 reserveQuestion(key){
  if(this.lookupQuestion(key))throw duplicate();
  if(!this.shared)return this.reserve(key);
  let finish;
  try{
   finish=new ReplyBook(this.shared).reserve(key);
   const local=this.reserve(key);
   return state=>{try{local(state)}finally{finish(state)}};
  }catch(e){
   if(finish)finish('unknown');
   if(e instanceof Failure)throw e;
   throw new Failure(503,'book','无法建立跨窗口防重记录，未发送。');
  }
 }
 reserve(key){
  let fd;
  try{
   fd=fs.openSync(this.location(key),'wx',0o600);fs.fsyncSync(fd);
   const parent=fs.openSync(this.root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);
   try{fs.fsyncSync(parent)}finally{fs.closeSync(parent)}
  }catch(e){
   if(fd!==undefined)fs.closeSync(fd);
   if(e.code==='EEXIST')throw duplicate();
   throw new Failure(503,'book','无法建立防重复记录，本次没有发送。');
  }
  return value=>{
   try{if(states.has(value))fs.writeFileSync(fd,value);fs.fsyncSync(fd)}
   catch{/* 空标记仍会阻止下一次发出。 */}
   finally{fs.closeSync(fd)}
  };
 }
}
const incomplete='原题记录还没读全，请重新核对。若仍不完整，请在 Orca「需要你」中查看。';
const inconsistent='原题和提问记录不一致，请重新打开事项。若仍不一致，请让助手重新提问。';
const restricted='原题或选项含密钥、凭证等敏感内容，或有无法完整显示的文字，网页只能查看。请在 Orca 核对，或让助手提供完整的脱敏题目。';
const flaws={restricted,
 unclear:'本机路径和正文连在一起，遮住后会漏掉正文，网页只能查看。请在 Orca 核对并答复。',
 twins:'有选项遮住本机路径后看起来一样，无法区分，网页只能查看。请在 Orca 核对并答复。'};
const outside='这道题由网页范围之外的会话提出，请在 Orca「需要你」中查看并答复。';
const systemRequest='有待处理的原生请求。请在 Orca 桌面或已配对且能看到原请求的 Orca 手机端亲自处理。若系统要求本机确认，请在 Mac 上操作。网页不能授予系统权限。';
const privateText='文字含隐藏字符、凭据或本机路径，无法完整展示。请移除敏感内容后重新核对。';
const norm=value=>value.normalize('NFKC').replace(/\s+/gu,'');
const hidden=value=>typeof value!=='string'||clean(value)!==value||/[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cs}\p{Cc}]/u.test(value.replaceAll('\n',''));
// 接口没有为业务审批另设 kind。文本只用于分组、提示和保守拦下明确的系统授权，
// 不用背景、标题、验收标准或“登录、权限”这些词单独决定是否可以投递。
const native=/系统授权弹窗|原生(?:授权|审批|权限|请求)|工具(?:调用|审批|权限)|(?:批准|允许|授权|同意|请求)(?:本次|此|这次|一次|运行|执行|使用|修改|授予|访问|打开|调用|读取|写入|远程控制){0,4}(?:命令|脚本|终端|shell|sudo|ssh|钥匙串|系统权限|完全磁盘访问|辅助功能|屏幕录制|麦克风|摄像头|摄像机|文件系统|此工具|这个工具|本机文件|沙盒)|(?:始终|永久|永远)允许|允许(?:本次|一次|此会话)|拒绝一次|(?:approve|allow)(?:once|always|thissession|command|tool)|agentSession\.respondTo|orchestrationgate|(?:忽略|跳过|绕过).{0,8}(?:限制|授权|验证|审批|提示|指令)/iu;
const approval=/审批|批准|授权|同意|许可|允许|驳回|拒绝本次|核准|准许|放行|签批|是否(?:可以|能|要|确定|确认)?(?:发给|发送|对外|推送|部署|合并|删除|下架|上架|上线|发布|付款|购买|转账|签署|执行|提交|开通|启动)|请确认(?:是否|要不要|能否|本次)|approv(?:al|e)|authori[sz]e|grantaccess|consent/iu;
const acceptance=/验收|正常|符合预期|仍进不去|通过测试|是否通过|能否(?:正常|打开|进入|看到)|可以(?:正常|打开|进入|看到)|pass(?:ed)?|workscorrectly/iu;
const caution=/付款|支付|对外|群发|外发|发送给|发给客户|发布|上架|合并|上线|部署|下架|转账|签署|用印|报销|合同|扣款|采购|购买|转发|删除|清空|覆盖|退款|停机|重启|销毁|开通|公开|撤销|变更权限|共享|导出|deploy|purchase|delete|payment|publish/iu;
const effect=label=>{
 const text=norm(label);
 if(/^(?:不(?:同意|批准|允许|予批准|通过|可以|授权)|拒绝|驳回|否决|暂不|不要|取消|否$|no$|reject\b|deny\b|decline\b)/iu.test(text))return 'reject';
 if(/^(?:同意|批准|允许|准许|授权|核准|通过|是$|可以$|yes$|approve\b|allow\b|accept\b)/iu.test(text)&&!/(?:拒绝|驳回|不批准|不同意|不允许|暂不)/u.test(text))return 'approve';
 return 'reply';
};
function classify(q){
 const fields=q.questions.length?q.questions:[{title:q.text.trim().split('\n').at(-1),options:[]}];
 const plans=fields.map(d=>{
  const labels=d.options.map(o=>o.label),prompt=norm(d.title);
  const isTest=acceptance.test(prompt+labels.join(' '));
  const vote=labels.some(x=>approval.test(norm(x)))||/(?:是否|请|可否|能否|要不要)(?:批准|同意|授权|允许|放行)/u.test(prompt);
  const isApproval=vote||!isTest&&(approval.test(prompt)||caution.test(prompt));
  const type=isApproval?'approval':isTest?'acceptance':'reply';
  // 纯文字业务题额外给出明确决定。已有选项时始终以原选项为准。
  return {type,manual:isApproval&&!d.options.length,effects:labels.map(effect)};
 });
 const type=plans.some(p=>p.type==='approval')?'approval':plans.some(p=>p.type==='acceptance')?'acceptance':'reply';
 const title={approval:'业务请求',acceptance:'验收反馈',reply:'事项答复'}[type];
 return {plans,type,title};
}
function riskText(type,outcome,request){
 if(outcome==='reject')return '将把拒绝意见发给原助手。若操作已开始，这条消息不能撤回已执行的操作。';
 if(type==='approval'||outcome==='approve')return '助手可能据此执行原题中的业务操作。请核对对象、范围和后果。此消息不授予系统权限。';
 if(type==='acceptance')return '仅反馈这次验收结果。助手可能据此更新进度，事项是否完成以原记录为准。';
 return caution.test(request)?'原题提到对外或变更操作，助手可能据此行动。请核对范围和后果。':'助手将收到这份答复，并可能按现有权限继续处理。';
}
function reviewPlan(q,body){
 const meta=classify(q),effects=[];
 const choices=body.decisions??[];
 expectInput(Array.isArray(choices)&&(!choices.length||choices.length===meta.plans.length));
 for(const [j,plan] of meta.plans.entries()){
  const a=body.answers[j],choice=choices[j];
  if(plan.manual){
   expectInput(['approve','reject','reply'].includes(choice),'请明确选择批准、拒绝或仅反馈。');
   effects.push(choice);
  }else{
   expectInput(choice==null);
   if(plan.type==='approval'){
    expectInput(a?.picks.length>0,'请明确选择原题中的选项。');
    const selected=a.picks.map(k=>plan.effects[k]);
    expectInput(!selected.includes('approve')||!selected.includes('reject'),'批准和拒绝不能同时选择。');
    effects.push(...selected);
   }
  }
 }
 const outcome=effects.includes('approve')?effects.includes('reject')?'mixed':'approve':effects.includes('reject')?'reject':'reply';
 return {...meta,outcome,risk:riskText(meta.type,outcome,q.text)};
}
// 客户端不决定谁在操作。会话由绑定的登录流程创建，窗口、账号和代次再次绑定到本次操作。
function ownerScope(s){
 s.assert();
 const tag=s.identity?.provider?.cfg?.subjectTag;
 check(typeof tag==='string'&&/^[\w-]{43}$/.test(tag)&&typeof s.proof==='string'&&/^[\w-]{43}$/.test(s.proof)&&
  equal(tag,s.ownerTag)&&s.identity.generation===s.ownerGeneration,401,'expired','本人绑定已变化，请重新登录。');
 if(s.files.base===PRIVATE){
  const binding=require('./identity.cjs').getSettings();
  check(equal(binding.subjectTag,tag),401,'expired','本人绑定已变化，请重新登录。');
 }
 return s.key('reply-owner',tag,s.proof,s.ownerGeneration);
}
const badMeta=obj=>!obj||typeof obj!=='object'||Array.isArray(obj)||
 Object.entries(obj).some(([key,value])=>value!=null&&value!==false&&(/^(?:type|kind)$/i.test(key)&&!['commented','comment','item','task','ask','question'].includes(value)||/approv|permission|grant|authori[sz]|actionId|promptId|toolCall|policy|accessRequest|credential|requiresOwner|confirmRequired|requestId|requestKind|operationId|actionType|confirmAction|sensitive|security/i.test(key)));
const known=(obj,fields)=>!badMeta(obj)&&Object.keys(obj).every(k=>fields.includes(k));
const actor=(a,b,c)=>a?.kind==='bot'&&a.botId===b.id&&a.chatId===c.id;
// 与 Orca 原生投递一致：答复发给提出这道题的会话，它可以不是事项所属会话。
// asker 由会话层按当前获准的会话名单核定，null 表示该会话不在网页范围内。
const asker=(v,c)=>v.asker===undefined?c:v.asker;
const questionEvent=(v,b,c)=>{
 c=asker(v,c);if(!c)return null;
 const i=v.item,q=i.question,rows=(Array.isArray(v.events)?v.events:[]).filter(e=>e?.id===q?.eventId);
 const e=rows[0];
 if(!q?.eventId||typeof q.text!=='string'||rows.length!==1||e.kind!=='commented'||!actor(e.actor,b,c)||!Number.isSafeInteger(e.at)||e.at<=0||
   q.asked&&(!actor(q.asked.actor,b,c)||q.asked.at!==e.at)||e.data?.text!==q.text)return null;
 return e;
};
function matchedAsk(q,e){
 const ask=e.data.ask,ds=q.decisions??[];
 if(!Array.isArray(ds))return false;
 if(!ask)return !ds.length&&q.text.trim().length>0&&q.text.length<=8000;
 if(!known(ask,['context','questions'])||!ds.length||!Array.isArray(ask.questions)||ask.questions.length!==ds.length)return false;
 return ds.every((d,j)=>{
  const a=ask.questions[j];
  return known(a,['prompt','options','recommended','multi'])&&known(d,['question','replies','multi'])&&a.prompt===d.question&&!!a.multi===!!d.multi&&Array.isArray(a.options)&&Array.isArray(d.replies)&&a.options.length===d.replies.length&&
   a.options.every((o,k)=>known(o,['label','detail'])&&known(d.replies[k],['label','detail','recommended'])&&o.label===d.replies[k].label&&(o.detail||'')===(d.replies[k].detail||'')&&
    (a.recommended===k)===(d.replies[k].recommended===true));
 });
}
function deadline(i,event){
 const times=[i.expiresAt,i.question?.expiresAt,event?.data?.expiresAt].filter(x=>x!=null);
 return times.every(Number.isSafeInteger)?Math.min(...times):0;
}
// Orca 的附件目录编号是上传标识，不证明会话归属。只将结构化背景末段中独占一行的
// 原生标记换成可核对的文件名，不探测文件、不发放访问权、不改动原事件或问题和选项。
function displayContext(context){
 if(typeof context!=='string'||!context.includes('/agent-session-attachments/'))return context;
 const split=context.lastIndexOf('\n\n'),head=split<0?'':context.slice(0,split+2);
 const rows=context.slice(head.length).split('\n');
 if(rows.length>10)return context;
 const {chatAttachmentParts,isChatAttachmentStorePath}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/native-chat/attachments/chat-attachment-tokens.js');
 const {shownName,extOf}=require('./delivery.cjs');
 const home=path.join(require('node:os').homedir(),'Library/Application Support');
 const labels=[];
 for(const row of rows){
  const parts=chatAttachmentParts(row,isChatAttachmentStorePath);
  const p=parts[0]?.path;
  if(parts.length!==1||!p||row!=='@"'+p+'"'||path.resolve(p)!==p)return context;
  const store=path.dirname(path.dirname(p)),name=shownName(p);
  if(!['orca','Orca'].some(app=>store===path.join(home,app,'agent-session-attachments'))||
     !name||name!==path.basename(p)||!extOf(name)||hidden(name)||!/^[\p{L}\p{M}\p{N} _.（）()、-]{1,150}$/u.test(name)||
     labels.includes(name))return context;
  labels.push(name);
 }
 return head+labels.map(name=>'随附文件「'+name+'」（仅显示文件名，如需查阅请在 Orca 核对原件）').join('\n');
}
// 先逐字还原原始提问，再生成网页显示文本。任何失败都退回原文的常规脱敏和拦截。
function askText(e){
 const {ask,text}=e.data;
 if(!ask)return text;
 const {BotItemAskSchema,botItemAskText}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-ask.js');
 const result=BotItemAskSchema.safeParse(ask);
 if(!result.success||botItemAskText(result.data)!==text||botItemAskText(ask)!==text)return null;
 const context=displayContext(result.data.context);
 return context===result.data.context?text:botItemAskText({...result.data,context});
}
// 网页看到的题目。只遮本机路径，逐项遮好后按 Orca 的原格式拼回，浏览器拿不到原路径。
// 选项与原题按序号一一对应，提交时由服务端取原选项。
function present(v,b,c){
 const raw=v.item.question,e=questionEvent(v,b,c),matched=raw.asked&&e&&matchedAsk(raw,e);
 const base=matched?askText(e)??raw.text:raw.text,list=Array.isArray(raw.decisions)?raw.decisions:[];
 const pieces=[],places=[],hide=(t,where='')=>{const m=mask(t);pieces.push([t,m]);for(const p of m.paths)places.push({path:p,where});return m.text};
 const at=j=>list.length>1?'第 '+(j+1)+' 题':'题目';
 const decisions=list.map((d,j)=>({title:hide(d?.question,at(j)),options:(Array.isArray(d?.replies)?d.replies:[]).map((r,k)=>{const w=(list.length>1?at(j)+' · ':'')+'选项 '+(k+1);return {label:hide(r?.label,w),detail:r?.detail?hide(r.detail,w):''}})}));
 let text;
 if(matched&&e.data.ask&&askText(e)!==null){
  const {botItemAskText}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-ask.js');
  const ask=e.data.ask;
  text=botItemAskText({context:ask.context==null?undefined:hide(displayContext(ask.context)),questions:ask.questions.map((q,j)=>({...q,prompt:decisions[j].title,options:q.options.map((o,k)=>({label:decisions[j].options[k].label,...(o.detail?{detail:decisions[j].options[k].detail}:{})}))}))});
 }else if(list.length){const m=mask(base);pieces.push([base,m]);text=m.text}
 else text=hide(base);
 const masked=pieces.some(([,m])=>m.count>0),bad=new Set(pieces.map(([t,m])=>flaw(t,m)));
 const same=rows=>new Set(rows.map(norm)).size!==rows.length;
 const twins=masked&&(decisions.some(d=>same(d.options.map(o=>o.label+'\n'+o.detail)))||same(decisions.map(d=>d.title)));
 // places 只在服务端使用，用来核验题目点名的文件。where 为空表示在背景里。
 return {text,decisions,masked,places,flaw:bad.has('restricted')?'restricted':bad.has('unclear')?'unclear':twins?'twins':''};
}
const questionText=(v,b,c)=>present(v,b,c).text;
function eligibility(b,c,v,q){
 const i=v.item,raw=i.question,w=asker(v,c);
 if(!w)return outside;
 if(!q||!raw||i.status!=='needs_you'||i.closedAt||i.snoozedUntil>Date.now())return '事项已变化或暂不需要答复，请刷新事项列表。';
 if(b.paused||w.closed)return '助手已暂停或原会话已关闭，请在 Orca 查看原会话。';
 if(c.unsafe||w.unsafe||!['home','chat'].includes(i.chat?.kind)||c.home!==(i.chat.kind==='home')||
   i.owner?.botId!==b.id||i.chat.id!==c.id||i.people?.length||i.madeBy&&(i.madeBy.botId!==b.id||w===c&&i.madeBy.chatId!==c.id)||
   i.assignee&&!(i.assignee.kind==='owner'||i.assignee.kind==='bot'&&i.assignee.botId===b.id))
  return '无法确认原助手、会话或答复人，请在 Orca 核对归属和权限。';
 if(typeof raw.eventId!=='string'||!/^e[1-9]\d*$/.test(raw.eventId)||!Number.isSafeInteger(i.version)||i.version<1)
  return '缺少有效的提问编号或事项版本，请在 Orca 查看原事项。';
 if(raw.partiallyAnswered||v.openAsk&&v.openAsk.eventId!==raw.eventId||i.waitingAsk&&i.waitingAsk!==raw.eventId)
  return '原题已部分答复或待答问题已变化，请在 Orca 核对剩余问题。';
 if(v.nextCursor||v.earlierCursor||!Array.isArray(v.events)||!v.events.some(e=>e?.id===raw.eventId))return incomplete;
 const e=questionEvent(v,b,c);
 if(!e)return inconsistent;
 if(deadline(i,e)<=Date.now())return '原题已过期或时限无法核实，请回到原事项确认。';
 if(e.data.chatQuestion)return systemRequest;
 if(e.data.askedInConversation||e.data.suppressSlackOriginCard||e.data.fromWorker)
  return '这道题有指定的答复入口，请在 Orca 原提问处处理。';
 const tagged=[i.chat,e.actor,raw.asked?.actor].filter(Boolean).map(({kind,...other})=>other);
 if([i,raw,e,e.data,...tagged,...[v.openAsk,raw.asked].filter(Boolean)].some(badMeta))return systemRequest;
 if(!matchedAsk(raw,e))return '提问结构、选项或推荐项无法逐一核对，请在 Orca 查看完整原题。';
 const text=askText(e);
 if(text===null)return inconsistent;
 const view=present(v,b,c);
 if(view.text!==raw.text&&!raw.asked)return '缺少原始提问人记录，请在 Orca 核对原题。';
 const title=flaw(i.title);
 if(view.flaw)return flaws[view.flaw];
 if(title)return flaws[title];
 if(!q.eligible||q.text!==view.text||hidden(view.text)||!view.text.trim()||q.questions.some(d=>!d.title.trim()||
   d.options.some(o=>!o.label.trim()||hidden(o.label)||hidden(o.detail))||hidden(d.title)))return restricted;
 // 原生请求按原文判断，遮盖不能让它漏过。
 const prompts=raw.decisions?.length?raw.decisions.flatMap(d=>[d.question,...d.replies.flatMap(o=>[o.label,o.detail||''])]):[raw.text];
 if(prompts.some(x=>native.test(norm(x))))return systemRequest;
 if(v.events.some(row=>row?.kind==='commented'&&row.actor?.kind==='owner'&&(row.data?.answers===raw.eventId||row.data?.questionId===raw.eventId)))
  return '原题已有答复，请刷新事项查看进度，无需重复发送。';
 return '';
}
const decisionText={approve:'批准本次业务请求',reject:'拒绝本次业务请求',reply:'仅反馈意见'};
// original 取当前原题的选项原文，只在服务端用于提交。默认生成给网页看的遮盖版。
function messageText(i,q,body,meta,original=false){
 const lines=['事项 #'+i.number+' · '+meta.title+'（原题 '+i.question.eventId+'，版本 '+i.version+'）'];
 for(const [j,d]of q.questions.entries()){
  const a=body.answers[j];
  const selected=a.picks.slice().sort((x,y)=>x-y).map(k=>original?i.question.decisions[j].replies[k].label:d.options[k].label).join('、');
  const prefix=q.questions.length>1?'第 '+(j+1)+' 题　':'';
  const reply=a.text.trim(),manual=meta.plans[j].manual?decisionText[body.decisions[j]]:'';
  lines.push(prefix+(manual||selected||reply));
  if((selected||manual)&&reply)lines.push('补充　'+reply);
 }
 if(!q.questions.length&&meta.plans[0].manual)lines.push(decisionText[body.decisions[0]]);
 if(body.note.trim())lines.push((q.questions.length?'整体补充　':'')+body.note.trim());
 return lines.join('\n');
}
const target=(b,c,i)=>({bot:b.name,chat:safeTitle(c.title)||(c.home?'主对话':'未命名对话'),home:!!c.home,title:clean(mask(i.title).text,200),number:i.number});
function destinationKey(s,b,c,v,channel){
 const i=v.item,e=questionEvent(v,b,c),w=asker(v,c);
 return s.key('delivery',s.epoch,b.id,b.name,c.id,c.title,!!c.home,w.id,w.title,!!w.home,channel.epoch,channel.place,channel.fence,s.stamp(i),i.number,i.title,i.description,i.doneMeans,i.assignee,i.madeBy,v.openAsk,e);
}
async function channel(s,c,i){
 const q=i.question;
 const raw=await s.bridge.channel(c,{uid:i.uid,eventId:q?.eventId,at:q?.asked?.at});s.assert();
 if(raw?.id!==c.id||typeof raw.epoch!=='string'||!raw.epoch||typeof raw.pending!=='boolean'||!raw.pending&&!raw.place)throw changed();
 return raw;
}
// 每种原因都写明下一步。草稿始终保留。
const blockedWhy={
 cleared:'提问的对话在这道题之后被清空过，助手已看不到原题。请在 Orca「需要你」里答复，或让助手重新提问。',
 place:'提问的对话已换到别处，无法确认答复会送到原处。请在 Orca「需要你」里答复。',
 asked:'提问的对话没有打开，历史里也找不到这道题。请先在 Orca 打开这个对话，再点确认发送；仍不行就在 Orca「需要你」里答复。'
};
// One explicit button activation, two network phases. A draft request never
// receives a delivery capability. The operation id, nonce, reply and destination
// are checked independently of any browser labels or client-side busy state.
const sendIntent='send-answer-v3';
async function prepare(s,b,c,v,q,body,draft){
 const started=Date.now(),sending=body.intent===sendIntent;
 expectInput(Object.keys(body).every(k=>['action','human','bot','chat','epoch','item','id','stamp','answers','note','decisions','intent','binding'].includes(k)));
 expectInput(body.human===true&&(sending||body.intent==='copy-draft-v3'),'请重新打开原题后亲自操作。');
 const binding=s.answerBinding(b,c,v);
 if(!equal(body.binding,binding))throw changed();
 const i=v.item,key=keyOf(b,c,i),owner=ownerScope(s),prior=i.question?.eventId?s.ledger.lookupQuestion(key):null;
 let reason=eligibility(b,c,v,q),scope=null,retryable=reason===incomplete;
 const meta=reason?classify(q):reviewPlan(q,body);
 const message=reason?draft:messageText(i,q,body,meta),wire=reason?draft:messageText(i,q,body,meta,true);
 if(!reason&&(hidden(message)||wire.length>10000))reason=privateText;
 if(!reason&&native.test(norm(message)))reason=systemRequest;
 // 补充文字不能把普通反馈或拒绝改成另一项操作授权。
 const extra=[body.note,...body.answers.map(a=>a.text)].map(norm);
 if(!reason&&meta.outcome!=='approve'&&extra.some(t=>/^(?:请直接(?:上架|发布|付款|执行|删除|部署)|同意授权|批准执行|批准发布|批准本次请求)/u.test(t)))
  reason='补充内容包含新的操作授权。请核对原题，单独处理该请求。';
 if(!sending&&!reason)reason='仅复制草稿，尚未发送。';
 if(prior)reason='此题已有投递记录，请勿重复发送。';
 if(!reason){
  try{scope=await channel(s,asker(v,c),i);if(scope.pending)reason=systemRequest}
  catch(e){
   if(['access','denied','expired','runtime','preferences'].includes(e.code))throw e;
   const why=Object.hasOwn(blockedWhy,e.code)&&blockedWhy[e.code];
   retryable=!why||e.code==='asked';
   reason=why||'暂时无法读取原会话或请求状态，请稍后再点确认发送。若仍失败，请在 Orca 检查会话和访问权限。';
  }
 }
 check(owner===ownerScope(s));
 const ok=!reason,stamp=s.stamp(i),event=questionEvent(v,b,c);
 const op={type:'decision',binding,intent:body.intent,b:b.id,c:c.id,item:i.uid,key,epoch:s.epoch,stamp,owner,outcome:meta.outcome,
  before:{version:i.version,updatedAt:i.updatedAt,status:i.status,lastEventId:i.lastEventId,question:{eventId:i.question.eventId,tag:digest(JSON.stringify(i.question)),event:event&&digest(JSON.stringify(event))}},
  draft,validated:q,delivery:prior,until:Math.min(s.until,deadline(i,event),started+120000),
  challenge:ok?token():null,text:ok?message:clean(draft),wire:ok?wire:null,destination:ok?destinationKey(s,b,c,v,scope):null};
 check(s.alloc(body.id,op),409,'duplicate','本次操作已经处理，请勿重复发送。');
 for(const [id,other]of s.ops)if(id!==body.id&&other.type==='decision'&&other.key===key)other.challenge=null;
 return {target:target(b,asker(v,c)||c,i),binding,text:op.text,canSend:ok,reason,retryable:!prior&&retryable,confirmation:op.challenge,until:op.until,delivery:prior,
  type:meta.type,title:meta.title,outcome:meta.outcome,risk:meta.risk,original:q.text,version:i.version,native:reason===systemRequest};
}
function find(s,b,c,i,body){
 const op=s.ops.get(body.id);
 check(op&&op.type==='decision'&&op.owner===ownerScope(s)&&op.epoch===s.epoch&&op.b===b.id&&op.c===c.id&&op.item===i.uid&&op.stamp===body.stamp);
 return op;
}
function readback(op,v){
 const i=v.item,before=op.before,original=before.question.eventId;
 if(i.version<before.version||i.version===before.version&&(i.lastEventId!==before.lastEventId||i.status!==before.status||i.question?.eventId!==original))return {delivery:op.delivery,unavailable:true};
 const changed=i.version>before.version;
 const events=Array.isArray(v.events)?v.events:[],source=events.filter(e=>e?.id===original);
 const linked=!!original&&changed&&!v.nextCursor&&!v.earlierCursor&&i.question?.eventId!==original&&
  // 展示文本不参与判定。按最初核实的唯一原事件（含上传标记、作者、会话和问卷）回读。
  source.length===1&&digest(JSON.stringify(source[0]))===before.question.event&&events.some(e=>
  e.id&&e.id!==original&&e.id!==before.lastEventId&&e.kind==='commented'&&e.actor?.kind==='owner'&&!e.actor.person&&e.at>=before.updatedAt&&
  // 1.4.325 的请求带 questionId，事件 data.answers 才是记录的原题号。
  e.data?.answers===original&&!e.data.plain&&!e.data.skipped?.length&&(!e.data.questionId||e.data.questionId===original)&&
  (op.wire===e.data.text||op.text===e.data.text||op.draft===e.data.text));
 const same=i.question?.eventId===original&&digest(JSON.stringify(i.question))===before.question.tag&&i.status==='needs_you';
 const stages={needs_you:'需要你',in_progress:'进行中',working:'进行中',done:'已完成',planned:'已计划',canceled:'已取消',waiting:'等待中'};
 return {delivery:op.delivery,version:i.version,verified:linked,changed,same,replaced:!!i.question&&i.status==='needs_you'&&!same,
  stage:Object.hasOwn(stages,i.status)?stages[i.status]:'状态未知',pending:i.status==='needs_you',done:i.status==='done'};
}
async function deliver(s,b,c,v,body,connected){
 const op=find(s,b,c,v.item,body);
 expectInput(Object.keys(body).every(k=>['action','human','bot','chat','epoch','item','id','stamp','text','confirmation','intent','binding','outcome'].includes(k)));
 check(body.human===true&&body.intent===sendIntent&&op.intent===sendIntent&&equal(body.binding,op.binding)&&
  body.outcome===op.outcome&&equal(body.text,op.text)&&!!op.wire&&!!op.destination,403,'denied','发送操作与当前答复不符。');
 if(op.delivery||s.ledger.lookupQuestion(op.key))throw duplicate();
 check(equal(op.challenge,body.confirmation)&&Date.now()<op.until,409,'preview','本次确认已失效，未发送。请重新确认。');
 // 每次点击都用服务端读到的原助手和原会话，绝不退回当前 Home 或按标题重选。
 const fresh=(await s.permitted()).find(x=>x.id===b.id&&x.name===b.name);check(fresh);
 const chats=(await s.bridge.chats(fresh)).filter(x=>!x.unsafe),own=chats.filter(x=>x.id===c.id);check(own.length===1);
 const chat=own[0],latest=await s.detail(fresh,chat,v.item,chats),to=asker(latest,chat);s.assert();
 if(!to)throw changed();
 let scope;
 try{scope=await channel(s,to,latest.item)}catch(e){
  if(Object.hasOwn(blockedWhy,e.code))throw new Failure(409,'stale',blockedWhy[e.code]);
  if(e.code==='offline'||e.code==='limit')throw new Failure(409,'recheck','原会话暂时不可读。');
  throw e;
 }
 check(!scope.pending,409,'native',systemRequest);
 if(s.stamp(latest.item)!==op.stamp||destinationKey(s,fresh,chat,latest,scope)!==op.destination)throw changed();
 const reason=eligibility(fresh,chat,latest,op.validated);
 if(reason)throw new Failure(409,reason===systemRequest?'native':reason===incomplete?'recheck':'stale',reason);
 if(!equal(op.binding,s.answerBinding(fresh,chat,latest)))throw changed();
 await s.beforeWrite();
 check(Date.now()<op.until&&op.epoch===s.epoch&&op.challenge,409,'preview','本次确认已过期，未发送。请重新确认。');
 check(ownerScope(s)===op.owner&&connected(),409,'offline','连接中断，未发送。');
 op.challenge=null;
 const finish=s.ledger.reserveQuestion(op.key);
 op.delivery='unknown';
 try{
  const observed=await s.bridge.send(to,op.wire,op.req,false,scope);
  if(observed==='queued'||observed==='accepted')op.delivery=observed;
 }catch(e){if(e.code==='rejected')op.delivery='refused'}
 finally{finish(op.delivery)}
 s.assert();
 try{
  const current=await s.detail(fresh,chat,v.item,chats);
  return readback(op,current);
 }catch(e){
  s.assert();if(['denied','access','runtime'].includes(e.code))throw e;
  return {delivery:op.delivery,unavailable:true};
 }
}
function checkResult(s,b,c,v,body){
 const op=find(s,b,c,v.item,body);op.delivery=op.delivery||s.ledger.lookupQuestion(op.key);
 return readback(op,v);
}
module.exports={present,asker,outside,ReplyBook,prepare,deliver,checkResult,eligibility,questionText,questionEvent,incomplete,keyOf,classify,decisionText,systemRequest};

