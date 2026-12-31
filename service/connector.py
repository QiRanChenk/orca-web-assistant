"""Mac initiates all connections. Nothing listens on a Mac network interface."""
import asyncio,contextlib,pathlib,ssl,socket,os,time
from wire import NAS,MAC,PRIVATE,IDLE,MAX,OFFER,authenticated,bridge,close
HOME=pathlib.Path.home()
SAFE=HOME/'Library/Application Support/__OWA_STORAGE_EXTERNAL__/transport'
def client_tls(root=SAFE):
    for f in (root,root/'mac.crt',root/'mac.key',root/'reverse-ca.pem'):
        st=f.lstat()
        if f.is_symlink()or st.st_uid!=os.getuid()or st.st_mode&0o077:raise PermissionError
    c=ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT);c.minimum_version=ssl.TLSVersion.TLSv1_3
    c.check_hostname=True;c.verify_mode=ssl.CERT_REQUIRED;c.set_alpn_protocols(['och126/1'])
    c.load_verify_locations(cafile=root/'reverse-ca.pem')
    c.load_cert_chain(root/'mac.crt',root/'mac.key')
    return c
class Connector:
    def __init__(self,path,ctx):
        self.socket_path=path
        self.tls=ctx
        import json,datetime
        self.valid_until=datetime.datetime.fromisoformat(json.loads((SAFE/'release.json').read_bytes())['valid_until']).timestamp()
        self.started=asyncio.Event();self.closed=asyncio.Event()
        self.live=0;self.open=0;self.completed=0
        self.idle=asyncio.Semaphore(MAX)
    async def connect(self):
        r,w=await asyncio.wait_for(asyncio.open_connection(NAS,PRIVATE,family=socket.AF_INET,local_addr=(MAC,0),ssl=self.tls,server_hostname='och126-reverse.invalid',ssl_handshake_timeout=5,ssl_shutdown_timeout=2),8)
        try:
            if not authenticated(w,'och126-reverse.invalid')or w.get_extra_info('ssl_object').selected_alpn_protocol()!='och126/1':raise ssl.SSLError
            peer=w.get_extra_info('ssl_object').getpeercert()
            if ssl.cert_time_to_seconds(peer['notAfter'])<=time.time()+120:raise ssl.SSLError
            w.write(OFFER);await w.drain()
            if await asyncio.wait_for(r.readexactly(1),4)!=b'Y':raise ConnectionError
            return r,w
        except BaseException:
            await close(w);raise
    async def front(self,r,w):
        try:
            # Only this process's private Unix socket. Never forward an address requested by a peer.
            x,y=await asyncio.wait_for(asyncio.open_unix_connection(self.socket_path),2)
            w.write(b'A');await w.drain()
            await bridge((r,w),(x,y))
            self.completed+=1
        except (ConnectionError,TimeoutError,OSError):pass
        finally:
            self.open-=1;self.idle.release()
            await close(w)
    async def slot(self,g):
        while True:
            await self.idle.acquire()
            r,w=await self.connect()
            self.live+=1
            if self.live==IDLE:self.started.set()
            try:
                exp=min(ssl.cert_time_to_seconds(w.get_extra_info('ssl_object').getpeercert()['notAfter']),self.valid_until)
                while True:
                    if time.time()+120>=exp:raise ssl.SSLError
                    flag=await asyncio.wait_for(r.readexactly(1),18)
                    if flag==b'P':
                        w.write(b'P');await asyncio.wait_for(w.drain(),3);continue
                    if flag!=b'G':raise ConnectionError
                    self.open+=1
                    g.create_task(self.front(r,w));w=None
                    break
            finally:
                self.live-=1
                if w:await close(w)
    async def run(self):
        # Network, identity or certificate failure stops the whole process. No fallback path.
        try:
            async with asyncio.TaskGroup()as g:
                for _ in range(IDLE):g.create_task(self.slot(g))
        finally:self.closed.set()
