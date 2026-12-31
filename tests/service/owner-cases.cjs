'use strict';
// 隔离样本，所有写操作均落在 model.cjs 的内存接收端。
const {model,start,finish}=require('./model.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {loadLib,home}=require('./fixture.cjs');
const {token}=loadLib('base'),{ReplyBook}=loadLib('replies');
const api='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/';
const {botItemAskText,BotItemAskSchema}=require(api+'bot-item-ask.js');
const {botItemQuestionView}=require(api+'bot-item-question-view.js');
const forms={
 screenshot:['登录与权限体验验收','已上线。请刷新[测试聊天](https://chat.example.invalid:5002/)，点「前往统一登录」。新设备使用 Authenticator，已信任设备可能免输。已复测匿名拒绝和登录跳转，仍需你本人验收。','统一登录后，能直接进入聊天、查看图片，并在重新登录后保留助手选择吗？',['都正常，通过','登录后仍进不去','能进入，看图或助手选择有问题']],
 approval:['样本画册寄送申请','收件对象为示例展馆，数量 20 本，运费上限 60 元。','是否批准寄出这批画册？',['批准','拒绝']],
 text:['画册印刷申请','仅限展览样本，预算 300 元以内。','是否批准印刷样册？',[]],
 plain:['样册印刷申请','','是否批准印刷样册？',null],
 native:['原生授权样例','仅测试原生提示。','是否允许执行命令？',['允许一次','拒绝一次']],
 preference:['关于登录、信任和权限的说明','请核对上架前的登录授权和绑定提示。','你怎么看？',null]
};
function sample(which='approval',form=forms[which]){
 const x=model(),[title,context,prompt,labels]=form,{i,c,event}=x;
 i.title=title;i.description='测试项目，背景曾涉及授权、登录、审批、权限。';i.doneMeans='本人验收';
 c.title=i.chat.title='样本项目 · 反馈与决定';
 const ask=labels&&BotItemAskSchema.parse({context,questions:[{prompt,options:labels.map(label=>({label})),...(labels.length?{recommended:0}:{})}]});
 event.data=ask?{text:botItemAskText(ask),ask}:{text:prompt};
 i.question=botItemQuestionView(event.id,event.data,false,{actor:event.actor,at:event.at});
 x.bridge.messages[c.id]=[{kind:'message',role:'assistant',text:'请核对样本事项。'}];
 return x;
}
const response=(index=0,text='')=>({answers:[{picks:index===null?[]:[index],text}],note:''});
async function verify(){
 const passed=[],done=name=>passed.push(name);
 for(const [kind,index,type,outcome] of [['screenshot',0,'acceptance','reply'],['screenshot',1,'acceptance','reply'],['approval',0,'approval','approve'],['approval',1,'approval','reject']]){
  const x=sample(kind),a=await start(x),z=await a.prep(response(index));
  assert(!a.v.replyReason&&z.p.canSend);assert.equal(z.p.type,type);assert.equal(z.p.outcome,outcome);
  assert.equal(z.p.original,x.i.question.text);assert(z.p.risk&&z.p.target.title===x.i.title&&z.p.target.chat===x.c.title);
  assert.equal(x.sent.length,0);const reply=await z.deliver();
  assert.equal(x.sent.length,1);assert.equal(x.sent[0].text,z.p.text);assert(x.sent[0].text.endsWith(forms[kind][3][index]));
  assert.equal(x.sent[0].id,'orca_session_id:'+x.c.id);
  assert(reply.same&&!reply.verified&&reply.pending&&!reply.done);
  finish(x,'working');const read=await z.read();assert(read.stage==='进行中'&&!read.verified&&!read.pending);
  assert(!x.forbidden);done(kind+'-'+index);
 }
 for(const type of ['text','plain']){
  for(const choice of ['approve','reject']){
   const a=await start(sample(type)),p=await a.prep({...response(null),answers:type==='plain'?[]:response(null).answers,decisions:[choice]});
   assert(p.p.canSend&&p.p.outcome===choice);assert((await p.deliver()).same);done(type+'-'+choice);
  }
  const a=await start(sample(type));
  await assert.rejects(a.prep({answers:type==='plain'?[]:response(null,'好').answers,note:'好'}));
  assert.equal(a.x.sent.length,0);done(type+'-no-default');
 }
 for(const prompt of ['授权后重新登录是否正常？','权限提示是否符合预期？']){
  const a=await start(sample(null,['验收','已上线。需检查登录权限。',prompt,['正常','异常']]));
  const z=await a.prep(response());assert(z.p.type==='acceptance'&&z.p.canSend);done('acceptance-'+prompt);
 }
 const b=await start(sample('preference')),p=await b.prep({answers:[],note:'请把登录提示放到右侧。'});
 assert(p.p.canSend);done('context-not-authorization');
 for(const [name,change] of Object.entries({
  expiredQuestion:x=>x.i.question.expiresAt=Date.now()-1,
  pastEvent:x=>x.event.data.expiresAt=Date.now()-1,
  invalidDeadline:x=>x.i.expiresAt='unknown',
  linkedNative:x=>x.event.data.chatQuestion={sessionId:x.c.id,itemId:'native'},
  threadOrigin:x=>x.event.data.askedInConversation=x.other.id,
  hidden:x=>x.event.data.toolCallId='call',
  system:x=>x.i.question.permission=true,
  eventOnly:x=>x.event.data.text='其他原题',
  mismatch:x=>x.i.question.text=x.event.data.text='已更换背景',
  missingActor:x=>x.event.actor=undefined,
  pending:x=>x.pending=['rn'],
  alreadyAnswered:x=>x.events.push({id:'e8',kind:'commented',actor:{kind:'owner'},data:{text:'已有答复',answers:'e1'},at:Date.now()})
 })){
  const x=sample();change(x);
  const y=await start(x),z=await y.prep(response());
  assert(!z.p.canSend&&!z.p.confirmation);await assert.rejects(z.deliver());assert(!x.sent.length);done(name);
 }
 const native=await start(sample('native'));assert(native.v.native&&native.v.replyReason.includes('Mac'));
 assert(!(await native.prep(response())).p.canSend);done('native-request');
 for(const [name,attack] of Object.entries({
  unbound:(s,x)=>s.identity.provider.cfg.subjectTag=null,
  differentAccount:s=>s.identity.provider.cfg.subjectTag=token(),
  differentGeneration:s=>s.identity.generation++,
  differentWindow:s=>s.proof=token(),
  wrongBot:(s,x)=>x.b.id=token(),otherChat:(s,x)=>x.c.id=x.other.id,
  changedItem:(s,x)=>x.i.number++,changedVersion:(s,x)=>x.i.version++,
  changedQuestion:(s,x)=>x.i.question.eventId='e83',expire:s=>s.until=Date.now()-1,
  elapsed:(s,x,z)=>s.ops.get(z.args.id).until=Date.now()-1,
  reassigned:(s,x)=>x.i.assignee={kind:'bot',botId:'other'},
  changedApproval:(s,x)=>x.pending=['native'],
  withdraw:(s,x)=>s.allow.clear(),
  disconnected:(s,x,z)=>x.failDetail=true,
 })){
  const a=await start(sample()),z=await a.prep(response());
  attack(a.s,a.x,z);await assert.rejects(z.deliver());assert(!a.x.sent.length);done(name);
 }
 for(const [name,packet] of Object.entries({unchecked:{reviewed:false},tamper:{outcome:'reject'},spoof:{owner:true},background:{human:false},oldVersion:{intent:'send-to-original-chat'},message:{text:'不同'},challenge:{confirmation:token()}})){
  const a=await start(sample()),z=await a.prep(response());await assert.rejects(a.s.act({...z.wire,action:"deliverReply",human:true,...packet}),name);assert(!a.x.sent.length);done(name);
 }
 {
  const a=await start(sample()),z=await a.prep(response());
  await assert.rejects(a.s.act({...z.wire,action:'deliverReply',human:true},()=>false),{code:'offline'});
  assert(!a.x.sent.length);done('disconnect-before-commit');
 }
 for(const [mode,delivery] of [['drop','unknown'],['queue','queued'],['refuse','refused'],['wrongEpoch','unknown'],['wrongFence','unknown']]){
  const x=sample();x.mode=mode;
  const a=await start(x),z=await a.prep(response(1));
  const r=await z.deliver();assert(r.delivery===delivery&&!r.verified);
  await assert.rejects(z.deliver());const again=await start(x);assert.equal(again.v.delivery,delivery);assert(!(await again.prep(response())).p.canSend);
  assert.equal(x.sent.length,1);done('no-resend-'+mode);
 }
 {
  const x=sample(),a=await start(x),b=await start(x),shared=path.join(home,'shared');
  const one=path.join(home,'local'),two=path.join(home,'remote');
  a.s.ledger=new ReplyBook(one,shared,two);b.s.ledger=new ReplyBook(two,shared,one);
  const p=await a.prep(response()),q=await b.prep(response(1));
  const jobs=await Promise.allSettled([p.deliver(),q.deliver()]);
  assert.equal(jobs.filter(j=>j.status==='fulfilled').length,1);assert.equal(x.sent.length,1);
  const again=new ReplyBook(two,shared,one);assert.equal(again.lookupQuestion(a.s.ops.get(p.args.id).key),'accepted');
  const entries=fs.readdirSync(path.join(shared,'答复回执'));
  assert(entries.length===1&&/^[\w-]{43}$/.test(entries[0]));done('two-apps-one-question');
 }
 {
  const a=await start(sample()),z=await a.prep(response(0));await z.deliver();
  finish(a.x);a.x.events.push({id:'e3',at:Date.now(),actor:{kind:'owner'},kind:'commented',data:{text:z.p.text,answers:'e1'}});
  assert((await z.read()).verified);
  a.x.events.at(-1).data.text='批准';assert((await z.read()).verified);done('owner-choice-answers');
  a.x.events.at(-1).data.questionId='e1';
  a.x.events.at(-1).data.answers='e29';assert(!(await z.read()).verified);done('author-and-event-link');
 }
 console.log(JSON.stringify({checks:passed.length,passed,realWrites:0}));
}
if(require.main===module)verify().catch(e=>{console.error(e);process.exitCode=1});
module.exports={sample};
