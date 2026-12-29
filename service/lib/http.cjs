'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {ROOT,check,expectInput,Failure,equal,token}=require('./base.cjs');
const {SelectionStore}=require('./selection.cjs');
const {Session}=require('./core.cjs');
const {ReplyBook}=require('./replies.cjs');
const routes=new Map([['/',['index.html','text/html']],['/layout.css',['layout.css','text/css']],['/icons.js',['icons.js','text/javascript']],['/safe-url.js',['safe-url.js','text/javascript']],['/app.js',['app.js','text/javascript']]]);
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'none'; connect-src 'self'; frame-src 'self' blob:; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'";
const readCookie=(req,name)=>(req.headers.cookie||'').split(/;\s*/).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
const cookieName=port=>'owa_'+port;
const actions=new Set(['catalog','grantBots','snapshot','new','chat','send','replay','redo','item','guard','file','chatFile','prepare','deliverReply','checkAnswer']);
const secured={'Content-Security-Policy':csp,'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), display-capture=()','Referrer-Policy':'no-referrer','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store, private','Pragma':'no-cache','X-DNS-Prefetch-Control':'off'};
function serve({bridge,files,identity}){
 const ledger=new ReplyBook(files.base),sessions=new Map();let requests=0,closed=false;
 const machine=http.createServer({maxHeaderSize:12288,headersTimeout:8000,requestTimeout:20000,keepAliveTimeout:4000},async(req,res)=>{
  for(const [k,v]of Object.entries(secured))res.setHeader(k,v);
  const put=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
  const pass=data=>put(200,data);
  const fail=e=>{
   if(res.headersSent){res.destroy();return}
   if(e instanceof Failure)put(e.status,{err:e.code,message:e.message});
   else put(503,{err:'service',message:'未能取得有效记录，请稍后刷新重试。'});
  };
  requests++;
  try{
   const host='127.0.0.1:'+machine.address().port;
   const h=req.headers,authCookie=cookieName(machine.address().port);
   check(req.socket.remoteAddress==='127.0.0.1'&&h.host===host&&!Object.keys(h).some(k=>k==='forwarded'||k.startsWith('x-forwarded-'))&&req.url.startsWith('/')&&!req.url.startsWith('//'));
   check(requests<=12,429,'busy','本机正在处理其他请求。');
   if(req.method==='GET'){
    const route=routes.get(req.url);check(route,404,'missing','此地址不可用。');
    const b=fs.readFileSync(path.join(ROOT,'web',route[0]));res.writeHead(200,{'Content-Type':route[1]+'; charset=utf-8'});return res.end(b);
   }
   check(req.method==='POST'&&req.url==='/api'&&h.origin==='http://'+host&&(!h['sec-fetch-site']||h['sec-fetch-site']==='same-origin')&&
    h['content-type']==='application/json'&&!h['transfer-encoding']&&/^[A-Za-z0-9_-]{43}$/.test(h['x-orca-tab']||''));
   const proof=h['x-orca-tab'],sid=readCookie(req,authCookie);
   const s=sessions.get(sid);
   const authenticated=()=>!closed&&s?.valid()&&equal(proof,s.proof);
   const limit=authenticated()?12*1024*1024:4096;
   check(/^\d+$/.test(h['content-length'])&&Number(h['content-length'])<=limit,413,'size','请求过大。');
   const chunks=[];let size=0;for await(const part of req){size+=part.length;expectInput(size<=limit);chunks.push(part)}
   let j;try{j=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{expectInput(false)}
   expectInput(j&&typeof j==='object'&&!Array.isArray(j));
   const a=j.action;
   if(a==='hello')return pass({active:!!authenticated(),until:authenticated()?s.until:0});
   if(a==='verify'){
    const until=await identity.verify(j.code,bridge);
    check(!closed&&until>Date.now(),401,'expired','请在菜单栏重新登录。');
    for(const r of sessions.values())r.close();sessions.clear();
    const key=token(),preferences=new SelectionStore(files.base,identity.binding);
    sessions.set(key,new Session({bridge,files,proof,until,ledger,preferences}));
    // 仅 HTTP 数字回环。Cookie 与同一窗口独立随机因子必须同时通过。
    res.setHeader('Set-Cookie',authCookie+'='+key+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age='+Math.floor((until-Date.now())/1000));
    return pass({ok:true,until});
   }
   check(authenticated(),401,'expired','请重新验证本人。');
   if(a==='logout'){
    s.close();sessions.delete(sid);identity.revoke();res.setHeader('Set-Cookie',authCookie+'=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/api');
    return pass({ok:true});
   }
   check(actions.has(a));
   check((s.pending||0)<6,429,'busy','当前操作较多，请稍后再试。');
   s.pending=(s.pending||0)+1;
   const job=s.queue.then(()=>{s.assert();return s.act(j)});
   s.queue=job.catch(()=>{});let result;
   try{result=await job}finally{s.pending--}
   s.assert();
   if((a==='file'||a==='chatFile')&&Buffer.isBuffer(result?.data)){
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':result.data.length,'Content-Disposition':'attachment'});
    return res.end(result.data);
   }
   return pass(result);
  }catch(e){fail(e)}finally{requests--}
 });
 machine.maxConnections=28;
 machine.on('clientError',(_e,socket)=>socket.destroy());
 const sweep=setInterval(()=>{for(const [key,s]of sessions)if(!s.valid()){s.close();sessions.delete(key)}identity.sweep()},15000);
 sweep.unref();
 machine.shutdown=()=>{
  closed=true;identity.revoke();clearInterval(sweep);for(const s of sessions.values())s.close();sessions.clear();
  machine.close();machine.closeAllConnections();
 };
 machine.start=(port=0)=>new Promise((resolve,reject)=>{
  machine.once('error',reject);
  machine.listen({host:'127.0.0.1',port,exclusive:true},()=>{machine.removeListener('error',reject);resolve(machine.address().port)});
 });
 return machine;
}
module.exports={serve};
