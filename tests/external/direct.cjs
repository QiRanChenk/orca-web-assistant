'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const [root, direct] = process.argv.slice(2);
const profile = require(root + '/deployment.cjs').bind('connector');
const {token} = require(root + '/lib/base.cjs');
const {Identity, OIDC, ISSUER} = require(root + '/lib/identity.cjs');
const {serve} = require(root + '/lib/http.cjs');
const provider = {subjectTag:token(), clientId:'example', clientSecret:token(), signingKey:token()};
const exchanged = [];
async function issuer(url, body) {
  if (body) { exchanged.push(body.get('redirect_uri')); throw Error('synthetic refusal'); }
  assert.equal(url, ISSUER + '/.well-known/openid-configuration');
  return {issuer:ISSUER, authorization_endpoint:ISSUER+'/login/oauth/authorize', token_endpoint:ISSUER+'/api/login/oauth/access_token',
    jwks_uri:ISSUER+'/.well-known/jwks', introspection_endpoint:ISSUER+'/api/login/oauth/introspect',
    code_challenge_methods_supported:['S256'], scopes_supported:['openid']};
}
const app = origin => {
  const identity = new Identity({provider:new OIDC(provider, issuer, origin), policy:async()=>false});
  const machine = serve({identity, origin, bridge:{}, files:{base:profile.home}});
  return {machine, identity, origin, socketPath:path.join(profile.home, new URL(origin).hostname + '.sock')};
};
function query(entry, origin, action, host=origin) {
  const body = JSON.stringify({action});
  return new Promise((resolve, reject) => {
    const q=http.request({socketPath:entry.socketPath, method:'POST', path:'/api', agent:false,
      headers:{Host:new URL(host).host, Origin:origin, 'Content-Length':Buffer.byteLength(body), 'Content-Type':'application/json',
        'X-Orca-Tab':token(), 'X-Orca-Peer':'2001:db8::7'}}, r=>{
      r.resume();r.on('end',()=>resolve(r.statusCode));
    });
    q.on('error',reject); q.end(body);
  });
}
(async()=>{
  assert.equal(profile.directOrigin,direct);
  assert.throws(()=>app(profile.loopback));
  const a=app(profile.origin), b=app(direct);
  try {
    for(const e of [a,b]) await e.machine.start(e.socketPath);
    for(const [entry, other] of [[a,b],[b,a]]){
      assert.equal(fs.statSync(entry.socketPath).mode & 0o777, 0o600);
      assert.equal(await query(entry,entry.origin,'hello'),200);
      assert.equal(await query(entry,other.origin,'hello'),403);
      assert.equal(await query(entry,other.origin,'hello',entry.origin),403);
      assert.equal(await query(entry,entry.origin,'file'),401);
      const {url,cookie}=await entry.identity.start(token(),'2001:db8::4');
      const params=new URL(url).searchParams;
      assert.equal(params.get('redirect_uri'),entry.origin+'/oidc/callback');
      const answer=new URLSearchParams({state:params.get('state'),code:'example'});
      await assert.rejects(other.identity.callback(answer,cookie));
      assert.equal(exchanged.length,0);
      await assert.rejects(entry.identity.callback(answer,cookie));
      assert.deepEqual(exchanged.splice(0),[entry.origin+'/oidc/callback']);
    }
    console.log(22);
  } finally { a.machine.shutdown(); b.machine.shutdown(); }
})().catch(e=>{console.error(e);process.exit(1)});
