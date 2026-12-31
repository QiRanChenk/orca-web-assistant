"""Real relay, connector and mutual TLS on loopback. The service behind them is a tiny local echo."""
import asyncio
import json
import os
from pathlib import Path
import shutil
import socket
import ssl
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from site_config import Site
from make_certs import make

done = []


def ok(name, value=True):
    assert value, name
    done.append(name)


def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


async def main(folder):
    # /private/tmp keeps the Unix socket path short.
    cfg = json.loads((ROOT / 'config/example.json').read_text(encoding='utf8'))
    cfg['external'].update(enabled=True)
    cfg['external']['relay'].update(host='127.0.0.1', macAddress='127.0.0.1', port=port(), edgePort=port())
    (folder / 'config.json').write_text(json.dumps(cfg, ensure_ascii=False))
    site = Site(folder / 'config.json')
    make(folder / 'certs', 5)
    ok('生成的私钥只有本人可读', all(p.stat().st_mode & 0o77 == 0 for p in (folder / 'certs').rglob('*.key')))
    relay = folder / 'certs/relay'
    site.file(ROOT / 'external/relay.py', relay / 'relay.py')
    code = folder / 'mac'
    for n in ('connector.py', 'wire.py'):
        site.file(ROOT / 'service' / n, code / n)
    home = folder / 'home'
    transport = home / 'Library/Application Support' / site.storage['external'] / 'transport'
    transport.parent.mkdir(parents=True, mode=0o700)
    shutil.copytree(folder / 'certs/mac', transport)
    os.environ['HOME'] = str(home)
    sys.path.insert(0, str(code))
    from connector import Connector, client_tls

    seen = []

    async def service(r, w):
        seen.append(await r.readuntil(b'\r\n\r\n'))
        w.write(b'HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok')
        await w.drain()
        w.close()
    server = await asyncio.start_unix_server(service, str(folder / 'web.sock'))
    proc = await asyncio.create_subprocess_exec(sys.executable, '-I', '-B', str(relay / 'relay.py'))
    edge = folder / 'certs/edge'
    trusted = ssl.create_default_context(cafile=str(edge / 'trust.pem'))
    trusted.load_cert_chain(edge / 'client.crt', edge / 'client.key')
    target = ('127.0.0.1', cfg['external']['relay']['edgePort'])

    async def ask(ctx, name='och126-origin.invalid'):
        r, w = await asyncio.open_connection(*target, ssl=ctx, server_hostname=name)
        try:
            w.write(b'GET / HTTP/1.1\r\nHost: synthetic\r\n\r\n')
            await w.drain()
            return await asyncio.wait_for(r.read(), 6)
        finally:
            w.close()

    async def refused(ctx, name='och126-origin.invalid'):
        try:
            return b'200 OK' not in await ask(ctx, name)
        except (OSError, ssl.SSLError):
            return True
    task = None
    try:
        for _ in range(60):
            try:
                empty = await ask(trusted)
                break
            except OSError:
                await asyncio.sleep(.1)
        ok('没有连接器时返回 503', b' 503 ' in empty)
        link = Connector(str(folder / 'web.sock'), client_tls(transport))
        task = asyncio.create_task(link.run())
        await asyncio.wait_for(link.started.wait(), 12)
        ok('连接器主动建立全部备用通道', link.live == 8)
        ok('经双向 TLS 到达本机套接字', (await ask(trusted)).endswith(b'ok') and seen[0].startswith(b'GET / '))
        many = await asyncio.gather(*(ask(trusted) for _ in range(6)))
        ok('并发请求各自返回', all(x.endswith(b'ok') for x in many) and len(seen) == 7)
        bare = ssl.create_default_context(cafile=str(edge / 'trust.pem'))
        ok('没有客户端证书被拒绝', await refused(bare))
        wrong = ssl.create_default_context(cafile=str(edge / 'trust.pem'))
        wrong.load_cert_chain(transport / 'mac.crt', transport / 'mac.key')
        ok('用另一侧的证书被拒绝', await refused(wrong))
        loose = ssl.create_default_context(cafile=str(edge / 'trust.pem'))
        loose.load_cert_chain(edge / 'client.crt', edge / 'client.key')
        loose.check_hostname = False
        ok('名称不符被拒绝', await refused(loose, 'other.invalid'))
        ok('被拒绝的请求没有到达服务', len(seen) == 7)
        proc.terminate()
        await proc.wait()
        try:
            await asyncio.wait_for(task, 8)
            stopped = False
        except TimeoutError:
            stopped = False
        except BaseException:
            stopped = True
        ok('中转停止后连接器退出，不走其他线路', stopped)
    finally:
        if task:
            task.cancel()
        if proc.returncode is None:
            proc.kill()
        server.close()
    print(len(done), 'checks')


if __name__ == '__main__':
    os.umask(0o077)
    asyncio.run(main(Path(sys.argv[1]).resolve()))
