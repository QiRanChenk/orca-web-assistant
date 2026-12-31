'use strict';
// Real Session/ReplyBook with two isolated storage roots and a shared book.
// Native calls are strictly local fixtures. No desktop transport is loaded.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const home=require('node:os').homedir(),root=path.resolve(process.argv[2]),{randomUUID:id}=require('node:crypto');
assert.match(home,/^\/private\/tmp\/och143-[a-z0-9_]{8}$/);
const load=n=>require(root+'/lib/'+n+'.cjs');
const {Session}=load('core'),{Files}=load('files'),{ReplyBook}=load('replies'),{digest,check,Failure}=load('base');
const tests=[],ok=(name,c)=>{assert(c,name);tests.push(name)};
async function deny(label,fn,...codes){await assert.rejects(fn,e=>codes.includes(e?.code));tests.push(label)}
const launch={agent:'claude',model:'claude-opus-5-6',effort:'medium'};
const rows=[{id:launch.model,efforts:[{value:'medium'},{value:'high'}]},{id:'other',efforts:[{value:'medium'}]}];
const owner={id:id(),name:'协调助手',agent:'codex'},other={id:id(),name:'未授权'};
const office={id:id(),home:true},blocked={id:id(),closed:true},unsafe={id:id(),unsafe:true};
const left=home+'/L',right=home+'/R',shared=home+'/shared';
for(const p of [left,right,shared])fs.mkdirSync(p,{mode:0o700});
let tab,opts=[],calls=[],sent=[],mutations=[],during={},busy=false;
function prepare(options={}){
 tab={id:id(),at:Date.now()-86400000,home:false,...options};
 opts={...launch};during={};busy=false;
}
const bridge={
 bots:async()=>[owner,other],items:async()=>[],
 chats:async b=>b.id===owner.id?[office,blocked,unsafe,...(during.hidden?[]:[{...tab}])]:[],
 newOptions:async(b,agent)=>({agent,providers:[{id:agent}],models:rows}),
 create:async(b,req,agent)=>{
  assert.equal(b.id,owner.id);assert.equal(agent,launch.agent);assert(!calls.includes(req));calls.push(req);
  if(during.create)return during.create();
  return {sessionId:tab.id};
 },
 verifyNew:async(b,c,p)=>{
  assert.equal(b.id,owner.id);assert.equal(c.id,tab.id);
  check(!tab.started,409,'occupied');
  check(p.agent===opts.agent,409,'provider');
  if(during.verify)await during.verify();
  return {...opts,models:rows,neverStarted:true};
 },
 fileTarget:async c=>({id:c.id,epoch:during.epoch||'e',fence:during.fence||1,empty:!tab.used&&!busy}),
 deliveryTarget:async c=>({...await bridge.fileTarget(c),working:false}),
 tune:async(c,k,v)=>{mutations.push([c.id,k,v]);opts[k]=v},
 send:async(c,text,r,replay,t)=>{
  if(replay){assert(sent.some(x=>x.r===r));return 'accepted'}
  assert(!sent.find(x=>x.r===r));assert.equal(t.id,c.id);
  if(during.reject)throw new Failure(409,'rejected','合成拒绝');
  sent.push({c:c.id,r});if(during.beforeAck)await during.beforeAck();
  if(during.lost)throw Error('lost');
  tab.used=tab.started=true;tab.state='settled';return 'accepted';
 }
};
async function device(reverse=false){
 const [a,b]=reverse?[right,left]:[left,right];
 const ledger=new ReplyBook(a,shared,b);
 const s=new Session({files:new Files({base:a,home}),bridge,ledger,until:Date.now()+600000});
 const v=await s.act({action:'grantBots',save:true,keys:[s.botKey(owner)]});
 const ctx={bot:v.bots[0].key,epoch:v.epoch};
 const act=(action,body,live)=>s.act({...ctx,action,human:true,...body},live);
 const open=(op=id(),patch={},live)=>act('new',{id:op,launch,...patch},live);
 const inspect=op=>act('new',{id:op,inspect:true});
 const push=(op,chat,nonce=id(),patch={})=>act('send',{id:nonce,text:'合成',files:[],chat,...(op?{intent:op}:{turnKey:s.turnKey(owner,tab,{id:tab.id,epoch:'e',fence:1,working:false})}),...patch});
 return {s,act,open,inspect,push,ledger,key:()=>s.chatKey(owner,tab)};
}
(async()=>{
 prepare();
 const a=await device(),b=await device(true),c=await device();
 const original=id(),otherId=id();
 const [x,y]=await Promise.all([a.open(original),b.open(otherId)]);
 ok('不同入口同时新建，都沿用原生返回的同一空会话，各自授权键不同',x.reused&&y.reused&&x.key!==y.key&&calls.length===2);
 ok('复用时没有调参',mutations.length===0);
 let release,started;
 const block=new Promise(resolve=>release=resolve),ready=new Promise(resolve=>started=resolve);
 during.beforeAck=()=>{started();return block};
 const nonce=id(),one=b.push(otherId,y.key,nonce);
 await ready;
 await deny('另一入口首条已经在途，未写入历史前也不能抢发',()=>a.push(original,x.key),'occupied','duplicate');
 ok('在途只调用原生一次',sent.length===1);
 release();await one;
 await deny('另一设备已发言后不能把原草稿接在后面',()=>a.push(original,x.key),'occupied');
 ok('原收件请求重复提交只读回执',(await b.push(otherId,y.key,nonce)).status==='accepted'&&sent.length===1);
 await deny('同一建聊编号不能换发送编号再发',()=>b.push(otherId,y.key),'submitted');
 await deny('已成功意图不能再次新建',()=>b.open(otherId),'submitted');
 ok('已成功意图可只读查看目标和回执',(await b.inspect(otherId)).receipt==='accepted'&&sent.length===1);
 await deny('其他入口同号受共享防重保护',()=>a.open(otherId),'creationUnknown');
 ok('跨登录查询不透出目标及模型',JSON.stringify(await a.inspect(otherId))==='{"phase":"unknown"}');
 prepare();
 const op=id(),r=await a.open(op);
 const regular=await c.push(null,c.key());assert.equal(regular.status,'accepted');
 await deny('另一设备从普通对话先发，待发首条不能续发',()=>a.push(op,r.key),'occupied');
 prepare();
 const collision=id(),pair=await Promise.allSettled([a.open(collision),c.open(collision)]);
 ok('同一入口两端同一意图只受理一次',pair.filter(x=>x.status==='fulfilled').length===1);
 prepare();
 const first=id(),q=await a.open(first),before=sent.length;
 during.verify=()=>{tab.used=true};
 await deny('最后模型核对期间已有原生首条，发送前再次验空拦截',()=>a.push(first,q.key),'occupied');
 ok('抢发情形无隐式投递',sent.length===before);
 prepare();
 const ticket=id(),dest=await a.open(ticket);
 await deny('首条投到其他会话被拒绝',()=>a.push(ticket,a.s.chatKey(owner,office)),'submitted');
 await deny('不得换掉模型或原始意图',()=>a.open(ticket,{launch:{...launch,model:'other'}}),'duplicate');
 await deny('新建绑定实际助手',()=>a.open(id(),{bot:a.s.botKey(other)}),'denied');
 await deny('核对记录也需要当前助手权限',()=>a.act('new',{id:ticket,inspect:true,bot:a.s.botKey(other)}),'denied');
 await deny('旧授权批次不能继续首条',()=>a.push(ticket,dest.key,id(),{epoch:0}),'access');
 for(const [k,v]of [['agent','codex'],['model','other'],['effort','high']]){
  opts[k]=v;
  await deny('复用时实际 '+k+' 不符拒绝',()=>a.open(),'provider');
  await deny('首发前实际 '+k+' 已改变拒绝',()=>a.push(ticket,dest.key),'provider');
  opts[k]=launch[k];
 }
 for(const [k,v]of [['epoch','other'],['fence',9]]){
  during[k]=v;await deny('目标 '+k+' 变化拒投',()=>a.push(ticket,dest.key),'upload');delete during[k];
 }
 ok('所有设置不符情形不改动复用会话',mutations.length===0);
 prepare({used:true});await deny('非空对话不能接作首条',()=>a.open(),'occupied');
 prepare({started:true});await deny('已开始但历史暂空也拒绝',()=>a.open(),'occupied');
 prepare();busy=true;await deny('处理中不允许复用',()=>a.open(),'occupied');
 for(const t of [office,unsafe,blocked]){
  prepare();during.create=async()=>({sessionId:t.id});
  await deny((t.home?'主':t.closed?'关闭':'超出范围')+'会话拒发',()=>a.open(),'occupied');
 }
 prepare();
 let connected=true;const retry=id(),count=calls.length;
 during.create=async()=>{connected=false;return {sessionId:tab.id}};
 await deny('收到原生编号时 HTTP 已断线',()=>a.open(retry,{},()=>connected),'halt');
 ok('断线先记录原生编号，重新核对原目标',(await a.inspect(retry)).key===a.key());
 connected=true;const valid=await a.open(retry);
 ok('手动继续不再新建',valid.key===a.key()&&calls.length===count+1);
 during.lost=true;const lostNonce=id(),prior=sent.length;
 ok('首条收件不明保留未知',(await a.push(retry,valid.key,lostNonce)).status==='unknown');
 await deny('未知后不能另换发送编号',()=>a.push(retry,valid.key),'submitted');
 await deny('首条未知且历史仍为空，其他入口也不能再发',()=>b.open(),'occupied');
 ok('原编号只读回放核对',(await a.act('replay',{chat:valid.key,id:lostNonce})).status==='accepted'&&sent.length===prior+1);
 prepare();
 const refusal=id(),readyToSend=await a.open(refusal);during.reject=true;
 await deny('明确拒收',()=>a.push(refusal,readyToSend.key),'rejected');
 during.reject=false;
 ok('明确拒收后的手动操作另留记录，仅成功一次',(await a.push(refusal,readyToSend.key)).status==='accepted');
 prepare();
 const legacy=id(),ledgerKey=digest('new/'+legacy),prev=calls.length;
 a.ledger.reserve(ledgerKey)('unknown');
 await deny('旧版磁盘仅有未知占位不得重建',()=>a.open(legacy),'creationUnknown');
 a.s.alloc(legacy,{type:'new',b:owner.id,sig:digest(JSON.stringify([launch.agent,launch.model,launch.effort])),choice:launch});
 await deny('旧内存尝试没有原生编号不得推断未创建',()=>a.open(legacy),'creationUnknown');
 ok('旧记录只读核对，无新建无清除',(await a.inspect(legacy)).phase==='unknown'&&a.ledger.lookup(ledgerKey)==='unknown'&&calls.length===prev);
 const recovered=id(),room=await a.open(recovered);
 ok('明确另作新建后仍由原生选择同一空会话',(await a.push(recovered,room.key)).status==='accepted'&&a.ledger.lookup(ledgerKey)==='unknown');
 prepare();
 const unconfirmed=id(),num=calls.length;
 during.create=async()=>{throw Error('native timeout')};
 await deny('创建超时不可推断未执行',()=>a.open(unconfirmed),'creationUnknown');
 await deny('超时后相同编号不能再建',()=>a.open(unconfirmed),'creationUnknown');
 ok('超时重复查询只有一笔原生创建',(await a.inspect(unconfirmed)).phase==='unknown'&&calls.length===num+1);
 prepare();
 const revoked=id(),grant=await a.open(revoked);
 during.verify=()=>a.s.onSelection([]);
 await deny('核对期间另一设备撤权，首条拒发',()=>a.push(revoked,grant.key),'access');
 console.log(JSON.stringify({通过:tests.length,检查:tests},null,1));
})().catch(e=>{console.error(tests.length,tests.at(-1),e);process.exitCode=1});
