'use strict';
// 提问会话没在窗口里打开时也能答复。真正清空、更换、换题、撤权仍拦住。内容均为合成。
const assert=require('node:assert/strict'),{model,start,data}=require('./model.cjs');
const old=process.argv.includes('--old'),cases=[],ok=t=>cases.push(t);
const CLI='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js';
// 历史按 Orca 的真实结构返回：bot-item-note 记着事项号和提问编号，/clear 留下 contextClear。
function dormant({note=true,clear=0,noise=0,pages=1,open=false,other}={}){
 const x=model(),at=x.event.at;x.noPlace=!open;x.history=0;
 const N=(uid=x.i.uid,id=x.i.question.eventId,by='bot')=>({itemId:'n-'+id,observedAt:at+5,body:{kind:'bot-item-note',noteId:'w'+id,by,entries:[{uid,number:8,status:'needs_you',event:'commented',question:{id}}]}});
 const M=(n,t)=>({itemId:'m'+n,observedAt:t,body:{kind:'message',role:'user',text:'普通消息'}});
 x.rows=()=>[M('a',at-1000),...(note===true?[N()]:Array.isArray(note)?note.map(a=>N(...a)):[]),...Array.from({length:noise},(_,n)=>M(n,at+1000+n)),...(clear?[{itemId:'c1',observedAt:at+clear,body:{kind:'status',text:'context',contextClear:{operationId:'op',afterFence:3,clearedAt:at+clear}}}]:[])];
 const S=require.cache[CLI].exports.RuntimeClient,call=S.prototype.call;
 S.prototype.call=async function(m,a,o){
  if(m!=='agentSession.history'||a.sessionId!==x.c.id&&a.sessionId!==other)return call.call(this,m,a,o);
  const r=await call.call(this,m,{...a,limit:1},o),all=x.rows();x.history++;
  const end=a.cursor?Number(a.cursor):all.length,from=Math.max(0,end-a.limit);
  Object.assign(r.result.page,{items:all.slice(from,end),hasOlder:from>0,window:{nextCursor:from>0?String(from):undefined}});
  if(x.epochShift&&a.cursor)r.result.page.epoch='moved';return r;
 };
 return x;
}
async function run(){
 if(old){const x=dormant(),{prep}=await start(x),z=await prep();assert(!z.p.canSend);assert.match(z.p.reason,/无法核实原会话位置/);await assert.rejects(z.deliver());assert.equal(x.sent.length,0);console.log(JSON.stringify({checks:1,复现:z.p.reason}));return}
 {const x=dormant(),{prep}=await start(x),z=await prep();assert(z.p.canSend,z.p.reason);const d=await z.deliver();assert.equal(d.delivery,'accepted');assert.equal(x.sent.length,1);assert.equal(x.sent[0].id,'orca_session_id:'+x.c.id);await assert.rejects(z.deliver());await assert.rejects((await prep()).deliver());assert.equal(x.sent.length,1);ok('会话没打开：可答复，送到提问会话，只发一次')}
 {const x=dormant({noise:650}),{prep}=await start(x),z=await prep();assert(z.p.canSend,z.p.reason);assert(x.history>=4);await z.deliver();assert.equal(x.sent.length,1);ok('提问后又聊了很多：往前翻到原题再放行')}
 {const x=dormant({noise:5000}),{prep}=await start(x),z=await prep();assert(!z.p.canSend);assert.match(z.p.reason,/请先在 Orca 打开这个对话/);assert(x.history<=15);x.noPlace=false;const y=await prep();assert(y.p.canSend);await y.deliver();assert.equal(x.sent.length,1);ok('翻不到时提示先打开；打开后同一草稿可发')}
 const stop=async(name,opt,why)=>{const x=dormant(opt),{prep}=await start(x),z=await prep();assert(!z.p.canSend&&!z.p.confirmation,name);assert.match(z.p.reason,why);await assert.rejects(z.deliver());assert.equal(x.sent.length,0);ok('拦住：'+name)};
 await stop('没打开且提问后清空过',{clear:5000},/清空过.*请在 Orca「需要你」里答复/);
 await stop('打开着但提问后清空过',{clear:5000,open:true},/清空过/);
 await stop('没打开且历史里没有这道题',{note:false},/没有打开/);
 await stop('记录属于旧题',{note:[[undefined,'e0']]},/没有打开/);
 await stop('记录属于别的事项',{note:[['it_other']]},/没有打开/);
 await stop('记录不是助手写的',{note:[[undefined,undefined,'owner']]},/没有打开/);
 {const x=dormant();x.rows=(f=>()=>[{itemId:'t',observedAt:x.event.at+1,body:{kind:'message',role:'assistant',text:JSON.stringify(f()[1].body)}}])(x.rows);const {prep}=await start(x);assert(!(await prep()).p.canSend);ok('拦住：正文里伪造的记录不算')}
 {const x=dormant({clear:-3000}),{prep}=await start(x);assert((await prep()).p.canSend);ok('提问之前清空的不影响')}
 {const x=dormant({open:true});x.replaced=x.other.id;const {prep}=await start(x),z=await prep();assert(!z.p.canSend);assert.match(z.p.reason,/换到别处/);ok('拦住：打开的位置属于另一个对话')}
 for(const [name,edit]of Object.entries({
  清空:x=>{const f=x.rows;x.rows=()=>[...f(),{itemId:'c2',observedAt:Date.now(),body:{kind:'status',text:'',contextClear:{operationId:'o',afterFence:3,clearedAt:Date.now()}}}]},
  历史换代:x=>x.epoch='second',代次变化:x=>x.fence=9,题目更新:x=>x.i.version++,助手换题:x=>{x.i.question.eventId='e9'},会话关闭:x=>x.c.closed=true,撤权:(x,a)=>a.s.allow.clear(),原生请求:x=>x.pending=['p']})){
  const x=dormant(),a=await start(x),z=await a.prep();assert(z.p.canSend);edit(x,a);await assert.rejects(z.deliver());assert.equal(x.sent.length,0);ok('确认后发送前'+name+'：不发送')}
 {const x=dormant({noise:300});const {prep}=await start(x);x.epochShift=true;const z=await prep();assert(!z.p.canSend);assert.equal(x.sent.length,0);ok('翻历史途中换代：不放行')}
 console.log(JSON.stringify({checks:cases.length,cases},null,1));
}
run().catch(e=>{console.error(e);process.exitCode=1});
