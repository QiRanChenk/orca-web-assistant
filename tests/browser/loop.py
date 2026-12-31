import ssl,subprocess,datetime,contextlib,os,json,sys,asyncio,base64,hashlib,uuid,time,zlib,struct,urllib.parse,tempfile
from pathlib import Path
import aiohttp
from types import SimpleNamespace
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import hashes,serialization as ser
from playwright.async_api import async_playwright
if not __debug__:raise SystemExit(2)
HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent),str(HERE.parents[1]/'tools')]
HOST='assistant.example.org'
ADDR=HOST+':5002'
ORIGIN='https://'+ADDR
CALLBACK=ORIGIN+'/oidc/callback'
EVIDENCE=HERE/'证据'
os.umask(0o077)
os.environ.pop('SSLKEYLOGFILE',None)
def check(x):
 if not x:raise AssertionError
def put_config(home,text):
 # The synthetic runtime rereads this file on every login check. Replace it in
 # one step, or a check that lands mid-write sees an empty file and signs out.
 p=home/'changed.tmp';p.write_text(text);p.replace(home/'changed')
async def revoke_on(page,home,action):
 # Revoke exactly when this request leaves the page. Revoking before the click
 # races with the page's own poll, which may correctly sign out first.
 async def handler(route):
  if (route.request.post_data_json or {}).get('action')==action:put_config(home,'{"revoked":true}')
  await route.fallback()
 await page.route('**/api',handler)
def private(p,b):
 with p.open('xb')as f:f.write(b)
def loopcert(home):
 k=ec.generate_private_key(ec.SECP256R1())
 pin=std(hashlib.sha256(k.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo)).digest())
 n=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,HOST)])
 clock=datetime.datetime.now(datetime.timezone.utc)
 c=(x509.CertificateBuilder().subject_name(n).issuer_name(n).public_key(k.public_key())
  .serial_number(x509.random_serial_number()).not_valid_before(clock-datetime.timedelta(minutes=1)).not_valid_after(clock+datetime.timedelta(hours=1))
  .add_extension(x509.SubjectAlternativeName([x509.DNSName(HOST)]),critical=False).sign(k,hashes.SHA256()))
 cert=home/'loop.pem';p=home/'loop.key'
 private(cert,c.public_bytes(ser.Encoding.PEM));private(p,k.private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.NoEncryption()))
 ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(cert,p)
 return ctx,ssl.create_default_context(cafile=str(cert)),pin
@contextlib.asynccontextmanager
async def loopback(lab):
 async def transport(r,w):
  async def pump(a,b):
   try:
    while piece:=await a.read(65536):
     b.write(piece);await b.drain()
   except (ConnectionError,asyncio.CancelledError):pass
   finally:b.close()
  try:
   a,b=await asyncio.open_unix_connection(lab.socket)
   await asyncio.gather(pump(r,b),pump(a,w))
  except OSError:w.close()
 srv=await asyncio.start_server(transport,'127.0.0.1',0,ssl=lab.tls)
 async with srv:
  lab.port=srv.sockets[0].getsockname()[1]
  async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(ssl=lab.trust),cookie_jar=aiohttp.DummyCookieJar(),trust_env=False,timeout=aiohttp.ClientTimeout(total=12))as http:
   yield http
@contextlib.asynccontextmanager
async def localproxy(lab):
 async def serve(reader,writer):
  async def copy(a,b):
   try:
    while data:=await a.read(65536):
     b.write(data);await b.drain()
   except (OSError,asyncio.CancelledError):pass
   finally:b.close()
  try:
   hdr=await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'),10)
   if hdr.split(b'\r\n')[0]!=('CONNECT '+ADDR+' HTTP/1.1').encode():
    writer.write(b'HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');await writer.drain();return
   r,w=await asyncio.open_connection('127.0.0.1',lab.port)
   writer.write(b'HTTP/1.1 200 Connection established\r\n\r\n');await writer.drain()
   await asyncio.gather(copy(reader,w),copy(r,writer))
  except (OSError,asyncio.IncompleteReadError,TimeoutError):pass
  finally:writer.close()
 server=await asyncio.start_server(serve,'127.0.0.1',0)
 async with server:yield 'http://127.0.0.1:'+str(server.sockets[0].getsockname()[1])

def std(x):return base64.b64encode(x).decode()
def setup(home):
 (home/'LAB').touch()
 tls,trust,pin=loopcert(home)
 return SimpleNamespace(socket=home/'test.sock',tls=tls,trust=trust,pin=pin)
