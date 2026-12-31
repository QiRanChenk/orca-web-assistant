'use strict';
// 交付文件。只从 Orca 会话记录和事项记录的服务端原文取得文件位置，再按路径、类型、
// 时间与文件状态逐项核验。浏览器只持有不透明标识，不能提供路径，也收不到路径。
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {crc32}=require('node:zlib'),{createHash}=require('node:crypto');
const {check,digest,clean,Failure}=require('./base.cjs');
const {inspectArchive}=require('./archives.cjs');
const gate=require('./gate.cjs');
const {contents,frozen,MIDWAY}=require('./versions.cjs');
const WHOLE=8*1024*1024,LARGEST=1024*1024*1024,CHUNK=2*1024*1024,TEXT=2*1024*1024;
const table=(mime,preview,names)=>names.split(' ').map(x=>['.'+x,{mime,preview}]);
const TYPES=new Map([
 ...[['png','png'],['jpg','jpeg'],['jpeg','jpeg'],['webp','webp'],['gif','gif'],['avif','avif'],['bmp','bmp'],['svg','svg+xml']].map(([x,m])=>['.'+x,{mime:'image/'+m,preview:'image'}]),
 ...table('application/pdf','pages','pdf'),...table('application/octet-stream','pages','ai'),
 ...table('text/html','html','html htm'),...table('text/markdown','markdown','md'),...table('text/csv','csv','csv'),
 ...table('text/plain','text','txt json py css ts js log srt vtt tsv xml yaml yml'),
 ...table('application/octet-stream','','eps psd psb cdr indd idml sketch fig xd xcf afdesign afphoto afpub tif tiff heic heif ico icns dxf dwg stl obj step stp blend glb doc docx xls xlsx ppt pptx pages numbers key wps et dps rtf odt ods odp epub eml msg ics ttf otf woff woff2 mp3 wav m4a aac flac mp4 mov m4v webm zip 7z rar tar gz tgz dmg pkg apk ipa exe msi')
]);
const REASONS={
 gone:'原文件已移动或删除。',changed:'交付后文件被改动或换成了其他版本，不能当作当时的交付件。',
 place:'文件不在可交付的位置（隐藏、系统、临时或外接目录）。',sensitive:'文件或所在目录属于密钥、凭据或敏感资料，固定拦截，不能放行。',
 link:'这里指向的是快捷方式或别处的文件，已拦截。',folder:'这是文件夹。请让助手打包成 ZIP 再交付。',
 type:'此文件类型不在可交付范围。',large:'文件超过 1 GB，请在电脑上取用。',empty:'文件是空的。',owner:'文件权限设置不符合要求，已拦截。',
 time:'记录缺少可核对的交付时间。',cited:'助手只是引用了这份资料，没有把它作为成品交付。',other:'文件属于其他会话，不能在这里打开。',
 relative:'助手没有写明文件的完整位置，无法核对。',cut:'这处文件引用不完整，无法核对。',record:'找不到这份文件的交付记录，无法核对来源，不提供下载。',web:'这里引用的是网址，不是文件。',
 past:'原图后来被改动、移走或不在可读取的位置，且没有保存当时的副本。'
};
// 命中可调规则时，原因里直接带着说明。
const explain=reason=>gate.ruled(reason)||REASONS[reason];
const nameOf=p=>path.basename(p).normalize('NFC');
const extOf=p=>TYPES.get(path.extname(p).toLowerCase());
const plainName=n=>typeof n==='string'&&n.length>0&&Buffer.byteLength(n)<=255&&n===path.basename(n)&&!gate.judge(n)?.fixed;
const allowedName=n=>plainName(n)&&!gate.judge(n);
// shownName 按当前规则决定名称能否显示。entryName 只看固定保护，可调规则由 inspect 判断并说明。
const shownName=p=>{const n=typeof p==='string'?nameOf(p):'';return allowedName(n)?n:''};
const entryName=p=>{const n=typeof p==='string'?nameOf(p):'';return plainName(n)?n:''};

const delivered=/^[^/]+\/(?!(?:memory|skills|logs)\/).+/i;
// 放宽交付目录名之后，仍按整段目录名排除本机配置、运行数据和部署工程。只看目录，不误伤「配置单.pdf」这类文件名。
const operational=/(?:^|\/)(?:configs?|conf|settings|配置|配置文件|运行数据|runtime|secrets?|__OWA_OPERATIONAL_DIRS__|node_modules)\//i;
const managed=/^(?:agent-session-attachments|item-files|item-images|bot-item-attachments)\/[A-Za-z0-9_-]{12,100}\/[^/]+$/;
class Locator{
 constructor(home,base){
  this.home=home+'/';this.base=base+'/';
  this.apps=['Library/Application Support/Orca','Library/Application Support/orca','.config/Orca','.config/orca','.orca'].map(d=>path.join(home,d)+'/');
  this.generated=path.join(home,'.codex','generated_images')+'/';this.bots=path.join(home,'.orca','bots')+'/';
 }
 // The browser never chooses a root. A document must be in a project
 // or delivery subtree. Container directories and entire workspaces are not shares.
 project(rel,folder=false){
  const parts=rel.split('/'),[a,b,c]=parts;
  if(parts.some(x=>!x||x.trim()!==x||/[\\/:]/.test(x.normalize('NFKC'))))return false;
  if(a==='Documents'&&b==='__OWA_PROJECT_ROOT__'){
   if(parts.length<4||/^(?:__OWA_PRIVATE_PROJECTS__)/i.test(c))return false;
   return !(folder&&c==='__OWA_PROJECT_CONTAINER__'&&parts.length<5);
  }
  if(a==='orca'&&b==='projects')return parts.length>=4;
  if(!['Documents','Desktop','Downloads'].includes(a)||!b)return false;
  const output=/^(?:final|deliver(?:y|ables?)?|exports?|outputs?|交付.*|交稿.*|成品.*|定稿.*|作品.*)$/i;
  return (parts.length>=3&&(a==='Documents'&&/(项目|设计|排版|客户|插画|校样|工程|projects?)/i.test(b)||output.test(b)||output.test(c)))||
    (folder&&parts.length===2&&output.test(b));
 }
 checked(p){
  let walk=this.home.slice(0,-1),s=fs.lstatSync(walk);
  if(!s.isDirectory()||s.isSymbolicLink())throw Error('base');
  for(const el of p.slice(this.home.length).split('/')){
   walk=path.join(walk,el);s=fs.lstatSync(walk);
   if(s.isSymbolicLink()||walk!==p&&(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o022)))throw Error('link');
  }
  if(fs.realpathSync(p).normalize('NFC')!==p.normalize('NFC'))throw Error('alias');
  return s;
 }
 // 不读盘，仅判断位置是否允许。会话预览目录由 Orca 以会话标识的摘要命名，只认当前会话自己的目录。
 place(p,mode,chat){return this.locate(p,mode,chat).bad}
 // 可调的名称规则。只在位置合规、确有此文件之后才判断。
 ruled(p,mode,chat,folder=false){const {bad,rest}=this.locate(p,mode,chat);return bad?null:gate.judge(rest+(folder?'/':''))}
 locate(p,mode,chat){
  const no=bad=>({bad});
  if(typeof p!=='string'||!p.startsWith('/')||p.length>1000||p!==path.resolve(p))return no('place');
  if(p.startsWith(this.base)||!p.startsWith(this.home))return no('place');
  let rest;
  if(mode==='delivery'&&!this.project(p.slice(this.home.length))&&!this.apps.some(x=>p.startsWith(x+'chat-scratch/')))return no('place');
  const app=this.apps.find(x=>p.startsWith(x));
  if(app&&!p.startsWith(this.bots)){
   rest=p.slice(app.length);
   const [area,owner,...tail]=rest.split('/');
   if(area==='chat-scratch'){
    if(!tail.length)return no('place');
    if(typeof chat!=='string'||owner!==require('node:crypto').createHash('sha256').update(chat).digest('hex').slice(0,32))return no('other');
    rest=tail.join('/');
   }else if(!['images','files','image','document'].includes(mode)||!managed.test(rest))return no('place');
  }else if(p.startsWith(this.generated)){
   rest=p.slice(this.generated.length);
   if(!/^[\w-]+\/[\w.-]+$/.test(rest)||extOf(p)?.preview!=='image')return no('place');
  }else if(p.startsWith(this.bots)){
   rest=p.slice(this.bots.length);if(!delivered.test(rest)||rest.split('/').length<3)return no('place');
  }else{
   rest=p.slice(this.home.length);
   if(/^(?:Library|Applications)(?:\/|$)/i.test(rest)||rest.split('/').length<2||/(?:^|\/)\.[^/]*\//.test(rest))return no('place');
  }
  const plain=rest.normalize('NFKC');
  if(/(?:^|\/)\.[^/]*\//.test(plain))return no('place');
  if(gate.judge(rest)?.fixed||operational.test(plain+'/')||/(?:^|\/)(?:钥匙|认证信息|签发|私密资料|内部资料|数据仓库|软件包|Keychains?|Caches?|vault|secrets?|cert(?:s|ificates?)?|auth|sessions?|security|configurations?|build|dist|vendor|target|venv)(?:\/|$)/i.test(plain))return no('sensitive');
  if(Buffer.byteLength(path.basename(p))>255)return no('place');
  return {bad:'',rest};
 }
 // 返回文件状态或明确原因。位置不合规时不接触磁盘，避免借引用探测别处文件是否存在。
 inspect(p,mode,chat,downloadFallback=false){
  const bad=this.place(p,mode,chat);if(bad)return {reason:bad};
  let s;
  try{
   s=mode==='delivery'?this.checked(p):fs.lstatSync(p,{bigint:false});
   if(s.isSymbolicLink()||fs.realpathSync(p).normalize('NFC')!==p.normalize('NFC'))return {reason:'link'};
  }catch(e){return {reason:e.code==='ENOENT'?'gone':'link'}}
  if(s.isDirectory())return {reason:'folder'};
  // An unknown format can never grant access on its own. Only a direct
  // assistant delivery or a guarded directory entry opts in. Always attachment.
  const generic=downloadFallback&&mode==='delivery'&&(!extOf(p)||SOURCE.test(p));
  const t=generic?{mime:'application/octet-stream',preview:''}:extOf(p);
  if(!t||['images','image'].includes(mode)&&t.preview!=='image')return {reason:'type'};
  if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||s.mode&0o022)return {reason:'owner'};
  if(s.size<1)return {reason:'empty'};if(s.size>LARGEST)return {reason:'large'};
  // 命中可调规则的文件，内容摘要在放行名单里才继续。
  const hit=this.ruled(p,mode,chat)||gate.oversize(s.size);
  if(hit&&!gate.cleared(p,s)){gate.note(p,s,hit);return {reason:gate.soft(hit)}}
  return {...(generic?{opaque:true}:{}),modified:Math.floor(s.mtimeMs),mime:t.mime,preview:t.preview,size:s.size,signature:contents(s),version:contents(s),
   written:Math.floor(Math.max(s.birthtimeMs,s.mtimeMs)),moved:Math.floor(s.ctimeMs)};
 }
}

// 只识别 Orca 自身支持的写法。代码块和行内代码中的示例按普通文字处理。
const OPEN='\ue010',SHUT='\ue011',strip=t=>t.replace(/[\ue010-\ue01f]/g,'');
const citation=':codex-file-citation{';
function attributes(text,from){
 const re=/[ \t]*([a-z_][a-z0-9_]*)[ \t]*=[ \t]*"((?:\\"|\\(?!")|[^"\\\r\n])*)"/gy,out=new Map();
 re.lastIndex=from;let end=from;
 for(let m=re.exec(text);m&&end-from<8192;m=re.exec(text)){
  if(out.size&&!/^[ \t]/.test(m[0])||out.has(m[1]))return null;
  out.set(m[1],m[2].replace(/\\"/g,'"'));end=re.lastIndex;
 }
 const tail=/[ \t]*\}/y;tail.lastIndex=end;
 return out.size&&tail.test(text)?{values:out,end:tail.lastIndex}:null;
}
function bracket(s,from){
 let depth=0;
 for(let i=from;i<s.length&&i-from<600;i++){
  if(s[i]==='\\'){i++;continue}
  if(s[i]==='[')depth++;else if(s[i]===']'&&--depth===0)return i;
 }
 return -1;
}
// 尖括号内按原样取用。未加尖括号时按成对括号截取，容许空格和文件名中的括号。
function destination(s,from){
 const angle=/^\(\s*<([^<>\n]{1,2000})>(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/.exec(s.slice(from,from+2600));
 if(angle)return {target:angle[1].trim(),end:from+angle[0].length};
 let depth=0;
 for(let i=from;i<s.length&&i-from<2400;i++){
  if(s[i]==='\\'&&/[()]/.test(s[i+1]||'')){i++;continue}
  if(s[i]==='(')depth++;else if(s[i]===')'&&--depth===0){
   const inner=s.slice(from+1,i).trim().replace(/\s+(?:"[^"]*"|'[^']*')$/,'').replace(/\\([()])/g,'$1');
   return {target:inner,end:i+1};
  }
 }
 return null;
}
function decoded(t){try{return decodeURIComponent(t)}catch{return t}}
function target(raw,home){
 const line=/(?::\d+(?:[-:]\d+)*|#L\d+(?:-L?\d+)?)$/i,cited=line.test(raw);
 let t=raw.replace(line,'');
 if(/^file:\/\//i.test(t))t=decoded(t.replace(/^file:\/\/(?:localhost)?/i,''));
 if(t.startsWith('~/'))t=home+t.slice(1);
 if(t.startsWith('/')&&!t.startsWith('//')){
  const all=[t,decoded(t)].filter((x,n,a)=>a.indexOf(x)===n&&!/[\u0000-\u001f]/.test(x));
  return {paths:all.flatMap(x=>[...new Set([x,x.normalize('NFC')])]),cited};
 }
 if(!/^(?:[a-z][a-z0-9+.-]*:|#|\/\/|www\.)/i.test(t)&&extOf(t))return {paths:[],name:nameOf(decoded(t)),reason:cited?'':'relative',cited};
 return null;
}
// 正文裸路径和行内代码里的路径。只识别带已知根目录的完整写法，网址中的同形片段不算。
const ROOT=/(?:file:\/\/(?:localhost)?)?(?:~|\/(?:Users|private|var|Volumes|tmp|etc|home|root|opt|Library|Applications|System|usr|mnt|srv|data|run|proc))\//y;
const suffix=[...TYPES.keys()].map(x=>x.slice(1)).sort((a,b)=>b.length-a.length).join('|');
const EXT=new RegExp('\\.(?:'+suffix+')(?![A-Za-z0-9_])','gi'),ENDS=new RegExp('\\.(?:'+suffix+')$','i'),AHEAD=new RegExp('^\\s+[^\\n，。；：！？、]{0,80}?\\.(?:'+suffix+')(?![A-Za-z0-9_])','i');
// 源码、配置和日志在正文中多为说明，不当作成品。用链接或引用明确交付时仍按原规则。
const SOURCE=/\.(?:js|cjs|mjs|ts|tsx|jsx|py|css|json|ya?ml|xml|log|sh|swift|toml|plist|lock|sql)$/i;
const pairs={')':'(','）':'（',']':'[','】':'【','》':'《','」':'「','』':'『','}':'{'},openers=new Set(Object.values(pairs));
const starts=(s,i)=>{ROOT.lastIndex=i;return ROOT.test(s)&&!(i&&/[\w.~\/%-]/.test(s[i-1]))&&!/(?:^|[^A-Za-z])[A-Za-z]:$/.test(s.slice(Math.max(0,i-3),i))};
const limit=s=>{const n=s.search(/[\n`<>"|\t“”]/);return s.slice(0,Math.min(n<0?s.length:n,800))};
// 仅凭写法判断路径在哪里结束。成对括号属于名称，句读、落单的括号和名称后的空格属于正文。
function reach(rest){
 const s=limit(rest),open=[];let i=0;
 for(;i<s.length;i++){
  const ch=s[i];
  if(/[，。；！？：、]/.test(ch))break;
  if(openers.has(ch)){open.push(ch);continue}
  if(pairs[ch]){if(open.at(-1)!==pairs[ch])break;open.pop();continue}
  if(/\s/.test(ch)&&!open.length){
   if(ENDS.test(s.slice(0,i))||starts(s,i+1)||!AHEAD.test(s.slice(i)))break;
  }
 }
 const end=s.slice(0,i).replace(/[\s.,;:!?'*_~]+$/,'').length;
 return Math.max(end,(ROOT.lastIndex=0,ROOT.exec(s)?.[0].length||0));
}
// 名称里可能带句读或空格，由调用方按从长到短核对哪一段是真实文件。
function ends(rest){
 const s=limit(rest),all=new Set([reach(rest),s.trimEnd().length]);
 for(const m of s.matchAll(EXT))all.add(m.index+m[0].length);
 for(const m of s.matchAll(/[\s，。；！？：、,;!?:*)）\]】》」』}]/g))all.add(m.index);
 return [...all].filter(n=>n>1).sort((a,b)=>b-a).slice(0,60);
}
// 不能核验或不属于交付的路径，只留末段名称。
function mention(p){
 const tail=/(?::\d+(?:[-:]\d+)*|#L\d+(?:-L?\d+)?)$/i.exec(p)?.[0]||'',bare=decoded(p.slice(0,p.length-tail.length).replace(/^file:\/\/(?:localhost)?/i,'')).replace(/\/+$/,'');
 const name=nameOf(bare);return allowedName(name)&&!/^(?:~|Users)$/.test(name)?'…/'+name+tail:'本机文件';
}
// Orca 等应用的内部链接不是网址也不是文件，接口路由等其他斜杠写法同样只留末段。
const INNER=/(?!https?:|file:|mailto:|data:|blob:|javascript:)[a-z][a-z0-9+.-]{2,20}:\/\/[^\s<>"`，。；！？【】（）)\]]*/iy,ROUTE=/\/[^\s\/`<>"，。；：！？、（）()\[\]【】「」]+(?:\/[^\s\/`<>"，。；：！？、（）()\[\]【】「」]+)+\/?/y;
function aside(s,i){
 const at=re=>{re.lastIndex=i;return re.exec(s)?.[0]};
 if(/[a-z]/i.test(s[i])&&!/[\w+.-]/.test(s[i-1]||'')){const x=at(INNER);if(x)return {text:'内部链接',used:x.length}}
 if(s[i]==='/'&&(!i||/[\s(\[（「：:]/.test(s[i-1]))){const x=at(ROUTE);if(x)return {text:mention(x),used:x.length}}
 return null;
}
function mentions(s){
 let out='',i=0;
 while(i<s.length){
  const web=/https?:\/\/[^\s<>"`，。；！？【】（）]+/iy;web.lastIndex=i;const u=web.exec(s);
  if(u){out+=u[0];i+=u[0].length;continue}
  if((s[i]==='/'||s[i]==='~'||s[i]==='f')&&starts(s,i)){const n=reach(s.slice(i));out+=mention(s.slice(i,i+n));i+=n;continue}
  const x=aside(s,i);if(x){out+=x.text;i+=x.used;continue}
  out+=s[i++];
 }
 return out;
}
function extract(text,home,take){
 let fence='';
 return strip(text).replace(/\r\n?/g,'\n').split('\n').map(line=>{
  const mark=/^\s*(`{3,}|~{3,})/.exec(line)?.[1];
  if(fence){if(mark&&mark[0]===fence[0]&&mark.length>=fence.length)fence='';return mentions(line)}
  if(mark){fence=mark;return line}
  // Ignore markdown quotes, attribution, shell commands, and transcript lines.
  if(/^\s*(?:>|[|│]|(?:[$%#]\s*)?(?:cd|cat|ls|cp|mv|rm|find|echo|open|stat|file|unzip|touch|tar|zip|curl|python3?|node)\s+)|(?:引用|转述|示例|命令|工具(?:输出|结果)|用户(?:输入|粘贴|提供|发来)|参考(?:路径|资料)|粘贴自|原件路径|根据你的|你(?:给的|发的|提供|粘贴)|并非交付|引用自|(?<!path=)[“「『"]\s*`?(?:file:|\/|~\/)|\b(?:stdout|stderr|tool[_ -]?(?:output|result)|user input)\b)/i.test(line.replace(/`[^`\n]+`/g,'``').replace(/\]\([^\n]+?\)/g,']()'))||/(?<!path=)[“「『"]\s*`?\/(?:Users|private|home)\//.test(line))return mentions(line);
  const visual=/^\s*::orca-visual\{/.exec(line);
  if(visual){
   const a=attributes(line,visual[0].length),file=a?.values.get('file')||'';
   const good=a&&!line.slice(a.end).trim()&&/^[A-Za-z0-9._-]{1,200}\.html$/.test(file)&&!file.startsWith('.');
   return take(good?{kind:'visual',file,label:a.values.get('title')||''}:{kind:'cut',label:''});
  }
  let out='',i=0;
  while(i<line.length){
   if(line[i]==='`'){
    const run=/^`+/.exec(line.slice(i))[0],rest=line.slice(i+run.length);
    const end=new RegExp('(?<!`)'+run+'(?!`)').exec(rest);
    const n=end?i+run.length+end.index+run.length:i+run.length,code=end?rest.slice(0,end.index):'',inner=code.trim();
    // 整段就是一个路径时按交付核验，命令和片段只隐去目录。
    if(end&&starts(inner,0)&&!/\s(?:~|\/(?:Users|private|tmp|var|Volumes))\//.test(inner)){const x=take({kind:'code',rest:inner,label:''});out+=x.text;i=n;continue}
    out+=end?run+mentions(code)+run:run;i=n;continue;
   }
   if(line[i]==='\\'){out+=line.slice(i,i+2);i+=2;continue}
   if(line.startsWith(citation,i)){
    const a=attributes(line,i+citation.length),p=a?.values.get('path')||'',purpose=a?.values.get('purpose');
    const t=a&&!a.values.has('mode')&&['source','output'].includes(purpose)?/^https?:\/\//i.test(p)?{paths:[],reason:'web'}:p.startsWith('/')&&!p.startsWith('//')?{paths:[p]}:null:null;
    if(t)out+=take({kind:'citation',label:'',...t,cited:purpose==='source'});
    else out+=take({kind:'cut',label:''});
    const close=line.indexOf('}',i);i=a?a.end:close<0?line.length:close+1;continue;
   }
   if(line[i]==='h'){const web=/https?:\/\/[^\s<>"`，。；！？【】（）]+/iy;web.lastIndex=i;const u=web.exec(line);if(u&&!/\w/.test(line[i-1]||'')){out+=u[0];i+=u[0].length;continue}}
   if((line[i]==='/'||line[i]==='~'||line[i]==='f')&&starts(line,i)){const x=take({kind:'bare',rest:line.slice(i),label:'',prefix:line.slice(0,i)});out+=x.text;i+=Math.max(1,x.used);continue}
   const image=line[i]==='!'&&line[i+1]==='[';
   if(line[i]==='['||image){
    const a=i+Number(image),b=bracket(line,a);
    if(b>0&&line[b+1]==='('){
     const d=destination(line,b+1),t=d&&target(d.target,home);
     if(t){out+=take({kind:image?'picture':'link',label:line.slice(a+1,b).replace(/[*_`]/g,'').replace(/\\(.)/g,'$1'),...t});i=d.end;continue}
     if(d&&/^(?!https?:|mailto:|data:|javascript:|blob:|cid:)[a-z][a-z0-9+.-]{2,20}:/i.test(d.target)){out+=line.slice(a+1,b);i=d.end;continue}
     if(d){out+=line.slice(i,d.end);i=d.end;continue}
    }
   }
   const x=aside(line,i);if(x){out+=x.text;i+=x.used;continue}
   out+=line[i++];
  }
  return out;
 }).join('\n');
}
// 本人消息、转来的邮件和说明文字。不核对磁盘，不产生入口。
const retold=l=>(l||'文件')+'（转述的文件，未附原件）';
const neutral=t=>typeof t==='string'?extract(t,'/',r=>r.kind==='code'?{text:'`'+mention(r.rest)+'`'}:r.kind==='bare'?(n=>({text:mention(r.rest.slice(0,n)),used:n}))(reach(r.rest)):r.kind==='visual'||r.kind==='cut'?'（转述的预览，未附原件）':r.kind==='link'&&r.cited?r.label||r.name||'参考资料':retold(r.label||r.name)):'';
// 分段脱敏，避免前后文字的遮盖规则吞掉已核验的文件位置标记。
function scrub(text,max=50000){
 return text.split(/(\ue010\d+\ue011)/).map((s,n)=>n%2?s:clean(s,max)).join('');
}
// 未核验来源中的残余标记，只保留可读说明。
const tidy=t=>t.replace(/!?\[([^\]\n]{0,300})\]\(<?\[(?:本机路径|路径已隐藏|受限内容)\][^\n)]{0,3}\)?/g,(_,s)=>(s||'文件')+'（转述的文件，未附原件）')
 .replace(/:codex-file-citation\{[^}\n]*\}?/g,'（转述的文件，未附原件）').replace(/^[ \t]*::orca-visual\{[^\n]*$/gm,'（转述的预览，未附原件）');

const SECRET='内容里有真实私钥、平台密钥或登录令牌，固定拦截，不能放行。请让助手另存脱敏版本。';
const refuse=(ok,text)=>check(ok,409,'file',text);
// 规则拦下的错误带 rule 标记，目录和打包据此略过这一件并说明，不当作读取失败。
function barred(text){throw Object.assign(new Failure(409,'file',text),{rule:text})}
async function part(h,size,at){
 const b=Buffer.alloc(size);let n=0;
 while(n<size){const {bytesRead}=await h.read(b,n,size-n,at+n);check(bytesRead>0,409,'file',MIDWAY);n+=bytesRead}
 return b;
}
// Word cards represent members of the delivered ZIP. Never resolve the archive
// member name as a filesystem path. Ambiguous or unsupported archives get no list.
const MB=1024*1024,docLimit=16*MB,archiveLimit=128*MB;
function zipEntries(tail,size,read,free=false){
 const at=tail.lastIndexOf(Buffer.from('504b0506','hex'));
 if(size>archiveLimit||at<0||at+22>tail.length||at+22+tail.readUInt16LE(at+20)!==tail.length||
    tail.readUInt32LE(at+4)!==0||tail.readUInt16LE(at+8)!==tail.readUInt16LE(at+10))return [];
 const count=tail.readUInt16LE(at+10),length=tail.readUInt32LE(at+12),from=tail.readUInt32LE(at+16);
 if(!count||count>256||length>512*1024||from+length!==size-tail.length+at)return [];
 const d=read(length,from),rows=[],seen=new Set(),ranges=[];let i=0,total=0;
 for(let slot=0;slot<count;slot++){
  if(i+46>d.length||d.readUInt32LE(i)!==0x02014b50||d.readUInt16LE(i+34)!==0)return [];
  const n=d.readUInt16LE(i+28),flag=d.readUInt16LE(i+8),method=d.readUInt16LE(i+10),mode=d.readUInt16LE(i+40)&0xf000;
  const data=d.readUInt32LE(i+20),plain=d.readUInt32LE(i+24),off=d.readUInt32LE(i+42),crc=d.readUInt32LE(i+16);
  const end=i+46+n+d.readUInt16LE(i+30)+d.readUInt16LE(i+32);
  if(!n||n>768||end>d.length||flag&~0x080e||![0,8].includes(method)||mode&&![0x4000,0x8000].includes(mode)||
     off+30+n+data>from||plain>docLimit||data>docLimit+65536||plain>Math.max(1,data)*256||(!method&&plain!==data))return [];
  const raw=d.subarray(i+46,i+46+n),full=new TextDecoder('utf-8',{fatal:true}).decode(raw);
  if(!Buffer.from(full).equals(raw)||full.includes('\\')||full.startsWith('/')||full.includes(':'))return [];
  const hit=gate.judge(full);if(hit&&(hit.fixed||!free))return [];
  const dir=full.endsWith('/'),pieces=(dir?full.slice(0,-1):full).split('/');
  if(pieces.length>10||pieces.some(k=>!plainName(k)||/[\/\\:]/.test(k.normalize('NFKC'))||k.trim()!==k)||dir&&(data||plain)||!dir&&mode===0x4000)return [];
  if((total+=plain)>archiveLimit)return [];
  // Local headers and central records must describe exactly the same member.
  const h=read(30+n,off);
  if(h.readUInt32LE(0)!==0x04034b50||h.readUInt16LE(6)!==flag||h.readUInt16LE(8)!==method||
     h.readUInt16LE(26)!==n||!h.subarray(30).equals(raw))return [];
  if(!(flag&8)&&(h.readUInt32LE(14)!==crc||h.readUInt32LE(18)!==data||h.readUInt32LE(22)!==plain))return [];
  const start=off+30+n+h.readUInt16LE(28),stop=start+data;
  if(stop>from||ranges.some(([x,y])=>off<y&&stop>x))return [];
  ranges.push([off,stop]);i=end;
  if(dir||!/\.docx$/i.test(full))continue;
  const name=pieces.at(-1).normalize('NFC'),unique=name.normalize('NFKC').toLowerCase();
  if(!plain||!data||seen.has(unique)||rows.length>=80)return [];
  seen.add(unique);rows.push({name,at:start,size:plain,compressed:data,method,crc});
 }
 return i===d.length?rows:[];
}
async function zipNames(h,size){
 const tail=await part(h,Math.min(size,66000),size-Math.min(size,66000)),at=tail.lastIndexOf(Buffer.from('504b0506','hex'));
 if(at<0||at+22>tail.length)return [];
 const length=tail.readUInt32LE(at+12),from=tail.readUInt32LE(at+16);
 if(length>16*1024*1024||from+length>size)return [];
 const d=await part(h,length,from),names=[];
 for(let i=0;i+46<=d.length&&d.readUInt32LE(i)===0x02014b50;){
  const n=d.readUInt16LE(i+28);names.push(d.toString('utf8',i+46,i+46+n));i+=46+n+d.readUInt16LE(i+30)+d.readUInt16LE(i+32);
 }
 return names;
}
const profile=home=>'(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny file-read* (subpath '+JSON.stringify(home.replace(/\/$/,''))+'))';
const RENDER=`ObjC.import('Foundation');ObjC.import('AppKit');ObjC.import('PDFKit');
function run(a){
 const d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath('/dev/fd/3'));
 const out=$.NSFileHandle.fileHandleWithStandardOutput,say=s=>out.writeData($(s).dataUsingEncoding($.NSUTF8StringEncoding));
 if(d.isNil()||d.isLocked){say(d.isNil()?'bad\\n':'locked\\n');return}
 const n=Number(d.pageCount),k=Number(a[0]),want=Number(a[1]);
 if(!(k>=0&&k<n)){say('range\\n');return}
 const p=d.pageAtIndex(k),b=p.boundsForBox($.kPDFDisplayBoxCropBox),turn=Math.abs(Number(p.rotation))%180===90;
 const w=turn?b.size.height:b.size.width,h=turn?b.size.width:b.size.height,f=Math.min(want/w,4800/h,8);
 const W=Math.max(1,Math.round(w*f)),H=Math.max(1,Math.round(h*f));
 const rep=$.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null,W,H,8,4,true,false,$.NSDeviceRGBColorSpace,0,0);
 const g=$.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);$.NSGraphicsContext.setCurrentContext(g);
 $.NSColor.whiteColor.setFill;$.NSRectFill($.NSMakeRect(0,0,W,H));
 const c=g.CGContext;$.CGContextScaleCTM(c,W/w,H/h);p.drawWithBoxToContext($.kPDFDisplayBoxCropBox,c);g.flushGraphics;
 say('ok '+n+' '+W+' '+H+'\\n');out.writeData(rep.representationUsingTypeProperties($.NSBitmapImageFileTypeJPEG,$({NSImageCompressionFactor:0.86})));
}`;
// PDF 在独立的受限进程中逐页转成图片，不联网、不写盘、读不到个人目录。浏览器不运行 PDF 内容。
function render(fd,page,width,home){
 return new Promise(resolve=>{
  const p=spawn('/usr/bin/sandbox-exec',['-p',profile(home),'/usr/bin/osascript','-l','JavaScript','-',String(page),String(width)],
   {stdio:['pipe','pipe','ignore',fd],cwd:'/',env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'},timeout:18000,killSignal:'SIGKILL'});
  const parts=[];let size=0;
  p.stdout.on('data',b=>{size+=b.length;if(size>24*1024*1024)p.kill('SIGKILL');else parts.push(b)});
  p.stdin.on('error',()=>{});p.once('error',()=>resolve(null));
  p.once('close',code=>{
   const b=Buffer.concat(parts),n=b.indexOf(10),head=n<0?'':b.toString('latin1',0,Math.min(n,80));
   const m=/^ok (\d+) (\d+) (\d+)$/.exec(head);
   resolve(code===0&&m?{pages:+m[1],width:+m[2],height:+m[3],data:b.subarray(n+1)}:{fault:head});
  });
  p.stdin.end(RENDER);
 });
}
class Delivery{
 constructor(home,inspect){this.home=home;this.inspect=inspect;this.scans=new Map();this.seen=new Map();this.memberHeld=0;this.memberJobs=0;this.lists=new Map();this.pages=new Map();this.held=0}
 // 每次访问都在打开后的同一文件句柄上核对，读取前后各核对一次。
 async open(f,work){
  const upload=f?.trust==='input',id=upload?frozen:contents;
  const same=()=>{const s=this.inspect(f);if(gate.ruled(s.reason))barred(gate.ruled(s.reason));refuse(!s.reason,REASONS[s.reason]||REASONS.record);return s.signature===f.signature};
  refuse(f&&same(),MIDWAY);
  const h=await fs.promises.open(f.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
   .catch(e=>refuse(false,['EPERM','EACCES'].includes(e.code)?'家中电脑的系统权限不允许网页服务读取这个文件夹。':REASONS.gone));
  try{
   // 内容版本必须前后一致。期间只有属性变化（例如系统加标记）时重读一次，不当作改动，
   // 但会重新检查敏感内容，并用摘要确认内容仍是同一版。
   for(let n=0;n<4;n++){
    const before=await h.stat();
    refuse(id(before)===f.signature&&same(),MIDWAY);
    const hash=upload?'':await this.scan(h,f,before);
    const value=await work(h,hash),after=await h.stat();
    refuse(id(after)===f.signature&&same(),MIDWAY);
    if(frozen(before)===frozen(after))return value;
   }
   refuse(false,'文件正被其他程序占用，请稍后再试。');
  }finally{await h.close()}
 }
 // Only the bytes inside the original archive can be downloaded. Do not stat,
 // read, convert, quote or unpack any nearby loose document.
 async member(f,ask){
  const z=f.archive,e=f.member,offset=ask.offset??0;
  check(ask.view===undefined&&!ask.thumb&&(ask.size===undefined||ask.offset!==undefined&&ask.size===CHUNK)&&
   Number.isSafeInteger(offset)&&offset>=0&&offset<e.size&&offset%CHUNK===0&&(ask.offset!==undefined||e.size<=WHOLE),400,'input','文档只提供原件下载。');
  const budget=e.size+e.compressed;
  check(this.memberHeld+budget<=48*MB&&this.memberJobs<2,429,'busy','正在读取压缩包，请稍后重试。');
  this.memberHeld+=budget;this.memberJobs++;
  try{
   const data=await this.open(z,async h=>{
    const raw=await part(h,e.compressed,e.at);
    let bytes=raw;
    if(e.method===8){
     const answer=await new Promise(resolve=>require('node:zlib').inflateRaw(raw,{info:true,maxOutputLength:e.size},(err,x)=>resolve(err?null:x)));
     refuse(answer&&answer.engine.bytesWritten===e.compressed,REASONS.record);bytes=answer.buffer;
    }
    refuse(bytes.length===e.size&&(crc32(bytes)>>>0)===e.crc,REASONS.record);
    if(gate.secretText(bytes.toString('latin1'),false))barred(SECRET);
    return Buffer.from(bytes.subarray(offset,offset+(ask.offset===undefined?e.size:CHUNK)));
   });
   return {data,mime:'application/octet-stream',image:false};
  }finally{this.memberHeld-=budget;this.memberJobs--}
 }
 entries(f){
  if(!f.confirmed||f.size>archiveLimit||f.size<22||this.inspect(f).signature!==f.signature)return [];
  let free=false;try{const s=fs.lstatSync(f.path);free=contents(s)===f.signature&&gate.cleared(f.path,s)}catch{return []}
  const key=digest([f.path,f.signature,gate.current().stamp,free].join('\0')),old=this.lists.get(key);if(old)return old;
  let rows=[];
  try{
   const fd=fs.openSync(f.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
   try{
    const read=(n,at)=>{const b=Buffer.alloc(n);let k=0;while(k<n){const r=fs.readSync(fd,b,k,n-k,at+k);if(!r)throw Error();k+=r}return b},n=Math.min(f.size,66000);
    if(contents(fs.fstatSync(fd))===f.signature)rows=zipEntries(read(n,f.size-n),f.size,read,free);
    if(contents(fs.fstatSync(fd))!==f.signature||this.inspect(f).signature!==f.signature)rows=[];
   }finally{fs.closeSync(fd)}
  }catch{rows=[]}
  if(this.lists.size>=60)this.lists.delete(this.lists.keys().next().value);
  this.lists.set(key,rows);return rows;
 }
 bytes(f,max=f.size){return this.open(f,h=>part(h,Math.min(f.size,max),0))}
 altered(p,signature){return !!this.seen.get(digest(p+'\0'+signature))?.altered}
 // 结果按规则版本分开记，规则一改就重新算。never 是固定保护，soft 是可以放行的那一条。
 async scan(h,f,before){
  const state=frozen(before),key=digest([f.path,state,gate.current().stamp].join('\0'));let row=this.scans.get(key);
  if(!row){
   const sum=createHash('sha256');let never='',soft=null;const text=f.opaque||['text','html','markdown','csv'].includes(f.preview)||f.mime==='image/svg+xml',step=4*1024*1024;
   for(let at=0;at<f.size&&!never;at+=step){
    const from=Math.max(0,at-512),raw=await part(h,Math.min(f.size,at+step)-from,from),s=raw.toString(text?'utf8':'latin1');
    sum.update(raw.subarray(at-from));
    if(gate.secretText(s,text))never=SECRET;else soft??=gate.softText(s,text);
   }
   const head=f.size>=4?(await part(h,4,0)).toString('latin1'):'';
   if(!never&&/\.key$/i.test(f.name)&&head!=='PK\x03\x04')never=REASONS.type;
   if(!never&&head==='PK\x03\x04'){
    const inside=await inspectArchive((n,at)=>part(h,n,at),f.size,f.name||path.basename(f.path),gate);
    if(inside)never=inside.never;
    if(inside)soft??=inside.soft;
    else for(const n of await zipNames(h,f.size)){
     const hit=gate.judge(n);
     if(hit?.fixed||/^(?:\/|[a-z]:)|(?:^|\/)\.\.(?:\/|$)/i.test(n)){never='压缩包内含密钥、凭据或越界路径，已拦截。请让助手重新打包。';break}
     if(hit)soft??={key:hit.key,why:'压缩包里'+hit.why};
    }
   }
   if(this.scans.size>=600)this.scans.delete(this.scans.keys().next().value);
   // 固定拦截时没有读完，摘要不可用。读完后文件若已有动静，这次结果不留用。
   row={never,soft,hash:never?'':sum.digest('hex')};if(frozen(await h.stat())===state)this.scans.set(key,row);
  }
  if(row.never){gate.note(f.path,before,{fixed:true,key:'fixed',why:row.never.replace(/，已拦截。.*$|。$/s,'')});barred(row.never)}
  if(row.soft&&!gate.released(row.hash,f.size)){gate.record(row.hash,f.size,f.path,row.soft);barred(gate.ruled(gate.soft(row.soft)))}
  // 修改时间和大小都没变，内容却不同：改完又把时间调了回去。
  const book=digest(f.path+'\0'+f.signature),old=this.seen.get(book);
  if(this.seen.size>=5000)this.seen.delete(this.seen.keys().next().value);
  const swapped=!!old&&old.hash!==row.hash;
  this.seen.set(book,{hash:row.hash,altered:swapped||!!old?.altered});
  refuse(!swapped,MIDWAY);return row.hash;
 }
 async serve(f,ask){
  if(ask.view===undefined){
   // Keep one original 2 MiB grant per segment, even for patched clients.
   check(ask.size===undefined||ask.offset!==undefined&&ask.size===CHUNK,400,'input','分段读取固定为 2 MiB。');
   const at=ask.offset===undefined?0:ask.offset;
   check(Number.isSafeInteger(at)&&at>=0&&(at<f.size||f.trust==='input'&&f.size===0&&at===0)&&at%CHUNK===0,400,'input','读取位置无效。');
   refuse(ask.offset!==undefined||f.size<=WHOLE,'文件较大，请刷新页面后再试。');
   return {mime:f.mime,image:f.preview==='image',data:await this.open(f,h=>part(h,ask.offset===undefined?f.size:Math.min(CHUNK,f.size-at),at))};
  }
  if(ask.view==='text'){
   check(['text','html','markdown','csv'].includes(f.preview),400,'input','此文件不支持文字预览。');
   const raw=await this.open(f,h=>part(h,Math.min(f.size,TEXT),0));
   let text;
   try{text=new TextDecoder('utf-8',{fatal:true}).decode(raw,{stream:f.size>TEXT})}catch{text=new TextDecoder('gb18030').decode(raw)}
   refuse(!text.includes('\0'),'文件不是可预览的文字格式，请下载后打开。');
   if(f.preview==='html')text=text.replace(/(?:file:\/\/|~?\/(?:Users|private|var|Volumes|tmp|home|Library)\/)[^"'<>`\n]*/g,'本机文件');
   else text=scrub(mentions(strip(text.slice(0,120000))),120000);
   return {text,cut:f.size>TEXT||f.preview!=='html'&&raw.length>120000};
  }
  check(['pages','page'].includes(ask.view)&&f.preview==='pages',400,'input','此文件不支持分页预览。');
  const page=ask.view==='pages'?0:ask.page,width=[900,1600,2400].includes(ask.width)?ask.width:900;
  check(Number.isSafeInteger(page)&&page>=0&&page<100000,400,'input','页码无效。');
  let key='';
  const found=await this.open(f,async(h,hash)=>{
   key=digest([f.path,f.signature,hash,page,width].join('\0'));
   if((await part(h,Math.min(5,f.size),0)).toString('latin1')!=='%PDF-')return {fault:'bad'};
   return this.pages.get(key)||render(h.fd,page,width,this.home);
  });
  refuse(found?.data,found?.fault==='locked'?'这份 PDF 设有打开密码，请下载后查看。':found?.fault==='range'?'没有这一页。':found?.fault==='bad'?'文件不含可预览的页面，请下载后用对应软件打开。':'这一页未能生成预览，请重试或下载原件。');
  if(!this.pages.has(key)){this.pages.set(key,found);this.held+=found.data.length}
  while(this.held>48*1024*1024){const [k,v]=this.pages.entries().next().value;this.pages.delete(k);this.held-=v.data.length}
  return ask.view==='pages'?{pages:found.pages,ratio:found.height/found.width}:{data:found.data};
 }
}
module.exports={contents,frozen,zipEntries,neutral,mention,reach,ends,SOURCE,Delivery,Locator,REASONS,TYPES,WHOLE,CHUNK,LARGEST,OPEN,SHUT,extract,scrub,tidy,strip,shownName,allowedName,extOf,explain,plainName,entryName};
