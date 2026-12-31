'use strict';
// The surface is smaller than the chat. Fail closed on technical content,
// identifiers, tool output, multiline payloads or uncertain ownership.
const {clean}=require('./base.cjs');
function caption(value,limit=160){
 if(typeof value!=='string'||value.length>1000||!value.trim())return '';
 const v=value.normalize('NFKC').trim();
 if(!v||/\s-[a-z]|^\w+:[^0-9]|\b(?:orca orchestration|xcrun|open|uname|bash|touch|install|tail|head|diff|psql|source|launchctl|defaults|codesign|osascript|brew|lsblk|systemctl)\b/i.test(v))return '';
 if(clean(v,v.length)!==v||/[\r\n<>$|\\\/@`~{}\[\]=%;^&_*#]|\.\.|--|\p{Cf}|\p{Cc}/u.test(v))return '';
 if(!/^[\p{L}\p{M}\p{N} ，。！？、·….,:()（）“”《》「」'‘’－—–+!?\-]+$/u.test(v))return '';
 if(/命令|终端|凭证|密[码钥]|令牌|口令|私钥|账号|验证码|密文|登录码|机密|思维链|推理过程|内部推理|保密|隐私|提示词|工具输出|shell|powershell|[a-z0-9]{21}|[0-9]{7}|\w+\.[a-z]{2,}\b|(?:\d+[.]){3}\d+|(?:session|dispatch|token|authorization|bearer|passwd|password|api *key|credential|private|secret|cookie|prompt|reasoning|analysis|chain.of.thought|localhost|ssh)|\b(?:git|node|make|npm|npx|pnpm|bun|yarn|cargo|python\d*|pip\d*|rg|grep|sed|echo|sh|zsh|bash|osascript|sudo|mkdir|pwd|ls|awk|cd|rm|cat|curl|wget|chmod|umask|export|exec|scp|docker|kubectl|xcodebuild|eval|env|whoami|cmd|find|printenv)\b/iu.test(v))return '';
 const chars=Array.from(value.trim().replace(/ +/g,' '));
 return chars.length>limit?chars.slice(0,limit-1).join('')+'…':chars.join('');
}
const stamp=(s,b,c,i)=>s.key('work-screen-v1',s.epoch,b.id,c.id,i.uid,i.version,i.lastEventId,i.updatedAt,i.status);
const owned=(b,c,i)=>!b.paused&&!c.closed&&!i.closedAt&&i.status==='working'&&
 (!i.assignee||i.assignee.kind==='bot'&&i.assignee.botId===b.id);
const local=l=>l?.kind==='dispatch'&&!l.host&&!l.hostEnvironmentId&&!l.remote&&!l.server&&!l.people?.length&&!l.person;
const agents={codex:'Codex',claude:'Claude',gemini:'Gemini',opencode:'OpenCode',copilot:'Copilot',grok:'Grok',cursor:'Cursor'};
// 助手派出的 worker。只取事项里已关联的本机派工记录，只给任务名、状态和时长，
// 不给会话号、工作目录、报告或消息。已了结的只在半小时内保留。
function crew(s,b,i,now){
 const last=new Map();
 for(const l of Array.isArray(i.links)?i.links:[]){
  if(!local(l)||l.botId&&l.botId!==b.id||typeof l.ref!=='string'||!l.ref)continue;
  const id=typeof l.latest==='string'&&l.latest?l.latest:l.ref;
  if(!last.has(id)||l.ref===id)last.set(id,l);
 }
 const rows=[];
 for(const [id,l] of last){
  const live=l.state==='working'&&l.settledAt==null;
  const state=live?l.idle===true?'rest':'work':l.state==='completed'?'done':['failed','stopped'].includes(l.state)?'failed':'unknown';
  if(!live&&!(state==='unknown'&&l.settledAt==null)&&!(Number.isSafeInteger(l.settledAt)&&l.settledAt<=now&&now-l.settledAt<1800000))continue;
  const start=l.startedAt,valid=Number.isSafeInteger(start)&&start>=946684800000&&start<=now;
  rows.push({key:s.key('crew',b.id,id),title:caption(l.title,80),state,agent:Object.hasOwn(agents,l.agent)?agents[l.agent]:'',minutes:live&&valid?Math.floor((now-start)/60000):null});
 }
 return rows.slice(0,24);
}
function task(s,b,c,i,now){return {...summary(s,b,c,i,now),crew:b.paused?[]:crew(s,b,i,now)}}
function summary(s,b,c,i,now){
 const title=caption(i.title,200)||'事项 '+i.number;
 if(!owned(b,c,i))return {title:i.status==='working'?'':title,run:false};
 const branches=new Map();
 for(const l of Array.isArray(i.links)?i.links:[]){
  if(l?.kind!=='dispatch')continue;
  const id=l.latest??l.ref;
  if(typeof id!=='string'||!id||typeof l.ref!=='string'||!l.ref)continue;
  const old=branches.get(id);
  if(!local(l)||l.botId&&l.botId!==b.id||l.chatId&&l.chatId!==c.id){branches.set(id,null);continue}
  if(old===null)continue;
  if(!old||l.ref===id)branches.set(id,l);
 }
 const runs=[];let done=0,total=0,unknown=false,idle=false;
 for(const [id,l] of branches){
  if(!l)continue;
  total++;
  if(l.state==='completed'){done++;continue}
  if(l.state==='unknown'||l.state==='missing'){unknown=true;continue}
  if(l.state!=='working')continue;
  if(l.idle===true){idle=true;continue}
  if(l.settledAt!=null){unknown=true;continue}
  const start=l.startedAt;
  // Whole elapsed minutes since the local branch started, never an estimate
  // from item creation, last activity, browser clock or time in this view.
  const minutes=Number.isSafeInteger(start)&&start>=946684800000&&start<=now?Math.floor((now-start)/60000):null;
  runs.push({key:s.key('work-chain',b.id,id),title:caption(l.title),minutes});
 }
 return {title,run:true,runs,total,done,idle,unknown,proof:stamp(s,b,c,i)};
}
function recent(b,c,v,now){
 const e=(Array.isArray(v.events)?v.events:[]).filter(e=>e?.actor?.kind==='bot'&&e.actor.botId===b.id&&e.actor.chatId===c.id&&
  Number.isSafeInteger(e.at)&&e.at>=946684800000&&e.at<=now&&
  (e.kind==='commented'||e.kind==='status')&&e.id!==v.item.question?.eventId&&!e.data?.ask&&!e.data?.images?.length&&!e.data?.private&&!e.data?.internal&&!e.private&&!e.internal&&!e.actor.person&&!e.data?.tool&&!e.data?.command&&!e.data?.reasoning)
  .sort((a,b)=>b.at-a.at)[0];
 const text=e&&caption(e.kind==='commented'?e.data?.text:e.data?.note,120);
 return text?{text,at:e.at}:null;
}
module.exports={task,stamp,owned,recent,caption};
