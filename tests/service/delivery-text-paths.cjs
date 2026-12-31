'use strict';
// 用法 node delivery-text-paths.cjs <Service 目录> <menu|connector>。合成会话和文件，覆盖常见写法。
const fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib'),assert=require('assert/strict');
const root=path.resolve(process.argv[2]),home=fs.mkdtempSync('/private/tmp/och-text-');process.env.HOME=home;require(path.join(root,'deployment.cjs')).bind(process.argv[3]||'menu');
const lib=n=>require(path.join(root,'lib',n+'.cjs')),{PRIVATE}=lib('base');fs.mkdirSync(PRIVATE,{recursive:true,mode:0o700});
const {Files}=lib('files'),{Session}=lib('core'),{ReplyBook}=lib('replies'),{CHUNK}=lib('delivery'),uuid=()=>crypto.randomUUID(),wait=ms=>new Promise(r=>setTimeout(r,ms)),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const write=(p,b)=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,b,{mode:0o600});return p};
const png=n=>Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(60+n,n&255)]);
function zip(rows){const parts=[],cd=[];let at=0;for(const [name,data]of rows){const n=Buffer.from(name),c=zlib.crc32(data)>>>0,l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(0x800,6);l.writeUInt32LE(c,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);const h=Buffer.alloc(46);h.writeUInt32LE(0x02014b50,0);h.writeUInt16LE(0x800,8);h.writeUInt32LE(c,16);h.writeUInt32LE(data.length,20);h.writeUInt32LE(data.length,24);h.writeUInt16LE(n.length,28);h.writeUInt32LE(at,42);parts.push(l,n,data);cd.push(h,n);at+=30+n.length+data.length}
 const d=Buffer.concat(cd),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(rows.length,8);e.writeUInt16LE(rows.length,10);e.writeUInt32LE(d.length,12);e.writeUInt32LE(at,16);return Buffer.concat([...parts,d,e])}
const done=[];const ok=(n,v=true)=>{assert(v,n);done.push(n)};
async function main(){
 const bots=[{id:uuid(),name:'设计助手',icon:'design'},{id:uuid(),name:'文案助手',icon:'copy'}],chats={[bots[0].id]:[{id:uuid(),title:'甲',home:true,at:2},{id:uuid(),title:'旧',closed:true,at:1}],[bots[1].id]:[{id:uuid(),title:'乙',home:true,at:1}]},history={},items=[],events=[];let gone=false;
 const bridge={status:async()=>{},bots:async()=>bots,chats:async b=>structuredClone(gone?[]:chats[b.id]),items:async b=>structuredClone(b.id===bots[0].id?items:[]),detail:async()=>structuredClone({item:items[0],events}),wait:async()=>({}),read:async(c,k=0)=>{const a=history[c.id]||[],n=200*(k+1);return structuredClone({orcaSessionId:c.id,epoch:'e',items:a.slice(-n),state:'done',limited:a.length>n})}};
 const say=(c,t,o={})=>{(history[c.id]??=[]).push({itemId:uuid(),revision:1,observedAt:Date.now(),body:{kind:'message',role:o.role||'assistant',blocks:[{type:'text',text:t}],...o.more}})};
 const files=new Files({home,base:PRIVATE}),open=async(pick=[0,1])=>{const s=new Session({bridge,files,until:Date.now()+3.6e6,ledger:new ReplyBook(PRIVATE)}),act=(a,p={})=>s.act({...p,action:a,human:true}),cat=await act('catalog'),snap=await act('grantBots',{save:true,keys:pick.map(i=>cat.bots[i].key)});const ctx=(b,c)=>{const k=snap.bots.find(x=>x.name===b.name);return {bot:k.key,chat:k.chats.find(x=>x.title===c.title).key,epoch:snap.epoch}};return {s,act,ctx,snap}};
 const [b,k]=bots,[c,old]=chats[b.id],other=chats[k.id][0],D=home+'/Documents/项目/设计/合成手册-甲版/final';let u=await open(),x=u.ctx(b,c);
 const last=async(t,o)=>{if(t!==undefined)say(c,t,o);const v=await u.act('chat',x);return v.entries.at(-1)},pull=async(e,f,q=x,a='chatFile')=>{const out=[];for(let at=0;at<f.size;at+=CHUNK)out.push((await u.act(a,{...q,message:e.key,stamp:e.stamp,file:f.id,offset:at})).data);return Buffer.concat(out)};
 const shape=e=>e.text.replace(/\ue010(\d+)\ue011/g,(_,n)=>{const r=e.refs[n];return r.folder?`<目录 ${r.name} ${(r.items||[]).length}>`:r.id?`<${e.files.find(f=>f.id===r.id).name}>`:`<!${r.name} ${r.reason}>`});
 const clear=e=>!/本机路径|路径已隐藏|\/Users|\/private/.test(JSON.stringify(e))&&!JSON.stringify(e).includes(home);
 const docs=Array.from({length:31},(_,i)=>[String(i+1).padStart(2,'0')+' 合成稿（第'+(i+1)+'册）.docx',crypto.randomBytes(900+i)]);
 const Z=write(D+'/合成稿.zip',zip(docs.map(([n,v])=>['合成册/'+n,v]))),P=write(D+'/对照（原稿 与 修订）.png',png(8));
 const MSG=write(D+'/会议，示意，回函.msg',crypto.randomBytes(200)),preview=write(path.dirname(D)+'/work/正文.png',png(39));
 const otherPreview=write(path.dirname(D)+'/work/其他.png',png(55)),W=D+'/Word',dir=D+'/PDF预览';
 write(dir+'/未交付.pdf','not delivered');for(const [n,v]of docs)write(W+'/'+n,Buffer.alloc(v.length,50));
 const bundle='文件在 `'+D+'`：\n- 压缩包：`'+Z+'`\n- 单份 Word：`'+W+'`\n- PDF 预览：`'+dir+'`\n- 对比图：`'+P+'`';
 const mail='**文件**\n- MSG：`'+MSG+'`，\n- 预览图（仅正文）：`'+preview+'`。';
 const meta=paths=>paths.map(p=>path.dirname(p)+':\n-rw-------  1 demo local  '+fs.statSync(p).size+' Dec 30 15:30 '+path.basename(p)).join('\n');
 const event=(ch,t,head,opts={})=>{
  const seq=history[ch.id]?.length||0,turnItemId=uuid(),turnScope={kind:'turn',turnItemId},now=Date.now();
  const add=o=>{const a=history[ch.id]??=[];a.push({sequence:a.length+1,itemId:uuid(),revision:1,observedAt:now,turnScope,...o})};
  if(head)add({body:{kind:'tool-call',state:'completed',callId:uuid(),output:{head,truncated:false}},...opts.tool});
  if(opts.note)add({body:{kind:'bot-item-note',by:'bot',entries:[{event:'commented',uid:uuid(),question:{id:'e2'},text:'交付在 `'+D+'`',images:[{name:path.basename(P),bytes:fs.statSync(P).size}]}]}});
  add({body:{kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text:t}],...opts.body},...opts.row});
  return seq;
 };
 const show=async(ch,t,head,opt={},ctx=x)=>{event(ch,t,head,opt);return (await u.act('chat',ctx)).entries.at(-1)};
 await wait(8);
 let e=await show(c,bundle,meta([Z]),{note:true});
 ok('三个原目录、压缩包、独立 ZIP 内 31 件 Word 及括号图原位显示',e.refs.length===5&&e.refs[0].browse&&e.refs[2].items.length===31&&e.refs[3].browse&&e.refs[2].packed&&clear(e));
 const archive=e.files.find(f=>f.name===path.basename(Z)),picture=e.files.find(f=>f.name===path.basename(P)),rows=e.files.filter(f=>f.folded);
 ok('原始 ZIP 及原图逐字节一致',(await pull(e,archive)).equals(fs.readFileSync(Z))&&(await pull(e,picture)).equals(fs.readFileSync(P)));
 for(let i=0;i<31;i++)assert(rows[i].name===docs[i][0]&&(await pull(e,rows[i])).equals(docs[i][1]));
 ok('31 件都来自归档字节，本地同名同大小替身从未代替交付版本');
 ok('不读取或列出相邻未交付 PDF',!JSON.stringify(e).includes('未交付.pdf'));
 const ask={...x,message:e.key,file:rows[1].id,offset:0};
 for(const change of [{name:'z'},{path:P},{ref:'f'},{view:'html'},{offset:10},{thumb:true}])await assert.rejects(u.act('chatFile',{...ask,...change}));
 ok('不接受客户端路径、名称、引用、非法偏移、预览或缩略请求');
 event(c,mail,meta([MSG,preview]));
 await wait(12);
 const mailEntry=(await u.act('chat',x)).entries.at(-1);
 assert(!mailEntry.files[0]?.touched&&mailEntry.files[0].name===path.basename(MSG));
 // Metadata-only changes before exposure are marked. Once pinned, even a
 // same-inode rewrite and a reset mtime cannot revive the old file identifier.
 const separate=write(D+'/授权变动.msg',crypto.randomBytes(180));
 await wait(10);
 const sameEntry=await show(c,mail.replace(MSG,separate),meta([separate,preview]));
 const beforeChange=fs.statSync(separate);
 await wait(18);fs.writeFileSync(separate,crypto.randomBytes(180));fs.utimesSync(separate,beforeChange.atime,beforeChange.mtime);
 const refreshed=(await u.act('chat',x)).entries.find(r=>r.key===sameEntry.key);
 {const f=refreshed.files.find(f=>f.name===path.basename(separate));assert(f.edited||f.unsure)}
 ok('原地覆盖并回拨时间：给当前版本，标明有改动或无法比对');
 const [msg,img]=mailEntry.files;
 ok('MSG 名称保留内部两个中文逗号，外部标点仍在原处',msg.name===path.basename(MSG)&&shape(mailEntry).includes('<'+msg.name+'>，')&&clear(mailEntry));
 ok('MSG 只作下载，不提供解析或预览',!msg.preview&&!msg.image&&(await pull(mailEntry,msg)).equals(fs.readFileSync(MSG)));
 await assert.rejects(u.act('chatFile',{...x,message:mailEntry.key,file:msg.id,view:'text'}));
 ok('只给同轮明确交付的工作预览 PNG',img.image&&(await pull(mailEntry,img)).equals(fs.readFileSync(preview)));
 const untrusted=async(t,h,o)=>{const q=await show(c,t,h,o);assert(!q.files.length&&!q.refs?.some(r=>r.id||r.items?.length)&&!JSON.stringify(q).includes(home))};
 for(const t of ['例子\n'+mail,'这是一个例子：\n'+mail,'以下引用\n'+mail,mail+'\n以上仅为示例','举个例子\n'+mail,'Examples:\n'+mail,'未交付\n'+mail,'转述：\n'+mail,'示例\n'+mail,'例如\n'+mail,'> '+mail,'\x60\x60\x60\n'+mail+'\n\x60\x60\x60','用 `cat '+MSG+'`','请看示例 '+MSG,'仅供参考：\n'+mail])await untrusted(t,meta([MSG,preview]));
 ok('转述、示例、引用、命令、代码与说明不是交付');
 for(const body of [{role:'user',typedBy:{own:true}},{from:{kind:'agent'}},{origin:'agent'},{state:'streaming'},{shortened:true}])await untrusted(mail,meta([MSG,preview]),{body});
 ok('本人输入、转来消息、不完整回答不发权限');
 await untrusted(mail,meta([MSG,preview]),{row:{shortened:true}});
 for(const h of ['',path.basename(MSG),meta([preview])])assert.equal((await show(c,mail,h)).files.length,2);
 ok('独立完整正文不依赖同轮工具，正文截断仍拒绝');
 const moved=write(path.dirname(D)+'/work/样本.msg','fixture');await untrusted('**文件**\n- MSG：`'+moved+'`',meta([moved]));
 await untrusted('[下载](<'+MSG+'>) [未交付](<'+otherPreview+'>)','');
 ok('工作目录不因允许图片而开放其他文件，链接也不能借用许可');
 const v=await show(c,'**文件**\n- MSG：'+MSG+'，',meta([MSG]));ok('裸路径中间逗号与外部句读分离',v.files.length===1&&v.files[0].name===path.basename(MSG)&&shape(v).endsWith('>，'));
 const link=D+'/替身.msg';fs.symlinkSync(MSG,link);
 for(const p of [link,D+'/../final/'+path.basename(MSG),D+'/.隐藏.msg',home+'/Library/凭据.msg'])await untrusted('**文件**\n- MSG：`'+p+'`',path.dirname(p)+':\n-rw-------  1 demo local  200 Dec 30 15:30 '+path.basename(p));
 ok('敏感位置、软链接和上级跳转均拒绝');
 const ox=u.ctx(k,other),oo=u.ctx(b,old);
 for(const [ch,ctx]of [[other,ox],[old,oo]]){
  const row=await show(ch,mail,'',{},ctx);
  assert(row.files.every(f=>!mailEntry.files.some(v=>v.id===f.id)));await assert.rejects(u.act('chatFile',{...ask,...ctx}))
 }
 ok('会话、助手、消息标识与权限均不能借用');
 const older=await show(old,mail,meta([MSG,preview]),{},oo);
 ok('旧会话本身有独立记录时可下载',older.files.length===2&&(await pull(older,older.files[0],oo)).equals(fs.readFileSync(MSG)));
 const {zipEntries}=lib('delivery'),readEntries=b=>zipEntries(b.subarray(Math.max(0,b.length-66000)),b.length,(n,at)=>b.subarray(at,at+n));
 const example=zip([['a.docx',Buffer.from('word')]]);assert.equal(readEntries(example).length,1);
 for(const name of ['../a.docx','a/../a.docx','/a.docx','a\\b.docx','C:/a.docx','a//b.docx','.env','a/.hidden.docx','a/账号.docx'])assert(!readEntries(zip([[name,Buffer.from('z')]])).length);
 ok('压缩包路径穿越、绝对路径、特殊和隐私名均拒绝');
 for(const [field,n]of [[8,1],[10,99],[40,0xa000]]){const y=Buffer.from(example),cd=y.indexOf(Buffer.from('504b0102','hex'));y.writeUInt16LE(n,cd+field);assert(!readEntries(y).length)}
 const spoof=Buffer.from(example);spoof[30]^=16;assert(!readEntries(spoof).length);
 assert(!readEntries(zip([['x/a.docx',png(1)],['y/A.docx',png(2)]])).length);
 ok('加密、未知算法、符号链接、冲突目录表或重复文件名不作依据');
 assert(!readEntries(zip(Array.from({length:81},(_,n)=>[n+'.docx',Buffer.alloc(10)]))).length);
 const large=Buffer.from(example);large.writeUInt32LE(40000000,large.indexOf(Buffer.from('504b0102','hex'))+24);assert.equal(readEntries(large).length,0);
 ok('单件过大和条目过多均拒绝');
 const damaged=Buffer.from(example);damaged[36]^=1;const corrupt=write(D+'/损坏.zip',damaged);
 const damagedRow=await show(c,bundle.replace(Z,corrupt),meta([corrupt]));assert(damagedRow.files.find(f=>f.folded));
 await assert.rejects(pull(damagedRow,damagedRow.files.find(f=>f.folded)));
 ok('压缩目录虽存在但实际数据校验不符则拒绝');
 const prev=fs.statSync(MSG);await wait(18);const tmp=write(D+'/更换.msg',Buffer.alloc(200));fs.renameSync(tmp,MSG);fs.utimesSync(MSG,prev.atime,prev.mtime);
 await assert.rejects(pull(mailEntry,msg));ok('同名同大小替换并回拨 mtime 后旧标识拒绝');
 const id0=history[c.id][0],head=id0.body.output.head;id0.body.output.head='';await assert.rejects(u.act('chatFile',ask));id0.body.output.head=head;
 ok('撤回同轮证明后不能借历史缓存继续取件');
 for(let i=0;i<275;i++)say(c,'合成历史'+i);
 const hv=await u.act('chat',{...x,back:1}),he=hv.entries.find(a=>a.key===e.key);
 ok('回看旧记录可按原消息取件，无需补发',he&&he.refs[2].items.length===31&&(await u.act('chatFile',{...ask,back:1})).data.equals(docs[1][1]));
 await wait(15);fs.appendFileSync(Z,'x');await assert.rejects(u.act('chatFile',{...ask,back:1}));ok('归档改变后不再放行旧文件');
 gone=true;await assert.rejects(u.act('chatFile',{...ask,back:1}));gone=false;
 const solo=await open([1]);await assert.rejects(solo.act('chatFile',{...ask,epoch:solo.snap.epoch}));await u.act('grantBots',{save:true,keys:[]});await assert.rejects(u.act('chatFile',ask));u.s.close();await assert.rejects(u.act('chatFile',ask),z=>z.code==='expired');
 ok('会话撤除、仅授权别的助手、撤权、退出均生效');
 console.log(JSON.stringify({入口:process.argv[3],通过:done.length,项目:done},null,1));
}
main().catch(e=>{console.error('通过',done.length,'最后',done.at(-1),e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
