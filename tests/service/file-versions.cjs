'use strict';
// 属性变化不算改动，真改过也给当前版本并标明。文件全部为合成。
const assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process'),{randomBytes}=require('node:crypto');
const {model,start}=require('./model.cjs'),{dir,home,loadLib}=require('./fixture.cjs');
const {botItemAskText,BotItemAskSchema}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-ask.js'),{botItemQuestionView}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-question-view.js');
const cases=[],ok=t=>cases.push(t),wait=ms=>new Promise(r=>setTimeout(r,ms)),D=dir+'变动样本',put=(p,b)=>fs.writeFileSync(p,b,{mode:0o600});
const mark=p=>execFileSync('/usr/bin/xattr',['-w','com.apple.quarantine','0083;0;Test;',p]);
const change={
 只加隔离标记:[p=>mark(p),'same'],改权限位:[p=>fs.chmodSync(p,0o400),'same'],读取一次:[p=>fs.readFileSync(p),'none'],
 另存覆盖:[p=>put(p,'新内容'),'edited'],原子替换:[p=>{put(p+'.tmp','新内容');fs.renameSync(p+'.tmp',p)},'edited'],
 删除后重建:[p=>{fs.renameSync(p,home+'/旧'+Math.random());put(p,'新内容')},'edited'],改名:[p=>fs.renameSync(p,p.replace('.txt','-改名.txt')),'gone']};
async function open(names){
 const d=D+'/'+names+'/成品';fs.mkdirSync(d,{recursive:true,mode:0o700});const p=d+'/说明.txt';put(p,'原内容');put(d+'/另一份.txt','不动');await wait(30);
 const x=model(),at=Date.now(),ask=BotItemAskSchema.parse({context:'文件 '+p+' ，都在 '+d+' 。',questions:[{prompt:'可以吗？',options:[{label:'可以'}]}]}),e={id:'e9233',kind:'commented',actor:{...x.event.actor},at,data:{ask,text:botItemAskText(ask)}};
 x.events.length=0;x.events.push(e);x.i.question=botItemQuestionView(e.id,e.data,false,{actor:{...e.actor},at});
 x.bridge.read=async c=>({orcaSessionId:c.id,epoch:'first',state:'done',route:{},submissions:[],items:[{itemId:'m9',sequence:9,revision:1,observedAt:at,turnScope:{kind:'turn',turnItemId:'m8'},body:{kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text:'已完成：`'+p+'`，目录 `'+d+'`'}]}}]});
 return {x,p,d,at};
}
// 四条服务端路径。收件盘、待处理和对话弹窗取的都是同一个 item 结果。
async function paths(a){
 const item=async()=>{const v=await a.act('item',a.ctx);return {v,get:(file,m={offset:0})=>a.act('file',{...a.ctx,stamp:v.stamp,file,...m}),refs:v.q.refs,files:v.files}};
 const chat=async()=>{const r=await a.act('chat',{bot:a.ctx.bot,chat:a.ctx.chat,epoch:a.ctx.epoch}),e=r.entries.at(-1);return {get:(file,m={offset:0})=>a.act('chatFile',{bot:a.ctx.bot,chat:a.ctx.chat,epoch:a.ctx.epoch,message:e.key,file,...m}),refs:e.refs,files:e.files}};
 return {事项卡片:item,聊天交付:chat};
}
const text=async r=>(await r).data.toString();
async function run(){
 for(const [name,[act,want]]of Object.entries(change)){
  const {x,p}=await open(name);await wait(20);act(p);await wait(20);const a=await start(x);
  for(const [side,load]of Object.entries(await paths(a))){
   const s=await load(),word=side==='事项卡片'?'提问后':'交付后',one=s.refs[0],f=one.id&&s.files.find(f=>f.id===one.id),folder=s.refs[1].browse;assert(folder,name+side);
   const listed=(await s.get(folder.id,{view:'list'})).items,row=listed.find(f=>f.name==='说明.txt');
   if(want==='gone'){assert(!f&&/移动或删除/.test(one.reason));assert(!row&&listed.some(f=>f.name==='说明-改名.txt'));ok(name+' · '+side+'：说明已移动，目录里按新名可取');continue}
   assert(f,name+side+JSON.stringify(one));const body=want==='edited'?'新内容':'原内容';
   for(const q of [f,row]){assert.equal(q.edited||'',want==='edited'?word:'');assert.equal(!!q.unsure,want==='same');assert(q.modified);assert.equal(await text(s.get(q.id)),body)}
   ok(name+' · '+side+'和目录展开：可下载，标注'+({edited:'有改动',same:'仅属性变化',none:'无'})[want]);
   if(side==='聊天交付'){const z=await s.get(folder.id,{view:'bundle'}),data=(await s.get(folder.id,{view:'segment',bundle:z.bundle,offset:0})).data;assert.equal(z.edited,want==='edited'?1:0);assert(data.includes(body));ok(name+' · 整包：可打包当前版本')}
  }
 }
 {// 同一登录里先看过，再变动：旧编号的处理和敏感检查。
  const {x,p,d}=await open('先看后变'),a=await start(x),P=await paths(a),s=await P.事项卡片(),id=s.refs[0].id;assert.equal(await text(s.get(id)),'原内容');
  mark(p);await wait(15);assert.equal(await text(s.get(id)),'原内容');assert((await a.act('prepare',{...a.ctx,stamp:s.v.stamp,id:require('crypto').randomUUID(),intent:'send-answer-v3',binding:s.v.answerBinding,answers:[{picks:[0],text:''}],note:''})).canSend);ok('看过后加标记：原编号照常下载，答复也不受影响');
  put(p,'第二版');await assert.rejects(s.get(id));let n=await P.事项卡片();assert.equal(n.files.find(f=>f.id===n.refs[0].id).edited,'提问后');assert.equal(await text(n.get(n.refs[0].id)),'第二版');ok('看过后内容改了：旧编号作废，重开给当前版本');
  put(p,'pass'+'word=demo-value-123456');n=await P.事项卡片();await assert.rejects(n.get(n.refs[0].id),/密钥或密码/);ok('改成含密码的内容：不给下载并写明原因');
  put(p,'正常');const keep=fs.statSync(p);n=await P.事项卡片();assert.equal(await text(n.get(n.refs[0].id)),'正常');put(p,'异常');fs.utimesSync(p,keep.atime,keep.mtime);
  const m=await P.事项卡片();if(m.refs[0].id===n.refs[0].id)await assert.rejects(m.get(m.refs[0].id),/新旧混杂/);const q=await P.事项卡片();assert.equal(q.files.find(f=>f.id===q.refs[0].id).edited,'提问后');assert.equal(await text(q.get(q.refs[0].id)),'异常');ok('改完把时间调回去：用摘要认出，先中止，再给当前版本并标明有改动');
  fs.chmodSync(p,0o666);n=await P.事项卡片();assert(!n.refs[0].id&&n.refs[0].reason);fs.chmodSync(p,0o600);ok('他人可写：不给下载');
  fs.renameSync(p,home+'/真身.txt');fs.symlinkSync(home+'/真身.txt',p);n=await P.事项卡片();assert(!n.refs[0].id&&n.refs[0].reason);ok('换成软链接：不给下载');
  fs.renameSync(p,home+'/链接');put(p,'x');n=await P.事项卡片();const last=n.refs[0].id;a.s.allow.clear();await assert.rejects(n.get(last));ok('撤权后不给下载');}
 {// 大文件分段下载途中被改写。
  const {x,d}=await open('途中'),big=d+'/大.psd',b1=randomBytes(5*1024*1024);put(big,b1);await wait(20);x.i.question.asked.at=x.events[0].at=Date.now();
  const a=await start(x),P=await paths(a),s=await P.事项卡片(),L=(await s.get(s.refs[1].browse.id,{view:'list'})).items.find(f=>f.name==='大.psd'),C=2*1024*1024;
  assert((await s.get(L.id,{offset:0})).data.equals(b1.subarray(0,C)));mark(big);assert((await s.get(L.id,{offset:C})).data.equals(b1.subarray(C,2*C)));ok('分段途中加标记：继续，字节一致');
  put(big,randomBytes(5*1024*1024));await assert.rejects(s.get(L.id,{offset:2*C}));ok('分段途中被改写：中止');
  const {Delivery}=loadLib('delivery'),files=a.s.files,f=files.certify(a.s,x.b,x.c,{path:big,at:Date.now(),mode:'delivery',evidence:['w']});
  await assert.rejects(files.delivery.open(f,async h=>{put(big,randomBytes(5*1024*1024));return 1}),/新旧混杂/);ok('单次读取途中被改写：中止');
  let n=0;const g=files.certify(a.s,x.b,x.c,{path:big,at:Date.now(),mode:'delivery',evidence:['w2']});assert.equal(await files.delivery.open(g,async()=>{if(!n++)mark(big);return 'ok'}),'ok');assert.equal(n,2);ok('单次读取途中只加标记：重读后完成');
  const c=await P.聊天交付(),z=await c.get(c.refs[1].browse.id,{view:'bundle'});await c.get(c.refs[1].browse.id,{view:'segment',bundle:z.bundle,offset:0});put(big,randomBytes(5*1024*1024));await assert.rejects(c.get(c.refs[1].browse.id,{view:'segment',bundle:z.bundle,offset:C}));ok('整包下载途中被改写：中止');}
 console.log(JSON.stringify({checks:cases.length,cases},null,1));
}
run().catch(e=>{console.error(e);process.exitCode=1});
