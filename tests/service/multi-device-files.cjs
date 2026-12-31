'use strict';
// 合成签发方与会话，真实 http、identity、core。用法 HOME=/private/tmp/och143-x node multi-device.cjs <版本目录>
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const home=require('node:os').homedir(),root=path.resolve(process.argv[2]);assert(home.startsWith('/private/tmp/och143-'));
const lib=k=>require(path.join(root,'lib',k+'.cjs')),{serve}=lib('http'),{Identity,OIDC}=lib('identity'),{Files}=lib('files'),{token}=lib('base'),ext=lib('base').profile.external;
fs.mkdirSync(lib('base').PRIVATE,{recursive:true,mode:0o700});
const tag=token(),bots=[1,2].map(n=>({id:crypto.randomUUID(),name:'甲乙'[n-1],icon:'chief',paused:false})),chats=bots.map((b,n)=>({id:crypto.randomUUID(),title:'会话'+n,home:true,at:1}));
const bridge={status:async()=>{},bots:async()=>bots,chats:async b=>[chats[bots.indexOf(b)]],items:async()=>[],read:async c=>({orcaSessionId:c.id,epoch:'m',state:'done',items:[]}),wait:async()=>({})};
const provider=new OIDC({subjectTag:tag},async()=>{throw Error()}),dead=new Set();let n=0;
provider.begin=async()=>{const state='s'+(++n);return {flow:{state},url:'https://auth.example.org/x?state='+state}};
provider.complete=async(f)=>({until:Date.now()+3e6,active:async()=>{if(dead.has(f.state))throw Error();return Date.now()+3e6}});
const identity=new Identity({provider,policy:async()=>true}),storage=new Files(),s=serve({bridge,identity,files:storage}),done=[],ok=(k,v)=>{assert(v,k);done.push(k)};
let at,host;const peers=k=>ext?{'X-Orca-Peer':'192.0.2.'+k}:{};
class Device{
 constructor(k,jar={}){this.k=k;this.jar=jar;this.tab=token()}
 raw(method,url,body){return new Promise((yes,no)=>{const d=body?JSON.stringify(body):'',r=http.request({...at,method,path:url,headers:{Host:host,Cookie:Object.entries(this.jar).map(x=>x.join('=')).join('; '),...(body?{Origin:(ext?'https://':'http://')+host,'Content-Type':'application/json','Content-Length':Buffer.byteLength(d),'X-Orca-Tab':this.tab}:{}),...peers(this.k)}},q=>{let b='';q.on('data',x=>b+=x);q.on('end',()=>{for(const c of q.headers['set-cookie']||[]){const [k,v]=c.split(';')[0].split('=');v?this.jar[k]=v:delete this.jar[k]}yes({st:q.statusCode,loc:q.headers.location,j:b[0]==='{'?JSON.parse(b):null})})});r.on('error',no);r.end(d)})}
 api(action,p={}){return this.raw('POST','/api',{action,human:true,...p})}
 async begin(){const r=await this.api('start');assert.equal(r.st,200);this.state=new URL(r.j.url).searchParams.get('state')}
 async end(){const r=await this.raw('GET','/oidc/callback?state='+this.state+'&code=x');return this.api('finish')}
 async login(){await this.begin();const r=await this.end();assert.equal(r.st,200,JSON.stringify(r));return this}
 async live(){return (await this.api('snapshot')).st}
}
(async()=>{
 if(ext){await s.start(home+'/t.sock');at={socketPath:home+'/t.sock'};host='assistant.example.org:5002'}else{const p=await s.start();at={host:'127.0.0.1',port:p};host='127.0.0.1:'+p}
 const a=await new Device(1).login(),cat=(await a.api('catalog')).j,allowed=cat.bots.map(b=>b.key);
 const grant=keys=>a.api('grantBots',{save:true,keys});
 const ctx=s=>({bot:s.bots[0].key,chat:s.bots[0].chats[0].key,epoch:s.epoch});
 const own=ctx((await grant(allowed.slice(0,1))).j);
 const b=await new Device(2).login(),j=ctx((await b.api('snapshot')).j);
 const id=()=>crypto.randomUUID(),sha=x=>crypto.createHash('sha256').update(x).digest();
 const bytes=Buffer.from('abcd'),upload=id(),entry={upload,name:'中文 名.unknown',size:4,mime:'',type:'application/octet-stream'},block={upload,bytes:bytes.toString('base64'),sha256:sha(bytes).toString('hex'),offset:0};
 const refs=[{upload,number:1,seal:sha(sha(bytes)).toString('hex')}],messages=[];
 bridge.fileTarget=async c=>({id:c.id,epoch:'m',fence:1});
 bridge.send=async(c,text)=>{messages.push({itemId:id(),observedAt:Date.now(),body:{role:'user',kind:'message',typedBy:{own:true},text}});return 'accepted'};
 const route=c=>({id:c.id,epoch:'m',fence:1,working:false});
 bridge.deliveryTarget=async c=>route(c);
 bridge.read=async c=>({orcaSessionId:c.id,epoch:'m',state:'done',route:route(c),items:messages});
 const turnKey=(await b.api('chat',j)).j.turnKey,foreign=(await a.api('chat',own)).j.turnKey;
 ok('两设备不能互用轮次标记',turnKey&&foreign&&foreign!==turnKey&&(await b.api('send',{...j,turnKey:foreign,id:id(),text:'合成测试',files:[]})).j.err==='turn'&&!messages.length);
 ok('空和通用 MIME 均可上传',(await b.api('openUpload',{...j,...entry})).st===200);
 ok('另一登录不能接管上传',(await a.api('appendUpload',{...own,...block})).st===409);
 const other=await new Device(3).login();await other.api('logout');
 ok('另一端退出不影响续传',(await b.api('appendUpload',{...j,...block})).j.next===4);
 await grant(allowed);
 const mine=id(),sent={...j,turnKey,files:refs,text:'',id:mine};
 ok('其他设备新增助手不打断发送',(await b.api('send',sent)).st===200&&messages.length===1);
 const ownA=ctx((await a.api('snapshot')).j),who=(await b.api('chat',{...j,lookup:mine})).j.queried;
 ok('只有当前登录有对应的收件记录',who?.received&&who.id===mine&&who.status==='accepted');
 const otherResult=await a.api('chat',{...ownA,lookup:mine});
 ok('跨设备知道编号也不能冒用收件记录',otherResult.st===200&&otherResult.j.queried?.status==='missing'&&!otherResult.j.receipts.some(x=>x.id===mine));
 ok('已接收时不能用新编号重发同一回执',(await b.api('send',{...sent,id:id(),retryOf:mine})).j.err==='receipt'&&messages.length===1);
 const msg=(await b.api('chat',j)).j.entries[0],item={...j,file:msg.files[0].id,message:msg.key,offset:0};
 ok('授权内可读附件',(await b.api('chatFile',item)).st===200);
 const next=id();await b.api('openUpload',{...j,...entry,upload:next});
 const stale=storage.inbox.jobs.get(next).part;
 let resume,started;
 const barrier=new Promise(done=>started=done),waiting=new Promise(done=>resume=done);
 const orig=storage.serve.bind(storage);
 storage.serve=async(...args)=>{const r=await orig(...args);started();await waiting;return r};
 const pending=b.api('chatFile',item);
 await barrier;const res=await grant(allowed.slice(1));assert.equal(res.st,200);resume();
 const blocked=await pending;storage.serve=orig;
 ok('另一端撤权时已读未回的数据也被拦下',blocked.st===409&&blocked.j.err==='access');
 ok('撤权清理本端未提交的临时件',!fs.existsSync(stale)&&!storage.inbox.jobs.has(next));
 ok('撤权后下一块不能继续',(await b.api('appendUpload',{...j,...block,upload:next})).st===409);
 ok('撤权后原凭条不能发给助手',(await b.api('send',{...j,turnKey,files:refs,text:'',id:id()})).st===409&&messages.length===1);
 ok('撤权后原查询被拒绝且不能再次投递',(await b.api('chat',{...j,lookup:mine})).st===409&&(await b.api('send',{...sent,id:id(),retryOf:mine})).st===409&&messages.length===1);
 ok('撤权后原下载不可继续',(await b.api('chatFile',item)).st===409);
 ok('原登录只恢复获准助手',(await b.api('snapshot')).j.bots.length===1);
 const last=await new Device(5).login(),q=ctx((await last.api('snapshot')).j),u=id();
 await last.api('openUpload',{...q,...entry,upload:u});await last.api('appendUpload',{...q,...block,upload:u});
 dead.add(last.state);
 ok('撤销登录后不能查询原消息',(await last.api('chat',{...q,lookup:mine})).st===401);
 ok('发送前身份被撤销不交付',(await last.api('send',{...q,id:id(),files:[{...refs[0],upload:u}],text:''})).st===401&&messages.length===1);
 const tester=await new Device(6).login(),target=ctx((await tester.api('snapshot')).j),retryKey=(await tester.api('chat',target)).j.turnKey;
 const {Failure}=lib('base'),confirmed=bridge.send;
 const failed={...target,text:'明确拒收',files:[],turnKey:retryKey,id:id()};
 bridge.send=async()=>{throw new Failure(409,'rejected','合成拒收')};
 ok('原请求明确拒收',(await tester.api('send',failed)).j.err==='rejected');
 bridge.send=confirmed;
 const follow={...failed,retryOf:failed.id};
 ok('拒收记录不能换正文重发',(await tester.api('send',{...follow,text:'换正文',id:id()})).j.err==='receipt');
 const both=await Promise.all([tester.api('send',{...follow,id:id()}),tester.api('send',{...follow,id:id()})]);
 ok('两个并发重试共用一次重发资格',both.filter(r=>r.st===200).length===1&&both.filter(r=>r.j.err==='receipt').length===1&&messages.length===2);
 const uncertain={...target,text:'未确认',files:[],turnKey:retryKey,id:id()};
 bridge.send=async()=>{throw new Failure(409,'native','合成原生异常')};
 ok('已调用原生但无明确拒收时不开放重发',(await tester.api('send',uncertain)).j.status==='unknown'&&(await tester.api('send',{...uncertain,retryOf:uncertain.id,id:id()})).j.err==='receipt');
 bridge.lookupReceipt=async()=>{throw new Failure(409,'rejected','仅查询被拒绝')};
 ok('查询本身被拒不等于原消息未投递',(await tester.api('chat',{...target,lookup:uncertain.id})).j.queried.status==='unknown');
 s.shutdown();console.log(JSON.stringify({complete:true,版本:ext?'外网':'本机',通过:done.length,项目:done},null,1));
})().catch(e=>{console.error('已通过',done,'\n失败',e.message.slice(0,500));process.exit(1)});
