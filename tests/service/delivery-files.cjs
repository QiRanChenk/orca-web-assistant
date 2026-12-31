'use strict';
// 用法 node delivery-files.cjs <版本目录>。全部为临时目录中的合成文件和会话，不连接 Orca 与统一登录。
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{execFileSync}=require('child_process');
const root=path.resolve(process.argv[2]);
const home=fs.mkdtempSync('/private/tmp/och-deliver-'),base=home+'/Library/Application Support/Orca 网页助手外网/state';
process.env.HOME=home;fs.mkdirSync(base,{recursive:true,mode:0o700});
const lib=n=>require(path.join(root,'lib',n+'.cjs'));
const {Files}=lib('files'),{Session}=lib('core'),{ReplyBook}=lib('replies'),{CHUNK}=lib('delivery');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),uuid=()=>crypto.randomUUID();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const write=(p,b)=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,b,{mode:0o600});return p};
let count=0;const seen=[];const ok=(name,v=true)=>{assert(v,name);count++;seen.push(name)};
const refused=async(p,why)=>assert.rejects(p,e=>why instanceof RegExp?why.test(e.message):e.code===why);
function pdf(n){
 const o=['<</Type/Catalog/Pages 2 0 R>>',`<</Type/Pages/Kids[${Array.from({length:n},(_,i)=>4+2*i+' 0 R').join(' ')}]/Count ${n}>>`,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
 for(let i=0;i<n;i++){const s=`BT /F1 60 Tf 80 400 Td (Page ${i+1}) Tj ET`;o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5+2*i} 0 R>>`,`<</Length ${s.length}>>stream\n${s}\nendstream`)}
 let out='%PDF-1.4\n';const x=[];o.forEach((b,i)=>{x.push(out.length);out+=`${i+1} 0 obj\n${b}\nendobj\n`});
 const at=out.length;return Buffer.from(out+`xref\n0 ${o.length+1}\n0000000000 65535 f \n`+x.map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+`trailer<</Size ${o.length+1}/Root 1 0 R>>\nstartxref\n${at}\n%%EOF`,'latin1');
}
async function main(){
 const names=['设计助手','文案助手','协调助手'],icons=['design','copy','chief'];
 const bots=names.map((name,i)=>({id:uuid(),name,icon:icons[i],paused:false}));
 const chats=Object.fromEntries(bots.map(b=>[b.id,[{id:uuid(),title:'新会话',home:true,at:2},{id:uuid(),title:'旧会话',closed:true,at:1}]]));
 const history={},items={},events={};let revoked=false,reads=[];
 for(const b of bots){items[b.id]=[];for(const c of chats[b.id])history[c.id]=[]}
 const bridge={status:async()=>{},bots:async()=>bots,chats:async b=>structuredClone(revoked?[]:chats[b.id]),items:async b=>structuredClone(items[b.id]),
  detail:async i=>structuredClone({item:Object.values(items).flat().find(x=>x.uid===i.uid),events:events[i.uid]}),
  read:async(c,back=0)=>{reads.push(back);const all=history[c.id],n=200*(back+1);return structuredClone({orcaSessionId:c.id,epoch:'e',items:all.slice(-n),state:'done',limited:all.length>n})},wait:async()=>({status:'done'})};
 const say=(c,text,o={})=>{const id='m'+uuid();history[c.id].push({itemId:id,revision:1,observedAt:o.at??Date.now(),body:{kind:'message',role:o.role||'assistant',blocks:[{type:'text',text},...(o.blocks||[])],...o.more}});return id};
 const files=new Files({home,base}),ledger=new ReplyBook(base);
 const session=()=>new Session({bridge,files,until:Date.now()+3600000,ledger});
 const open=async(pick=[0,1])=>{
  const s=session(),act=(action,p={})=>s.act({...p,action,human:true}),cat=await act('catalog');
  const snap=await act('grantBots',{save:true,keys:pick.map(i=>cat.bots[i].key)});
  const ctx=(b,c)=>{const sb=snap.bots.find(x=>x.name===b.name);return {bot:sb.key,chat:sb.chats.find(x=>x.title===c.title).key,epoch:snap.epoch}};
  const chat=(b,c,back)=>act('chat',{...ctx(b,c),...(back===undefined?{}:{back})});
  const get=async(x,e,f,action='chatFile')=>{const out=[];for(let at=0;at<f.size;at+=CHUNK)out.push((await act(action,{...x,message:e.key,stamp:e.stamp,file:f.id,offset:at})).data);return Buffer.concat(out)};
  return {s,act,ctx,chat,get,snap};
 };
 const D=home+'/Documents/客户 甲/成品（定稿）',[b,k]=bots,[c,old]=chats[b.id];
 // 一，真实写法。中文、空格、括号、尖括号、编码、标题。
 const big=crypto.randomBytes(9*1024*1024+123);
 const src={ai:write(D+'/画册 第五版 (终稿).ai',big),pdf:write(D+'/整册 阅读版.pdf',pdf(12)),print:write(D+'/印刷版 3mm.pdf',pdf(3)),
  psd:write(D+'/封面.psd','8BPS'+'x'.repeat(100)),zip:write(D+'/打包.zip',Buffer.from('504b0506'+'00'.repeat(18),'hex')),doc:write(D+'/说明.docx',Buffer.from('504b0506'+'00'.repeat(18),'hex')),
  png:write(D+'/预览图.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'))};
 const scratch=x=>home+'/Library/Application Support/orca/chat-scratch/'+sha(x.id).slice(0,32);
 write(scratch(c)+'/proof-1.html','<h1>三处修改</h1><script>top.x=1</script><img src="/Users/demo/x y.png"><p>后文</p>');
 await wait(5);
 const main=say(c,`**V5 已改好**\n\n::orca-visual{file="proof-1.html" title="第五版三处修改预览"}\n\n[下载 AI 源文件](<${src.ai}>) ｜ [查看预览图](${src.png} "预览")\n\n**整册阅读版**\n\n:codex-file-citation{path="${src.pdf}" purpose="output"}\n\n**印刷版，含 3 mm 出血**\n\n:codex-file-citation{path="${src.print}" purpose="output"}\n\n- [PSD](${encodeURI(src.psd)})\n- [无尖括号 (括号)](${src.ai})\n- [ZIP](file://${encodeURI(src.zip)})\n- [文档](~/Documents/客户 甲/成品（定稿）/说明.docx)\n\nV4 已保留。`);
 let u=await open(),x=u.ctx(b,c),v=await u.chat(b,c),e=v.entries[0];
 const byName=n=>e.files.find(f=>f.name===n);
 ok('九处引用全部在原位置',e.refs.length===9&&e.refs.every(r=>r.id)&&[...e.text.matchAll(/\ue010(\d+)\ue011/g)].map(m=>+m[1]).join()==='0,1,2,3,4,5,6,7,8');
 ok('同一文件重复引用只列一次',e.refs[1].id===e.refs[6].id&&e.files.length===8);
 const wire=JSON.stringify(v);
 ok('页面数据不含本机路径和内部标记',![home,'本机路径','codex-file-citation','orca-visual','file://','chat-scratch','Documents'].some(t=>wire.includes(t)));
 ok('中文、空格、括号文件名完整',['画册 第五版 (终稿).ai','整册 阅读版.pdf','印刷版 3mm.pdf','封面.psd','打包.zip','说明.docx','预览图.png'].every(byName));
 for(const [n,p]of [['画册 第五版 (终稿).ai',src.ai],['整册 阅读版.pdf',src.pdf],['封面.psd',src.psd],['说明.docx',src.doc],['预览图.png',src.png]])
  ok('下载字节与原件一致',sha(await u.get(x,e,byName(n)))===sha(fs.readFileSync(p)));
 // 二，预览。
 const ask=(f,p,o={})=>u.act('chatFile',{...x,message:e.key,file:f.id,...p,...o});
 let page=await ask(byName('整册 阅读版.pdf'),{view:'pages'});ok('PDF 页数',page.pages===12&&page.ratio>1.4);
 const one=await ask(byName('整册 阅读版.pdf'),{view:'page',page:11,width:900});ok('PDF 逐页转图',one.data.readUInt16BE(0)===0xffd8&&one.data.length>2000);
 await refused(ask(byName('整册 阅读版.pdf'),{view:'page',page:12}),/没有这一页/);await refused(ask(byName('封面.psd'),{view:'page',page:0}),'input');
 await refused(ask(byName('画册 第五版 (终稿).ai'),{view:'pages'}),/不含可预览/);
 const html=await ask(byName('proof-1.html'),{view:'text'});ok('网页预览文本不含本机路径',html.text.includes('三处修改')&&html.text.includes('后文')&&!html.text.includes('/Users/'));
 // 三，参数只接受不透明标识。
 for(const p of [{path:src.ai},{name:'x'},{url:'x'},{file:src.ai},{file:'../../etc/passwd'}])await refused(u.act('chatFile',{...x,message:e.key,file:byName('封面.psd').id,offset:0,...p}),'input');
 for(const p of [{offset:-1},{offset:1},{offset:1e12},{offset:'0'}])await refused(ask(byName('封面.psd'),p),'input');
 await refused(u.act('chatFile',{...x,message:e.key,file:'A'.repeat(28),offset:0}),'denied');
 // 四，不可信来源与越界。
 const hush=write(home+'/.ssh/id_rsa','x'),env=write(home+'/Documents/项目/.env','A=1'),key=write(home+'/Documents/本地凭据/n.txt','x'),plain=write(home+'/Documents/项目/报告.pdf',pdf(1));
 write(home+'/Library/Preferences/a.txt','x');write('/private/tmp/'+path.basename(home)+'/../och-out-'+process.pid+'.txt','x');
 fs.symlinkSync(hush,home+'/Documents/项目/快捷.txt');fs.symlinkSync(home+'/.ssh',home+'/Documents/项目/目录');write(home+'/.ssh/a.txt','x');fs.linkSync(plain,home+'/Documents/项目/硬链.pdf');fs.unlinkSync(home+'/Documents/项目/硬链.pdf');
 const secret=write(home+'/Documents/项目/记录.txt','api_'+'key = "abcdefgh12345678"');fs.mkdirSync(home+'/Documents/项目/资料.pdf');
 write(scratch(old)+'/别的会话.html','<p>x</p>');await wait(5);
 const bad=[hush,env,key,home+'/Library/Preferences/a.txt','/etc/passwd','/private/tmp/och-out-'+process.pid+'.txt',home+'/Documents/项目/快捷.txt',home+'/Documents/项目/目录/a.txt',home+'/Documents/项目/资料.pdf',home+'/Documents/项目/../项目/报告.pdf',home+'/Documents/项目/不存在.pdf',scratch(old)+'/别的会话.html',base+'/x.txt'];
 say(c,bad.map((p,i)=>`[件${i}](<${p}>)`).join('\n'));
 v=await u.chat(b,c);e=v.entries.at(-1);ok('越界、敏感、链接、文件夹均拒绝并说明原因',e.files.length===0&&e.refs.length===bad.length&&e.refs.every(r=>!r.id&&(r.folder?!r.items.length:r.reason.length>4)));
 ok('失败提示不含路径',!JSON.stringify(e).includes(home)&&!JSON.stringify(e).includes('id_rsa'));
 say(c,`原因样例`);say(c,`路径 ${plain}x 和 \`[x](${plain})\`\n\`\`\`\n[y](<${plain}>)\n:codex-file-citation{path="${plain}" purpose="output"}\n\`\`\``);
 v=await u.chat(b,c);ok('普通文字和代码示例不产生文件入口',v.entries.at(-1).files.length===0&&v.entries.at(-1).refs.length===0&&!JSON.stringify(v).includes(home));
 say(c,`[报告](<${plain}>) :codex-file-citation{path="${plain}" purpose="output"} \ue0100\ue011`,{role:'user',more:{typedBy:{own:true}}});
 v=await u.chat(b,c);ok('本人消息中的伪造引用无效',v.entries.at(-1).me&&!v.entries.at(-1).files.length&&!v.entries.at(-1).text.includes('\ue010')&&!v.entries.at(-1).text.includes('citation'));
 say(c,`见附件 [报告](<${plain}>)\n::orca-visual{file="proof-1.html"}`,{role:'user',more:{from:{kind:'agent'},origin:'agent'}});
 v=await u.chat(b,c);ok('转来的邮件中的引用无效',v.entries.at(-1).type==='report'&&!v.entries.at(-1).files.length&&!JSON.stringify(v.entries.at(-1)).includes('orca-visual'));
 say(c,`:codex-file-citation{path="${plain}" purpose="source"} [代码](${plain}:12) :codex-file-citation{path="${plain} [相对](out/图.pdf) [网站](https://example.com/a.pdf)`);
 v=await u.chat(b,c);e=v.entries.at(-1);ok('参考出处与残缺引用不当作交付',!e.files.length&&e.refs.some(r=>/引用/.test(r.reason))&&e.text.includes('代码')&&!e.text.includes('[本机路径]')&&!e.text.includes('citation'));
 say(c,`[记录](<${secret}>) [报告](<${plain}>)`);v=await u.chat(b,c);e=v.entries.at(-1);
 await refused(u.act('chatFile',{...x,message:e.key,file:e.files.find(f=>f.name==='记录.txt').id,offset:0}),/密钥或密码/);ok('文件内容含密钥时拦截');
 const zip=write(home+'/Documents/项目/源码.zip',(()=>{const n=Buffer.from('app/.env'),h=Buffer.alloc(46);h.writeUInt32LE(0x02014b50,0);h.writeUInt16LE(n.length,28);const t=Buffer.alloc(22);t.writeUInt32LE(0x06054b50,0);t.writeUInt32LE(46+n.length,12);t.writeUInt32LE(4,16);return Buffer.concat([Buffer.from('PK\x03\x04'),h,n,t])})());
 await wait(5);say(c,`[源码](<${zip}>)`);v=await u.chat(b,c);e=v.entries.at(-1);await refused(u.act('chatFile',{...x,message:e.key,file:e.files[0].id,offset:0}),/压缩包内含密钥/);ok('压缩包内含密钥时拦截');
 // 五，同名多版本、覆盖、打开文件。
 const same=n=>home+`/Documents/项目/${n}/画册.pdf`;write(same('一版'),pdf(1));write(same('二版'),pdf(2));await wait(5);
 say(c,`[画册](<${same('一版')}>)`);say(c,`[画册](<${same('二版')}>)`);v=await u.chat(b,c);let [m1,m2]=v.entries.slice(-2);
 ok('同名多版本各自对应原件',m1.files[0].name===m2.files[0].name&&m1.files[0].id!==m2.files[0].id&&sha(await u.get(x,m1,m1.files[0]))===sha(pdf(1))&&sha(await u.get(x,m2,m2.files[0]))===sha(pdf(2)));
 await refused(u.act('chatFile',{...x,message:m2.key,file:m1.files[0].id,offset:0}),'denied');ok('文件标识不能换到别的消息');
 fs.chmodSync(same('一版'),0o400);await wait(5);v=await u.chat(b,c);ok('打开或改属性不影响下载',v.entries.at(-2).files[0]?.unsure===true&&!v.entries.at(-2).files[0].edited&&v.entries.at(-2).files[0].id===m1.files[0].id);fs.chmodSync(same('一版'),0o600);
 await wait(20);write(same('一版'),pdf(4));await refused(u.act('chatFile',{...x,message:m1.key,file:m1.files[0].id,offset:0}),'denied');
 say(c,`[画册新版](<${same('一版')}>)`);v=await u.chat(b,c);ok('覆盖后旧消息标明有改动并给当前版本，新消息不标',v.entries.at(-3).files[0].edited==='交付后'&&!v.entries.at(-1).files[0].edited&&sha(await u.get(x,v.entries.at(-3),v.entries.at(-3).files[0]))===sha(pdf(4)));
 fs.unlinkSync(same('二版'));v=await u.chat(b,c);ok('删除后说明原因',/移动或删除/.test(v.entries.at(-2).refs[0].reason));
 // 六，分块读取中途被换。
 const mid=write(home+'/Documents/项目/大文件.psd',crypto.randomBytes(5*1024*1024));await wait(5);say(c,`[大](<${mid}>)`);v=await u.chat(b,c);e=v.entries.at(-1);
 await u.act('chatFile',{...x,message:e.key,file:e.files[0].id,offset:0});await wait(20);fs.appendFileSync(mid,'x');
 await assert.rejects(u.act('chatFile',{...x,message:e.key,file:e.files[0].id,offset:CHUNK}));ok('下载途中文件变化即停止');
 // 七，正式附件与事项。
 const att=write(home+'/Documents/项目/附件稿.ai',crypto.randomBytes(3000)),note=write(home+'/Documents/项目/事项稿.pdf',pdf(2));await wait(5);
 say(c,'附件如下',{blocks:[{type:'file-ref',path:att,bytes:3000}]});v=await u.chat(b,c);e=v.entries.at(-1);
 ok('正式附件可下载且不重复占位',e.files.length===1&&!e.files[0].inline&&sha(await u.get(x,e,e.files[0]))===sha(fs.readFileSync(att)));
 say(c,'附件大小不符',{blocks:[{type:'file-ref',path:att,bytes:2999}]});v=await u.chat(b,c);ok('附件大小与记录不符时给当前版本并标明有改动',v.entries.at(-1).missing===0&&v.entries.at(-1).files[0].edited==='交付后');
 const uid='it_'+uuid(),actor={kind:'bot',botId:b.id,chatId:c.id},t=Date.now();
 items[b.id].push({uid,number:7,version:1,owner:{botId:b.id},chat:{id:c.id,kind:'home'},madeBy:{botId:b.id,chatId:c.id},title:'交付事项',status:'done',updatedAt:t,links:[],closeNote:`成品 [事项稿](<${note}>)`,description:`资料 [x](<${note}>)`});
 events[uid]=[{id:'e1',kind:'commented',at:t,actor,data:{text:`:codex-file-citation{path="${note}" purpose="output"}`,files:[{path:att,name:'附件稿.ai',bytes:3000}]}},{id:'e2',kind:'commented',at:t,actor:{kind:'owner'},data:{text:`[x](<${plain}>)`}},{id:'e3',kind:'status',at:t,actor,data:{to:'done',note:`成品 [事项稿](<${note}>)`}}];
 u=await open();x=u.ctx(b,c);const it=u.snap.bots[0].items[0],iv=await u.act('item',{...x,item:it.key});
 const nf=iv.files.filter(f=>f.name==='事项稿.pdf');
 ok('事项评论和结案说明中的成品可用',nf.length===2&&iv.noteRefs[0].id&&iv.events.find(q=>q.refs.length&&q.text.length<9)&&iv.files.some(f=>f.name==='附件稿.ai')&&!JSON.stringify(iv).includes(home));
 ok('事项说明不当作交付',iv.description.includes('未附原件'));
 ok('事项文件字节一致',sha(await u.get({...x,item:it.key},iv,nf[0],'file'))===sha(fs.readFileSync(note)));
 await refused(u.act('file',{...x,item:it.key,stamp:'A'.repeat(28),file:nf[0].id,offset:0}),'stale');
 // 八，多助手、新旧会话、重新登录、历史翻页。
 say(old,`[旧会话成品](<${plain}>)`);const kc=chats[k.id][0];say(kc,`[报价](<${plain}>)`);
 v=await u.chat(b,old);ok('已关闭旧会话可用',v.entries.at(-1).files.length===1);const ov=v.entries.at(-1);
 const kv=await u.chat(k,kc);ok('其他助手同样可用',kv.entries[0].files.length===1);
 await refused(u.act('chatFile',{...x,message:ov.key,file:ov.files[0].id,offset:0}),'denied');await refused(u.act('chatFile',{...u.ctx(k,kc),message:ov.key,file:ov.files[0].id,offset:0}),'denied');ok('文件标识不能跨会话、跨助手');
 const again=await open();const av=await again.chat(b,c);ok('重新登录后历史成品仍可用',av.entries[0].files.length===8);
 await refused(again.act('chatFile',{...again.ctx(b,c),message:av.entries[0].key,file:nf[0].id,offset:0}),'denied');
 for(let i=0;i<450;i++)say(c,'占位 '+i);
 v=await u.chat(b,c);ok('超出近期范围时可继续向前',v.older&&!v.entries.some(q=>q.files?.length));v=await u.chat(b,c,2);e=v.entries.find(q=>q.files?.length===8);
 ok('向前加载后历史成品可下载',e&&sha(await u.get({...x,back:2},e,e.files.find(f=>f.name==='封面.psd')))===sha(fs.readFileSync(src.psd)));
 await refused(u.chat(b,c,10),'input');
 // 九，权限。
 const fid={...x,back:2,message:e.key,file:e.files[0].id,offset:0};
 const solo=await open([1]);const sv=solo.snap.bots;ok('未授权助手不出现',sv.length===1);await refused(solo.act('chatFile',{...fid,epoch:solo.snap.epoch}),'denied');
 revoked=true;await refused(u.act('chatFile',fid),'denied');revoked=false;await u.act('chatFile',fid);
 await u.act('grantBots',{save:true,keys:[]});await assert.rejects(u.act('chatFile',fid));u.s.close();await refused(u.act('chatFile',fid),'expired');ok('撤权、会话移除、退出后立即失效');
 // 十，性能。
 const huge=home+'/Documents/项目/整册大图.pdf',h=fs.openSync(huge,'w',0o600);const head=pdf(400);const pad=Buffer.alloc(8*1024*1024,37);for(let i=0;i<8;i++)pad[1000*i]=10;
 fs.writeSync(h,'%PDF-1.4\n%');for(let i=0;i<38;i++)fs.writeSync(h,crypto.randomBytes(8*1024*1024).toString('latin1').replace(/[\r\n]/g,'x').slice(0,8*1024*1024),null,'latin1');fs.closeSync(h);
 await wait(5);say(kc,`[大册](<${huge}>)`);u=await open([0,1]);v=await u.chat(k,kc);e=v.entries.at(-1);const t0=Date.now();
 await u.act('chatFile',{...u.ctx(k,kc),message:e.key,file:e.files[0].id,offset:0});const first=Date.now()-t0,t1=Date.now();
 await u.act('chatFile',{...u.ctx(k,kc),message:e.key,file:e.files[0].id,offset:CHUNK*50});ok('304 MB 文件分块读取');
 console.log(JSON.stringify({通过:count,'304MB首块毫秒':first,'后续块毫秒':Date.now()-t1,项目:seen},null,1));
}
if(require.main===module)main().catch(e=>{console.error('通过',count,'失败',e);process.exitCode=1}).finally(()=>{fs.rmSync(home,{recursive:true,force:true});fs.rmSync('/private/tmp/och-out-'+process.pid+'.txt',{force:true})});
