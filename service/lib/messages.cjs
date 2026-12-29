'use strict';
const {check,clean,digest,expectInput}=require('./base.cjs');
const {uploadTag,publicFile:showFile}=require('./files.cjs');

const envelope=/^─{4,} From: [^\n]{1,360}? \(([a-z_]{2,46})\) ─{4,}\r?\nSubject: ([^\n]{1,950})\r?\n/;
const safeTitle=s=>/^(?:Viewed image|\[image\])(?:\s|$)/i.test(s)?'图片记录':!s||/─{4,} From:|\[Agent mail\.|^<(?:system|environment_context|permissions)|^You are working inside Orca|^# AGENTS\.md|^\[Payload:/i.test(s)?'对话记录':clean(s,180);
const noticeOrigins=new Set(['restart-continuation','automation-run','bot-created','card-answer','took-over','connector','system','automation','notification','agent','tool']);
function bodyText(m){
 if(!Array.isArray(m.blocks))return typeof m.text==='string'?m.text:'';
 return m.blocks.filter(v=>v?.type==='text'&&typeof v.text==='string').map(v=>v.text).join('\n');
}
function scrubMail(t){
 return clean(t.split(/\n\[(?:Payload:|Reply:|Agent mail\.|Message ID:)|\n─{8,}|\n=== (?:CLI COMMANDS|AFTER YOU SEND)/)[0]
  .replace(/^(?:From|Subject|Payload|Reply|Dispatch ID|Task ID|Agent ID|Message ID|Routing):.*$/gim,'')
  .replace(/^(?:.*?\borca orchestration\s+\S+.*|.*?--(?:task|dispatch)-id\s+.*)$/gim,'')
  .replace(/[^\n]*\b(?:orca_session_id|terminal_handle|orchestrationRequestId)\b:[^\n]*/gi,'')
  .trim(),12000);
}
function report(type,subject,body,payload,metadata,party){
 let status='',source='助手来信';
 if(type==='worker_done'||metadata&&party?.relation==='worker'){
  source='执行助手';status='任务回报';
  if(type==='worker_done'&&payload?.outcome==='succeeded')status='已完成';
  if(type==='worker_done'&&payload?.outcome==='failed')status='未完成';
 }else if(type==='question'||type==='escalation')status='需要关注';
 else if(type==='handoff')status='任务交接';
 else status='通知';
 if(metadata&&party?.relation==='coordinator')source='协调助手';
 return {type:'report',source,title:scrubMail(subject).slice(0,300)||'任务更新',text:scrubMail(body),status};
}
function parseMail(m,t){
 const from=m.from,orch=from?.orchestration;
 if(from?.kind==='agent'&&orch?.message==='mail-notice'&&Array.isArray(orch.messages)){
  const parts=[];
  for(const [n,msg] of orch.messages.slice(0,24).entries()){
   const take=name=>{const a=msg?.content?.[name];return Array.isArray(a)&&a.length===2&&a.every(Number.isSafeInteger)&&0<=a[0]&&a[0]<=a[1]&&a[1]<=t.length?t.slice(a[0],a[1]):''};
   const subject=take('subject'),body=take('body');
   if(!subject)continue;
   const start=msg.content.subject[0],header=t.slice(Math.max(0,start-500),start+subject.length+2);
   const matches=header.match(/─{4,} From: [^\n]{1,360}? \(([a-z_]{2,46})\) ─{4,}\r?\nSubject: /g);
   const type=matches?.at(-1).match(/\(([a-z_]+)\) ─/)?.[1]||'status';
   let payload;try{payload=JSON.parse(take('payload'))}catch{}
   const party=from.senders?.[msg.senderIndex??n];
   parts.push(report(type,subject,body,payload,true,party));
  }
  if(parts.length)return parts;
 }
 // 原生事件优先。仅在无可靠键入来源时，才将带完整边界、路由和后缀的旧信封识别为历史回报。
 if(!from&&m.typedBy&&m.typedBy.own!==false&&!m.asker&&!m.itemOwner&&!noticeOrigins.has(m.origin))return null;
 const h=t.match(envelope);
 if(h){
  const tail=t.slice(h[0].length),end=tail.match(/(?:^|\r?\n)─{12,}(?:\r?\n|$)/);
  const route=/^─+ From: (?:orca_session_id:[\w-]{15,}|(?:bot|terminal|run|dispatch):[^\n ]+|[\da-f-]{32,}|[^\n]+\((?:orca_session_id:|terminal:)[^)]+\))/i.test(h[0]);
  if(end&&(from||route&&/\[Agent mail\.|\[Reply: orca orchestration /.test(tail.slice(end.index)))){
   const main=tail.slice(0,end.index);
   let payload;try{payload=JSON.parse(main.match(/^\[Payload:\s*(\{[\s\S]*\})\]\s*$/m)?.[1])}catch{}
   return [report(h[1],h[2],main,payload,false)];
  }
 }
 if(from||noticeOrigins.has(m.origin)||m.asker||m.itemOwner||m.typedBy?.own===false){
  if(orch?.message==='task'||m.origin==='restart-continuation'||m.origin==='bot-created')return [];
  return [{type:'report',source:from?'助手来信':'其他来源',status:'通知',title:'会话更新',text:scrubMail(t.replace(envelope,''))}];
 }
 return null;
}
function stripPrefix(t){
 let s=t;
 for(let k=0;k<8;k++){
  const test=s.replace(/^\s*<(system|environment_context|permissions|permissions instructions|turn_aborted|skill_instructions|instructions|system-reminder|system_context|developer_instructions|workspace_context)(?: [^>]*)?>[\s\S]*?<\/\1>\s*/i,'')
   .replace(/^\s*# AGENTS\.md instructions[^\n]*\n\s*<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>\s*/i,'')
   .replace(/^\s*\[(?:Image(?:\s+#?\d+)?|Attached (?:file|image))[: ]+[^\]\r\n]{1,900}\]\s*/i,'');
  if(test===s)break;s=test;
 }
 if(/^You are working inside Orca, a multi-agent IDE\.[\s\S]*=== (?:TASK|CLI COMMANDS) ===|^\[Agent mail\.|^<environment_context>/.test(s))return '';
 return s;
}
function exposure(session,b,c,r){
 const items=r.items||r.entries.map((body,n)=>({body,itemId:'plain-'+n,observedAt:body.at||body.timestamp}));
 const entries=[],files=new Map(),rawByKey=new Map(),itemKey=new Set();
 const messages=new Set();
 for(const [ix,i] of items.entries()){
  const m=i?.body;if(!m||typeof m!=='object')continue;
  const when=Number.isSafeInteger(i.observedAt)?i.observedAt:0;
  if(m.kind==='bot-item-note'&&r.items){
   for(const a of Array.isArray(m.entries)?m.entries:[]){
    if(typeof a.uid!=='string')continue;
    const key=session.itemKey(b,c,a),entry=session.index?.get(key);
    if(!entry||entry.chat!==session.chatKey(b,c)||itemKey.has(key)||a.number!==entry.number)continue;
    itemKey.add(key);
    entries.push({key:session.key('note',key),type:'notice',item:key,title:entry.title,status:entry.state,number:entry.number,when});
   }
   continue;
  }
  if(m.kind!=='message'||!['user','assistant'].includes(m.role))continue;
  const original=bodyText(m);
  const text=original.startsWith(uploadTag.slice(2))?'\n\n'+original:original,isUser=m.role==='user',mail=isUser?parseMail(m,text):null;
  if(Array.isArray(mail)&&!mail.length)continue;
  const key=session.key('message',b.id,c.id,r.epoch||'',i.itemId??ix,i.revision||0,digest(JSON.stringify([text,m.blocks,m.from,m.origin,m.typedBy])));
  if(messages.has(key))continue;messages.add(key);
  const refs=[];
  const trusted=!!(r.items&&r.orcaSessionId===c.id&&r.epoch&&when&&!i.shortened&&!m.shortened);
  if(trusted&&typeof i.itemId==='string'&&i.itemId&&Array.isArray(m.blocks)){
   for(const block of m.blocks){
    if(block?.type==='image-ref'||block?.type==='file-ref'){
     refs.push({path:block.path,bytes:block.bytes,picture:block.type==='image-ref'});
    }
   }
  }
  const tag=text.indexOf(uploadTag);
  if(trusted&&i.itemId&&isUser&&!mail&&tag>=0)refs.push(...session.files.uploadsIn(text,b,c));
  const linked=session.files.history(session,b,c,key,refs,when);
  for(const f of linked)files.set(f.id,{...f,source:key});
  let raw=isUser?stripPrefix(tag<0?text:text.slice(0,tag)):text;
  let mdMissing=0;
  raw=raw.replace(/!\[([^\]\n]{0,300})\]\((?:<([^>\n]+)>|([^\n)]{1,2000}))\)/g,(_,alt,p,u)=>{
   const src=p||u;
   if(linked.some(f=>f.path===src))return '';
   if(/^https?:\/\//i.test(src))return '['+(alt||'外部图片')+' · 手动查看]('+src+')';
   mdMissing++;return '';
  });
  const viewed=!isUser&&/^\s*Viewed image\s*(?:\n\[image\]\s*)?$/i.test(raw);
  const hasPlaceholder=/(?:^|\n)\s*\[image\]\s*(?:\n|$)/i.test(raw);
  if(viewed)raw='';
  if(hasPlaceholder)raw=raw.replace(/(?:^|\n)\s*\[image\]\s*(?=\n|$)/gi,'\n');
  const missing=mdMissing+Math.max(0,refs.length-linked.length,Number((viewed||hasPlaceholder||tag>=0)&&!linked.length));
  const plain=clean(raw,50000);
  const outputs=mail||[{type:'message',me:isUser,text:plain}];
  for(const [n,out] of outputs.entries()){
   const media=n?[]:linked.map(showFile);
   if(!out.text.trim()&&!media.length&&!missing&&!out.title)continue;
   const id=n?session.key('sub',key,n):key;
   const row={...out,key:id,when,short:!!i.shortened||!!m.shortened||raw.length>50000,files:media,missing:n?0:missing,viewed};
   if(row.type==='message'&&viewed&&media.length&&!isUser){
    const prev=entries.at(-1);
    if(prev?.viewed&&!prev.me&&prev.files.length+media.length<=12){
     prev.files.push(...media);prev.missing+=missing;
     for(const f of media)files.get(f.id).source=prev.key;
     continue;
    }
   }
   entries.push(row);rawByKey.set(id,row);
  }
 }
 return {entries,files,rawByKey};
}
async function quote(session,b,c,q){
 if(!q)return {text:'',files:[]};
 expectInput(typeof q.key==='string'&&typeof q.text==='string'&&q.text.length<=1800&&typeof q.file==='string');
 let label,row,source='';
 if(q.item){
  const {rows}=await session.scope(b,true);
  const i=rows.find(r=>r.chat.id===c.id&&session.itemKey(b,c,r)===q.item);
  check(i);const v=await session.detail(b,c,i);
  check(session.stamp(v.item)===q.key);
  row={text:'',title:clean(i.title,200)};
  source='事项 #'+i.number;
  label=session.files.references(session,b,c,v).find(f=>f.id===q.file);
 }else{
  const r=await session.bridge.read(c);check(!r.orcaSessionId||r.orcaSessionId===c.id);
  const view=exposure(session,b,c,r);
  row=view.rawByKey.get(q.key);check(row,409,'quote','引用的内容已变化，请重新选择。');
  source=row.me?'本人':row.source||b.name;
  if(q.file){label=view.files.get(q.file);check(label?.source===row.key)}
 }
 const excerpt=(q.text||row.text||row.title||'').slice(0,1800);
 const flatten=t=>t.replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g,'$1').replace(/[*_`\s]/g,'').replace(/[•·]/g,'');
 check(!q.text||row.text.includes(q.text)||flatten(q.text).length>0&&flatten(row.text).includes(flatten(q.text)),409,'quote','选中的内容已变化，请重新引用。');
 const files=[];
 if(q.file){
  check(label);
  const data=session.files.read(label);
  const bytes=data.data;
  files.push({name:label.name,bytes,hash:digest(bytes),mime:label.mime});
 }
 expectInput(excerpt||files.length,'请先选择要引用的内容。');
 return {text:'[引用自'+source+(label?' · '+label.name:'')+'，仅作参考]\n'+excerpt.split('\n').map(l=>'> '+l).join('\n')+'\n\n',files};
}
module.exports={exposure,quote,safeTitle};
