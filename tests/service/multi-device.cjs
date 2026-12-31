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
const identity=new Identity({provider,policy:async()=>true}),s=serve({bridge,identity,files:new Files()}),done=[],ok=(k,v)=>{assert(v,k);done.push(k)};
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
 const a=await new Device(1).login();let c=await a.api('catalog');await a.api('grantBots',{save:true,keys:[c.j.bots[0].key]});
 const b=await new Device(2).login(),d=await new Device(3).login();
 ok('三台设备同时在线',(await Promise.all([a,b,d].map(x=>x.live()))).every(x=>x===200));
 ok('各端标识互不相同',new Set((await Promise.all([a,b,d].map(x=>x.api('snapshot')))).map(r=>r.j.bots[0].key)).size===3);
 const e=new Device(4);await e.begin();const f=await new Device(5).login();ok('一端登录成功不打断另一端进行中的登录',(await e.end()).st===200&&await f.live()===200);
 const g=identity.generation;await b.api('logout');ok('退出只影响自己',await b.live()===401&&await a.live()===200&&await d.live()===200);
 ok('登录和退出不使其他端的答复身份失效',identity.generation===g&&g===0);
 dead.add(a.state);{ok('撤销一端令牌只结束该端',(await a.api('grantBots',{save:true,keys:[]})).st===401&&await a.live()===401&&await d.live()===200)}
 const old=d.jar,again=new Device(3,{...old});await again.login();ok('同一浏览器重新登录替换自己的旧会话',await d.live()===401&&await again.live()===200);
 const stolen=new Device(9,{...again.jar});ok('只拿到 Cookie、窗口不同仍被拒绝',await stolen.live()===401);
 // 助手选择在各端之间同步
 c=await e.api('catalog');const ek=n=>c.j.bots[n].key;const before=(await again.api('snapshot')).j;
 await e.api('grantBots',{save:true,keys:[ek(0),ek(1)]});const more=await again.api('snapshot');ok('另一端新增助手：本端直接看到且不中断',more.st===200&&more.j.bots.length===2&&more.j.epoch===before.epoch);
 const w={bot:more.j.bots[0].key,chat:more.j.bots[0].chats[0].key,epoch:more.j.epoch};ok('撤权前可读',(await again.api('chat',w)).st===200);
 await e.api('grantBots',{save:true,keys:[ek(1)]});ok('另一端取消助手：本端立即不能再读',(await again.api('chat',w)).st!==200);const left=await again.api('snapshot');ok('重新核对后只剩仍授权的助手',left.st===200&&left.j.bots.length===1);
 const many=[];for(let k=0;k<8;k++)many.push(await new Device(20+k).login());ok('最多 8 个，超出时最早的结束',(await Promise.all(many.map(x=>x.live()))).every(x=>x===200)&&await e.live()===401&&await again.live()===401);
 ok('退出后重放旧请求被拒绝',await (async()=>{const x=many[0],j={...x.jar},r=new Device(20,j);r.tab=x.tab;await x.api('logout');return await r.live()===401})());
 s.shutdown();console.log(JSON.stringify({complete:true,版本:ext?'外网':'本机',通过:done.length,项目:done},null,1));
})().catch(e=>{console.error('已通过',done,'\n失败',e.message.slice(0,500));process.exit(1)});
