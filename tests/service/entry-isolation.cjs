'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),http=require('node:http'),crypto=require('node:crypto');
const root=process.argv[2],lib=n=>require(path.join(root,'lib',n+'.cjs'));
const {profile:p,PRIVATE,token,digest}=lib('base'),{serve}=lib('http'),{Files}=lib('files'),{SelectionStore}=lib('selection'),{ReplyBook}=lib('replies'),{Session}=lib('core');
const ok=[],test=(k,v)=>{assert(v,k);ok.push(k)};
const b={id:crypto.randomUUID(),name:'样例助手'},binding=token();
const key=crypto.createHmac('sha256',Buffer.from(binding,'base64url')).update('Orca '+(p.external?'126':'local')+' / bot selection / v1').digest();
const mark=payload=>crypto.createHmac('sha256',key).update(JSON.stringify(payload)).digest('base64url');
const list=[mark(['bot',b.id,b.name])],saved=JSON.stringify({v:1,list,seal:mark(['chosen',1,list])});
const mkdir=dir=>fs.mkdirSync(dir,{recursive:true,mode:0o700});
const old=path.join(p.home,'Documents/OrcaWebAssistantLegacy/V4.1/.local');
mkdir(PRIVATE);mkdir(old);mkdir(p.peer);
const put=(sub,str)=>fs.writeFileSync(sub,str,{mode:0o600});
put(old+'/assistant-selection.json',saved);
const store=new SelectionStore(PRIVATE,binding);
test('历史选择只在本机兼容',store.load([b]).saved===!p.external);
if(p.external)put(PRIVATE+'/assistant-selection.json',saved);
test('原授权文件格式及密钥派生上下文可读',store.load([b]).bots[0]===b);
test('无关绑定读取不到助手',new SelectionStore(PRIVATE,token()).load([b]).bots.length===0);
const files=new Files();
test('外网不引入本机早期暂存路径',p.external?files.staging.length===1:files.staging.length===5);
const book=new ReplyBook(PRIVATE),q=digest('question'),prev=digest('prev');
mkdir(old+'/答复回执');put(old+'/答复回执/'+prev,'accepted');
test('本机历史回执只供本机使用',book.lookup(prev)===(p.external?null:'accepted'));
new ReplyBook(p.peer).reserve(q)('queued');
test('另一入口已有回执时阻止再次答复',book.lookupQuestion(q)==='queued');
assert.throws(()=>book.reserveQuestion(q));ok.push('跨端防重');
const k=digest('once');book.reserveQuestion(k)('accepted');
test('新回执进入原本机与共享防重位置',book.lookupQuestion(k)==='accepted'&&new ReplyBook(p.shared).lookup(k)==='accepted');
const svc=serve({bridge:{},identity:{clear(){},sweep(){}},files});
const place=p.external?{socketPath:p.home+'/only.sock'}:{host:'127.0.0.1',port:p.port};
const call=(method,url,body={},extra={})=>new Promise((resolve,reject)=>{
 const data=method==='POST'?JSON.stringify(body):'';
 const r=http.request({...place,method,path:url,agent:false,headers:{Host:p.host,Origin:p.origin,'X-Orca-Tab':token(),'Content-Type':'application/json','Content-Length':Buffer.byteLength(data),...extra}},res=>{
  let s='';res.on('data',buf=>s+=buf);res.on('end',()=>resolve({st:res.statusCode,j:s[0]==='{'?JSON.parse(s):null,h:res.headers}));
 });r.once('error',reject);r.end(data);
});
(async()=>{
 await assert.rejects(()=>svc.start(p.external?undefined:p.home+'/bad.sock'));ok.push('另一种监听参数不可使用');
 await svc.start(place.socketPath);
 try{
  const addr=svc.address();
  test('监听范围固定',p.external?addr===place.socketPath&&(fs.statSync(addr).mode&0o777)===0o600:addr.address==='127.0.0.1'&&addr.port===p.port);
  const h=await call('POST','/api',{action:'hello',mode:'local',role:'menu'});
  test('浏览器字段无法选模式',h.st===200&&h.j.entry===(p.external?'public':'loopback')&&h.j.version===p.version&&!h.j.active&&h.h['x-orca-version']===p.version);
  test('不提供 HTTP 停止接口',(await call('POST','/stop')).st===403&&svc.listening);
  test('外来转发头和控制头拒绝',(await call('GET','/',{},{'X-Local-Stop':'test'})).st===403&&(await call('GET','/',{},{Forwarded:'local'})).st===403);
  test('仅固定来源',(await call('POST','/api',{action:'hello'},{Origin:'https://example.invalid'})).st===403);
  for(const f of ['/lib/http.cjs','/release.json','/policy_check.py','/supervise.py','/start.cjs']){
   test('无内部文件路由 '+f,(await call('GET',f)).st===404);
  }
  for(const act of ['verify','grantBots','snapshot','openUpload','appendUpload','chatFile','prepare','deliverReply','newOptions','tuning','setTuning','command','send']){
   test('匿名不获授权 '+act,(await call('POST','/api',{action:act})).st===401);
  }
  const r=await call('GET','/');
  test('私有缓存和资源策略',r.h['cache-control'].includes('no-store')&&r.h['content-security-policy'].includes("frame-ancestors 'none'")&&!r.h['set-cookie']);
  const s=new Session({bridge:{},files,until:Date.now()+60000,ledger:book});
  let hits=0;
  s.refresh=async()=>{hits++;return Date.now()+60000};
  await s.confirm();await s.confirm();await s.confirm();
  test('本机与外网均不得复用成功的核验',hits===3);
  const {Failure}=lib('base');
  let unlock;
  s.refresh=()=>new Promise(resolve=>{unlock=resolve});
  const stale=s.confirm();
  s.refresh=async()=>{throw new Failure(503,'offline','synthetic')};
  await assert.rejects(s.confirm(),{code:'offline'});
  unlock(Date.now()+60000);await assert.rejects(stale,{code:'offline'});
  s.refresh=async()=>Date.now()+60000;await s.confirm();
  test('校验中断后旧成功不能放行，重新核验可以恢复',s.valid());
  s.refresh=()=>new Promise(resolve=>{unlock=resolve});
  const delayed=s.confirm();
  s.refresh=async()=>{throw Error('revoked')};
  await assert.rejects(s.confirm(),{code:'expired'});
  unlock(Date.now()+60000);await assert.rejects(delayed,{code:'expired'});
  test('并发撤权后迟到的成功不能恢复会话',!s.valid());
  console.log(JSON.stringify({checks:ok.length,results:ok}));
 }finally{svc.shutdown()}
})().catch(e=>{console.error(e);process.exit(1)});
