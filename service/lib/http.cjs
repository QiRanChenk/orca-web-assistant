
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {profile,ROOT,ORIGIN,check,expectInput,Failure,equal,token}=require('./base.cjs');
const {SelectionStore}=require('./selection.cjs');
const {Session}=require('./core.cjs');
const {ReplyBook}=require('./replies.cjs');
const routes=new Map([['/office.js',['office.js','text/javascript']],['/',['index.html','text/html']],['/layout.css',['layout.css','text/css']],['/icons.js',['icons.js','text/javascript']],['/safe-url.js',['safe-url.js','text/javascript']],['/app.js',['app.js','text/javascript']]]);
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src data:; connect-src 'self'; frame-src 'self' blob:; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'";
const readCookie=(req,name)=>{
 const list=(req.headers.cookie||'').split(/;\s*/).filter(v=>v.startsWith(name+'='));
 check(list.length<=1);
 const k=list[0]?.slice(name.length+1);
 return /^[a-zA-Z0-9_-]{43}$/.test(k||'')?k:null;
};
const [onceCookie,ticketCookie,authCookie]=profile.cookies;
const presentation=Object.freeze({version:profile.version,entry:profile.external?'public':'loopback'});
const cookie=(name,key='',ttl=0)=>name+'='+key+'; Path=/; Max-Age='+ttl+(profile.external?'; Secure':'')+'; HttpOnly; SameSite='+(name===onceCookie?'Lax':'Strict');
const actions=new Set(['weeklyUsage','catalog','grantBots','snapshot','new','newOptions','chat','tuning','setTuning','command','openUpload','appendUpload','send','replay','redo','item','guard','file','chatFile','prepare','deliverReply','checkAnswer']);
const secured={'Content-Security-Policy':csp,'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), display-capture=(), publickey-credentials-create=(), publickey-credentials-get=()','Referrer-Policy':'no-referrer','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store, private','Pragma':'no-cache','X-DNS-Prefetch-Control':'off'};
function serve({bridge,files,identity,origin=ORIGIN,load={requests:0}}){
 check(origin===ORIGIN||(profile.external&&origin&&origin===profile.directOrigin));
 const host=new URL(origin).host;
 const ledger=new ReplyBook(files.base),sessions=new Map();
 // Read-only sidebar data is independent of the conversation queue. Only a
 // verified owner with a restored, non-empty grant may see the two readings.
 const usageReads=new WeakSet();
 const usageAllowed=(s,epoch)=>s.valid()&&s.restored&&s.saved&&!s.changed&&s.allow.size>0&&
  s.epoch===epoch&&!!s.ownerTag&&s.ownerGeneration===identity.generation&&
  s.ownerTag===identity.provider?.cfg?.subjectTag&&typeof bridge.weeklyUsage==='function';
 async function weekly(s,j,live){
  expectInput(Object.keys(j).every(k=>['action','epoch','human'].includes(k))&&Number.isSafeInteger(j.epoch)&&
    (j.human===undefined||typeof j.human==='boolean'));
  const verify=()=>check(live()&&usageAllowed(s,j.epoch),403,'usageDenied','周用量不可用。');
  verify();
  check(!usageReads.has(s),429,'usageBusy','周用量正在刷新。');
  usageReads.add(s);
  try{
   await s.confirm();
   verify();
   let reading;
   try{reading=await bridge.weeklyUsage()}
   catch{throw new Failure(503,'usageFailed','暂时无法读取周用量。')}
   verify();
   await s.confirm();
   verify();
   return reading;
  }finally{usageReads.delete(s)}
 }
 const machine=http.createServer({maxHeaderSize:12288,headersTimeout:8000,requestTimeout:20000,keepAliveTimeout:4000},async(req,res)=>{
  for(const [k,v]of Object.entries(secured))res.setHeader(k,v);
  res.setHeader('X-Orca-Version',profile.version);
  const put=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
  const pass=data=>put(200,data);
  const fail=e=>{
   if(res.headersSent){res.destroy();return}
   if(e instanceof Failure)put(e.status,{err:e.code,message:e.message});
   else put(503,{err:'service',message:'未能取得有效记录，请稍后刷新重试。'});
  };
  const back=ticket=>{
   res.writeHead(303,{Location:ticket?'/#finish':'/#failed','Set-Cookie':[cookie(onceCookie),ticket?cookie(ticketCookie,ticket,45):cookie(ticketCookie)]});res.end()
  };
  load.requests++;
  try{
   const h=req.headers;
   if(!profile.external)check(req.socket.remoteAddress==='127.0.0.1'&&!('x-orca-peer' in h));
   check(h.host===host&&req.url.startsWith('/')&&!req.url.startsWith('//')&&!h.upgrade&&!h['transfer-encoding']&&!h.expect&&
    !Object.keys(h).some(k=>/^(?:x-forwarded-|forwarded|x-real-ip|x-user|x-local-|authorization|proxy-authorization)/.test(k)));
   for(const name of ['host','origin','cookie','sec-fetch-site','x-orca-tab','x-orca-peer','content-type','content-length'])check((req.headersDistinct[name]?.length||0)<=1);
   check(!h.origin||h.origin===origin);
   check(load.requests<=24,429,'busy','本机正在处理其他请求。');
   if(req.method==='GET'){
    check(!Number(h['content-length']));
    if(req.url.startsWith('/oidc/callback?')&&identity.provider){
     try{
      const ticket=await identity.callback(new URL(req.url,origin).searchParams,readCookie(req,onceCookie));return back(ticket);
     }catch{return back()}
    }
    const route=routes.get(req.url);check(route,404,'missing','此地址不可用。');
    const b=fs.readFileSync(path.join(ROOT,'web',route[0]));res.writeHead(200,{'Content-Type':route[1]+'; charset=utf-8'});return res.end(b);
   }
   check(req.method==='POST'&&req.url==='/api'&&h.origin===origin&&(!h['sec-fetch-site']||h['sec-fetch-site']==='same-origin')&&
    h['content-type']==='application/json'&&!h['transfer-encoding']&&/^[A-Za-z0-9_-]{43}$/.test(h['x-orca-tab']||''));
   const proof=h['x-orca-tab'],sid=readCookie(req,authCookie);
   const s=sessions.get(sid);
   const authenticated=s?.valid()&&equal(proof,s.proof);
   const limit=authenticated?12*1024*1024:32768;
   check(/^\d+$/.test(h['content-length'])&&Number(h['content-length'])<=limit,413,'size','请求过大。');
   const chunks=[];let size=0;for await(const part of req){size+=part.length;expectInput(size<=limit);chunks.push(part)}
   let j;try{j=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{expectInput(false)}
   expectInput(j&&typeof j==='object'&&!Array.isArray(j));
   const a=j.action;
   if(a==='hello'){
    if(authenticated){await s.confirm();s.assert();check(sessions.get(sid)===s)}
    return pass({...presentation,active:!!authenticated,until:authenticated?s.until:0})
   }
   if(a==='start'){
    let reply;try{reply=await identity.start(proof,h['x-orca-peer'])}catch(e){if(e instanceof Failure)throw e;throw new Failure(503,'identity','统一登录暂不可用，请稍后重试。')}
    const {cookie:key,...out}=reply;
    res.setHeader('Set-Cookie',[cookie(onceCookie,key,300),cookie(ticketCookie)]);
    return pass(out);
   }
   if(a==='finish'){
    check(Object.keys(j).every(k=>['action','human'].includes(k)));
    res.setHeader('Set-Cookie',cookie(ticketCookie));
    const {until,active,generation}=await identity.finish(readCookie(req,ticketCookie),proof);
    await bridge.status();check(until>Date.now()&&identity.generation===generation&&!res.destroyed);
    // A new login replaces the previous session in this browser only.
    const same=sessions.get(sid);if(same){same.close();sessions.delete(sid)}
    for(const [k,r]of sessions)if(!r.valid()){r.close();sessions.delete(k)}
    while(sessions.size>=8){const [k,r]=sessions.entries().next().value;r.close();sessions.delete(k)}
    const key=token(),preferences=new SelectionStore(files.base,identity.provider.cfg.subjectTag);
    const session=new Session({bridge,files,identity,proof,until,ledger,preferences});
    session.refresh=active;sessions.set(key,session);
    res.setHeader('Set-Cookie',[cookie(ticketCookie),cookie(authCookie,key,Math.floor((until-Date.now())/1000))]);
    return pass({...presentation,ok:true,until});
   }
   check(authenticated&&s.valid(),401,'expired','请重新验证本人。');
   if(a==='logout'){
    s.close();sessions.delete(sid);identity.forget(proof);
    res.setHeader('Set-Cookie',[cookie(authCookie),cookie(ticketCookie),cookie(onceCookie)]);
    return pass({ok:true});
   }
   check(actions.has(a));
   if(a==='weeklyUsage'){
    const data=await weekly(s,j,()=>sessions.get(sid)===s&&!res.destroyed&&!req.socket.destroyed);
    check(usageAllowed(s,j.epoch),403,'usageDenied','周用量不可用。');
    return pass(data);
   }
   check((s.pending||0)<6,429,'busy','当前操作较多，请稍后再试。');
   s.pending=(s.pending||0)+1;
   const job=s.queue.then(async()=>{
    const grants=s.grantLosses;
    const live=()=>{
     check(grants===s.grantLosses,409,'access','助手权限已变化，请刷新。');
     return sessions.get(sid)===s&&!res.destroyed&&!req.socket.destroyed;
    };
    check(live());await s.confirm();s.assert();check(live());
    const result=await s.act(j,live,allowed=>{
     // The store was just written. Invalidate revoked scopes even for peers
     // blocked on a pending file read. Additions are picked up on next lookup.
     for(const peer of sessions.values())if(peer!==s)peer.onSelection(allowed);
    });
    // Recheck after the last source read, inside the queue, before any
    // protected JSON, attachment bytes or headers can leave the process.
    s.assert();check(live());
    try{await s.confirm()}
    catch(e){
     // Losing the final check after dispatch is not a negative receipt.
     if(e.code==='offline'&&['send','replay','deliverReply','new','command','setTuning','grantBots'].includes(a))
      throw new Failure(503,a==='new'?'creationUnknown':'uncertain','操作结果待核对，请勿重复提交。');
     throw e;
    }
    s.assert();check(live());
    if(a==='snapshot'||a==='grantBots')result.until=s.until;
    return result;
   });
   s.queue=job.catch(()=>{});let result;
   try{result=await job}finally{s.pending--}
   s.assert();
   if((a==='snapshot'||a==='grantBots')&&usageAllowed(s,result.epoch))result.weeklyUsage=true;
   if(a==='snapshot'||a==='grantBots'){const notice=bridge.notice?.();if(notice)result.notice=notice}
   if((a==='file'||a==='chatFile')&&Buffer.isBuffer(result?.data)){
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':result.data.length,'Content-Disposition':'attachment',...(result.tag?{'X-Orca-Picture':result.tag}:{})});
    return res.end(result.data);
   }
   return pass(result);
  }catch(e){fail(e)}finally{load.requests--}
 });
 machine.maxConnections=28;
 machine.on('clientError',(_e,socket)=>socket.destroy());
 const sweep=setInterval(()=>{for(const [key,s]of sessions)if(!s.valid()){s.close();sessions.delete(key)}identity.sweep()},15000);
 sweep.unref();
 machine.shutdown=()=>{
  clearInterval(sweep);for(const s of sessions.values())s.close();sessions.clear();
  identity.clear();machine.close();machine.closeAllConnections();
 };
 machine.start=socket=>new Promise((resolve,reject)=>{
  const local=!profile.external;
  if(local)check(socket===undefined);
  else check(typeof socket==='string'&&path.isAbsolute(socket)&&!fs.existsSync(socket));
  const address=local?{host:'127.0.0.1',port:profile.port}:{path:socket};
  machine.once('error',reject);
  machine.listen({...address,exclusive:true},()=>{
   machine.removeListener('error',reject);
   if(!local)fs.chmodSync(socket,0o600);
   resolve(local?machine.address().port:undefined);
  });
 });
 return machine;
}
module.exports={serve};
