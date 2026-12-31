"""Existing __OWA_RELAY_NAME__ wire protocol. Only the Mac client and duplex pump ship."""
import asyncio, contextlib
NAS='__OWA_RELAY_HOST__'
MAC='__OWA_RELAY_MAC__'
PRIVATE=__OWA_RELAY_PORT__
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
def authenticated(writer,expected):
    obj=writer.get_extra_info('ssl_object')
    return bool(obj and obj.version()=='TLSv1.3' and obj.getpeercert().get('subjectAltName')==(('DNS',expected),))
