'use strict';
// No CLI or delivery network. model.cjs replaces the runtime in a temporary HOME.
const {start,model,data,expected}=require('./model.cjs');
const {home,dir}=require('./fixture.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const tests=[];
const ok=(label,condition)=>{assert.ok(condition,label);tests.push(label)};
async function run(){
 assert(home.startsWith('/private/tmp/och126-fixture-'));
 const root=await start(),{s,ctx,v,x}=root;
 const pre=(extra={})=>s.act({...ctx,...data,action:'prepare',human:true,id:randomUUID(),stamp:v.stamp,intent:'send-answer-v3',binding:v.answerBinding,...extra});
 ok('binding present, opaque',/^[\w-]{28}$/.test(v.answerBinding));
 for(const [key,bad] of Object.entries({human:false,binding:'',intent:'confirm-original-chat-v2',reviewed:true})){
  await assert.rejects(pre({[key]:bad}));ok('reject preflight '+key,!x.sent.length);
 }
 const copy=await pre({intent:'copy-draft-v3'});
 ok('copy cannot send',!!copy.text&&!copy.confirmation&&!copy.canSend&&!x.sent.length);
 const {p,wire}=await root.prep();
 ok('preflight only',p.canSend&&p.binding===v.answerBinding&&p.text===expected&&!!p.confirmation&&!x.sent.length);
 for(const [key,bad] of Object.entries({human:false,binding:'',intent:'confirm-original-chat-v2',reviewed:true,confirmation:'x',text:'改动后的补充',outcome:'approve',chat:randomUUID(),item:randomUUID(),bot:randomUUID(),epoch:ctx.epoch+1,stamp:'old'})){
  await assert.rejects(s.act({action:'deliverReply',human:true,...wire,[key]:bad}));
  ok('reject changed final '+key,!x.sent.length);
 }
 const revoked=await start();const op=await revoked.prep();
 revoked.s.identity.generation++;
 await assert.rejects(op.deliver());
 ok('owner changed',!revoked.x.sent.length);
 const ex=await start();const expired=await ex.prep();
 ex.s.ops.get(expired.args.id).until=Date.now()-1;
 await assert.rejects(expired.deliver(),e=>e.code==='preview');
 ok('expired before delivery',!ex.x.sent.length);
 for(const [label,change] of Object.entries({
  rename:t=>t.c.title='合成会话已变更',
  pane:t=>t.pane=randomUUID(),
  actor:t=>t.event.actor.chatId=t.other.id,
  event:t=>t.event.data.text+='增补',
  version:t=>t.i.version++,
  native:t=>t.pending=['native'],
 })){
  const test=await start(),req=await test.prep();
  change(test.x);await assert.rejects(req.deliver());
  ok('changed '+label,!test.x.sent.length&&!test.x.forbidden);
 }
 for(const stage of ['form','preflight']){
  const a=model(),name='合成说明-'+stage+'.md',path=dir+name;
  fs.writeFileSync(path,'合成初稿',{flag:'wx'});
  const proof={id:'e2',actor:{...a.event.actor},at:Date.now(),kind:'commented',data:{text:'请看校样说明',files:[{name,path,bytes:fs.statSync(path).size}]}};
  a.events.unshift(proof);
  const t=await start(a);
  ok('attachment present '+stage,t.v.files.some(f=>f.name===name));
  const req=stage==='preflight'?await t.prep():null;
  fs.appendFileSync(path,'补充');
  await assert.rejects(req?req.deliver():t.prep(),e=>e.code==='stale');
  ok('attachment changed after '+stage,!a.sent.length);
 }
 const final=await start(),old=await final.prep(),fresh=await final.prep();
 await assert.rejects(old.deliver(),e=>e.code==='preview');
 const got=await fresh.deliver();
 await assert.rejects(fresh.deliver());
 ok('one confirmed delivery per original',got.delivery==='accepted'&&final.x.sent.length===1&&final.x.sent[0].text===expected);
 await fresh.read();await fresh.read();
 ok('checks never resend or approve',final.x.sent.length===1&&!final.x.forbidden);
 console.log(JSON.stringify({checks:tests.length,tests}));
}
run().catch(e=>{console.error(tests.at(-1),e.code,e.message.slice(0,140),e.stack.split('\n').find(s=>s.includes('labReply.cjs')));process.exitCode=1});
