'use strict';
// A directory capability exists only while the exact originating reply, grant,
// and directory are present. Browser requests contain no filenames or paths.
const fs=require('node:fs'),path=require('node:path'),{crc32}=require('node:zlib');
const {check,expectInput}=require('./base.cjs');
const {CHUNK,entryName,explain}=require('./delivery.cjs');
const gate=require('./gate.cjs');
// 系统和办公软件自动写入的杂项，直接略过，不算被规则拦下。
const LITTER=/^(?:\.DS_Store|\.localized|\._.*|~\$.*|Thumbs\.db)$/i;
const PAGE=24,MAX_PAGE=4096,DEPTH=8,MAX_ENTRIES=512,MAX_BYTES=64*1024*1024;
const MOVED='文件夹或其中的文件有变化，请重新打开后再试。';
const fail=(pass,why=MOVED)=>check(pass,409,'file',why);
const message='目录过大。打包限 64 MB、512 项、8 层，请分开下载。';
const {verdict,MIDWAY}=require('./versions.cjs');
// 文件夹认的是同一个文件夹。里面增删或系统加标记不作废入口，每个文件另按自己的版本核对。
const stamp=s=>[s.dev,s.ino,s.birthtimeMs].join('-');
function directory(locator,p,chat,at){
 const bad=locator.place(p,'delivery',chat);if(bad)return {reason:bad};
 const rel=p.slice(locator.home.length);
 if(!locator.project(rel,true)||!entryName(p)||/(?:^|\/)(?:work|working|工作目录)(?:\/|$)/i.test(rel))return {reason:'place'};
 try{
  const st=locator.checked(p);
  if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o022))return {reason:'owner'};
  for(const name of ['.git','.hg','.svn','HEAD']){
   try{fs.lstatSync(path.join(p,name));return {reason:'place'}}catch(e){if(e.code!=='ENOENT')return {reason:'place'}}
  }
  const modified=Math.floor(st.mtimeMs),hit=locator.ruled(p,'delivery',chat,true);
  if(hit?.fixed)return {reason:'sensitive'};
  if(hit)return {reason:gate.soft(hit,true),modified};
  if(!Number.isSafeInteger(at)||at<=0||at>Date.now()+1000)return {reason:'time',modified};
  return {directory:true,path:p,name:entryName(p),signature:stamp(st),modified,touched:verdict({written:Math.max(modified,Math.floor(st.birthtimeMs)),moved:0},at).edited,at,chat};
 }catch(e){return {reason:e.code==='ENOENT'?'gone':'link'}}
}
function publicDir(f){
 return {id:f.id,name:f.name,directory:true,modified:f.modified,touched:f.touched};
}
function guard(store,f){
 const s=directory(store.locator,f.path,f.chat,f.at);
 fail(s.signature&&s.signature===f.signature,explain(s.reason)||MOVED);
}
function child(session,all,id){
 const f=session.directoryGrants?.get(id),root=f&&all.get(f.root);
 if(!root?.directory||root.source!==f.source||root.chat!==f.chat)return null;
 for(const dir of f.parents)guard(session.files,dir);
 return f;
}
function names(store,dir,budget){
 guard(store,dir);
 const rows=[],seen=new Set();
 let d;
 try{
  d=fs.opendirSync(dir.path,{encoding:'buffer'});
  for(let e;(e=d.readSync());){
   fail(++budget.n<=MAX_PAGE,'单次目录超过 4096 项，请在电脑上分开整理。');
   if(!(e.isFile()||e.isDirectory()))continue;
   const name=e.name.toString('utf8'),norm=name.normalize('NFKC');
   if(name.includes('\uFFFD')||/[\/:\\]/.test(norm)||!entryName(name)||e.isDirectory()&&(norm.startsWith('.')||gate.judge(name+'/')?.fixed)||LITTER.test(norm))continue;
   const key=norm.toLowerCase();fail(!seen.has(key),'目录包含无法区分的同名文件，请更名后再交付。');
   seen.add(key);rows.push({name,isDir:e.isDirectory()});
  }
 }finally{d?.closeSync()}
 guard(store,dir);
 return rows.sort((a,b)=>Number(b.isDir)-Number(a.isDir)||a.name.localeCompare(b.name,'zh-Hans-CN',{numeric:true})||Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)));
}
// held 收集被可调规则拦下的说明，由列表和打包一并告诉使用者。
function entry(session,dir,row,held){
 const p=path.join(dir.path,row.name),{locator}=session.files;
 const s=row.isDir?directory(locator,p,dir.chat,dir.at):locator.inspect(p,'delivery',dir.chat,true);
 if(s.reason){if(gate.ruled(s.reason))held.push(gate.ruled(s.reason));return null}
 const ancestors=[...(dir.parents||[]),dir],root=dir.root||dir.id;
 const id=session.key('child',session.epoch,root,dir.id,row.name,s.signature);
 return {...s,path:p,name:entryName(p),chat:dir.chat,at:dir.at,source:dir.source,id,parents:ancestors,root,
  trust:'delivery',strictPage:true,image:s.preview==='image',inline:true};
}
const word=dir=>String(dir.source).startsWith('item:')?'提问后':'交付后';
const status=(f,dir,store)=>{const v=verdict(f,f.at);if(store.delivery.altered(f.path,f.signature)){v.edited=true;v.unsure=false}return {...(v.edited?{edited:word(dir)}:{}),...(v.unsure?{unsure:true}:{})}};
const told=held=>held.length?{held:{count:held.length,why:[...new Set(held)].slice(0,4)}}:{};
async function list(session,dir,cursor=0){
 expectInput(Number.isSafeInteger(cursor)&&cursor>=0&&cursor%PAGE===0&&cursor<MAX_PAGE);
 fail((dir.parents||[]).length<DEPTH,'目录过深，请从上级目录单独交付。');
 const store=session.files,held=[],all=names(store,dir,{n:0}),items=[],grants=session.directoryGrants??=new Map();
 // 名称命中规则又没有放行的先去掉再分页，免得一页里大半是空的。
 const barred=[],rows=all.filter(r=>!gate.judge(r.name+(r.isDir?'/':''))||entry(session,dir,r,barred));
 if(!cursor)held.push(...barred);
 let scanned=0;
 expectInput(cursor===0||cursor<rows.length);
 for(const row of rows.slice(cursor,cursor+PAGE)){
  session.assert();const f=entry(session,dir,row,held);if(!f)continue;
  if(!f.directory){
   // A sensitive file is omitted entirely, including its name and size.
   if(f.size>MAX_BYTES||scanned+f.size>2*MAX_BYTES){
    if(f.opaque||['text','csv','markdown','html'].includes(f.preview))continue;
   }else{
    scanned+=f.size;
    try{await store.delivery.open(f,async()=>{})}catch(e){if(e.code==='file'){if(e.rule)held.push(e.rule);continue}throw e}
   }
  }
  if(grants.size>=8192)grants.delete(grants.keys().next().value);
  grants.set(f.id,f);
  items.push(f.directory?publicDir(f):{id:f.id,name:f.name,size:f.size,image:f.image,preview:f.preview,mime:f.mime,modified:f.modified,...status(f,dir,store)});
 }
 guard(store,dir);
 return {items,...told(held),next:rows.length>cursor+PAGE?cursor+PAGE:null};
}
// Stored ZIP, UTF-8 names. A bounded plan contains headers and descriptors,
// never a temporary archive. Each 2 MiB request repeats the grant checks.
function record(parts,central,file,name,crc,at){
 const n=Buffer.from(name),l=Buffer.alloc(30),c=Buffer.alloc(46),size=file.size||0;
 l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);
 const t=new Date(file.modified);l.writeUInt16LE((t.getHours()<<11)|(t.getMinutes()<<5)|(t.getSeconds()>>1),10);
 l.writeUInt16LE((Math.max(0,Math.min(127,t.getFullYear()-1980))<<9)|((t.getMonth()+1)<<5)|t.getDate(),12);
 l.writeUInt32LE(crc>>>0,14);l.writeUInt32LE(size,18);l.writeUInt32LE(size,22);l.writeUInt16LE(n.length,26);
 c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);l.copy(c,6,4);c.writeUInt32LE(file.directory?16:0,38);c.writeUInt32LE(at,42);
 central.push(c,n);parts.push(l,n);if(size)parts.push(file);
 return at+l.length+n.length+size;
}
async function archive(session,dir){
 const parts=[],central=[],budget={n:0},all=[],store=session.files;
 let at=0,size=0,skipped=false,edited=0;const held=[];
 const walk=async(d,prefix,depth)=>{
  fail(depth<=DEPTH,message);const count=budget.n,rows=names(store,d,budget);
  if(budget.n-count!==rows.length)skipped=true;
  for(const row of rows){
   session.assert();
   const f=entry(session,d,row,held);
   if(!f){skipped=true;continue}
   fail(all.length<MAX_ENTRIES,message);
   // 改过的文件照样打包，打的是当前版本，数量另行说明。
   if(!f.directory&&verdict(f,f.at).edited)edited++;
   const rel=prefix+f.name+(f.directory?'/':'');
   let crc=0;
   if(!f.directory){
    size+=f.size;fail(size<=MAX_BYTES,message);
    try{crc=crc32(await store.delivery.bytes(f))}
    catch(e){if(e.rule){held.push(e.rule);skipped=true;continue}throw e}
   }
   all.push(f);at=record(parts,central,f,rel,crc,at);
   if(f.directory)await walk(f,rel,depth+1);
  }
  guard(store,d);
 };
 session.dirZip=null;
 await walk(dir,'',1);
 fail(all.length>0,'目录中没有可打包的文件。');
 const end=Buffer.alloc(22),cd=Buffer.concat(central);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(all.length,8);end.writeUInt16LE(all.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(at,16);
 parts.push(cd,end);
 const bundle=session.key('zip',dir.id,session.epoch,all.map(f=>f.id)),bytes=at+cd.length+22;
 session.dirZip={bundle,bytes,root:dir.id,parts,all,until:Date.now()+300000};
 return {bundle,size:bytes,skipped,edited,...told(held)};
}
async function segment(session,dir,ask){
 const z=session.dirZip,at=ask.offset,store=session.files;
 fail(z&&z.root===dir.id&&z.bundle===ask.bundle&&Date.now()<z.until,'打包已失效，请重新打包。');
 expectInput(Number.isSafeInteger(at)&&at>=0&&at%CHUNK===0&&at<z.bytes);
 const stop=Math.min(z.bytes,at+CHUNK),data=Buffer.alloc(stop-at);
 let pos=0;
 for(const obj of z.parts){
  const file=!Buffer.isBuffer(obj),next=pos+(file?obj.size:obj.length);
  if(at<next&&stop>pos){
   const start=Math.max(pos,at),n=Math.min(next,stop)-start;
   if(file){
    await store.delivery.open(obj,async h=>{
     let i=0;
     while(i<n){const {bytesRead}=await h.read(data,start-at+i,n-i,start-pos+i);fail(bytesRead>0);i+=bytesRead}
    });
   }else obj.copy(data,start-at,start-pos,start-pos+n);
  }
  if(next>=stop)break;pos=next;
 }
 guard(store,dir);
 for(const f of z.all)if(f.directory)guard(store,f);else fail(store.locator.inspect(f.path,'delivery',f.chat,true).signature===f.signature,MIDWAY);
 return {data};
}
async function serve(session,f,ask){
 guard(session.files,f);
 if(ask.view==='list')return list(session,f,ask.cursor);
 if(ask.view==='bundle')return archive(session,f);
 if(ask.view==='segment')return segment(session,f,ask);
 expectInput(false);
}
module.exports={directory,publicDir,child,serve};
