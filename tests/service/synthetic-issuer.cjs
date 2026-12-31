'use strict';
// In-memory synthetic issuer only. No settings, credentials, real users or external calls.
const C=require('node:crypto');
const assert=require('node:assert/strict');
module.exports=(lib,config=()=>({}),note=()=>{})=>{
 const {OIDC,ISSUER}=lib('identity'),{token}=lib('base');
 const keys=C.generateKeyPairSync('rsa',{modulusLength:2048}),kid=token(),id=token(),sub=token(),secret=token();
 const cfg={clientId:id,clientSecret:secret,signingKey:kid,subjectTag:C.createHmac('sha256',secret).update(JSON.stringify([ISSUER,id,sub])).digest('base64url')};
 const enc=d=>Buffer.from(JSON.stringify(d)).toString('base64url');
 const grants=new Map(),codes=new Map();
 const provider=new OIDC(cfg,async(u,q)=>{
  const p=config(),now=Math.floor(Date.now()/1000);
  if(u===ISSUER+'/.well-known/openid-configuration')return {issuer:ISSUER,authorization_endpoint:ISSUER+'/login/oauth/authorize',token_endpoint:ISSUER+'/api/login/oauth/access_token',jwks_uri:ISSUER+'/.well-known/jwks',introspection_endpoint:ISSUER+'/api/login/oauth/introspect',code_challenge_methods_supported:['S256'],scopes_supported:['openid']};
  if(u===ISSUER+'/.well-known/jwks')return {keys:[{...keys.publicKey.export({format:'jwk'}),kid}]};
  if(u===ISSUER+'/api/login/oauth/access_token'){
   assert.equal(q.get('grant_type'),'authorization_code');note('exchange');
   const flow=codes.get(q.get('code'));assert(flow&&q.get('code_verifier')===flow.verifier);codes.delete(q.get('code'));
   const data={iss:ISSUER,aud:[p.wrongClient?token():id],sub:p.wrongAccount?token():sub,nonce:flow.nonce,tokenType:'id-token',auth_time:now,iat:now,exp:now+(p.idTTL??43200)};
   const signed=enc({kid,alg:'RS256'})+'.'+enc(data),access=token();
   grants.set(access,now+(p.accessTTL??43200));
   return {id_token:signed+'.'+C.sign('RSA-SHA256',Buffer.from(signed),keys.privateKey).toString('base64url'),access_token:access};
  }
  if(u===ISSUER+'/api/login/oauth/introspect'){
   note('introspect');
   if(p.offline)throw Error();
   const expiry=grants.get(q.get('token'));assert(expiry);
   return {active:!p.revoked,iss:ISSUER,client_id:id,sub:p.switched?token():sub,aud:[id],exp:p.cutoff??expiry};
  }
  throw Error();
 });
 const begin=provider.begin.bind(provider);
 provider.begin=async()=>{const a=await begin();codes.set(a.flow.state,a.flow);return a};
 return provider;
};
