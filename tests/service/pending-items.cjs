'use strict';
// 状态序列、换会话重提和一次多题。全部为合成内容。
const assert=require('node:assert/strict'),{randomUUID}=require('crypto');
const {model,start,data}=require('./model.cjs'),{loadLib}=require('./fixture.cjs');
const {botItemAskText,BotItemAskSchema}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-ask.js');
const {botItemQuestionView}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-question-view.js');
const OLD=process.argv.includes('--old'),cases=[],ok=t=>cases.push(t);
const one={context:'两款都已按意见改好。',questions:[{prompt:'选哪一款？',options:[{label:'第一款'},{label:'第二款'},{label:'两款都要'},{label:'都不合适'}]}]};
const two={context:'样章已经排好。',questions:[{prompt:'封面用哪张？',options:[{label:'甲'},{label:'乙'},{label:'丙'}]},{prompt:'页脚要不要页码？',options:[{label:'要'},{label:'不要'}]}]};
// 事项留在 c，当前的题由同一助手的另一会话 other 提出。
function reask(x,ask,{id='e9075',chat=x.other.id,history=0,bot=x.b.id}={}){
 const t=Date.now()-90000,actor={kind:'bot',botId:bot,chatId:chat},parsed=BotItemAskSchema.parse(ask);
 for(let n=0;n<history;n++)x.events.push({id:'e'+(100+n),kind:n%2?'status':'commented',at:t-(history-n)*1000,actor:{...actor,chatId:x.c.id},data:n%2?{from:'working',to:'needs_you'}:{text:'较早的记录 '+n}});
 const e={id,kind:'commented',actor,at:t,data:{text:botItemAskText(parsed),ask:parsed}};
 x.events.push(e,{id:'e'+(Number(id.slice(1))+1),kind:'status',at:t+1,actor,data:{from:'needs_you',to:'needs_you'}});
 x.i.question=botItemQuestionView(id,e.data,false,{actor:{...actor},at:t});
 x.i.version+=2;x.i.lastEventId='e'+(Number(id.slice(1))+1);x.i.updatedAt=t+1;return e;
}
const answers=n=>({answers:Array.from({length:n},(_,i)=>({picks:[i],text:''})),note:''});
const row=(snap,n)=>snap.bots[0].items.find(i=>i.number===n);
async function main(){
 {// 6.2.7 复现：整条消失，也不在“其他”。
  const x=model();reask(x,one,{history:24});
  const list=await start(x).catch(e=>e);
  if(OLD){assert(list instanceof TypeError);console.log(JSON.stringify({checks:1,复现:'换会话重提的事项不在快照中'}));return}
  const {v,snap,prep}=list;
  assert.equal(row(snap,8).pending,true);assert.equal(v.kind,'单选');assert.equal(v.replyReason,'');assert.deepEqual(v.askedIn,{title:'设计主对话',home:true});ok('换会话重提：列入待处理，可直接答复');
  const z=await prep(answers(1));assert(z.p.canSend,z.p.reason);assert.equal(z.p.target.chat,'设计主对话');assert(z.p.text.includes('原题 e9075'));
  const d=await z.deliver();assert.equal(d.delivery,'accepted');
  assert.equal(x.sent.length,1);assert.equal(x.sent[0].id,'orca_session_id:'+x.other.id);ok('答复投给提出当前题的会话，与 Orca 原生投递一致');
  await assert.rejects(z.deliver());assert.equal(x.sent.length,1);ok('同题不能重复发送');
 }
 {const x=model();reask(x,two);const {v,prep,snap}=await start(x);assert.equal(row(snap,8).kind,'2 题');assert.equal(v.q.questions.length,2);
  const z=await prep(answers(2));assert(z.p.canSend);assert(/第 1 题　甲\n第 2 题　不要/.test(z.p.text));await z.deliver();assert.equal(x.sent[0].id,'orca_session_id:'+x.other.id);ok('一次两题逐题对应并送达');}
 {const x=model();reask(x,one);const {prep,act,ctx}=await start(x),z=await prep(answers(1));assert(z.p.canSend);
  reask(x,two,{id:'e4000'});await assert.rejects(z.deliver(),e=>e.code==='stale');assert.equal(x.sent.length,0);
  const now=await act('item',ctx);assert.equal(now.q.questions.length,2);ok('确认期间又重提：旧答复被拒，零发送，改看新题');}
 {const x=model();const e=reask(x,one);const {prep}=await start(x),z=await prep(answers(1));x.other.closed=true;await assert.rejects(z.deliver());assert.equal(x.sent.length,0);
  x.other.closed=false;x.pending=['p1'];await assert.rejects(z.deliver());assert.equal(x.sent.length,0);x.pending=[];x.replaced=randomUUID();await assert.rejects(z.deliver());assert.equal(x.sent.length,0);ok('提问会话关闭、有原生请求或被替换：均不发送');}
 {const x=model();x.c.closed=true;reask(x,one);const {v,prep}=await start(x);assert.equal(v.replyReason,'');const z=await prep(answers(1));await z.deliver();assert.equal(x.sent[0].id,'orca_session_id:'+x.other.id);ok('原会话已关闭但提问会话在用：可答复');}
 for(const [name,edit]of Object.entries({
  网页外会话:x=>reask(x,one,{chat:randomUUID()}),
  受限会话:x=>{reask(x,one);x.other.shared=true},
  其他助手提问:x=>reask(x,one,{bot:x.bots[0].id})})){
  const x=model();edit(x);const {v,snap,prep}=await start(x);assert.equal(row(snap,8).pending,true);assert.equal(v.q,null);assert.match(v.replyReason,/网页范围之外/);
  assert(!JSON.stringify(v).includes('两款都已按意见改好'));await assert.rejects(prep(answers(1)));assert.equal(x.sent.length,0);ok(name+'：仍列出，写明原因，不显示题目，不能答复');}
 {const x=model();x.i.question=null;const {v,snap}=await start(x);assert.equal(row(snap,8).pending,true);assert.equal(v.q,null);assert.equal(v.pending,true);ok('没有题目：仍列在待处理');}
 {const x=model();x.i.question.decisions=[{question:null}];const {v,snap}=await start(x);assert.equal(row(snap,8).pending,true);assert(v.replyReason);ok('题目结构无法解析：仍列出并写明原因');}
 {const x=model();reask(x,{...one,context:'文件在 /Users/demo/工作目录/样稿'});const {v,snap,prep}=await start(x);assert.equal(row(snap,8).pending,true);assert.equal(v.replyReason,'');assert(!JSON.stringify(v).includes('/Users/'));assert((await prep(answers(1))).p.canSend);ok('背景含本机路径：列出、遮住、可直接答复');}
 for(const [name,edit]of Object.entries({共享:i=>i.people=[{id:'p'}],他助手创建:i=>i.madeBy={kind:'bot',botId:randomUUID(),chatId:randomUUID()},会话不在范围:i=>i.chat={...i.chat,id:randomUUID()},无会话:i=>i.chat=null})){
  const x=model();edit(x.i);x.i.title='不应出现的标题';const {act}={act:null},s=await (async()=>{try{return (await start(x)).snap}catch(e){return x.last}})();
  const {Session}=loadLib('core'),{Files}=loadLib('files'),{ReplyBook}=loadLib('replies'),{home,base}=require('./fixture.cjs');
  const t=new Session({bridge:x.bridge,files:new Files({base,home}),until:Date.now()+60000,ledger:new ReplyBook(base)});t.allow.set(x.b.id,x.b.name);
  const snap=await t.snapshot(true),r=row(snap,8);assert(r.pending&&r.limited&&r.chat===''&&!JSON.stringify(snap).includes('不应出现'));
  await assert.rejects(t.act({action:'item',epoch:t.epoch,bot:t.botKey(x.b),chat:t.chatKey(x.b,x.c),item:r.key}));ok('受限事项（'+name+'）：计数一致，只给原因，正文不可取');}
 {// 计数与列表同源，较早的已结束只计数。
  const x=model(),b=x.b.id,done=x.bridge.itemsRaw[b].find(i=>i.status==='done');
  for(let n=0;n<130;n++)x.bridge.itemsRaw[b].push({...structuredClone(done),uid:'it_'+randomUUID(),number:1000+n});
  for(let n=0;n<4;n++)x.bridge.itemsRaw[b].push({...structuredClone(done),uid:'it_'+randomUUID(),number:2000+n,status:n%2?'planned':'waiting'});
  const list=x.bridge.items;const {snap}=await start(x),w=snap.bots[0];
  assert.equal(w.items.filter(i=>!i.pending&&!i.working&&!i.done).length,4);assert(Number.isInteger(w.closedMore));ok('等待中和已计划全部列出');}
 {// 超长历史：跳到当前提问，不漏题，也不误判未读全。
  const {LocalOrca}=loadLib('orca');const x=model();const e=reask(x,one,{id:'e9000'}),all=Array.from({length:4000},(_,n)=>({id:'e'+(n+10),kind:'commented',at:e.at-9e6+n,actor:{kind:'bot',botId:x.b.id,chatId:x.c.id},data:{text:'历史'}})).concat(x.events.filter(v=>Number(v.id.slice(1))>=9000));
  const CLI='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js',Stub=require.cache[CLI].exports.RuntimeClient,call=Stub.prototype.call;let reads=0;
  Stub.prototype.call=async function(m,a,o){if(m!=='bots.items.show')return call.call(this,m,a,o);reads++;const at=a.after?Number(a.after.slice(1)):0,rows=all.filter(v=>Number(v.id.slice(1))>at),page=rows.slice(0,50);return {ok:true,_meta:{runtimeId:x.run},result:structuredClone({item:x.i,events:page,...(rows.length>50?{nextCursor:page.at(-1).id}:{})})}};
  const {v}=await start(x);assert.equal(v.replyReason,'');assert.equal(v.earlier,true);assert(reads<=30);Stub.prototype.call=call;ok('历史 4000 条：当前题完整可答，读取次数有上限');}
 {// 题目附图按提问会话核验，换成网页外会话则不给。
  const fs=require('node:fs'),{dir}=require('./fixture.cjs'),x=model(),p=dir+'附图229.png',png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
  fs.writeFileSync(p,png,{mode:0o600});fs.utimesSync(p,new Date(Date.now()-3e5),new Date(Date.now()-3e5));
  const e=reask(x,one);e.at=Date.now()+500;const image={path:p,name:'附图229.png',bytes:png.length};e.data.images=[image];x.i.question=botItemQuestionView(e.id,e.data,false,{actor:{...e.actor},at:e.at});
  const {v,act,ctx}=await start(x),f=v.files.find(f=>f.onQuestion);assert(f&&f.image);assert(!JSON.stringify(v).includes(dir));
  const got=await act('file',{...ctx,stamp:v.stamp,file:f.id});assert(got.data);
  x.other.shared=true;await assert.rejects(act('file',{...ctx,stamp:v.stamp,file:f.id}));ok('换会话提问的附图可看，会话移出范围后立即拒绝');}
 {// 组员：只给任务名、状态、时长。
  const {task}=loadLib('work-screen'),now=Date.now(),s={key:(...a)=>JSON.stringify(a).length+'k'+a.at(-1),epoch:1},b={id:'b'},c={id:'c'};
  const l=(o)=>({kind:'dispatch',ref:'ctx_'+randomUUID(),latest:null,title:'整理版式',state:'working',agent:'claude',host:null,startedAt:now-600000,settledAt:null,report:{body:'机密报告'},...o});
  const links=[l(),l({idle:true,agent:'codex'}),l({state:'completed',settledAt:now-60000}),l({state:'completed',settledAt:now-7200000}),l({state:'failed',settledAt:now-60000}),l({host:'远端'}),l({title:'cat /Users/demo/口令.txt'})];
  const t=task(s,b,c,{status:'needs_you',title:'画册',number:1,links},now);
  assert.deepEqual(t.crew.map(w=>w.state),['work','rest','done','failed','work']);assert.deepEqual([t.crew[0].minutes,t.crew[0].agent,t.crew[1].agent,t.crew[4].title],[10,'Claude','Codex','']);
  assert(!JSON.stringify(t.crew).includes('机密')&&!JSON.stringify(t.crew).includes('/Users'));ok('组员只含任务名、状态、时长；远端和旧派工不显示，命令和路径不显示');}
 console.log(JSON.stringify({checks:cases.length,cases},null,1));
}
main().catch(e=>{console.error(e);process.exitCode=1});
