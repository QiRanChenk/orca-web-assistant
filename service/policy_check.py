"""One decision for a verified external login. No identifiers in argv, logs or results.
Only the dedicated app, the effective bound account policy and the IdP deployment identity.
Invoked in a separate process with a fixed program and no caller-supplied query."""
import base64,hashlib,hmac,sys,re,os,json,shlex,stat,pathlib,subprocess,logging
from pathlib import Path
if not __debug__:raise SystemExit(1)
os.umask(0o077)
logging.disable(logging.CRITICAL)
HOME=Path.home()
TOOLS=HOME/'__OWA_POLICY_TOOLS__'
BINDING=HOME/'Library/Application Support/__OWA_STORAGE_IDENTITY__/client.json'
IMAGE='__OWA_POLICY_IMAGE__'
PROGRAM=r"""
import base64,hashlib,hmac,sys,json,sqlite3,pathlib,subprocess
tag=sys.stdin.buffer.read(44)
assert len(tag)==43
db=pathlib.Path('__OWA_POLICY_DATABASE__')
meta=subprocess.check_output(['docker','inspect','--format','{{.State.Running}} {{.Image}} {{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}','__OWA_POLICY_CONTAINER__']).decode().strip().split()
assert meta==['true','@IMAGE@',str(db.parent)]
assert db.is_file()and db.resolve()==db
assert not pathlib.Path(str(db)+'-wal').exists()or pathlib.Path(str(db)+'-shm').exists()
conn=sqlite3.connect('file:'+str(db)+'?mode=ro',uri=True,timeout=2)
conn.execute('PRAGMA query_only=ON')
conn.execute('PRAGMA trusted_schema=OFF')
conn.execute('BEGIN')
def pinned(sub,client,key):
 if not all(isinstance(i,str) and i for i in [sub,client,key]):return 0
 data=json.dumps(['__OWA_ISSUER__',client,sub],ensure_ascii=False,separators=(',',':')).encode()
 digest=base64.urlsafe_b64encode(hmac.new(key.encode(),data,hashlib.sha256).digest()).rstrip(b'=')
 return int(hmac.compare_digest(digest,tag))
conn.create_function('pinned',3,pinned)
rows=conn.execute('''
 SELECT u.mfa_items, o.mfa_items, o.mfa_remember_in_hours=720,
   (coalesce(u.is_deleted,0)=0 AND coalesce(u.is_forbidden,0)=0 AND coalesce(o.disable_signin,0)=0),
   u.preferred_mfa_type='app', length(coalesce(u.totp_secret,''))>0,
   (coalesce(u.mfa_phone_enabled,0)=0 AND coalesce(u.mfa_email_enabled,0)=0),
   (a.enable_password=1 AND a.enable_sign_up=0 AND a.disable_self_signup=1 AND a.disable_signin=0 AND
    a.enable_guest_signin=0 AND a.enable_auto_signin=0 AND a.enable_code_signin=0 AND a.enable_web_authn=0 AND
    a.expire_in_hours=8 AND a.token_format='JWT-Standard' AND a.token_signing_method='RS256'),
   a.signin_methods,a.providers,a.grant_types,a.redirect_uris
 FROM application a JOIN organization o ON o.owner='admin' AND o.name=a.organization
 JOIN user u ON u.owner=o.name
 WHERE a.owner='admin' AND a.name='__OWA_POLICY_APPLICATION__' AND a.organization='__OWA_ORGANIZATION__'
 AND pinned(u.id,a.client_id,a.client_secret)=1 LIMIT 2''').fetchall()
conn.close()
def decode(v):
 a=json.loads(v)if v else []
 if a is None:return []
 assert isinstance(a,list)
 return a
def enforce(l):
 return len(l)==1 and l[0].get('name')=='app' and l[0].get('rule')=='Required'
def facts(row):
 acct,group,hours,enabled,app,enrolled,only,strict,methods,providers,grants,uris=row
 account,org=decode(acct),decode(group)
 redirects=['http://127.0.0.1:__OWA_PORT__/oidc/callback','__OWA_PUBLIC_ORIGIN__/oidc/callback']
 direct='__OWA_DIRECT_ORIGIN__'
 if direct:redirects.append(direct+'/oidc/callback')
 return dict(unique_binding=True,account_inherits=not account,org_app_required=enforce(org),
  effective_app_required=enforce(account or org),remember_720h=hours==1,
  enabled=enabled==1,app_preferred=app==1,app_registered=enrolled==1,app_only=only==1,
  app_settings=strict==1,password_only=[x['name']for x in decode(methods)]==['Password'],
  no_external_providers=not decode(providers),authorization_code_only=decode(grants)==['authorization_code'],
  exact_redirects=decode(uris)==redirects)
print(json.dumps(facts(rows[0])if len(rows)==1 else {'unique_binding':False}))
"""
FIELDS=set('unique_binding account_inherits org_app_required effective_app_required remember_720h enabled app_preferred app_registered app_only app_settings password_only no_external_providers authorization_code_only exact_redirects'.split())
def approved(d):
 return set(d)==FIELDS and all(type(v)==bool for v in d.values()) and all(d[k]for k in FIELDS-{'account_inherits'})
def inspect():
 from pathlib import Path
 st=BINDING.lstat()
 assert BINDING.resolve()==BINDING and st.st_uid==os.getuid() and stat.S_ISREG(st.st_mode) and not st.st_mode&0o077 and st.st_nlink==1 and st.st_size<16384
 cfg=json.loads(BINDING.read_bytes())
 assert cfg['issuer']=='__OWA_ISSUER__' and cfg['registered'] is True and cfg['callback']=='http://127.0.0.1:__OWA_PORT__/oidc/callback'
 tag=cfg['subjectTag'].encode('ascii');assert re.fullmatch(rb'[A-Za-z0-9_-]{43}',tag)
 source=TOOLS/'__OWA_POLICY_MODULE__.py'
 assert source.resolve()==source and source.stat().st_uid==os.getuid()and not source.stat().st_mode&0o022
 assert hashlib.sha256(source.read_bytes()).hexdigest()=='__OWA_POLICY_MODULE_SHA256__'
 sys.path.insert(0,str(TOOLS))
 from __OWA_POLICY_MODULE__ import __OWA_POLICY_CLASS__
 with __OWA_POLICY_CLASS__()as n:
  raw=n.run('python3 -I -B -c '+shlex.quote(PROGRAM.replace('@IMAGE@',IMAGE)),inp=tag,timeout=8)
  assert 0<len(raw)<650
  d=json.loads(raw);assert isinstance(d,dict)and set(d)<=FIELDS and all(type(v)==bool for v in d.values())
  return d
if __name__=='__main__':
 try:
  assert len(sys.argv)==1
  ok=approved(inspect())
 except BaseException:ok=False
 raise SystemExit(0 if ok else 1)
