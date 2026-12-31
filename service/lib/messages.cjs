'use strict';
const path=require('node:path');
const {check,clean,digest,expectInput}=require('./base.cjs');
const {uploadTag,publicFile:showFile}=require('./files.cjs');
const {strip,scrub,tidy,neutral,entryName}=require('./delivery.cjs');

const envelope=/^─{4,} From: [^\n]{1,360}? \(([a-z_]{2,46})\) ─{4,}\r?\nSubject: ([^\n]{1,950})\r?\n/;
const safeTitle=s=>/^(?:Viewed image|\[image\])(?:\s|$)/i.test(s)?'图片记录':!s||/─{4,} From:|\[Agent mail\.|^<(?:system|environment_context|permissions)|^You are working inside Orca|^# AGENTS\.md|^\[Payload:/i.test(s)?'对话记录':clean(neutral(s),180);
const noticeOrigins=new Set(['restart-continuation','automation-run','bot-created','card-answer','took-over','connector','system','automation','notification','agent','tool']);
function bodyText(m){
 if(!Array.isArray(m.blocks))return typeof m.text==='string'?m.text:'';
 return m.blocks.filter(v=>v?.type==='text'&&typeof v.text==='string').map(v=>v.text).join('\n');
}
function scrubMail(t){
 return clean(neutral(t.split(/\n\[(?:Payload:|Reply:|Agent mail\.|Message ID:)|\n─{8,}|\n=== (?:CLI COMMANDS|AFTER YOU SEND)/)[0]
  .replace(/^(?:From|Subject|Payload|Reply|Dispatch ID|Task ID|Agent ID|Message ID|Routing):.*$/gim,'')
  .replace(/^(?:.*?\borca orchestration\s+\S+.*|.*?--(?:task|dispatch)-id\s+.*)$/gim,'')
  .replace(/[^\n]*\b(?:orca_session_id|terminal_handle|orchestrationRequestId)\b:[^\n]*/gi,'')
  .trim()),12000);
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
// New inline paths require an independent native record in this turn. A path in
// prose, a filename, a command argument or an address supplied by a client is
// never, by itself, a delivery grant. This pass is pure and never touches disk.
const absentIntent=/(?:^|[\s，。；：])(?:引用(?:如下|自)|示例|举例|例如|假设|转述|转贴|范例|演示|对方说|用户说|仅供参考|样例|转发自|sample\b|example\b)|^\s*>|^\s*(?:```|~~~)|\[Agent mail\.|─{3,} From:/im;
// Markers describe the surrounding message, not the filename inside a
// code span. Quoted examples remain inert even when matching a real listing.
function illustrative(raw){
 const prose=raw.replace(/https?:\/\/[^\s<>()]+/gi,' ').replace(/`[^`\n]{1,1024}`/g,' ');
 return absentIntent.test(prose)||/(?:示例|例子|例文|例句|举例|举个例|举一例|例如|打个比方|假设|范例|样例|比如|转述|转贴|转发自|引用如下|以下引用|引用自|对方说|用户说|仅供参考|演示用|做演示|模拟举例|假如|不(?:是|作|作为|算|提供|要)?交付|未交付|非交付|仅供说明|路径示范|\b(?:examples?|samples?|illustration|hypothetical|quoted)\b)/iu.test(prose);
}
// Only compare against canonical *absolute* names already in the final reply.
// A tool input, a name in a listing or a prose path alone is not a grant.
// These matchers do not run commands, list directories or return derived paths.
const simple=s=>/^[\p{L}\p{N}_.-]+$/u.test(s)&&!s.startsWith('.');
function directoryCommand(w,dir){
 const cmd=w.command;
 if(!cmd||!dir.split('/').slice(1).every(simple))return false;
 const first=cmd.split('\n',1)[0].trimEnd();
 return ['cd '+dir,'cd "'+dir+'"',"cd '"+dir+"'"].some(x=>first===x||first.startsWith(x+';')||first.startsWith(x+' &&'))&&
  (cmd.match(/(?:^|[\s;|&])(?:cd|pushd|popd)\s/g)||[]).length===1;
}
// A plain listing must also have an independent native image reference and
// matching item attachment in this exact set. Never grant other listed names.
function listedSet(root,rows,witnesses){
 if(!simple(path.basename(root)))return;
 const anchors=rows.filter(x=>witnesses.some(w=>w.read===x.p));
 const matches=[];
 for(const x of anchors){
  const notes=witnesses.filter(w=>w.note?.images?.some(f=>f?.name===x.name&&Number.isSafeInteger(f.bytes)&&f.bytes>0));
  if(notes.length!==1)continue;
  const note=notes[0],images=note.note.images.filter(f=>f?.name===x.name);
  if(images.length!==1)continue;
  for(const w of witnesses){
   if(!directoryCommand(w,path.dirname(root))||w.command.trimEnd().split('\n').at(-1).trim()!=='ls '+path.basename(root))continue;
   if(w.at>note.at||!rows.every(r=>w.lines.filter(l=>l===r.name).length===1))continue;
   const read=witnesses.find(q=>q.read===x.p&&q.at<=w.at);
   if(!read)continue;
   matches.push({id:digest(JSON.stringify([read.id,w.id,note.id])),at:w.at,anchor:x.p,bytes:images[0].bytes});
  }
 }
 if(matches.length===1)return matches[0];
}
// Compare a literal two-column output manifest, the relative save pattern,
// and the dimensions the completed tool actually reported for each key.
// Accept only simple data literals and two named slots, never expressions.
function rasterSet(root,rows,w){
 if(!w.command||!simple(path.basename(root))||!rows.every(r=>/\.png$/i.test(r.name)))return;
 const first=w.command.split('\n',1)[0].split(/[;&]/,1)[0].trim().slice(3).trim().replace(/^(['"])([^'"]+)\1$/,'$2');
 if(!directoryCommand(w,first))return;
 let prefix;
 if(first===root)prefix='';
 else if(first===path.dirname(root))prefix=path.basename(root)+'/';
 else if(path.dirname(first)===path.dirname(root)&&/^(?:work|working|工作目录)$/i.test(path.basename(first)))prefix='../'+path.basename(root)+'/';
 else return;
 const lines=w.command.split('\n');
 const loops=lines.filter(l=>l.length<=2048&&/^\s*for .+\.items\(\)/.test(l));
 if(loops.length!==1)return;
 const loop=/^\s*for\s+(?:\w+\s*,\s*)?\(?(\w+)\s*,\s*(\w+)\)?\s+in\s+(?:enumerate\()?\{([^{}]{1,1800})\}\.items\(\)\)?\s*:\s*$/.exec(loops[0]);
 if(!loop||loop[1]===loop[2])return;
 const list=new Map();
 for(const item of loop[3].split(',')){
  const pair=/^\s*(['"])([A-Za-z0-9_-]{1,32})\1\s*:\s*(['"])([^"'\\/\s]{1,80})\3\s*$/.exec(item);
  if(!pair||!simple(pair[4])||list.has(pair[2])||list.size>=16)return;
  list.set(pair[2],pair[4]);
 }
 if(list.size!==rows.length)return;
 const saves=lines.slice(lines.indexOf(loops[0])+1).map(line=>line.length<=1000&&/^\s+(\w+)\.save\(f(['"])([^"'\\]{1,320})\2(?:,\s*dpi\s*=\s*\(\s*\d+\s*,\s*\d+\s*\))?\);\s*print\((\w+),[^;\n]{0,280},\s*(\w+)\.size\)\s*$/.exec(line)).filter(m=>m&&m[3].startsWith(prefix));
 if(saves.length!==1)return;
 const [,image,,literal,key,ref]=saves[0],pattern=literal.slice(prefix.length),cols=['{'+loop[1]+'}','{'+loop[2]+'}'];
 if(image!==ref||key!==loop[1]||!cols.every(s=>pattern.split(s).length===2)||
  !/^[\p{L}\p{N}_.()（） -]*$/u.test(pattern.replace(cols[0],'').replace(cols[1],'')))return;
 const map=new Map();
 for(const [id,value]of list){
  const name=pattern.replace(cols[0],id).replace(cols[1],value).normalize('NFC');
  if(map.has(name)||!rows.some(x=>x.name===name))return;
  const records=w.lines.filter(line=>line.startsWith(id+' '));
  if(records.length!==1||records[0].length>400)return;
  const dims=/\s\(([1-9]\d{0,4}),\s*([1-9]\d{0,4})\)\s*$/.exec(records[0]);
  if(!dims)return;
  map.set(name,[Number(dims[1]),Number(dims[2])]);
 }
 return map;
}
function extraProofs(raw,witnesses,out,denied,when){
 // Do not reinterpret a citation, an instruction or a fenced transcript.
 const lines=raw.split('\n');
 let root='',direct=false;const groups=new Map();
 for(const line of lines){
  if(!line.trim())continue;
  const cleanLine=line.replace(/\*\*/g,'').trim();
  const header=/^(?:交付)?(?:文件|成品|交付物)(?:都|全部)?(?:在|放在|位于)(?:这个|以下|该)?(?:文件夹|目录)?[：:]?\s*\x60(\/[^\x60]{1,900})\x60[：:。.]?$/.exec(cleanLine);
  if(header){
   const p=header[1].replace(/\/$/,'');
   root=p===path.resolve(p)&&entryName(p)?p:'';direct=false;continue;
  }
  const lineData=/^\s*(?:[-*•]|\d+[.、])\s+([^\x60<>：:]{1,75})[：:]\s*\x60(\/[^\x60\n]{1,900})\x60\s*[，。；,;.]?\s*$/.exec(line);
  if(!lineData){
   root='';direct=/(?:可(?:以)?直接(?:放|拖|用|下载|插入|使用)|交付(?:文件|成品)|下载原件)/.test(cleanLine)&&/[：:]$/.test(cleanLine);
   continue;
  }
  const [,label,p]=lineData,parent=path.dirname(p),name=entryName(p);
  if(!root&&!direct||!name||p!==path.resolve(p)||!path.extname(p)||root&&parent!==root||
    /引用|参考|原件路径|示[意例]|据说|样例|转述|原文件|命令|上次|旧版|历史|早期|输入|来源|之前|作废|勿用/.test(label)||
    /\/(?:work|working|工作目录)(?:\/|$)/i.test(parent))continue;
  if(!groups.has(parent))groups.set(parent,[]);
  const group=groups.get(parent);
  group.push({p,name,root});
  if(groups.size>8||group.length>16)return;
 }
 for(const [parent,rows]of groups){
  for(const x of rows)if(!out.has(x.p))denied.add(x.p);
  if(rows.length<2||rows.some(x=>raw.split(x.p).length!==2||x.root!==rows[0].root)||
     new Set(rows.map(x=>x.name)).size!==rows.length||out.size+rows.length>24)continue;
  const listing=rows[0].root&&listedSet(parent,rows,witnesses);
  const rasters=witnesses.map(w=>[w,rasterSet(parent,rows,w)]).filter(([,r])=>r);
  if((listing?1:0)+rasters.length!==1)continue;
  for(const {p,name}of rows){
   if(out.has(p)||!/\.(?:html?|png|jpe?g|webp|gif|pdf|txt|md|csv|docx?|xlsx?|pptx?|rtf|odt|ods|odp|zip|psd|ai|tiff?)$/i.test(name))continue;
   if(listing)out.set(p,{id:listing.id,at:listing.at,bytes:listing.anchor===p?listing.bytes:undefined,batch:'listing',anchor:listing.anchor});
   else{
    const [w,map]=rasters[0];
    out.set(p,{id:w.id,at:when,since:w.at,batch:'raster',dims:map.get(name),alpha:/透明底|透明背景/.test(raw)});
   }
  }
 }
}


function attest(items,ix,raw,denied=new Set()){
 const i=items[ix],m=i.body,t=i.turnScope?.turnItemId,out=new Map();
 if(!t||m.kind!=='message'||i.turnScope.kind!=='turn'||!i.itemId||!Number.isSafeInteger(i.sequence)||!Number.isSafeInteger(i.observedAt)||
    m.state!=='completed'||m.role!=='assistant'||m.from||m.origin||m.typedBy||i.shortened||m.shortened||raw.length>50000||
    !Array.isArray(m.blocks)||m.blocks.some(x=>x.type!=='text')||illustrative(raw))return out;
 const witnesses=[];let length=0,inputBytes=0;
 for(let j=ix-1;j>=0&&ix-j<=64;j--){
  const v=items[j],b=v?.body;
  if(!b||v.turnScope?.kind!=='turn'||v.turnScope.turnItemId!==t||b.kind==='message'&&b.role==='user')break;
  if(!v.itemId||b.from||b.origin||b.typedBy||b.isError||b.error||!Number.isSafeInteger(v.sequence)||v.sequence>=i.sequence||!Number.isSafeInteger(v.observedAt)||v.observedAt>i.observedAt||
     i.observedAt-v.observedAt>1800000||v.shortened||b.shortened)continue;
  if(b.kind==='bot-item-note'&&b.by==='bot'&&Array.isArray(b.entries)){
   for(const entry of b.entries.slice(0,12)){
    if(entry?.event!=='commented'||!entry.uid)continue;
    if(entry.question?.id&&typeof entry.text==='string'&&entry.text.length<=8192)
     witnesses.push({entry,at:v.observedAt,id:v.itemId});
    if(Array.isArray(entry.images)&&entry.images.length<=24)witnesses.push({note:entry,at:v.observedAt,id:v.itemId});
   }
  }else if(b.kind==='tool-call'&&b.state==='completed'&&b.callId&&b.output?.truncated===false&&typeof b.output.head==='string'&&b.output.head.length<=32768){
   if((length+=b.output.head.length)>131072)break;
   const ref={at:v.observedAt,id:v.itemId},cmd=b.input?.command;
   if(b.name==='Read'&&!b.mcpIdentity&&typeof b.input?.file_path==='string'&&!cmd)
    witnesses.push({...ref,read:b.input.file_path});
   const command=b.name==='Bash'&&!b.mcpIdentity&&!b.output.error&&typeof cmd==='string'&&cmd.length<=16384&&
    (inputBytes+=cmd.length)<=65536?cmd:'';
   witnesses.push({...ref,lines:b.output.head.normalize('NFC').split('\n'),command});
  }
 }
 extraProofs(raw,witnesses,out,denied,i.observedAt);
 if(!witnesses.length)return out;
 const dirs=[],proofs=[],lines=raw.split('\n');let candidates=0;
 let heading=false;
 for(const line of lines){
  if(/^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:文件|附件|交付(?:文件|物)?|成品|下载)(?:\*\*)?\s*[：:]?\s*$/.test(line)){heading=true;continue}
  const named=/^\s*(?:交付)?(?:文件|成品|交付物)(?:在|放在|位于|目录[：:])\s*`([^`\n]{1,900})`\s*[：:。.]?\s*$/.exec(line);
  if(named){if(dirs.length>=16)return new Map();heading=true;dirs.push([named[1],'root']);continue}
  const row=/^\s*(?:[-*•]|\d+[.、])\s+([^`<>：:]{1,75})[：:]\s*(?:`([^`\n]{1,900})`|([^\s`]{1,900}?))\s*[，。；,;.]?\s*$/.exec(line);
  if(!row||!heading||absentIntent.test(row[1])||/引用|参考|原件路径|示[意例]|据说|路径示范|不交付|不提供|样例|转述|原文件|命令/.test(row[1]))continue;
  const p=row[2]||row[3],label=row[1];
  if(!p.startsWith('/')||p!==path.resolve(p)||!entryName(p))continue;
  const suffix=path.extname(p).toLowerCase(),name=path.basename(p).normalize('NFC'),parent=path.dirname(p).normalize('NFC');
  if(!suffix){if(dirs.length>=16)return new Map();if(/word|docx|文档|pdf|预览|目录/i.test(label))dirs.push([p,/word|docx/i.test(label)?'word':'other']);continue}
  if(!/^\.(?:zip|docx?|xlsx?|pptx?|pdf|png|jpe?g|webp|msg|eml|html?|csv|md|txt|rtf|odt|ods|odp|psd|ai|tiff?)$/i.test(suffix)||!/交付|成品|下载|文件|文档|压缩包|图|预览|附件|word|excel|zip|pdf|docx|msg|eml|ppt|png|jpg|html|网页|表格|附件|清单|报告/i.test(label))continue;
  if(/\/(?:work|working|工作目录)(?:\/|$)/i.test(parent)&&(!/预览|对比图|效果图/.test(label)||!/^\.(png|jpe?g|webp)$/.test(suffix)))continue;
  if(++candidates>24||proofs.length>=16||dirs.length>16)return new Map();
  for(const w of witnesses){
   let bytes=0;
   if(w.entry){
    if(!w.entry.text.normalize('NFC').split(/[\r\n`\s，。：；、]+/).includes(parent))continue;
    const a=[...(Array.isArray(w.entry.files)?w.entry.files:[]),...(Array.isArray(w.entry.images)?w.entry.images:[])].filter(x=>typeof x?.name==='string'&&x.name.normalize('NFC')===name);
    if(a.length===1)bytes=a[0].bytes;
   }else if(w.lines){
    // A completed file listing must bind name AND byte count to this exact
    // directory. A plain name found somewhere in a tool transcript is ignored.
    let active=false;
    for(const l of w.lines){
     const line=l.trimEnd();if(!line){active=false;continue}
     if(line.startsWith('/')){active=line===parent||line===parent+':';continue}
     const match=/^-[rwxstST-]{9}[+@.]?\s+1\s+\S+\s+\S+\s+(\d{1,10})\s+\S+\s+\S+\s+\S+\s+(.+)$/.exec(line);
     if(!match)continue;
     if(match[2]===p.normalize('NFC')||active&&match[2]===name){bytes=Number(match[1]);break}
    }
   }
   if(Number.isSafeInteger(bytes)&&bytes>0&&bytes<=1024*1024*1024){
    proofs.push([p,{bytes,id:w.id,at:w.at}]);break
   }
  }
 }
 for(const [p,a]of proofs)if(!out.has(p)&&raw.split(p).length===2)out.set(p,a);
 for(const [p,kind] of dirs){
  if(!p.startsWith('/')||p!==path.resolve(p)||!entryName(p))continue;
  const root=kind==='root'?p:path.dirname(p);
  if(dirs.some(([d,k])=>k==='root'&&d===root)&&proofs.some(([d])=>path.dirname(d)===root&&out.has(d)))
   out.set(p,{folder:kind});
 }
 return out;
}

function exposure(session,b,c,r){
 const items=r.items||r.entries.map((body,n)=>({body,itemId:'plain-'+n,observedAt:body.at||body.timestamp}));
 const entries=[],files=new Map(),rawByKey=new Map(),itemKey=new Set();
 const messages=new Set();let group=new Map();const later=[];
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
  if(m.kind==='tool-call'){
   if(!r.items||r.orcaSessionId!==c.id||!r.epoch||!when||typeof i.itemId!=='string')continue;
   const {files:shots,lost}=session.files.scene(session,b,c,i,when);
   if(!shots.length&&!lost.length)continue;
   // 与原生一致：两段文字之间的连续读图归为一组，同一文件只留最近一次。
   let row=entries.at(-1);
   if(!row?.scene||row.files.length+shots.length>24){
    row={type:'message',me:false,text:'',key:session.key('scene',b.id,c.id,r.epoch,i.itemId),when,short:false,files:[],missing:0,lost:[],refs:[],viewed:true,scene:true};
    entries.push(row);rawByKey.set(row.key,row);group=new Map();
   }
   for(const f of shots){
    const old=group.get(f.origin),n=old?row.files.findIndex(x=>x.id===old):-1;
    group.set(f.origin,f.id);
    if(n>=0){files.delete(old);row.files[n]=showFile(f)}else row.files.push(showFile(f));
    files.set(f.id,{...f,source:row.key});
   }
   row.missing+=lost.length;row.lost.push(...lost.slice(0,12-row.lost.length));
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
  const tag=text.lastIndexOf(uploadTag);
  if(trusted&&i.itemId&&isUser&&!mail&&tag>=0)refs.push(...session.files.uploadsIn(text,b,c));
  const {files:linked,lost}=session.files.history(session,b,c,key,refs,when);
  for(const f of linked)files.set(f.id,{...f,source:key});
  let raw=strip(isUser?stripPrefix(tag<0?text:text.slice(0,tag)):text);
  // 只有当前会话里由助手本人写下的正文才可能带出交付文件。本人消息、转来的邮件和工具输出都不行。
  let marks=[];
  if(!isUser&&trusted&&i.itemId&&(!m.state||m.state==='completed')&&r.orcaSessionId===c.id&&!m.from&&!m.origin&&!m.typedBy&&!i.shortened&&!m.shortened&&
     !/^\s*(?:>|(?:示例|例子|例如|转述|举例|引用如下)[：:])/m.test(raw)&&
     !illustrative(raw)&&!/(?:引用如下|用户粘贴|用户输入|工具输出|工具返回|工具结果|转引自|据说|转发自|转贴自|\[引用自|<tool_result>)/i.test(raw)){
   const denied=new Set(),evidence=['message',when,digest(original),'text'],found=session.files.inline(session,b,c,{text:raw,at:when,evidence:[...evidence,key],known:linked,denied,direct:m.state==='completed'&&raw.length<=50000&&Array.isArray(m.blocks),proof:trusted?attest(items,ix,raw,denied):new Map()});
   for(const f of [...found.files,...found.roots])files.set(f.id,{...f,source:key});
   linked.push(...found.files);raw=found.marked;marks=found.refs;
   if(found.dirs.length)later.push([{...found,at:when,evidence},found.files.length,key]);
  }else raw=neutral(raw);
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
  const formal=linked.filter(f=>!f.inline).length;
  const missing=mdMissing+Math.max(0,refs.length-formal,Number((viewed||hasPlaceholder||tag>=0)&&!formal));
  const plain=tidy(marks.length?scrub(raw):clean(raw,50000));
  const outputs=mail||[{type:'message',me:isUser,text:plain}];
  for(const [n,out] of outputs.entries()){
   const media=n?[]:linked.map(showFile);
   if(!out.text.trim()&&!media.length&&!missing&&!out.title)continue;
   const id=n?session.key('sub',key,n):key;
   const row={...out,key:id,when,short:!!i.shortened||!!m.shortened||raw.length>50000,files:media,missing:n?0:missing,lost:n?[]:lost,refs:n?[]:marks,viewed};
   if(mail){row.text=tidy(row.text);row.title=tidy(row.title)}
   if(row.type==='message'&&viewed&&media.length&&!isUser){
    const prev=entries.at(-1);
    if(prev?.viewed&&!prev.scene&&!prev.me&&prev.files.length+media.length<=12){
     prev.files.push(...media);prev.missing+=missing;
     for(const f of media)files.get(f.id).source=prev.key;
     continue;
    }
   }
   if(trusted&&row.me&&r.outbound?.has(i.itemId))row.outgoing=r.outbound.get(i.itemId);
   entries.push(row);rawByKey.set(id,row);
  }
 }
 // 目录里的文件要等整段会话的交付都核验后再对应。
 for(const [t,n,key]of later){
  const row=rawByKey.get(key);if(!row)continue;
  session.files.folders(session,b,c,t);
  for(const f of t.files.slice(n)){files.set(f.id,{...f,source:key});row.files.push(showFile(f))}
 }
 return {entries,files,rawByKey};
}
// 引用文字时，文件位置换成可读文件名。
const named=row=>row.text.replace(/\ue010(\d+)\ue011/g,(_,n)=>{const f=row.refs[n];return f?'「'+(row.files.find(x=>x.id===f.id)?.name||f.name||f.label||'文件')+'」':''});
const pagesBack=o=>{const n=o?.back??0;expectInput(Number.isInteger(n)&&n>=0&&n<=9);return n};
async function quote(session,b,c,q){
 if(!q)return {text:'',files:[]};
 expectInput(typeof q.key==='string'&&typeof q.text==='string'&&q.text.length<=1800&&typeof q.file==='string');
 let label,row,source='';
 if(q.item){
  const {rows,chats}=await session.scope(b,true);
  const i=rows.find(r=>r.chat.id===c.id&&session.itemKey(b,c,r)===q.item);
  check(i);const v=await session.detail(b,c,i,chats);
  check(session.stamp(v.item)===q.key);
  row={text:'',title:clean(i.title,200)};
  source='事项 #'+i.number;
  label=session.files.references(session,b,c,v).find(f=>f.id===q.file);
 }else{
  const r=await session.bridge.read(c,pagesBack(q));check(!r.orcaSessionId||r.orcaSessionId===c.id);
  await session.files.snapshots?.prime(r.items);
  const view=exposure(session,b,c,r);
  row=view.rawByKey.get(q.key);check(row,409,'quote','引用的内容已变化，请重新选择。');
  row={...row,text:named(row)};
  source=row.me?'本人':row.source||b.name;
  if(q.file){label=view.files.get(q.file);check(label?.source===row.key,409,'quote','被引用的文件已变化，请重新选择。')}
 }
 const excerpt=(q.text||row.text||row.title||'').slice(0,1800);
 const flatten=t=>t.replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g,'$1').replace(/[*_`\s]/g,'').replace(/[•·]/g,'');
 check(!q.text||row.text.includes(q.text)||flatten(q.text).length>0&&flatten(row.text).includes(flatten(q.text)),409,'quote','选中的内容已变化，请重新引用。');
 const files=[];
 if(q.file){
  check(label,409,'quote','被引用的文件已变化，请重新选择。');
  check(!label.directory,409,'quote','请引用交付消息。');check(!label.member,409,'quote','压缩包内的文档只能下载，请引用交付消息。');
  if(label.trust==='input')files.push(label);
  else {
  const bytes=label.trust==='seen'?await session.files.snapshots.load(label.path,label.signature):session.files.read(label).data;
  files.push({name:label.name,bytes,hash:digest(bytes),mime:label.mime});
  }
 }
 expectInput(excerpt||files.length,'请先选择要引用的内容。');
 return {text:'[引用自'+source+(label?' · '+(label.trust==='input'?label.ref:label.name):'')+'，仅作参考]\n'+excerpt.split('\n').map(l=>'> '+l).join('\n')+'\n\n',files};
}
module.exports={attest,exposure,quote,safeTitle,pagesBack};
