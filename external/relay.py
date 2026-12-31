"""__OWA_RELAY_TITLE__, Python standard library only. A single upstream: an authenticated chat-only connector.
No general-purpose target selection, no console traffic, no persistent request logs.
"""
import asyncio,contextlib,ssl,socket,pathlib,os,sys,time,signal
ROOT=pathlib.Path(__file__).resolve().parent
NAS='__OWA_RELAY_HOST__'
MAC='__OWA_RELAY_MAC__'
PRIVATE=__OWA_RELAY_PORT__
EDGE=__OWA_RELAY_EDGE_PORT__
IDLE=8
MAX=32
MAX_LIFE=900
OFFER=b'OC126\n'
async def close(w):
    w.close()
    with contextlib.suppress(Exception,asyncio.CancelledError):await asyncio.wait_for(w.wait_closed(),1)
async def bridge(a,b):
    async def pump(reader,writer):
        while chunk:=await asyncio.wait_for(reader.read(64*1024),80):
            writer.write(chunk);await asyncio.wait_for(writer.drain(),20)
    pair=[asyncio.create_task(pump(a[0],b[1])),asyncio.create_task(pump(b[0],a[1]))]
    try:await asyncio.wait(pair,timeout=MAX_LIFE,return_when=asyncio.FIRST_COMPLETED)
    finally:
        for t in pair:t.cancel()
        await asyncio.gather(*pair,return_exceptions=True)
        await asyncio.gather(close(a[1]),close(b[1]),return_exceptions=True)
def tls(role,server_name,alpn):
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.minimum_version=ssl.TLSVersion.TLSv1_3
    ctx.num_tickets=0;ctx.verify_mode=ssl.CERT_REQUIRED
    ctx.load_cert_chain(ROOT/(role+'.crt'),ROOT/(role+'.key'))
    ctx.load_verify_locations(cafile=ROOT/(role+'-ca.pem'))
    if alpn:ctx.set_alpn_protocols([alpn])
    def sni(sock,hostname,context):
        if hostname!=server_name:return ssl.ALERT_DESCRIPTION_UNRECOGNIZED_NAME
    ctx.sni_callback=sni
    return ctx
def authenticated(writer,expected):
    obj=writer.get_extra_info('ssl_object')
    return bool(obj and obj.version()=='TLSv1.3' and obj.getpeercert().get('subjectAltName')==(('DNS',expected),))
class Relay:
    def __init__(self):
        self.waiting=asyncio.Queue(maxsize=IDLE)
        self.held=set();self.sockets=[]
    async def lease(self,r,w):
        if not authenticated(w,'och126-mac.invalid') or w.get_extra_info('ssl_object').selected_alpn_protocol()!='och126/1':return
        if await asyncio.wait_for(r.readexactly(len(OFFER)),4)!=OFFER:return
        if self.waiting.full():return
        ready=asyncio.get_running_loop().create_future()
        self.waiting.put_nowait(ready)
        w.write(b'Y');await w.drain()
        try:
            while True:
                done,_=await asyncio.wait([ready],timeout=10)
                if done:
                    channel,finished=ready.result()
                    try:
                        w.write(b'G');await w.drain()
                        if await asyncio.wait_for(r.readexactly(1),4)!=b'A':return
                        await bridge((r,w),channel)
                    finally:finished.set()
                    return
                w.write(b'P');await asyncio.wait_for(w.drain(),3)
                if await asyncio.wait_for(r.readexactly(1),4)!=b'P':return
        finally:
            if not ready.done():ready.cancel()
            elif not ready.cancelled():ready.result()[1].set()
            # Remove a dead idle connection immediately, even if no requests arrive.
            keep=[]
            while not self.waiting.empty():
                f=self.waiting.get_nowait()
                if not f.done():keep.append(f)
            for f in keep:self.waiting.put_nowait(f)
    async def serve(self,r,w):
        if not authenticated(w,'och126-edge.invalid'):return
        until=time.monotonic()+2
        while time.monotonic()<until:
            try:f=await asyncio.wait_for(self.waiting.get(),max(.01,until-time.monotonic()))
            except asyncio.TimeoutError:break
            if f.done():continue
            done=asyncio.Event()
            f.set_result(((r,w),done))
            await asyncio.wait_for(done.wait(),MAX_LIFE+6);return
        w.write(b'HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n')
        await w.drain()
    async def inbound(self,client,tls_ctx,callback):
        # Validate source IP before any TLS processing. Both endpoints additionally require private mTLS.
        loop=asyncio.get_running_loop();w=None
        try:
            reader=asyncio.StreamReader(limit=65536);proto=asyncio.StreamReaderProtocol(reader)
            t,_=await loop.connect_accepted_socket(lambda:proto,client,ssl=tls_ctx,ssl_handshake_timeout=4,ssl_shutdown_timeout=2)
            w=asyncio.StreamWriter(t,proto,reader,loop)
            await callback(reader,w)
        except (ValueError,TimeoutError,ConnectionError,OSError,asyncio.IncompleteReadError,RuntimeError):pass
        finally:
            if w:await close(w)
            else:client.close()
    async def listen(self,bind,port,allow,tls_ctx,callback):
        s=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
        s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind((bind,port));s.listen(32);s.setblocking(False)
        self.sockets.append(s)
        try:
            while True:
                c,peer=await asyncio.get_running_loop().sock_accept(s)
                if peer[0]!=allow or len(self.held)>=MAX*2+IDLE:c.close();continue
                task=asyncio.create_task(self.inbound(c,tls_ctx,callback))
                self.held.add(task);task.add_done_callback(self.held.discard)
        finally:s.close()
    async def run(self):
        loop=asyncio.get_running_loop()
        for sig in [signal.SIGTERM,signal.SIGINT]:loop.add_signal_handler(sig,asyncio.current_task().cancel)
        rev=tls('reverse','och126-reverse.invalid','och126/1')
        edge=tls('origin','och126-origin.invalid',None)
        try:
            async with asyncio.TaskGroup()as g:
                g.create_task(self.listen(NAS,PRIVATE,MAC,rev,self.lease))
                g.create_task(self.listen('127.0.0.1',EDGE,'127.0.0.1',edge,self.serve))
        finally:
            for t in list(self.held):t.cancel()
            await asyncio.gather(*self.held,return_exceptions=True)
if __name__=='__main__':
    try:asyncio.run(Relay().run())
    except (asyncio.CancelledError,KeyboardInterrupt):pass
    except BaseException:sys.exit(1)
