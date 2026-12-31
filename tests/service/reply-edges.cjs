'use strict';
const {model,data,expected,start,finish}=require('./model.cjs');
const {base,loadLib}=require('./fixture.cjs'),fs=require('fs'),assert=require('assert/strict'),{randomUUID}=require('crypto');
const {ReplyBook}=loadLib('replies');
let count=0,stage='';const tally={};
function pass(what){count++;tally[what]=(tally[what]||0)+1}
const denied=async (p,codes)=>assert.rejects(p,e=>codes.includes(e.code));
async function run(){
 for(const [name,change] of Object.entries({
  '权限字段':x=>x.event.data.permission={},
  '执行元数据':x=>x.event.data.ask.questions[1].type='approval',
  '系统指令':x=>x.i.kind='system',
  '系统确认':x=>x.i.question.requiresOwner=true,
  '任务接收方':x=>x.i.assignee={kind:'bot',botId:'nope'},
  '跨会话':x=>x.i.madeBy.chatId=x.other.id,
  '会话类型':x=>x.i.chat.kind='thread',
  '历史主会话':x=>x.i.chat.kind='home',
  '不明来源':x=>delete x.event.actor,
  '重复事件':x=>x.events.push(structuredClone(x.event)),
  '投递事件不明':x=>x.event.actor.kind='owner',
  '不匹配的事件':x=>x.event.actor.chatId=x.other.id,
  '缺少事件':x=>x.events.length=0,
  '无问卷':x=>delete x.event.data.ask,
  '题目不一致':x=>x.event.data.ask.questions[0].prompt='不相符的标题',
  '推荐项不一致':x=>x.event.data.ask.questions[0].recommended=0,
  '不一致选项':x=>x.event.data.ask.questions[1].options[0].label='其他',
  '不完整答复':x=>x.i.question.partiallyAnswered=true,
  '无稳定ID':x=>x.i.question.eventId='',
  '问卷变动':x=>x.i.waitingAsk='new-event',
  '已关':x=>x.c.closed=true,
  '机器人暂停':x=>x.b.paused=true,
  '共享':x=>x.c.shared=true,
  '请求未完成':x=>x.pending=['pending'],
  '未证明请求状态':x=>x.pending=undefined,
  '无位置':x=>x.noPlace=true,
  '已替换会话':x=>x.replaced=x.other.id,
  '历史代次缺失':x=>x.epoch='',
  '历史会话错位':x=>x.badSession=x.other.id,
  '原生权限':x=>{x.i.question.text=x.event.data.text='是否允许执行命令？';delete x.event.data.ask;delete x.i.question.decisions},
  '系统原题':x=>{x.i.question.text=x.event.data.text='是否批准本次工具调用？';delete x.event.data.ask;delete x.i.question.decisions}
 })){
  stage='draft only '+name;
  if(name==='共享'){
   const x=model();change(x);await assert.rejects(start(x));assert(!x.sent.length);pass('excludedShared');continue;
  }
  const x=model();change(x);const {prep}=await start(x),p=await prep(x.i.question.decisions?data:{answers:[],note:'好的'});
  assert.equal(p.p.canSend,false);assert(!p.p.confirmation);await denied(p.deliver(),['denied']);assert(!x.sent.length);pass('draftOnly');
 }
 for(const text of ['请直接上架','同意授权','请批准本次工具调用','允许执行命令','API_KEY=forbidden','~/.secret','/Users/demo/test.pdf','后面\u202e隐藏','颜色\u200b很棒','\u0000内容','\u{e0100}标题']){
  stage='unsafe reply';const {prep,x}=await start();const z=await prep({...data,note:text});
  assert(!z.p.canSend&&!z.p.confirmation&&!x.sent.length);pass('restrictedBody');
 }
 for(const [what,mutate]of Object.entries({
  '用户已退出':(x,s)=>s.close(),
  '身份过期':(x,s)=>s.until=Date.now()-1,
  '手动退出':(x,s)=>s.close(),
  '关助手':async(x,s)=>s.act({action:'grantBots',save:true,keys:[]}),
  '原题已答':x=>finish(x),
  '原题被替换':x=>x.i.question.eventId='new',
  '版本':x=>x.i.version++,
  '接收者变化':x=>x.i.assignee={kind:'bot',botId:'other'},
  '选项内容改':x=>x.i.question.decisions[0].replies[1].label='错误',
  '原题更改':x=>x.i.question.text='新题',
  '业务描述变化':x=>x.i.description='新的业务',
  '事件源被换':x=>x.event.actor.chatId=x.other.id,
  '历史标题变化':x=>x.c.title='此处变更',
  '旧原题撤销':x=>x.i.snoozedUntil=Date.now()+90000,
  '有新审批':x=>x.pending=['new'],
  '助手变更':x=>x.b.paused=true,
  '原会话关闭':x=>x.c.closed=true,
  '原会话清空':x=>x.replaced=x.other.id,
  '原主对话替换':x=>{x.c.home=true;x.other.home=false},
  '原会话不再出现':x=>x.noPlace=true,
  '原会话不再可见':x=>x.c.roomId='z',
  '重启':x=>x.run=randomUUID(),
  '会话代次':x=>x.epoch='changed',
  '运行代次':x=>x.fence=8,
  '位置':x=>x.pane=randomUUID(),
  '预览过期':(x,s,z)=>s.ops.get(z.args.id).until=Date.now()-5,
  '原题已重新预览':(x,s,z,a)=>a.prep()
 })){
  stage='revalidate '+what;const a=await start(),z=await a.prep();assert(z.p.canSend);
  await mutate(a.x,a.s,z,a);await denied(z.deliver(),['expired','native','denied','access','preview','stale','runtime']);assert(!a.x.sent.length);pass('revalidation');
 }
 for(const packet of [{bot:'wrong'},{chat:'wrong'},{epoch:867},{item:'wrong'},{id:randomUUID()},{stamp:'wrong'},{text:expected+' '},{confirmation:null},{recipient:'other'},{identity:'owner'},{action:'deliverReply',instructions:'other'},{intent:'wrong'},{human:false}]){
  stage='tamper '+Object.keys(packet)[0];const a=await start(),z=await a.prep();await assert.rejects(a.s.act({action:'deliverReply',human:true,...z.wire,...packet}));
  assert(!a.x.sent.length);pass('tamper');
 }
 for(const [mode,value] of Object.entries({accepted:'accepted',queue:'queued',drop:'unknown',wrongChat:'unknown',wrongEpoch:'unknown',mismatch:'unknown',wrongReq:'unknown',refuse:'refused'})){
  stage='confirmation '+mode;const x=model();x.mode=mode;x.split=true;const a=await start(x),z=await a.prep();
  assert(z.p.canSend);assert.equal(z.p.text,expected);assert.equal(z.p.target.chat,x.c.title);
  const d=await z.deliver();assert.equal(d.delivery,value);assert(d.same&&d.pending&&!d.verified&&!d.done);assert.equal(x.sent[0].id,'orca_session_id:'+x.c.id);assert.equal(x.sent[0].text,expected);
  await denied(z.deliver(),['duplicate']);const reread=await z.read();assert.equal(reread.delivery,value);
  x.i.version++;x.i.lastEventId='more';
  const fresh=await start(x),next=await fresh.prep();
  assert.equal(next.p.delivery,value);assert.equal(next.p.canSend,false);assert.equal(x.sent.length,1);assert(!x.forbidden);pass('receipts');
 }
 stage='idle and preview lifetime';
 {
  const a=await start(),z=await a.prep(),clock=Date.now,limit=a.s.until;
  const elapsed=clock()+905000;Date.now=()=>elapsed;
  try{
   assert(a.s.valid()&&a.s.until===limit);
   await denied(z.deliver(),['expired','stale','preview','denied']);
   assert(!a.x.sent.length);pass('previewExpiresWhileLoginRemains');
  }finally{Date.now=clock}
 }
 stage='concurrent';
 {
  const x=model();x.delay=30;
  const u=await start(x),v=await start(x),p=await u.prep(),q=await v.prep();
  const jobs=await Promise.allSettled([p.deliver(),p.deliver(),q.deliver()]);
  assert.equal(jobs.filter(y=>y.status==='fulfilled').length,1);assert.equal(x.sent.length,1);pass('race');
 }
 for(const scenario of ['owner','bot','notext','wrongtext','peer','norouting','replaced','working','same','stale','after-error','next']){
  stage='readback '+scenario;
  const a=await start(),x=a.x,z=await a.prep();x.failAfterSend=scenario==='after-error';
  const d=await z.deliver();assert(!d.verified);
  if(x.failAfterSend){assert(d.unavailable);x.failAfterSend=false;assert((await z.read()).same);pass('proof');continue}
  if(scenario==='next'){
   x.i.version++;x.i.lastEventId='e3';x.i.question.eventId=x.event.id='e3';assert((await z.read()).replaced);
   const next=await start(x),p=await next.prep();assert(p.p.canSend);pass('proof');continue;
  }
  if(scenario!=='same')finish(x,scenario==='working'?'working':'done');
  if(scenario==='stale')x.i.version=1;
  if(scenario==='replaced'){x.i.status='needs_you';x.i.question={text:'新的问题',eventId:'e3'}}
  if(!['replaced','working'].includes(scenario))x.events.push({id:'e4',kind:'commented',at:Date.now(),actor:{kind:scenario==='bot'?'bot':'owner',person:scenario==='peer'?{}:undefined},data:{text:scenario==='wrongtext'?'不相符':scenario==='notext'?undefined:expected,answers:scenario==='norouting'?null:'e1'}});
  const k=await z.read();
  if(scenario==='stale')assert(k.unavailable);else assert.equal(k.verified,scenario==='owner');
  if(scenario==='working')assert.equal(k.stage,'进行中');if(scenario==='replaced')assert(k.replaced);
  assert.equal(x.sent.length,1);pass('proof');
 }
 stage='free text';{
  const x=model();x.i.question.text=x.event.data.text='内页标题写什么？';delete x.event.data.ask;delete x.i.question.decisions;
  const a=await start(x);const z=await a.prep({answers:[],note:'欢迎光临\n从这里开始'});assert(z.p.canSend);assert.equal(z.p.text,'事项 #8 · 事项答复（原题 e1，版本 2）\n欢迎光临\n从这里开始');assert((await z.deliver()).same);pass('freeText')
 }
 stage='Home';{
  const x=model();x.c.home=true;x.i.chat.kind='home';x.other.home=false;
  const a=await start(x),p=await a.prep();assert(p.p.canSend&&p.p.target.home);await p.deliver();assert.equal(x.sent[0].id,'orca_session_id:'+x.c.id);pass('originalHome');
 }
 stage='validation of forms';
 for(const picks of [[0,1],[-1],[],['x'],[0,0],[2]]){
  const a=await start(),fields=structuredClone(data);fields.answers[0]={picks,text:''};await denied(a.prep(fields),['input']);assert(!a.x.sent.length);pass('input');
 }
 stage='ledger';{
  const book=new ReplyBook(base);
  for(const name of fs.readdirSync(book.root)){
   const p=book.root+'/'+name;assert(/^[\w-]{43}$/.test(name));assert.equal(fs.statSync(p).mode&0o777,0o600);assert(/^(?:accepted|queued|unknown|refused)$/.test(fs.readFileSync(p,'utf8')));
  }
  pass('privateLedger');
 }
 console.log('Isolated checks passed:',count,JSON.stringify(tally));
}
run().catch(e=>{console.error(stage,e.code||e.name,e.message.slice(0,110),e.stack.split('\n').find(s=>s.includes('reply-edges.cjs')));process.exitCode=1})

