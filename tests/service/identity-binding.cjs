'use strict';
// A temporary, in-memory issuer. Only the real verifier and admission flow are exercised.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const root=process.argv[2], lib=n=>require(path.join(root,'lib',n+'.cjs'));
const {profile,token,digest}=lib('base'),{Identity,OIDC,ISSUER,CALLBACK}=lib('identity');
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const kid=token(),id=token(),secret=token(48),sub=token();
const subjectTag=crypto.createHmac('sha256',secret).update(JSON.stringify([ISSUER,id,sub])).digest('base64url');
const access=token(),encode=d=>Buffer.from(JSON.stringify(d)).toString('base64url');
const checks=[],ok=(name,test)=>{assert(test,name);checks.push(name)};
const denied=async(name,f)=>{await assert.rejects(f);checks.push(name)};
let current,active=true,subject=sub,approved=true,decisions=0;
const fake=async(url,body)=>{
 const path=new URL(url).pathname, t=Math.floor(Date.now()/1000);
 assert.equal(new URL(url).origin,ISSUER);
 switch(path){
  case '/.well-known/openid-configuration':return {issuer:ISSUER,authorization_endpoint:ISSUER+'/login/oauth/authorize',token_endpoint:ISSUER+'/api/login/oauth/access_token',jwks_uri:ISSUER+'/.well-known/jwks',introspection_endpoint:ISSUER+'/api/login/oauth/introspect',code_challenge_methods_supported:['S256'],scopes_supported:['openid']};
  case '/api/login/oauth/access_token':{
   assert.equal(body.get('redirect_uri'),CALLBACK);assert.equal(digest(body.get('code_verifier')),current.get('code_challenge'));
   const data=encode({kid,alg:'RS256'})+'.'+encode({iss:ISSUER,sub:subject,aud:id,exp:t+1800,iat:t,tokenType:'id-token',nonce:current.get('nonce'),auth_time:t,owner:'example'});
   return {id_token:data+'.'+crypto.sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url'),access_token:access};
  }
  case '/.well-known/jwks':return {keys:[{...publicKey.export({format:'jwk'}),kid,use:'sig'}]};
  case '/api/login/oauth/introspect':
   assert.equal(body.get('token'),access);return {active,iss:ISSUER,client_id:id,sub,aud:[id],exp:t+1750};
  default:throw Error('unexpected issuer path');
 }
};
const provider=new OIDC({subjectTag,clientId:id,clientSecret:secret,signingKey:kid},fake);
const auth=new Identity({provider,policy:async()=>{decisions++;return approved}});
const proof=token();
async function flow(){
 const {url,cookie}=await auth.start(proof,'2001:db8:1::1');
 current=new URL(url).searchParams;
 assert.equal(current.get('redirect_uri'),profile.origin+'/oidc/callback');
 assert.equal(current.get('code_challenge_method'),'S256');
 const callback=()=>auth.callback(new URLSearchParams({code:'sample',state:current.get('state')}),cookie);
 return callback;
}
(async()=>{
 if(profile.external){
  assert.throws(()=>new Identity({provider}));checks.push('外网缺策略拒绝启动');
  await denied('外网缺可信来源不进入登录',()=>auth.start(proof));
 }
 const callback=await flow();
 const ticket=await callback();
 ok('本人签名和当前入口回调通过',!!ticket);
 await denied('同一回调不能重用',callback);
 await denied('其他页签不能采用回执',()=>auth.finish(ticket,token()));
 const rec=await auth.finish(ticket,proof);
 ok('只对外网复查绑定账户策略',decisions===Number(profile.external)&&rec.until>Date.now());
 await denied('回执一次性',()=>auth.finish(ticket,proof));
 subject=token();
 await denied('同签发方的其他账户拒绝',await flow());
 subject=sub;active=false;
 await denied('签发方已撤权则拒绝',await flow());
 active=true;
 const cb=await flow(),check=await cb();
 approved=false;
 if(profile.external)await denied('策略不通过则拒绝',()=>auth.finish(check,proof));
 else ok('本机独立于外网策略通道',(await auth.finish(check,proof)).until>Date.now()&&!decisions);
 active=false;await denied('原会话的续验能发现撤销',rec.active);
 console.log(JSON.stringify({checks:checks.length,results:checks}));
})().catch(e=>{console.error(e);process.exit(1)});
