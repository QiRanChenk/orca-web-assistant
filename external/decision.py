"""Optional login-policy check over the issuer's existing HTTPS ingress.

Run as a socket-activated, one-request HTTP backend on the identity server.
Only a fixed, locally installed read-only query can run. No command or path
is accepted from the client. Both directions authenticate the fresh request.
"""
import hashlib
import hmac
import http.client
import os
from pathlib import Path
import secrets
import shlex
import stat
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
ISSUER = '__OWA_ISSUER__'
ROUTE = '/.well-known/assistant-policy'
SIZE = 8 + 32 + 32 + 43 + 32


def key():
    path = HERE / 'decision.key'
    st = path.lstat()
    if (not stat.S_ISREG(st.st_mode) or st.st_nlink != 1 or st.st_uid != os.getuid()
            or st.st_mode & 0o077 or st.st_size != 32):
        raise PermissionError
    return path.read_bytes()


def request(secret, command, tag):
    if len(tag) != 43:
        raise ValueError
    digest = hashlib.sha256(command.encode()).digest()
    body = int(time.time()).to_bytes(8, 'big') + secrets.token_bytes(32) + digest + tag
    return body + hmac.digest(secret, b'request\0' + body, 'sha256')


def answer(secret, packet, command, query):
    if len(packet) != SIZE:
        raise ValueError
    body, mac = packet[:-32], packet[-32:]
    if (not hmac.compare_digest(mac, hmac.digest(secret, b'request\0' + body, 'sha256'))
            or abs(time.time() - int.from_bytes(body[:8], 'big')) > 30
            or not hmac.compare_digest(body[40:72], hashlib.sha256(command.encode()).digest())):
        raise PermissionError
    result = query(body[72:])
    if not 0 < len(result) < 650:
        raise ValueError
    return result + hmac.digest(secret, b'answer\0' + packet + result, 'sha256')


def verify(secret, packet, response):
    result, mac = response[:-32], response[-32:]
    if (not 0 < len(result) < 650 or
            not hmac.compare_digest(mac, hmac.digest(secret, b'answer\0' + packet + result, 'sha256'))):
        raise PermissionError
    return result


class Decision:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass

    def run(self, command, inp=b'', timeout=8):
        secret = key()
        packet = request(secret, command, inp)
        conn = http.client.HTTPSConnection(ISSUER.removeprefix('https://'), timeout=timeout)
        try:
            conn.request('POST', ROUTE, packet, {'Content-Type': 'application/octet-stream', 'Connection': 'close'})
            response = conn.getresponse()
            if response.status != 200 or response.getheader('Content-Type') != 'application/octet-stream':
                raise PermissionError
            return verify(secret, packet, response.read(700))
        finally:
            conn.close()


def decide():
    # The edge rebuilds the request with only a content length and fixed headers.
    stream = sys.stdin.buffer
    if stream.readline(256) != b'POST / HTTP/1.1\r\n':
        raise ValueError
    headers = http.client.parse_headers(stream)
    if headers.get_all('Content-Length') != [str(SIZE)] or 'Transfer-Encoding' in headers:
        raise ValueError
    packet = stream.read(SIZE)
    sys.path.insert(0, str(HERE))
    from policy_check import PROGRAM, IMAGE
    program = PROGRAM.replace('@IMAGE@', IMAGE)
    command = 'python3 -I -B -c ' + shlex.quote(program)

    def query(tag):
        return subprocess.run([sys.executable, '-I', '-B', '-c', program], input=tag, check=True,
                              capture_output=True, timeout=6).stdout

    return answer(key(), packet, command, query)


if __name__ == '__main__':
    try:
        if not __debug__ or len(sys.argv) != 1:
            raise PermissionError
        payload = decide()
        status = b'200 OK'
    except Exception:
        payload, status = b'', b'403 Forbidden'
    sys.stdout.buffer.write(b'HTTP/1.1 ' + status + b'\r\nConnection: close\r\nCache-Control: no-store\r\n'
                            b'Content-Type: application/octet-stream\r\nContent-Length: ' +
                            str(len(payload)).encode() + b'\r\n\r\n' + payload)
