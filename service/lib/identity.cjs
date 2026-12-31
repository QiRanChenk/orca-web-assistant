
'use strict';
const {createPublicKey,verify,createHmac}=require('node:crypto');
const {isIP}=require('node:net');
const fs=require('node:fs'),path=require('node:path');
const {profile,ORIGIN,readPrivate,secureDir,token,digest,equal,check,Failure}=require('./base.cjs');
const ISSUER='__OWA_ISSUER__';
const CALLBACK=ORIGIN+'/oidc/callback';
const SECS=1000;
// A fixed ceiling at login. Neither foreground reads nor reconnects renew a grant.
const SESSION_LIMIT=8*60*60*SECS;
const AUTH_HOME=path.join(require('node:os').homedir(),'Library','Application Support','__OWA_STORAGE_IDENTITY__');
const configFile=path.join(AUTH_HOME,'client.json');
function getSettings(){
 check(fs.existsSync(AUTH_HOME),409,"unbound","未找到已绑定的专用配置，无法登录。");
 secureDir(AUTH_HOME);
 const x=JSON.parse(readPrivate(configFile));
 check(x.registered===true&&x.issuer===ISSUER&&x.callback===profile.loopback+'/oidc/callback'&&['clientId','clientSecret','signingKey'].every(k=>typeof x[k]==='string'&&x[k].trim()===x[k]&&x[k].length>0&&x[k].length<1024)&&x.clientSecret.length>=48);
 check(/^[A-Za-z0-9_-]{43}$/.test(x.subjectTag||''),409,'unbound','没有已核实的本人绑定。网页不接受首次注册。');
 return Object.freeze(x);
}
function trusted(url){
 const u=new URL(url);
 if(u.origin!==ISSUER||u.username||u.password||u.hash||u.search||!u.pathname.startsWith('/'))throw Error('OIDC endpoint');
 return u.href;
}
async function jsonRequest(url,body){
 const res=await fetch(trusted(url),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8500),method:body?'POST':'GET',headers:{Accept:'application/json'},body});
 if(!res.ok)throw Object.assign(Error('issuer'),{status:res.status});
 let data='';
 for await(const chunk of res.body){
  data+=Buffer.from(chunk).toString('latin1');if(data.length>512*1024)throw Error('size');
 }
 return JSON.parse(Buffer.from(data,'latin1').toString('utf8'));
}
class OIDC{
 constructor(config,http=jsonRequest,origin=ORIGIN){
  check(/^[A-Za-z0-9_-]{43}$/.test(config.subjectTag||''));
  check(origin===ORIGIN||(profile.external&&origin&&origin===profile.directOrigin));
  this.callback=origin+'/oidc/callback';
  this.cfg=config;this.http=http;
 }
 async begin(){
  const doc=await this.http(ISSUER+'/.well-known/openid-configuration');
  if(doc.authorization_endpoint!==ISSUER+'/login/oauth/authorize'||doc.token_endpoint!==ISSUER+'/api/login/oauth/access_token'||
     doc.jwks_uri!==ISSUER+'/.well-known/jwks'||doc.introspection_endpoint!==ISSUER+'/api/login/oauth/introspect'||
     doc.issuer!==ISSUER||!doc.code_challenge_methods_supported?.includes('S256')||!doc.scopes_supported?.includes('openid'))throw Error('issuer');
  const flow={created:Date.now(),state:token(),nonce:token(),verifier:token(48),jwks:trusted(doc.jwks_uri),endpoint:trusted(doc.token_endpoint)};
  const url=new URL(trusted(doc.authorization_endpoint));
  url.search=new URLSearchParams({client_id:this.cfg.clientId,response_type:'code',redirect_uri:this.callback,scope:'openid',prompt:'login',max_age:'0',nonce:flow.nonce,state:flow.state,code_challenge:digest(flow.verifier),code_challenge_method:'S256'}).toString();
  return {flow,url:url.href};
 }
 async complete(flow,code){
  const bad=()=>{throw Error('identity')};
  if(!code||code.length>4096)bad();
  const tok=await this.http(flow.endpoint,new URLSearchParams({client_id:this.cfg.clientId,client_secret:this.cfg.clientSecret,grant_type:'authorization_code',code,redirect_uri:this.callback,code_verifier:flow.verifier}));
  if(typeof tok.id_token!=='string'||!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(tok.id_token)||tok.id_token.length>65536)bad();
  const [h,p,s]=tok.id_token.split('.');
  const decode=x=>JSON.parse(Buffer.from(x,'base64url').toString('utf8'));
  const head=decode(h);
  if(head.alg!=='RS256'||!equal(head.kid,this.cfg.signingKey)||typeof head.kid!=='string'||!head.kid||head.crit||head.jku||head.jwk||head.x5u)bad();
  const jwks=await this.http(flow.jwks);
  const key=jwks.keys.filter(k=>k.kty==='RSA'&&k.kid===head.kid&&(!k.alg||k.alg===head.alg)&&(!k.use||k.use==='sig'));
  if(key.length!==1)bad();
  const publicKey=createPublicKey({key:key[0],format:'jwk'});
  if(publicKey.asymmetricKeyDetails.modulusLength<2048||!verify('RSA-SHA'+head.alg.slice(2),Buffer.from(h+'.'+p),publicKey,Buffer.from(s,'base64url')))bad();
  const t=decode(p),now=Date.now()/1000,aud=[].concat(t.aud);
  if(t.iss!==ISSUER||aud.length!==1||!equal(aud[0],this.cfg.clientId)||((aud.length>1||t.azp!==undefined)&&t.azp!==this.cfg.clientId)||
    !Number.isFinite(t.exp)||t.exp<=now||!Number.isFinite(t.iat)||t.iat>now+60||t.iat<now-600||
    (t.nbf!=null&&(!Number.isFinite(t.nbf)||t.nbf>now+30))||!equal(t.nonce,flow.nonce)||typeof t.sub!=='string'||!t.sub||t.sub.length>255||/\s/.test(t.sub)||
    t.tokenType!=='id-token'||(!Number.isFinite(t.auth_time)||t.auth_time<flow.created/1000-45||t.auth_time>now+45)||
    (t.owner!==undefined&&t.owner!=='__OWA_ORGANIZATION__')||t.isForbidden===true||t.isDeleted===true)bad();
  const tag=createHmac('sha256',this.cfg.clientSecret).update(JSON.stringify([ISSUER,this.cfg.clientId,t.sub])).digest('base64url');
  if(!equal(tag,this.cfg.subjectTag))bad();
  if(typeof tok.access_token!=='string'||!tok.access_token||tok.access_token.length>65536)bad();
  const access=tok.access_token,sub=t.sub;
  const active=async()=>{
   let p;
   try{
    p=await this.http(ISSUER+'/api/login/oauth/introspect',new URLSearchParams({client_id:this.cfg.clientId,client_secret:this.cfg.clientSecret,token:access,token_type_hint:'access_token'}));
   }catch(e){
    if(e?.status===401||e?.status===403)bad();
    throw new Failure(503,'offline','暂时无法核实登录，请稍后重试。');
   }
   if(p.active!==true||p.iss!==ISSUER||!equal(p.client_id,this.cfg.clientId)||!equal(p.sub,sub)||
      !Array.isArray(p.aud)||p.aud.length!==1||!equal(p.aud[0],this.cfg.clientId)||!Number.isSafeInteger(p.exp)||p.exp*1000<=Date.now())bad();
   return p.exp*1000;
  };
  const ceiling=Date.now()+SESSION_LIMIT;
  const until=Math.min(t.exp*SECS,await active(),ceiling);
  return {until,active};
 }
}
// Only the dedicated mTLS edge writes this field. Never use form values, tab IDs,
// forwarding headers or the local connector socket as a visitor address.
function sourceKey(peer){
 const kind=typeof peer==='string'&&!peer.includes('%')&&isIP(peer);
 check(kind,503,'identity','登录入口暂不可用，请稍后重试。');
 if(kind===4)return peer;
 // Canonicalize compressed and IPv4-mapped literals, then group IPv6 privacy addresses by /64.
 const ip=new URL('http://['+peer+']/').hostname.slice(1,-1);
 const [head,tail]=ip.split('::'),a=head?head.split(':'):[],b=tail?tail.split(':'):[];
 const words=[...a,...Array(8-a.length-b.length).fill('0'),...b];
 if(words.slice(0,6).join(':')==='0:0:0:0:0:ffff'){
  return words.slice(6).flatMap(w=>[parseInt(w,16)>>8,parseInt(w,16)&255]).join('.');
 }
 return words.slice(0,4).join(':');
}
const PENDING=profile.external?30:10, PER_SOURCE=profile.external?4:10;
const PER_MINUTE=60, SOURCE_MINUTE=profile.external?8:PER_MINUTE;
class Identity{
 constructor({provider,policy}){
  check(provider instanceof OIDC&&(!profile.external||typeof policy==='function'));
  this.policy=policy;
  this.provider=provider;this.flows=new Map();this.tokens=new Map();
  this.inFlight=new Set();this.starts=[];this.failures=[];this.busy=false;this.generation=0;
 }
 clear(){this.generation++;this.tokens.clear();this.flows.clear()}
 forget(proof){
  for(const table of [this.tokens,this.flows])for(const [k,v]of table)if(equal(v.proof,proof))table.delete(k);
  for(const v of this.inFlight)if(v.proof&&equal(v.proof,proof))v.forgotten=true;
 }
 sweep(){
  for(const table of [this.flows,this.tokens])for(const [k,v]of table)if(v.expires<=Date.now())table.delete(k);
  this.failures=this.failures.filter(t=>t+60000>Date.now());
  this.starts=this.starts.filter(s=>s.time+60000>Date.now());
 }
 async start(proof,peer){
  this.sweep();
  const source=profile.external?sourceKey(peer):'loopback',mine=x=>x.source===source;
  const starting=[...this.inFlight].filter(x=>x.starting);
  const outstanding=[...this.inFlight,...this.flows.values(),...this.tokens.values()];
  const permit=ok=>check(ok,429,'slow','登录请求较多，请稍后再试。');
  permit(!starting.some(mine)&&starting.length<3&&this.failures.length<8);
  permit(this.starts.length<PER_MINUTE&&this.starts.filter(mine).length<SOURCE_MINUTE);
  const used=outstanding.filter(mine).length;
  permit(used<PER_SOURCE);
  if(outstanding.length>=PENDING){
   // Admit a less represented visitor by retiring the oldest *unverified*
   // redirect from the busiest source. Never evict callbacks or owner tickets.
   const counts=new Map();
   for(const v of this.flows.values())counts.set(v.source,(counts.get(v.source)||0)+1);
   const most=Math.max(0,...counts.values());
   permit(most>used);
   const oldest=[...this.flows.values()].find(v=>counts.get(v.source)===most);
   this.flows.delete(oldest.state);
  }
  const gen=this.generation,slot={source,starting:true};
  this.starts.push({source,time:Date.now()});
  this.inFlight.add(slot);
  try{
   const {flow,url}=await this.provider.begin(),cookie=token();
   check(gen===this.generation);
   this.flows.set(flow.state,{...flow,source,proof,cookie,expires:Date.now()+300000,generation:gen});
   return {url,cookie};
  }finally{this.inFlight.delete(slot)}
 }
 async callback(q,cookie){
  this.sweep();
  const state=q.get('state'),flow=this.flows.get(state);
  if(!flow||!equal(cookie,flow.cookie))throw Error('flow');
  this.flows.delete(state);
  if(q.getAll('state').length!==1||q.getAll('code').length!==1||q.has('error')||q.getAll('session_state').length>1||q.getAll('iss').length>1||q.has('iss')&&q.get('iss')!==ISSUER||
    [...q.keys()].some(k=>!['state','code','iss','session_state'].includes(k)))throw Error('response');
  this.inFlight.add(flow);
  let verified;
  try{verified=await this.provider.complete(flow,q.get('code'))}
  finally{this.inFlight.delete(flow)}
  check(!flow.forgotten&&flow.generation===this.generation&&flow.expires>Date.now());
  const ticket=token();
  this.tokens.set(ticket,{source:flow.source,proof:flow.proof,...verified,expires:Math.min(verified.until,Date.now()+45000),generation:this.generation});
  return ticket;
 }
 async finish(ticket,proof){
  this.sweep();
  const r=this.tokens.get(ticket);
  check(r&&equal(r.proof,proof)&&!this.busy&&this.failures.length<8);
  this.tokens.delete(ticket);this.inFlight.add(r);this.busy=true;
  try{
   // Only an established issuer grant for the exact original owner reaches here.
   // Casdoor controls MFA, trusted devices and recovery. Recheck the effective
   // owner policy before admission. No account data comes from the browser.
   if(profile.external)check((await this.policy())===true);
   const limit=await r.active();
   check(!r.forgotten&&r.generation===this.generation&&r.expires>Date.now()&&limit>Date.now());
   this.forget(proof);this.failures=[];
   return {until:Math.min(limit,r.until),active:r.active,generation:this.generation};
  }catch{
   this.failures.push(Date.now());throw new Failure(403,'identity','验证未完成，请重新登录。');
  }finally{this.inFlight.delete(r);this.busy=false}
 }
}
module.exports={Identity,OIDC,getSettings,ISSUER,CALLBACK};
