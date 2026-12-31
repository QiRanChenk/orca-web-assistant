'use strict';
// 原生聊天会把「读取图片」的工具事件直接显示为图片。这里按同一规则取图。
// 只识别结构化事件里的目标图片，不解析命令、参数正文或工具输出，也不把它们交给浏览器。
const fs=require('node:fs'),path=require('node:path');
const {check,digest,uid}=require('./base.cjs');
const {extOf,forbid}=require('./delivery.cjs');
const READS=new Set(['read','read_file','view_file']);
const text=v=>typeof v==='string'&&v.trim()?v:null;
const picture=p=>typeof p==='string'&&p.length<=1000&&p.startsWith('/')&&!/[\u0000-\u001f]/.test(p)&&extOf(p)?.preview==='image';
function parsed(v){
 if(typeof v!=='string')return v;
 if(!/^\s*[{[]/.test(v)||v.length>20000)return null;
 try{return JSON.parse(v)}catch{return null}
}
// 与 Orca 1.4.325 的判定一致。读取类工具只认其目标文件，其他工具只认 Orca 另行登记的图片。
function target(m){
 const o=parsed(m.input),name=typeof m.name==='string'?m.name.trim().toLowerCase():'';
 if(!READS.has(name)||m.mcpIdentity?.server&&m.mcpIdentity.tool||!o||typeof o!=='object'||Array.isArray(o)||text(o.command)||text(o.cmd))return null;
 const file=o.file_path??o.filePath;
 if(file==null&&o.target_file!=null)return null;
 const p=file??(text(o.query)||text(o.pattern)?undefined:o.path);
 return picture(p)?p:null;
}
function pictures(m){
 if(m?.kind!=='tool-call')return [];
 const listed=k=>(Array.isArray(m[k])?m[k]:[]).filter(picture),p=target(m);
 if(p)return m.state==='completed'?[{path:p,stored:(m.readImagePaths?listed('readImagePaths'):listed('outputImagePaths'))[0]}]:[];
 return [...new Set([...listed('outputImagePaths'),...listed('readImagePaths')])].slice(0,20).map(p=>({path:p}));
}
// 位置不可直接读取的图片（例如临时目录）仍要过名称检查，敏感名称不论来源都不显示。
// macOS /private/tmp and /private/var/folders are OS prefixes, not
// credential directory names. Only this name check on stored snapshots strips
// the prefix. Permission to open the actual path is still decided by Locator.
const sensitive=p=>p.normalize('NFKC').replace(/^\/private\/(?=tmp\/|var\/folders\/)/,'/').split('/').some(s=>s&&forbid.test(s.replace(/^\.+/,'')||'x'));

function kind(b){
 const h=b.subarray(0,16);
 if(h.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return ['image/png','.png'];
 if(h.subarray(0,3).toString('hex')==='ffd8ff')return ['image/jpeg','.jpg'];
 if(h.toString('latin1',0,4)==='RIFF'&&h.toString('latin1',8,12)==='WEBP')return ['image/webp','.webp'];
 if(/^GIF8[79]a/.test(h.toString('latin1')))return ['image/gif','.gif'];
 return null;
}
// 供应商会话记录中保存了助手当时看到的图片。只按 Orca 事件自带的会话号和调用号精确取一张，
// 其余内容不返回、不缓存、不记录。文件只追加，因此只续读新增部分并记住位置。
const LINE=48*1024*1024,CACHE=32*1024*1024;
class Snapshots{
 constructor(home){this.root=path.join(home,'.claude','projects');this.books=new Map();this.absent=new Map();this.meta=new Map();this.held=new Map();this.bytes=0;this.job=Promise.resolve()}
 static key(i){
  let v;try{v=decodeURIComponent(String(i?.itemId||''))}catch{return null}
  const m=/^orca:claude-tool:([0-9a-f-]{36}):(toolu_\w{6,80})$/i.exec(v);
  return m&&uid(m[1])&&i.body?.callId===m[2]?{book:m[1].toLowerCase(),call:m[2],id:'seen:'+m[1].toLowerCase()+':'+m[2]}:null;
 }
 stat(p){
  const s=fs.lstatSync(p);
  if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||s.mode&0o022||fs.realpathSync(p)!==p)throw Error('record');
  return s;
 }
 locate(id){
  let b=this.books.get(id);if(b)return b;
  if(this.absent.get(id)>Date.now())return null;
  // 只按会话号的确切文件名查找，不浏览其他记录。
  const rows=fs.readdirSync(this.root,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>path.join(this.root,d.name,id+'.jsonl')).filter(p=>fs.existsSync(p));
  if(rows.length!==1){if(this.absent.size>500)this.absent.clear();this.absent.set(id,Date.now()+60000);return null}
  const s=this.stat(rows[0]);b={path:rows[0],ino:s.ino,at:0,calls:new Map()};
  this.books.set(id,b);return b;
 }
 async extend(b){
  const s=this.stat(b.path);
  if(s.ino!==b.ino||s.size<b.at){b.ino=s.ino;b.at=0;b.calls.clear()}
  if(s.size===b.at)return;
  const h=await fs.promises.open(b.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
   const size=s.size;let keep=Buffer.alloc(0),at=b.at;
   while(at<size){
    const chunk=Buffer.allocUnsafe(Math.min(4*1024*1024,size-at)),{bytesRead}=await h.read(chunk,0,chunk.length,at);
    if(!bytesRead)break;
    let from=0,base=at-keep.length;const all=keep.length?Buffer.concat([keep,chunk.subarray(0,bytesRead)]):chunk.subarray(0,bytesRead);
    for(let n=all.indexOf(10,keep.length);n>=0;n=all.indexOf(10,from)){
     const line=all.subarray(from,n);
     if(line.includes('"type":"image"')&&line.includes('"tool_result"'))
      for(let k=line.indexOf('"tool_use_id":"');k>=0;k=line.indexOf('"tool_use_id":"',k+15)){
       const call=line.toString('latin1',k+15,line.indexOf(34,k+15));
       if(/^toolu_\w{6,80}$/.test(call)&&!b.calls.has(call))b.calls.set(call,[base+from,n-from]);
      }
     from=n+1;b.at=base+from;
    }
    keep=Buffer.from(all.subarray(from));at+=bytesRead;
    if(keep.length>LINE)break;
   }
  }finally{await h.close()}
 }
 async extract(k){
  const b=this.locate(k.book),spot=b?.calls.get(k.call);if(!spot||spot[1]>LINE)return null;
  const h=await fs.promises.open(b.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let line;
  try{line=Buffer.alloc(spot[1]);await h.read(line,0,line.length,spot[0])}finally{await h.close()}
  const row=JSON.parse(line.toString('utf8'));
  if(row.sessionId!==undefined&&String(row.sessionId).toLowerCase()!==k.book)return null;
  const hit=(Array.isArray(row.message?.content)?row.message.content:[]).filter(x=>x?.type==='tool_result'&&x.tool_use_id===k.call&&x.is_error!==true);
  const images=hit.length===1&&Array.isArray(hit[0].content)?hit[0].content.filter(x=>x?.type==='image'&&x.source?.type==='base64'&&typeof x.source.data==='string'):[];
  if(images.length!==1)return null;
  const data=Buffer.from(images[0].source.data,'base64'),t=kind(data);
  return t&&data.length?{data,mime:t[0],ext:t[1],hash:digest(data)}:null;
 }
 hold(id,x){
  if(this.held.has(id)||x.data.length>CACHE)return;
  this.held.set(id,x);this.bytes+=x.data.length;
  while(this.bytes>CACHE){const [k,v]=this.held.entries().next().value;this.held.delete(k);this.bytes-=v.data.length}
 }
 // 列出会话前先补齐所需图片的类型与大小。同一时间只做一次。
 prime(items){
  const need=[];
  for(const i of Array.isArray(items)?items:[]){
   if(i?.body?.kind!=='tool-call'||!pictures(i.body).length)continue;
   const k=Snapshots.key(i);if(k&&!this.meta.has(k.id))need.push(k);
  }
  if(!need.length)return Promise.resolve();
  return this.job=this.job.catch(()=>{}).then(async()=>{
   const read=new Set();
   for(const k of need){
    if(this.meta.has(k.id))continue;
    try{
     const b=this.locate(k.book);if(!b)continue;
     if(!b.calls.has(k.call)&&!read.has(b)){read.add(b);await this.extend(b)}
     const x=await this.extract(k);if(!x)continue;
     if(this.meta.size>=6000)this.meta.delete(this.meta.keys().next().value);
     this.meta.set(k.id,{size:x.data.length,mime:x.mime,ext:x.ext,hash:x.hash});
    }catch{/* 缺少副本时由页面说明原因 */}
   }
  });
 }
 describe(id){
  const m=this.meta.get(id);
  return m?{mime:m.mime,preview:'image',ext:m.ext,size:m.size,signature:m.hash,version:m.hash,written:0,moved:0}:{reason:'past'};
 }
 async load(id,hash){
  let x=this.held.get(id);
  if(!x){const m=/^seen:([0-9a-f-]{36}):(toolu_\w+)$/.exec(id);x=m&&await this.extract({book:m[1],call:m[2]}).catch(()=>null)}
  check(x&&x.hash===hash,409,'file','当时的图片副本已不可读取，请刷新后重试。');
  this.hold(id,x);return x.data;
 }
}
module.exports={Snapshots,pictures,sensitive};
