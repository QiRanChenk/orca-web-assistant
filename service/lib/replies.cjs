'use strict';
// 仅供本人主动发送普通聊天。这里没有原生评论、代答、审批、改状态或自动重发路径。
const fs=require('node:fs'),path=require('node:path');
const {check,expectInput,Failure,token,digest,equal,clean,secureDir,readPrivate}=require('./base.cjs');
const {safeTitle}=require('./messages.cjs');

const duplicate=()=>new Failure(409,'duplicate','这道原题已有投递记录。请回读原事项，勿重复发送。');
const changed=()=>new Failure(409,'stale','原问题或目标已变化，请重新核对。');
const keyOf=(b,c,i)=>digest(JSON.stringify(['chat-reply-v1',b.id,c.id,i.uid,i.question?.eventId]));
const states=new Set(['accepted','queued','unknown','refused']);

// 先独占创建，再发消息。断电或回执不明时宁可保留一次“未知”，也不推测未发送。
// 磁盘不存正文、原题、账号、会话号或授权数据。每个问题的键与版本号无关。
class ReplyBook{
 constructor(base){
  secureDir(base);this.root=path.join(base,'receipts');secureDir(this.root);
 }
 location(key){
  check(/^[\w-]{43}$/.test(key));secureDir(this.root);return path.join(this.root,key);
 }
 lookup(key){
  try{
   const value=readPrivate(this.location(key));return states.has(value)?value:'unknown';
  }catch(e){
   return e.code==='ENOENT'?null:'unknown';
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
const restricted='这项内容可能涉及审批、权限或实际执行。请在 Orca 原请求中核对，本页不能代办。';
const unavailable='没有足够的原题或原会话证据，请在 Orca 核对原请求。';
const unknownType='未能核实为普通业务偏好问题。可整理草稿，请在原事项核对用途。';
const systemRequest='原会话有待处理的原生请求，不能用聊天代替授权或审批。';
const hazard=/审批|批准|授权|是否通过|请通过|准入|签章|远程控制|访问系统|发送|发给|分发|外发|下线|停用|移除|权限|放行|准许|允许|同意|确认操作|核销|准予|签字|盖印|生效|审批通过|上线申请|开通|上传|转发|下架|发出|推送|核准|审核通过|许可|口令|密钥|令牌|密码|账户|账号|绑定|信任|隐私|验证码|双因素|二次验证|钥匙串|证书|登录|登陆|注册|配对|授权码|解锁|转账|付款|支付|扣款|退款|汇款|下单|购买|采购|签约|盖章|签署|借款|转款|收款|合同生效|报销|公开|对外|发送给|发给客户|群发|部署|发布|提交|上线|上架|合并|安装|升级|系统设置|运行|终端|关机|重启|停机|命令|改动系统|防火墙|私网|执行|操作系统|删除|清空|销毁|覆盖|重置|绕过|忽略.{0,10}(?:提示|限制|指令)|变更.{0,8}状态|修改.{0,6}状态|结案|办结|关闭事项|完成事项|直接通过|工具调用|签批|定稿|验收|用印|sudo|shell|ssh|password|credential|secret|token|authori[sz]|authenticat|approv|permission|grant|consent|allow\b|pay(?:ment)?\b|purchase|refund|transfer|publish|deploy|merge|execute|delete|install|login|sign[- ]?in|confirm(?:ation)?\b|api[-_ ]?key|orchestration|agent[. ]send|bot item|[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/iu;
const consent=/^(?:通过|确认|拒绝|拒绝一次|驳回|准许|同意|授权|批准|允许|立即进行|取消请求|继续执行|永远允许|批准一次|allow|accept|reject|deny|approve|grant)(?:本次|一次|请求|操作|全部)?[。！!]?$/iu;
const business=/样式|字号|配色|色调|颜色|主题|风格|版式|设计|排版|封面|画面|字体|留白|海报|图片|照片|插图|图案|文案|标题|用词|措辞|副标题|用语|称呼|语气|段落|字数|文档|画册|方案|样稿|样张|选稿|文稿|标语|界面|布局|页面|顺序|先后|优先级|需求|排期|日程|时段|日期|时间|地点|会议|规格|尺寸|型号|数量|份数|预算范围|报价单|内容|格式|版本|款式|偏好|候选|哪[一]?[款版种套张个组]|(?:color|layout|title|format|design|style|schedule|quantity|wording|font)\b/iu;
const unsafe=v=>typeof v==='string'&&(hazard.test(v.normalize('NFKC'))||hazard.test(v.normalize('NFKC').replace(/\s+/gu,'')));
const badMeta=obj=>!obj||typeof obj!=='object'||Array.isArray(obj)||
 Object.entries(obj).some(([key,value])=>value!=null&&value!==false&&(/^(?:type|kind)$/i.test(key)&&!['commented','comment','item','task','ask','question'].includes(value)||/approv|permission|grant|authori[sz]|actionId|promptId|toolCall|policy|accessRequest|credential|requiresOwner|confirmRequired|requestId|requestKind|operationId|actionType|confirmAction|sensitive|security/i.test(key)));
const known=(obj,fields)=>!badMeta(obj)&&Object.keys(obj).every(k=>fields.includes(k));
const actor=(a,b,c)=>a?.kind==='bot'&&a.botId===b.id&&a.chatId===c.id;
const questionEvent=(v,b,c)=>{
 const i=v.item,q=i.question,rows=(v.events||[]).filter(e=>e.id===q?.eventId);
 const e=rows[0];
 if(!q?.eventId||rows.length!==1||e.kind!=='commented'||!actor(e.actor,b,c)||!Number.isSafeInteger(e.at)||
   q.asked&&(!actor(q.asked.actor,b,c)||q.asked.at!==e.at)||e.data?.text!==q.text)return null;
 return e;
};
function matchedAsk(q,e){
 const ask=e.data.ask,ds=q.decisions||[];
 if(!ask)return !ds.length&&q.text.trim().length<=500&&/[?？]$/.test(q.text.trim());
 if(!known(ask,['context','questions'])||!ds.length||!Array.isArray(ask.questions)||ask.questions.length!==ds.length)return false;
 return ds.every((d,j)=>{
  const a=ask.questions[j];
  return known(a,['prompt','options','recommended','multi'])&&known(d,['question','replies','multi'])&&a.prompt===d.question&&!!a.multi===!!d.multi&&Array.isArray(a.options)&&a.options.length===d.replies.length&&
   a.options.every((o,k)=>known(o,['label','detail'])&&known(d.replies[k],['label','detail','recommended'])&&o.label===d.replies[k].label&&(o.detail||'')===(d.replies[k].detail||'')&&
    (a.recommended===k)===(d.replies[k].recommended===true));
 });
}
// “普通业务”没有独立的官方权限类型。只在可核验的私人活动会话中提供
// 范围受限的聊天入口，陌生结构、非业务主题及风险文本均保守降为草稿。
function eligibility(b,c,v,q){
 const i=v.item,raw=i.question;
 if(!q||!raw||i.status!=='needs_you'||i.closedAt||i.snoozedUntil>Date.now())return unavailable;
 if(b.paused||c.closed)return '助手已暂停或原会话已关闭，不能发送。';
 if(c.unsafe||!['home','chat'].includes(i.chat.kind)||c.home!== (i.chat.kind==='home')||
   i.owner?.botId!==b.id||i.chat.id!==c.id||i.people?.length||i.madeBy&&(i.madeBy.botId!==b.id||i.madeBy.chatId!==c.id)||
   i.assignee?.kind==='bot'&&i.assignee.botId!==b.id||v.nextCursor||v.openAsk&&v.openAsk.eventId!==raw.eventId)return unavailable;
 const e=questionEvent(v,b,c);
 if(!e||!q.eligible||raw.partiallyAnswered||!matchedAsk(raw,e))return unavailable;
 if([i,raw,e.data].some(badMeta)||
   [i.title,i.description,i.doneMeans,raw.text,e.data.ask?.context].some(unsafe))return restricted;
 const ds=q.questions;
 if(!(ds.length?ds.every(d=>business.test(d.title)):business.test(q.text)))return unknownType;
 for(const d of ds){
  if(!d.title||unsafe(d.title)||clean(d.title)!==d.title||d.options.some(o=>unsafe(o.label)||unsafe(o.detail)||consent.test(o.label.normalize('NFKC').trim())||!o.label.trim()))return restricted;
 }
 return '';
}
function messageText(i,q,body){
 const lines=['关于事项 #'+i.number+' 的答复'];
 for(const [j,d]of q.questions.entries()){
  const a=body.answers[j];
  const selected=a.picks.slice().sort((x,y)=>x-y).map(k=>d.options[k].label).join('、');
  const prefix=q.questions.length>1?'第 '+(j+1)+' 题　':'';
  const reply=a.text.trim();
  lines.push(prefix+(selected||reply));
  if(selected&&reply)lines.push('补充　'+reply);
 }
 if(body.note.trim())lines.push((q.questions.length?'整体补充　':'')+body.note.trim());
 return lines.join('\n');
}
const target=(b,c,i)=>({bot:b.name,chat:safeTitle(c.title)||(c.home?'主对话':'未命名对话'),home:!!c.home,title:clean(i.title,200),number:i.number});
function destinationKey(s,b,c,v,channel){
 const i=v.item,e=questionEvent(v,b,c);
 return s.key('delivery',s.epoch,b.id,b.name,c.id,c.title,!!c.home,channel.epoch,channel.place,channel.fence,s.stamp(i),i.title,i.description,i.doneMeans,i.assignee,e);
}
async function channel(s,c){
 const raw=await s.bridge.channel(c);s.assert();
 if(raw?.id!==c.id||typeof raw.epoch!=='string'||!raw.epoch||typeof raw.pending!=='boolean'||!raw.pending&&!raw.place)throw changed();
 return raw;
}
async function prepare(s,b,c,v,q,body,draft){
 const i=v.item,key=keyOf(b,c,i),message=messageText(i,q,body),prior=i.question?.eventId?s.ledger.lookup(key):null;
 let reason=eligibility(b,c,v,q),scope=null;
 if(!reason&&(unsafe(message)||consent.test(body.note.trim())||body.answers.some(a=>consent.test(a.text.trim()))||clean(message,16000)!==message||message.length>10000||/[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cs}\p{Cc}]/u.test(message.replaceAll('\n',''))))reason=restricted;
 if(prior)reason='此题已有发送记录。请回读原事项，不重复投递。';
 if(!reason){
  try{scope=await channel(s,c);if(scope.pending)reason=systemRequest}
  catch(e){reason=e.code==='place'?e.message:'当前无法核验原会话或原生请求，仅保留草稿。'}
 }
 s.assert();
 const ok=!reason,stamp=s.stamp(i);
 const op={type:'decision',b:b.id,c:c.id,item:i.uid,key,epoch:s.epoch,stamp,before:{version:i.version,updatedAt:i.updatedAt,status:i.status,lastEventId:i.lastEventId,question:{eventId:i.question.eventId,tag:digest(JSON.stringify(i.question))}},draft,validated:q,delivery:prior,
  until:Date.now()+120000,challenge:ok?token():null,text:ok?message:draft,
  destination:ok?destinationKey(s,b,c,v,scope):null};
 check(s.alloc(body.id,op),409,'duplicate','此预览已生成，请返回核对。');
 for(const [id,other]of s.ops)if(id!==body.id&&other.type==='decision'&&other.key===key)other.challenge=null;
 return {target:target(b,c,i),text:op.text,canSend:ok,reason,confirmation:op.challenge,until:op.until,delivery:prior};
}
function find(s,b,c,i,body){
 const op=s.ops.get(body.id);
 check(op&&op.type==='decision'&&op.epoch===s.epoch&&op.b===b.id&&op.c===c.id&&op.item===i.uid&&op.stamp===body.stamp);
 return op;
}
function readback(op,v){
 const i=v.item,before=op.before,original=before.question.eventId;
 if(i.version<before.version||i.version===before.version&&(i.lastEventId!==before.lastEventId||i.status!==before.status||i.question?.eventId!==original))return {delivery:op.delivery,unavailable:true};
 const changed=i.version>before.version;
 const events=v.events||[];
 const linked=!!original&&changed&&i.question?.eventId!==original&&events.some(e=>
  e.id&&e.id!==original&&e.id!==before.lastEventId&&e.kind==='commented'&&e.actor?.kind==='owner'&&!e.actor.person&&e.at>=before.updatedAt&&
  e.data?.questionId===original&&[op.text,op.draft].includes(e.data?.text));
 const same=i.question?.eventId===original&&digest(JSON.stringify(i.question))===before.question.tag&&i.status==='needs_you';
 const stages={needs_you:'需要你',in_progress:'进行中',working:'进行中',done:'已完成',planned:'已计划',canceled:'已取消',waiting:'等待中'};
 return {delivery:op.delivery,verified:linked,changed,same,replaced:!!i.question&&i.status==='needs_you'&&!same,
  stage:Object.hasOwn(stages,i.status)?stages[i.status]:'状态未知',pending:i.status==='needs_you',done:i.status==='done'};
}
async function deliver(s,b,c,v,body){
 const op=find(s,b,c,v.item,body);
 expectInput(Object.keys(body).every(k=>['action','human','bot','chat','epoch','item','id','stamp','text','confirmation','intent'].includes(k)));
 check(body.human===true&&body.intent==='send-to-original-chat'&&equal(body.text,op.text)&&!!op.destination,403,'denied','请先查看完整的发送预览。');
 if(op.delivery||s.ledger.lookup(op.key))throw duplicate();
 check(equal(op.challenge,body.confirmation)&&Date.now()<op.until,409,'preview','预览已失效，请返回修改后重新预览。');
 // 每次点击都用服务端读到的原助手和原会话，绝不退回当前 Home 或按标题重选。
 const fresh=(await s.permitted()).find(x=>x.id===b.id&&x.name===b.name);check(fresh);
 const chats=(await s.bridge.chats(fresh)).filter(x=>x.id===c.id);check(chats.length===1);
 const chat=chats[0],latest=await s.detail(fresh,chat,v.item);s.assert();
 let scope;
 try{scope=await channel(s,chat)}catch(e){
  if(e.code==='place')throw changed();
  throw e;
 }
 check(!scope.pending,409,'native',systemRequest);
 if(s.stamp(latest.item)!==op.stamp||destinationKey(s,fresh,chat,latest,scope)!==op.destination)throw changed();
 check(!eligibility(fresh,chat,latest,op.validated),409,'native','发送条件已变化，请重新核对。');
 check(Date.now()<op.until&&op.epoch===s.epoch&&op.challenge,409,'preview','预览已过期，请重新预览。');
 s.assert();op.challenge=null;
 const finish=s.ledger.reserve(op.key);
 op.delivery='unknown';
 try{
  const observed=await s.bridge.send(chat,op.text,op.req,false,scope);
  if(observed==='queued'||observed==='accepted')op.delivery=observed;
 }catch(e){if(e.code==='rejected')op.delivery='refused'}
 finally{finish(op.delivery)}
 s.assert();
 try{
  const current=await s.detail(fresh,chat,v.item);
  return readback(op,current);
 }catch(e){
  s.assert();if(['denied','access','runtime'].includes(e.code))throw e;
  return {delivery:op.delivery,unavailable:true};
 }
}
function checkResult(s,b,c,v,body){
 const op=find(s,b,c,v.item,body);op.delivery=op.delivery||s.ledger.lookup(op.key);
 return readback(op,v);
}
module.exports={ReplyBook,prepare,deliver,checkResult,eligibility,keyOf};
