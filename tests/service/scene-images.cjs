'use strict';
// 用法 node scene-images.cjs <Service 目录> <menu|connector>。临时目录中的合成会话和图片，不连接 Orca。
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),zlib=require('zlib');
const root=path.resolve(process.argv[2]),home=fs.mkdtempSync('/private/tmp/och-scene-');process.env.HOME=home;
require(path.join(root,'deployment.cjs')).bind(process.argv[3]||'menu');
const lib=n=>require(path.join(root,'lib',n+'.cjs')),{PRIVATE}=lib('base');fs.mkdirSync(PRIVATE,{recursive:true,mode:0o700});
const {Files}=lib('files'),{Session}=lib('core'),{ReplyBook}=lib('replies');
const uuid=()=>crypto.randomUUID(),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const crc=b=>{let c,n=-1;for(const x of b){c=(n^x)&255;for(let k=0;k<8;k++)c=c&1?c>>>1^0xedb88320:c>>>1;n=n>>>8^c}return(n^-1)>>>0};
function png(r,g,b,w=40,h=30){const ch=(t,d)=>{const x=Buffer.concat([Buffer.from(t),d]),o=Buffer.alloc(8+x.length);o.writeUInt32BE(d.length,0);x.copy(o,4);o.writeUInt32BE(crc(x),4+x.length);return o};const i=Buffer.alloc(13);i.writeUInt32BE(w,0);i.writeUInt32BE(h,4);i.set([8,2,0,0,0],8);
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),ch('IHDR',i),ch('IDAT',zlib.deflateSync(Buffer.concat(Array.from({length:h},()=>Buffer.from([0,...Array.from({length:w},()=>[r,g,b]).flat()]))))),ch('IEND',Buffer.alloc(0))])}
const write=(p,b)=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,b,{mode:0o600});return p};
const done=[];const ok=(n,v=true)=>{assert(v,n);done.push(n)};
async function main(){
 const bots=[{id:uuid(),name:'设计助手',icon:'design'},{id:uuid(),name:'文案助手',icon:'copy'}],b=bots[0];
 const chats={[bots[0].id]:[{id:uuid(),title:'甲',home:true,at:2},{id:uuid(),title:'旧',closed:true,at:1}],[bots[1].id]:[{id:uuid(),title:'乙',home:true,at:1}]},history={};let gone=false;
 const bridge={status:async()=>{},bots:async()=>bots,chats:async x=>structuredClone(gone?[]:chats[x.id]),items:async()=>[],detail:async()=>null,wait:async()=>({}),
  read:async(c,back=0)=>{const a=history[c.id]||[],n=200*(back+1);return structuredClone({orcaSessionId:c.id,epoch:'e',items:a.slice(-n),state:'done',limited:a.length>n})}};
 const add=(c,body,itemId=uuid())=>{const i={itemId,revision:1,observedAt:Date.now(),body};(history[c.id]??=[]).push(i);return i};
 const say=(c,t,role='assistant')=>add(c,{kind:'message',role,blocks:[{type:'text',text:t}]});
 const books={};
 // 模拟供应商记录：同一行格式，图片以 base64 保存。
 const log=(book,call,data,mime='image/png',more={})=>{const p=home+'/.claude/projects/-synthetic/'+book+'.jsonl';if(!books[book]){books[book]=1;write(p,JSON.stringify({type:'summary',text:'内部输出 SECRET-LINE'})+'\n')}fs.appendFileSync(p,JSON.stringify({type:'user',sessionId:book,message:{role:'user',content:[{tool_use_id:call,type:'tool_result',content:[{type:'image',source:{type:'base64',data:data.toString('base64'),media_type:mime}}],...more}]},toolUseResult:{note:'INTERNAL'}})+'\n')};
 let seq=0;const read=(c,p,book,o={})=>{const call='toolu_test'+String(++seq).padStart(4,'0');if(o.data)log(book,call,o.data,o.mime,o.more);add(c,{kind:'tool-call',name:o.name||'Read',input:o.input||{file_path:p},callId:call,state:o.state||'completed',output:{head:'SECRET-OUT',byteLength:1},...o.body},'orca:claude-tool%3A'+book+'%3A'+call);return call};
 const files=new Files({home,base:PRIVATE}),ledger=new ReplyBook(PRIVATE);
 const open=async()=>{const s=new Session({bridge,files,until:Date.now()+3.6e6,ledger}),act=(action,p={})=>s.act({...p,action,human:true}),cat=await act('catalog'),snap=await act('grantBots',{save:true,keys:cat.bots.map(x=>x.key)});
  const ctx=(x,c)=>{const k=snap.bots.find(y=>y.name===x.name);return {bot:k.key,chat:k.chats.find(y=>y.title===c.title).key,epoch:snap.epoch}};return {s,act,ctx,snap}};
 const D=home+'/Documents/项目/图',A=uuid(),[c,old]=chats[b.id],k=chats[bots[1].id][0];
 const red=png(200,20,20),green=png(20,200,20),blue=png(20,20,200),shot=home+'/Documents/项目/图/样 图.png';
 write(shot,red);await wait(8);say(c,'先看 A 款');add(c,{kind:'tool-call',name:'Bash',input:{command:'cat '+shot},callId:'toolu_bash0001',state:'completed',output:{head:'SECRET-OUT'}},'orca:claude-tool%3A'+A+'%3Atoolu_bash0001');
 read(c,shot,A,{data:red});await wait(8);say(c,'再看横图');
 write(shot,green);await wait(8);read(c,shot,A,{data:green});say(c,'改完');await wait(8);write(shot,blue);
 let u=await open(),x=u.ctx(b,c),v=await u.act('chat',x);
 const get=(e,f,o={},q=u)=>q.act('chatFile',{...q.ctx(b,c),message:e.key,file:f.id,offset:0,...o});
 ok('图片位于两段文字之间',v.entries.map(e=>e.scene?'图':e.text).join()==='先看 A 款,图,再看横图,图,改完');
 let [s1,s2]=v.entries.filter(e=>e.scene);
 ok('同一位置改写后仍是当时版本',sha((await get(s1,s1.files[0])).data)===sha(red)&&sha((await get(s2,s2.files[0])).data)===sha(green)&&s1.files[0].copy&&s2.files[0].copy&&s1.files[0].id!==s2.files[0].id);
 const wire=JSON.stringify(v);ok('不泄露命令、输出、路径和调用号',!['SECRET','INTERNAL','cat ','Documents',home,'toolu_','.jsonl',A,'seen:'].some(t=>wire.includes(t)));
 const thumb=await get(s1,s1.files[0],{offset:undefined,thumb:true,have:[]});ok('缩略图整件返回并带复用标记',!!thumb.tag&&(await get(s1,s1.files[0],{offset:undefined,thumb:true,have:[thumb.tag]})).same===thumb.tag);
 const s1id=s1.files[0].id;await u.act('chat',x);v=await u.act('chat',x);ok('刷新后标识稳定',v.entries[1].files[0].id===s1id);
 // 原图未改动
 const keep=write(D+'/原图.png',blue);await wait(8);say(c,'原图');read(c,keep,A,{data:png(20,20,199)});v=await u.act('chat',x);let e=v.entries.at(-1);
 ok('未改动时给原图，不标副本',!e.files[0].copy&&sha((await get(e,e.files[0])).data)===sha(blue));const before=e.files[0].id;
 await wait(8);write(keep,red);await assert.rejects(get(e,e.files[0]));v=await u.act('chat',x);e=v.entries.at(-1);ok('原图后来改写时换为当时副本，标识随之变化',e.files[0].copy&&e.files[0].id!==before&&(await get(e,e.files[0])).data.equals(png(20,20,199)));
 // 多图、顺序、进行中、同文件多次
 say(c,'多图');const m=[1,2,3].map(n=>write(D+`/多/${n}.png`,png(n*60,9,9)));await wait(8);for(const p of m)read(c,p,A,{data:fs.readFileSync(p)});read(c,m[0],A,{state:'running'});read(c,m[1],A,{state:'failed'});read(c,m[1],A,{data:fs.readFileSync(m[1])});
 v=await u.act('chat',x);e=v.entries.at(-1);ok('多图同组、顺序正确、同一文件只列一次',e.files.map(f=>f.name).join()==='1.png,2.png,3.png'&&e.missing===0);
 const lateBook=uuid(),late=home+'/Documents/项目/图/后到.png';say(c,'进度');const callId=read(c,'/private/tmp/后到.png',lateBook);v=await u.act('chat',x);e=v.entries.at(-1);ok('副本尚未写入时说明原因',e.missing===1&&/没有保存当时的副本/.test(e.lost[0].reason)&&e.lost[0].name==='后到.png');
 files.snapshots.absent.clear();log(lateBook,callId,green);v=await u.act('chat',x);e=v.entries.at(-1);ok('随后写入即可显示，临时目录图片取当时副本',e.missing===0&&e.files[0].copy&&(await get(e,e.files[0])).data.equals(green));
 // 类型与扩展名
 say(c,'格式');const jpg=Buffer.concat([Buffer.from('ffd8ffe0','hex'),Buffer.alloc(200,7)]);read(c,'/private/tmp/大图.png',A,{data:jpg,mime:'image/png'});v=await u.act('chat',x);e=v.entries.at(-1);ok('副本格式不同按实际格式命名',e.files[0].name==='大图.jpg'&&e.files[0].mime==='image/jpeg');
 // 不显示的情况
 say(c,'否');const n0=v.entries.length+1;
 read(c,D+'/说明.txt',A);read(c,null,A,{name:'Bash',input:{command:'x',file_path:shot}});read(c,null,A,{name:'Grep',input:{pattern:'x',path:shot}});read(c,shot,A,{body:{mcpIdentity:{server:'x',tool:'read'}}});read(c,'相对.png',A);read(c,shot,A,{name:'Write'});add(c,{kind:'tool-call',name:'Read',input:'不是 JSON '+shot,callId:'toolu_zzzzzz1',state:'completed'});
 v=await u.act('chat',x);ok('命令、搜索、写入、其他工具和普通文件不当作图片',v.entries.length===n0);
 for(const [p,why]of [[home+'/Documents/身份证.png',/敏感/],[home+'/.ssh/私钥.png',/敏感/],['/private/tmp/密码截图.png',/敏感/]]){read(c,p,A,{data:red})}
 v=await u.act('chat',x);e=v.entries.at(-1);ok('敏感名称即使有副本也不显示',e.scene&&!e.files.length&&e.missing===3&&e.lost.every(l=>/敏感|文件名含“(?:身份证|密码)”/.test(l.reason)&&!l.name));
 // 副本来源必须严格对应
 say(c,'错配');read(c,'/private/tmp/a.png',A,{data:red,more:{is_error:true}});const other=uuid();log(other,'toolu_foreign01',blue);add(c,{kind:'tool-call',name:'Read',input:{file_path:'/private/tmp/b.png'},callId:'toolu_foreign02',state:'completed'},'orca:claude-tool%3A'+other+'%3Atoolu_foreign01');add(c,{kind:'tool-call',name:'Read',input:{file_path:'/private/tmp/c.png'},callId:'toolu_foreign01',state:'completed'},'orca:claude-tool%3A'+A+'%3Atoolu_foreign01');add(c,{kind:'tool-call',name:'Read',input:{file_path:'/private/tmp/d.png'},callId:'toolu_x00001',state:'completed'},'orca:claude-tool%3A..%2F..%2Fx%3Atoolu_x00001');
 v=await u.act('chat',x);e=v.entries.at(-1);ok('出错结果、调用号不符、会话号不符或伪造路径均不取图',!e.files.length&&e.missing===4);
 const L=uuid();write(home+'/.claude/projects/-other/x.jsonl','');fs.symlinkSync(home+'/.claude/projects/-synthetic/'+A+'.jsonl',home+'/.claude/projects/-other/'+L+'.jsonl');read(c,'/private/tmp/e.png',L);v=await u.act('chat',x);ok('记录文件是链接时拒绝',v.entries.at(-1).missing===5);
 // Orca 另存的图片
 say(c,'另存');const st=home+'/Library/Application Support/orca/agent-session-attachments/'+'a'.repeat(32)+'/image.png';const it=add(c,{kind:'tool-call',name:'render',input:{},callId:'x1',state:'completed',outputImagePaths:[st]});await wait(20);write(st,green);
 v=await u.act('chat',x);e=v.entries.at(-1);ok('Orca 登记的工具产图可用',e.files.length===1&&(await get(e,e.files[0])).data.equals(green));
 // 会话隔离、撤权、历史、重新登录
 say(old,'旧会话');read(old,'/private/tmp/旧.png',A,{data:blue});say(k,'乙');read(k,'/private/tmp/乙.png',A,{data:green});
 const ov=(await u.act('chat',u.ctx(b,old))).entries.at(-1),kv=(await u.act('chat',u.ctx(bots[1],k))).entries.at(-1);ok('旧会话与其他助手同样可用',ov.files.length===1&&kv.files.length===1);
 await assert.rejects(u.act('chatFile',{...x,message:ov.key,file:ov.files[0].id,offset:0}),y=>y.code==='denied');await assert.rejects(u.act('chatFile',{...u.ctx(bots[1],k),message:ov.key,file:ov.files[0].id,offset:0}),y=>y.code==='denied');await assert.rejects(get(ov,s1.files[0]),y=>y.code==='denied');
 ok('标识不能跨会话、跨助手、跨消息');
 for(const bad of [{path:shot},{offset:1},{view:'text'},{offset:2097152}])await assert.rejects(get(s1,s1.files[0],bad));ok('不接受路径和越界读取');
 for(let i=0;i<420;i++)say(c,'占位 '+i);v=await u.act('chat',{...x,back:2});ok('历史回看仍在原位',v.entries[1].scene&&(await get(v.entries[1],v.entries[1].files[0],{back:2})).data.equals(red));
 const q=await open();const qv=await q.act('chat',{...q.ctx(b,c),back:2});ok('重新登录后可用且标识不同',qv.entries[1].files[0].id!==v.entries[1].files[0].id);await assert.rejects(get(qv.entries[1],v.entries[1].files[0],{back:2},q),y=>y.code==='denied');
 gone=true;await assert.rejects(get(v.entries[1],v.entries[1].files[0],{back:2}),y=>y.code==='denied');gone=false;await u.act('grantBots',{save:true,keys:[]});await assert.rejects(get(v.entries[1],v.entries[1].files[0],{back:2}));u.s.close();await assert.rejects(get(v.entries[1],v.entries[1].files[0],{back:2}),y=>y.code==='expired');ok('会话移除、撤权、退出立即失效');
 // 大记录只续读新增部分
 const big=uuid();const p=home+'/.claude/projects/-synthetic/'+big+'.jsonl';books[big]=1;fs.writeFileSync(p,'',{mode:0o600});for(let i=0;i<60;i++)fs.appendFileSync(p,JSON.stringify({x:'y'.repeat(1e6)})+'\n');read(k,'/private/tmp/大记录.png',big,{data:red});
 let t=Date.now();await q.act('chat',q.ctx(bots[1],k));const first=Date.now()-t;read(k,'/private/tmp/大记录2.png',big,{data:blue});t=Date.now();v=await q.act('chat',q.ctx(bots[1],k));const next=Date.now()-t;ok('60 MB 记录只续读新增部分',v.entries.at(-1).files.length===3&&next<first+20);
 console.log(JSON.stringify({入口:process.argv[3]||'menu',通过:done.length,首次毫秒:first,续读毫秒:next,项目:done},null,1));
}
main().catch(e=>{console.error('通过',done.length,'最后',done.at(-1),e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
