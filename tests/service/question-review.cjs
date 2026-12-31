'use strict';
const assert=require('node:assert/strict'),{model,start,finish}=require('./model.cjs');
const {sample,marker,prompt,labels,context}=require('./question-samples.cjs');
const {loadLib}=require('./fixture.cjs'),{Failure}=loadLib('base'),{eligibility}=loadLib('replies');
const cases=[],body={answers:[{picks:[0],text:'合成意见'}],note:''};
function make(type='business',custom){
 const x=model();sample(x.i,x.event,type,custom);
 x.other.title=x.c.title;
 return x;
}
function masked(data){
 assert(!/agent-session-attachments|\/Users\/|Application Support|\/private\/tmp|\.upload\.part|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/i.test(JSON.stringify(data)));
}
async function blocked(x,reason,native=false){
 const a=await start(x),z=await a.prep(body);masked([a.v,z.p]);
 assert(!z.p.canSend&&!z.p.confirmation&&z.p.reason.match(reason),z.p.reason);
 assert.equal(z.p.native,native);
 await assert.rejects(z.deliver());assert.equal(x.sent.length,0);
}
async function run(){
 for(const type of ['business','plain','accept','multi']){
  const x=make(type,type==='multi'?q=>q.context+='\n'+marker('材料 2.pdf'):null),original=structuredClone(x.event);
  const a=await start(x),z=await a.prep(body);
  assert(!a.v.replyReason&&z.p.canSend&&z.p.confirmation,z.p.reason);
  masked([a.v,z.p]);assert.equal(a.v.q.text,z.p.original);
  assert.equal(z.p.version,5);assert.equal(z.p.type,type==='accept'?'acceptance':'approval');
  assert(z.p.original.startsWith(context));assert.equal(a.v.files.length,0);assert(!a.v.q.refs.length);
  if(type!=='plain')assert(z.p.original.includes('核对与交付.md')&&z.p.original.includes('请在 Orca 核对原件'));
  if(type==='multi')assert(z.p.original.includes('材料 2.pdf'));
  if(type!=='accept'){
   assert.equal(a.v.q.questions[0].title,prompt);assert.deepEqual(a.v.q.questions[0].options.map(o=>o.label),labels);
   assert(z.p.original.endsWith(prompt+'\n   - '+labels[0]+' (recommended)\n   - '+labels[1]));
  }
  assert.deepEqual(x.event,original);assert(!x.sent.length);
  assert(!z.p.text.includes('核对与交付')&&z.p.text.includes('原题 e9136，版本 5'));
  await assert.rejects(z.deliver({reviewed:false}));
  const d=await z.deliver();assert(d.same&&d.pending&&!d.verified&&!d.done);
  assert.equal(x.sent[0].id,'orca_session_id:'+x.c.id);
  await assert.rejects(z.deliver());assert.equal(x.sent.length,1);
  finish(x);x.events.push({id:'e9',at:Date.now(),kind:'commented',actor:{kind:'owner'},data:{answers:'e9136',text:z.p.text}});
  assert((await z.read()).verified);
  masked(await a.act('item',a.ctx));
  x.events.push(structuredClone(x.event));assert(!(await z.read()).verified);x.events.pop();
  x.event.data.ask.questions[0].recommended=1;assert(!(await z.read()).verified);
  x.event.data.ask.questions[0].recommended=0;
  x.event.data.text=z.p.original+' ';assert(!(await z.read()).verified);
  if(type!=='plain'){x.event.data.text=z.p.original;assert(!(await z.read()).verified)}
  cases.push(type+' 完整原题 · 本人确认 · 一次送达 · 原文回读');
 }
 await blocked(make('native'),/原生请求/,true);cases.push('拦截 native');
 // 只含本机路径的，遮住后可以答复。
 const open=async(x,name)=>{const a=await start(x),z=await a.prep(body);masked([a.v,z.p]);assert.equal(a.v.replyReason,'');assert(z.p.canSend,z.p.reason);assert(a.v.q.masked);cases.push('遮住后可答 '+name)};
 for(const kind of ['prompt','option'])await open(make(kind),kind);
 for(const [name,edit] of Object.entries({
  说明正文路径:q=>q.context='保留 /Users/demo/工作目录\n\n'+marker(),
  选项详情路径:q=>q.questions[0].options[1].detail='/Users/demo/交付报告.md',
  内联标记:(q,m)=>q.context=context+' '+m,
  非末段:(q,m)=>q.context=m+'\n\n'+context,
  指向错误目录:(q,m)=>q.context=m.replace('/orca/','/other/'),
  禁止跨目录:(q,m)=>q.context=m.replace('/orca/','/orca/../orca/'),
  非法上传编号:q=>q.context=marker('附加说明.md','foreign'),
  敏感名称:q=>q.context=marker('本机密码.md'),
  重名歧义:q=>q.context+='\n'+marker(),
  错误引号:(q,m)=>q.context=m.slice(0,-1),
  隐藏字符:q=>q.context='请\u200b核对\n\n'+marker(),
  前文脱敏:q=>q.context='token=dummy-value\n\n'+marker()
 })){
  if(['敏感名称','隐藏字符','前文脱敏'].includes(name)){await blocked(make('business',edit),/敏感内容/);cases.push(name)}
  else await open(make('business',edit),name);
 }
 for(const [name,[edit,reason,native]] of Object.entries({
  同题同名不同会话:[x=>x.event.actor.chatId=x.other.id,/不一致/],
  不同作者:[x=>x.event.actor.botId=x.bots[1].id,/不一致/],
  缺作者:[x=>delete x.event.actor,/不一致/],
  缺原题作者:[x=>delete x.i.question.asked,/提问人/],
  缺事件时间:[x=>delete x.event.at,/不一致/],
  缺原题编号:[x=>delete x.i.question.eventId,/提问编号/],
  无效版本:[x=>x.i.version=0,/事项版本/],
  缺原始问题:[x=>delete x.event.data.ask,/提问结构/],
  缺原题文字:[x=>delete x.i.question.text,/不一致/],
  缺记录文字:[x=>delete x.event.data.text,/不一致/],
  推荐项不匹配:[x=>x.event.data.ask.questions[0].recommended=1,/推荐项/],
  事件正文重写:[x=>x.i.question.text=x.event.data.text='错误记录',/不一致/],
  事件重复:[x=>x.events.push(structuredClone(x.event)),/不一致/],
  缺事件:[x=>x.events.length=0,/没读全/],
  过期:[x=>x.i.expiresAt=Date.now()-1,/过期/],
  部分已答:[x=>x.i.question.partiallyAnswered=true,/部分/],
  其他入口:[x=>x.event.data.fromWorker=true,/指定/],
  已有答复:[x=>x.events.push({id:'e8',kind:'commented',actor:{kind:'owner'},at:Date.now(),data:{answers:'e9136'}}),/已有答复/],
  原生请求标志:[x=>x.event.data.chatQuestion=true,/原生请求/,true],
  原生工具字段:[x=>x.event.data.toolCallId='synthetic',/原生请求/,true],
  待决权限:[x=>x.pending=['p'],/原生请求/,true],
  未打开且查无此题:[x=>x.noPlace=true,/没有打开/],
  会话目标变化:[x=>x.replaced=x.other.id,/换到别处/]
 })){
  const x=make();edit(x);await blocked(x,reason,native);cases.push(name);
 }
 for(const [name,edit] of Object.entries({
  同名附件换标识:x=>sample(x.i,x.event),
  版本更新:x=>x.i.version++,
  仅原事件变:x=>x.event.data.ask.context=context+'\n\n'+marker(),
  会话清空:x=>x.epoch='changed',
  会话换位:x=>x.pane=x.other.id,
  撤回授权:(x,a)=>a.s.allow.clear(),
  本人变更:(x,a)=>a.s.identity.generation++,
  新原生权限:x=>x.pending=['p']
 })){
  const x=make(),a=await start(x),z=await a.prep(body);assert(z.p.canSend);
  edit(x,a);await assert.rejects(z.deliver());assert.equal(x.sent.length,0);cases.push('提交前重查 '+name);
 }
 {
  const x=make(),a=await start(x),orig=x.bridge.channel;
  x.bridge.channel=async()=>{throw new Failure(503,'offline','offline')};
  const z=await a.prep(body);
  assert(z.p.retryable&&!z.p.canSend&&!z.p.native&&!z.p.confirmation);await assert.rejects(z.deliver());
  x.bridge.channel=async()=>{throw new Failure(403,'denied','denied')};
  await assert.rejects(a.prep(body),e=>e.code==='denied');
  x.bridge.channel=orig;x.failDetail=true;
  await assert.rejects(a.prep(body),e=>e.code==='recheck');
  x.failDetail=false;
  const old=x.bridge.items;x.bridge.items=async()=>{throw new Failure(503,'limit','partial')};
  await assert.rejects(a.prep(body),e=>e.code==='recheck');
  x.bridge.items=old;
  assert((await a.prep(body)).p.canSend);assert.equal(x.sent.length,0);cases.push('会话与原题读取失败只读重核，权限错误原样拒绝');
  for(const change of [{nextCursor:'more'},{earlierCursor:'previous'},{openAsk:{eventId:'e1111'}}]){
   const reason=eligibility(x.b,x.c,{item:x.i,events:x.events,...change},a.v.q);
   assert.match(reason,change.openAsk?/已变化/:/没读全/);
  }
  cases.push('历史缺页及当前问题变化');
 }
 {
  const x=make(),a=await start(x),z=await a.prep(body),original=x.bridge.channel;
  x.bridge.channel=async()=>{throw new Failure(503,'offline','synthetic')};
  await assert.rejects(z.deliver(),e=>e.code==='recheck'&&e.message.includes('暂时'));
  assert(!x.sent.length);x.bridge.channel=original;
  const y=await a.prep(body);
  x.events.push({id:'e99',at:Date.now(),kind:'commented',actor:{kind:'owner'},data:{answers:'e9136'}});
  await assert.rejects(y.deliver(),e=>e.code==='stale'&&e.message.includes('已有答复'));
  x.i.version++;
  await assert.rejects(a.act('item',{...a.ctx,stamp:a.v.stamp}),e=>e.code==='stale');
  assert(!x.sent.length);cases.push('最后核对临时读错、抢先答复与重核旧版本均拦截且不误报原生权限');
 }
 console.log(JSON.stringify({checks:cases.length,cases},null,2));
}
run().catch(e=>{console.error(e);process.exitCode=1});
