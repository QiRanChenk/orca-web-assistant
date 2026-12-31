'use strict';
// All file reads are synthetic. The desktop transport is not loaded.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.umask(0o077);
const home=fs.mkdtempSync('/private/tmp/och-upload-');process.env.HOME=home;
const root=path.resolve(process.argv[2]),base=path.join(home,'base'),load=n=>require(root+'/lib/'+n+'.cjs');
const {Session}=load('core'),{Files,uploadTag}=load('files'),{ReplyBook}=load('replies'),{PIECE,MAX_FILE}=load('uploads'),{digest}=load('base');
const uuid=()=>crypto.randomUUID(),sha=d=>crypto.createHash('sha256').update(d).digest(),hex=d=>sha(d).toString('hex');
const key=b=>({id:uuid(),name:b}),bots=['合成甲','合成乙','未授权'].map(key),chats=bots.map(()=>[0,1].map(i=>({id:uuid(),title:'样本'+i,home:!i})));
const all=[],tests=[],ok=(label,x)=>{assert(x,label);tests.push(label)};
const deny=async(label,fn,code)=>{await assert.rejects(fn,e=>e?.code===code);tests.push(label)};
const files=new Files({base,home}),ledger=new ReplyBook(base);let epoch='e1',fence=1,changed=false,mode='ok';
const bridge={bots:async()=>bots,chats:async b=>chats[bots.indexOf(b)],items:async()=>[],
 deliveryTarget:async c=>({id:c.id,epoch,fence,working:false}),
 fileTarget:async c=>({id:c.id,epoch,fence}),wait:async()=>({status:'done',outcome:'success'}),
 read:async c=>({orcaSessionId:c.id,epoch,items:all.filter(x=>x.c===c.id).map(({text,at},i)=>({itemId:'r'+i,observedAt:at,body:{role:'user',kind:'message',typedBy:{own:true},text}}))}),
 send:async(c,text,req,replay,expected)=>{
  assert.equal(expected.epoch,epoch);assert.equal(expected.fence,fence);
  if(!replay)all.push({text,req,c:c.id,at:Date.now()});
  else assert(all.some(x=>x.req===req));
  if(mode==='lost')throw Error('receipt lost');return 'accepted';
 }};
async function main(){
 const session=async()=>{
  const s=new Session({files,bridge,ledger,until:Date.now()+300000});
  const cat=await s.act({action:'catalog'}),view=await s.act({action:'grantBots',keys:cat.bots.slice(0,2).map(b=>b.key),save:true});
  const ctx=(b=0,c=0)=>({bot:view.bots[b].key,chat:view.bots[b].chats[c].key,epoch:view.epoch});
  return {s,ctx,req:(action,v={},connected)=>s.act({...ctx(),...(action==='send'?{turnKey:s.turnKey(bots[0],chats[0][0],{id:chats[0][0].id,epoch,fence,working:false})}:{}),...v,action},connected)};
 };
 const {s,ctx,req}=await session(),ungranted={bot:s.botKey(bots[2])};
 const open=(info,more)=>req('openUpload',{...info,...more});
 const sample=Buffer.from([255,3,6,0]),first={upload:uuid(),name:'首页 中文.html',size:sample.length};
 const block=(f,b,offset=0)=>({upload:f.upload,offset,bytes:b.toString('base64'),sha256:hex(b)});
 const ref=(f,b,n=1)=>({upload:f.upload,number:n,seal:hex(sha(b))});
 const packet=(f,b)=>({id:uuid(),text:'',files:[ref(f,b)]});
 await deny('未授权的助手不能收件',()=>open(first,ungranted),'denied');
 await deny('旧授权批次失效',()=>open(first,{epoch:0}),'access');
 await deny('禁用客户端自定路径',()=>open(first,{path:home}),'input');
 for(const name of ['../x','/tmp/test','..','x\0.md','C:\\file.pdf',''])await deny('拒绝路径或无效文件名 '+JSON.stringify(name),()=>open(first,{name}),'input');
 await deny('单件上限',()=>open(first,{size:MAX_FILE+1}),'input');
 await deny('无文件无正文拒发',()=>req('send',{files:[],text:' ',id:uuid()}),'input');
 await deny('阻止非整数字节',()=>open(first,{size:-1.5}),'input');
 await deny('超过 20 件拒发',()=>req('send',{id:uuid(),text:'',files:Array(21).fill({})}),'input');
 bots[0].paused=true;await deny('助手暂停',()=>open(first),'closed');bots[0].paused=false;
 chats[0][0].closed=true;await deny('已关闭会话',()=>open(first),'closed');chats[0][0].closed=false;
 await open(first);
 const chunk=block(first,sample),send=packet(first,sample);
 await deny('上传凭条绑定助手',()=>req('appendUpload',{...chunk,...ctx(1)}),'upload');
 await deny('上传凭条绑定会话',()=>req('appendUpload',{...chunk,...ctx(0,1)}),'upload');
 const other=await session();
 await deny('同名助手另一登录不能续传',()=>other.req('appendUpload',chunk),'upload');
 await deny('跳块拒绝',()=>req('appendUpload',{...chunk,offset:PIECE}),'input');
 await deny('错误哈希',()=>req('appendUpload',{...chunk,sha256:'0'.repeat(64)}),'upload');
 await deny('未完成分块不能发送',()=>req('send',send),'upload');
 await req('appendUpload',chunk);
 await deny('重复分块不同内容拒绝',()=>req('appendUpload',block(first,Buffer.from('bad!'))),'upload');
 ok('相同分块重复不追加',(await req('appendUpload',chunk)).next===sample.length&&(await open(first)).next===sample.length);
 await deny('凭条重命名拒绝',()=>open(first,{name:'x'}),'upload');
 await deny('跨会话发送拒绝',()=>req('send',{...send,...ctx(0,1)}),'upload');
 await deny('跨助手发送拒绝',()=>req('send',{...send,...ctx(1)}),'upload');
 await deny('整体分块摘要不符拒发',()=>req('send',{...send,files:[{...send.files[0],seal:'0'.repeat(64)}]}),'upload');
 await deny('伪造路径替代附件拒发',()=>req('send',{...send,files:[{...send.files[0],path:home}]}),'input');
 await deny('发送前连接已断拒发',()=>req('send',send,()=>false),'upload');
 epoch='new';await deny('同 ID 新会话代次拒发',()=>req('send',send),'upload');epoch='e1';
 fence=2;await deny('会话被重建拒发',()=>req('send',send),'upload');fence=1;
 ok('拒绝用例均未触发投递',!all.length);
 await req('send',send);await req('send',send);
 ok('重复发送同一消息只收一次',all.length===1);
 await deny('同号改正文不能重复投递',()=>req('send',{...send,text:'修改'}),'duplicate');
 const chat=await req('chat'),row=chat.entries.at(-1),meta=row.files[0];
 ok('通用附件有原名、编号且无本机路径',meta.ref==='[文件1.html]'&&meta.name===first.name&&!meta.preview&&!JSON.stringify(row).includes(home));
 const ask={message:row.key,file:meta.id};
 await deny('另一会话不能下载',()=>req('chatFile',{...ask,...ctx(0,1)}),'denied');
 await deny('另一登录凭旧下载标识不能下载',()=>other.req('chatFile',ask),'denied');
 await deny('HTML 不能打开预览',()=>req('chatFile',{...ask,view:'text'}),'input');
 ok('原件回下载字节一致',(await req('chatFile',ask)).data.equals(sample));
 const saved=all[0].text;
 ok('转贴正文不能授权另一会话',files.uploadsIn(saved,bots[0],chats[0][1]).length===0);
 ok('伪造路径不能换出收件',files.uploadsIn(saved+'x',bots[0],chats[0][0]).length===0);
 const p=files.uploadsIn(saved,bots[0],chats[0][0])[0].path;
 fs.writeFileSync(p,'new!');
 await deny('换件后旧授权失效',()=>req('chatFile',ask),'denied');
 await deny('引用已被篡改的原件失败',()=>req('send',{id:uuid(),text:'',files:[],quote:{key:row.key,file:meta.id,text:''}}),'quote');
 const tamper={...first,upload:uuid()};await open(tamper);await req('appendUpload',block(tamper,sample));
 fs.writeFileSync(files.inbox.jobs.get(tamper.upload).part,'bad!');
 await deny('中途换件被拒',()=>req('send',packet(tamper,sample)),'upload');
 const modified={...first,upload:uuid()};await open(modified);await req('appendUpload',block(modified,sample));
 const obj=files.inbox.jobs.get(modified.upload),mal=Buffer.from('evil');fs.writeFileSync(obj.part,mal);
 const st=fs.lstatSync(obj.part);obj.sig=[st.dev,st.ino,st.ctimeMs,st.mtimeMs,st.size].join('-');
 await deny('即使模拟文件属性未变化仍由落盘摘要拦截',()=>req('send',packet(modified,sample)),'upload');
 const ghost={...first,upload:uuid()};await open(ghost);const job=files.inbox.jobs.get(ghost.upload);
 fs.renameSync(job.part,job.part+'-real');fs.symlinkSync(p,job.part);
 await deny('临时件符号链接拒写',()=>req('appendUpload',block(ghost,sample)),'storage');
 ok('链接目标未变化',fs.readFileSync(p,'utf8')==='new!');
 const pending={...first,upload:uuid()};await open(pending);await req('appendUpload',block(pending,sample));
 const q=packet(pending,sample);mode='lost';ok('未取得回执标为未知',(await req('send',q)).status==='unknown');
 mode='ok';ok('原收件号重查仅回放',(await req('replay',{id:q.id})).status==='accepted'&&all.length===2);
 const ids=[];
 for(let i=0;i<3;i++){const obj={upload:uuid(),size:MAX_FILE,name:'大图.psb'};await open(obj);ids.push(ref(obj,sample,i+1))}
 await deny('合计 2 GiB 上限',()=>req('send',{id:uuid(),text:'',files:ids}),'input');
 const savedUsage=files.inbox.usage.total;files.inbox.usage.total=16*MAX_FILE;
 await deny('模拟附件库配额耗尽',()=>open({...first,upload:uuid()}),'quota');files.inbox.usage.total=savedUsage;
 const orig=fs.statfsSync;
 try{fs.statfsSync=()=>({bavail:1,bsize:4096});await deny('模拟磁盘不足',()=>open({...first,upload:uuid()}),'quota')}finally{fs.statfsSync=orig}
 const last={...first,upload:uuid()};await open(last);
 const file=files.inbox.jobs.get(last.upload).part,cat=await req('catalog');
 await req('grantBots',{save:true,keys:[cat.bots[1].key]});
 ok('变更助手授权清理未发送暂存、不移除已提交原件',!fs.existsSync(file)&&fs.existsSync(p));
 await deny('撤权后旧凭条失效',()=>req('appendUpload',block(last,sample)),'access');
 other.s.close();s.close();await deny('退出后拒收',()=>open(last),'expired');
 console.log(JSON.stringify({complete:true,count:tests.length,tests},null,1));
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
